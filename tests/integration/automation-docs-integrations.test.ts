import { afterEach, beforeAll, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { ForbiddenError, NotFoundError } from "@/lib/errors";
import { decrypt } from "@/lib/crypto";
import { recordEvent } from "@/server/automation/events";
import { processEvent, retryExecution, testRule } from "@/server/automation/engine";
import { createWebhookEndpoint, deliverWebhook, setWebhookTransport } from "@/server/automation/webhooks";
import { verifySignature, SIGNATURE_HEADER } from "@/server/automation/webhook-security";
import { authorizeDownload, uploadDocument } from "@/server/services/documents";
import { generateDocument, previewDocument } from "@/server/documents/generate";
import { deliverEmail, queueEmail } from "@/server/email/service";
import { saveConnection } from "@/server/integrations/connections";
import { approveAndSyncAccountingRequest, requestInvoiceDraft } from "@/server/integrations/quickbooks";
import { sendViaGmail } from "@/server/integrations/google";
import { setIntegrationFetch } from "@/server/integrations/http";
import { convertBidToProject } from "@/server/services/projects";
import { makeOrg, PDF_BYTES, submittedBid, type Org } from "../support/fixtures";

let A: Org;
let B: Org;
beforeAll(async () => {
  A = await makeOrg("Auto");
  B = await makeOrg("Other");
});
afterEach(() => {
  setWebhookTransport(null);
  setIntegrationFetch(null);
});

describe("automation engine idempotency", () => {
  it("runs each rule once per event, even when processed repeatedly or concurrently", async () => {
    await db.automationRule.create({
      data: {
        orgId: A.orgId,
        name: "task on award",
        trigger: "BID_AWARDED",
        actions: [
          { type: "task", title: "Kickoff {{title}}", assignTo: "owner", dueInDays: 1 },
          { type: "notify", roles: ["ADMIN"], includeOwner: true },
        ],
      },
    });
    const ev = await recordEvent({
      orgId: A.orgId,
      trigger: "BID_AWARDED",
      entityType: "Bid",
      entityId: "b1",
      dedupeKey: "award:b1",
      payload: { title: "Big job", ownerId: A.ESTIMATOR.userId },
    });
    const dup = await recordEvent({
      orgId: A.orgId,
      trigger: "BID_AWARDED",
      entityType: "Bid",
      entityId: "b1",
      dedupeKey: "award:b1",
      payload: {},
    });
    expect(dup).toEqual({ id: ev.id, created: false });
    await Promise.all([processEvent(ev.id), processEvent(ev.id), processEvent(ev.id)]);
    await processEvent(ev.id);
    expect(await db.automationExecution.count({ where: { eventId: ev.id } })).toBe(1);
    expect(await db.task.count({ where: { orgId: A.orgId, title: "Kickoff Big job" } })).toBe(1);
    expect(
      await db.notification.count({ where: { orgId: A.orgId, userId: A.ADMIN.userId, title: "Big job" } }),
    ).toBe(1);
  });

  it("skips rules whose conditions do not match and records why", async () => {
    await db.automationRule.create({
      data: {
        orgId: A.orgId,
        name: "big only",
        trigger: "CHANGE_ORDER_APPROVED",
        conditions: { minAmount: 10000 },
        actions: [{ type: "notify", roles: ["ADMIN"], includeOwner: false }],
      },
    });
    const ev = await recordEvent({
      orgId: A.orgId,
      trigger: "CHANGE_ORDER_APPROVED",
      entityType: "ChangeOrder",
      entityId: "c1",
      dedupeKey: "co:c1",
      payload: { amount: "50" },
    });
    const [exec] = await processEvent(ev.id);
    expect(exec).toMatchObject({ status: "SKIPPED" });
  });

  it("shows failures and retries without duplicating completed side effects", async () => {
    const rule = await db.automationRule.create({
      data: {
        orgId: A.orgId,
        name: "mail + task",
        trigger: "BID_LOST",
        actions: [
          { type: "task", title: "Debrief {{title}}", assignTo: "none", dueInDays: 3 },
          { type: "email", to: "org_mailbox", subject: "Lost {{title}}", body: "x" },
        ],
      },
    });
    await db.organization.update({ where: { id: A.orgId }, data: { bidNotificationEmail: null } });
    const ev = await recordEvent({
      orgId: A.orgId,
      trigger: "BID_LOST",
      entityType: "Bid",
      entityId: "b2",
      dedupeKey: "lost:b2",
      payload: { title: "Job2" },
    });
    const [exec] = await processEvent(ev.id);
    expect(exec!.status).toBe("FAILED");
    expect(exec!.error).toMatch(/mailbox/);
    await db.organization.update({
      where: { id: A.orgId },
      data: { bidNotificationEmail: "bids@test.example" },
    });
    await expect(retryExecution(A.VIEWER, exec!.id)).rejects.toBeInstanceOf(ForbiddenError);
    const retried = await retryExecution(A.ADMIN, exec!.id);
    expect(retried).toMatchObject({ status: "SUCCEEDED", attempts: 2 });
    expect(await db.task.count({ where: { orgId: A.orgId, title: "Debrief Job2" } })).toBe(1);
    expect(await db.emailOutbox.count({ where: { orgId: A.orgId, subject: "Lost Job2" } })).toBe(1);
    expect(rule.id).toBeTruthy();
  });

  it("test runs force email to the sink and dry-run tasks", async () => {
    await db.organization.update({ where: { id: A.orgId }, data: { emailDeliveryMode: "SMTP" } });
    const rule = await db.automationRule.create({
      data: {
        orgId: A.orgId,
        name: "testable",
        trigger: "BID_DEADLINE_APPROACHING",
        actions: [
          { type: "email", to: "org_mailbox", subject: "Due", body: "x" },
          { type: "task", title: "T", assignTo: "none", dueInDays: 1 },
        ],
      },
    });
    const before = await db.task.count({ where: { orgId: A.orgId } });
    const exec = await testRule(A.ADMIN, rule.id);
    expect(exec.status).toBe("SUCCEEDED");
    expect(exec.isTest).toBe(true);
    expect(await db.task.count({ where: { orgId: A.orgId } })).toBe(before);
    const mail = await db.emailOutbox.findFirstOrThrow({ where: { orgId: A.orgId, subject: "[Test] Due" } });
    expect(mail.transport).toBe("SINK");
    await db.organization.update({ where: { id: A.orgId }, data: { emailDeliveryMode: "SINK" } });
  });
});

describe("signed webhooks", () => {
  it("delivers signed payloads, pins DNS, and retries per policy", async () => {
    const { endpoint, secret } = await createWebhookEndpoint(A.ADMIN, {
      name: "zap",
      url: "https://hooks.example.com/catch",
    });
    expect(decrypt(endpoint.encryptedSecret)).toBe(secret);
    await db.automationRule.create({
      data: {
        orgId: A.orgId,
        name: "hook",
        trigger: "MILESTONE_APPROACHING",
        actions: [{ type: "webhook", endpointId: endpoint.id }],
      },
    });
    const ev = await recordEvent({
      orgId: A.orgId,
      trigger: "MILESTONE_APPROACHING",
      entityType: "Milestone",
      entityId: "m1",
      dedupeKey: "ms:m1",
      payload: { title: "NTP" },
    });
    await processEvent(ev.id);
    const delivery = await db.webhookDelivery.findFirstOrThrow({ where: { endpointId: endpoint.id } });
    const seen: { address: string; headers: Record<string, string>; body: string }[] = [];
    let status = 503;
    setWebhookTransport(
      async (req) => {
        seen.push(req);
        return { status, body: "ok" };
      },
      async () => [{ address: "93.184.216.34" }],
    );
    const first = await deliverWebhook(delivery.id);
    expect(first).toMatchObject({ status: "RETRYING", attempts: 1, responseStatus: 503 });
    expect(first!.nextAttemptAt!.getTime()).toBeGreaterThan(Date.now() + 50_000);
    status = 200;
    const second = await deliverWebhook(delivery.id);
    expect(second).toMatchObject({ status: "DELIVERED", attempts: 2 });
    expect(seen[1]!.address).toBe("93.184.216.34");
    expect(verifySignature(secret, seen[1]!.body, seen[1]!.headers[SIGNATURE_HEADER]).ok).toBe(true);
    expect(seen[1]!.headers["Idempotency-Key"]).toBe(delivery.idempotencyKey);
    expect(JSON.parse(seen[1]!.body)).toMatchObject({
      type: "bidworks.milestone_approaching",
      data: { title: "NTP" },
    });
    await deliverWebhook(delivery.id); // already delivered → no-op
    expect(seen).toHaveLength(2);
  });

  it("blocks SSRF via DNS and does not retry permanent client errors", async () => {
    const { endpoint } = await createWebhookEndpoint(A.ADMIN, {
      name: "evil",
      url: "https://internal.example.com/x",
    });
    const d1 = await db.webhookDelivery.create({
      data: { orgId: A.orgId, endpointId: endpoint.id, eventType: "t", payload: {}, idempotencyKey: "k1" },
    });
    let called = false;
    setWebhookTransport(
      async () => ((called = true), { status: 200, body: "" }),
      async () => [{ address: "169.254.169.254" }],
    );
    expect(await deliverWebhook(d1.id)).toMatchObject({ status: "FAILED" });
    expect(called).toBe(false);
    const d2 = await db.webhookDelivery.create({
      data: { orgId: A.orgId, endpointId: endpoint.id, eventType: "t", payload: {}, idempotencyKey: "k2" },
    });
    setWebhookTransport(
      async () => ({ status: 410, body: "gone" }),
      async () => [{ address: "93.184.216.34" }],
    );
    expect(await deliverWebhook(d2.id)).toMatchObject({ status: "FAILED", attempts: 1, responseStatus: 410 });
    await expect(
      createWebhookEndpoint(A.ADMIN, { name: "bad", url: "http://127.0.0.1:8080/x" }),
    ).rejects.toThrow();
  });
});

describe("document storage access control", () => {
  it("validates, versions and scopes downloads to the organization", async () => {
    await expect(
      uploadDocument(A.VIEWER, {
        category: "OTHER",
        fileName: "a.pdf",
        contentType: "application/pdf",
        bytes: PDF_BYTES,
      }),
    ).rejects.toBeInstanceOf(ForbiddenError);
    await expect(
      uploadDocument(A.ESTIMATOR, {
        category: "OTHER",
        fileName: "a.pdf",
        contentType: "application/pdf",
        bytes: Buffer.from("MZ not a pdf"),
      }),
    ).rejects.toThrow(/does not match/);
    const v1 = await uploadDocument(A.ESTIMATOR, {
      category: "SOLICITATION",
      name: "Spec",
      fileName: "spec.pdf",
      contentType: "application/pdf",
      bytes: PDF_BYTES,
    });
    const v2 = await uploadDocument(A.ESTIMATOR, {
      documentId: v1.document.id,
      category: "SOLICITATION",
      fileName: "spec-r1.pdf",
      contentType: "application/pdf",
      bytes: PDF_BYTES,
    });
    expect(v2.version.version).toBe(2);
    expect(v2.version.sha256).toHaveLength(64);
    const dl = await authorizeDownload(A.VIEWER, v2.version.id);
    expect(dl.url).toMatch(/X-Amz-Signature=/);
    expect(dl.url).toMatch(/X-Amz-Expires=300/);
    await expect(authorizeDownload(B.ADMIN, v2.version.id)).rejects.toBeInstanceOf(NotFoundError);
    await expect(
      uploadDocument(B.ADMIN, {
        documentId: v1.document.id,
        category: "OTHER",
        fileName: "x.pdf",
        contentType: "application/pdf",
        bytes: PDF_BYTES,
      }),
    ).rejects.toBeInstanceOf(NotFoundError);
    expect(
      await db.auditLog.count({ where: { orgId: A.orgId, action: "document.downloaded" } }),
    ).toBeGreaterThan(0);
  });

  it("generates versioned PDFs from real records and scopes previews", async () => {
    const { bidId } = await submittedBid(A, { award: true });
    const { project } = await convertBidToProject(A.PROJECT_MANAGER, bidId);
    const g1 = await generateDocument(A.PROJECT_MANAGER, "PROJECT_STATUS_REPORT", project.id);
    const g2 = await generateDocument(A.PROJECT_MANAGER, "PROJECT_STATUS_REPORT", project.id);
    expect(g2.documentId).toBe(g1.documentId);
    expect(g2.version).toBe(g1.version + 1);
    const prev = await previewDocument(A.VIEWER, "CAPABILITY_STATEMENT", A.orgId);
    expect(prev.buffer.subarray(0, 5).toString()).toBe("%PDF-");
    await expect(previewDocument(B.ADMIN, "PROJECT_STATUS_REPORT", project.id)).rejects.toBeInstanceOf(
      NotFoundError,
    );
    await expect(previewDocument(B.ADMIN, "CAPABILITY_STATEMENT", A.orgId)).rejects.toBeInstanceOf(
      NotFoundError,
    );
  });
});

describe("integration failure handling", () => {
  it("never writes to QuickBooks without approval; demo adapter is labeled", async () => {
    const { bidId } = await submittedBid(A, { award: true });
    const { project } = await convertBidToProject(A.PROJECT_MANAGER, bidId);
    await db.project.update({
      where: { id: project.id },
      data: {
        clientId: (await db.company.create({ data: { orgId: A.orgId, type: "AGENCY", name: "QBO Agency" } }))
          .id,
      },
    });
    const req = await requestInvoiceDraft(A.PROJECT_MANAGER, {
      projectId: project.id,
      amount: "1000",
      description: "Pay app 1",
    });
    expect(req.status).toBe("PENDING_APPROVAL");
    await expect(
      requestInvoiceDraft(A.PROJECT_MANAGER, {
        projectId: project.id,
        amount: "1000",
        description: "Pay app 1",
      }),
    ).rejects.toThrow(/identical/);
    await expect(approveAndSyncAccountingRequest(A.PROJECT_MANAGER, req.id)).rejects.toBeInstanceOf(
      ForbiddenError,
    );
    await expect(approveAndSyncAccountingRequest(A.FINANCE, req.id)).rejects.toThrow(/not connected/);
    expect((await db.accountingSyncRequest.findUniqueOrThrow({ where: { id: req.id } })).status).toBe(
      "FAILED",
    );
    await saveConnection(A.orgId, "QUICKBOOKS", { mode: "DEMO" });
    const r = await approveAndSyncAccountingRequest(A.FINANCE, req.id, { retry: true });
    expect(r.externalId).toMatch(/^DEMO-INV-/);
    expect(r.mode).toBe("DEMO");
  });

  it("records QuickBooks API errors and sends idempotent requestid on retry", async () => {
    const C = await makeOrg("QBO");
    const { bidId } = await submittedBid(C, { award: true });
    const { project } = await convertBidToProject(C.PROJECT_MANAGER, bidId);
    const client = await db.company.create({ data: { orgId: C.orgId, type: "AGENCY", name: "Live Agency" } });
    await db.project.update({ where: { id: project.id }, data: { clientId: client.id } });
    await saveConnection(C.orgId, "QUICKBOOKS", {
      mode: "SANDBOX",
      tokens: { accessToken: "AT", refreshToken: "RT", expiresAt: Date.now() + 3_600_000 },
      externalAccountId: "123",
      settings: { defaultItemId: "1" },
    });
    const urls: string[] = [];
    let fail = true;
    setIntegrationFetch(async (url) => {
      urls.push(url);
      if (url.includes("/query"))
        return new Response(
          JSON.stringify({ QueryResponse: { Customer: [{ Id: "55", DisplayName: "Live Agency" }] } }),
        );
      if (fail)
        return new Response(
          JSON.stringify({ Fault: { Error: [{ Message: "Business Validation Error" }] } }),
          { status: 400 },
        );
      return new Response(JSON.stringify({ Invoice: { Id: "9001", DocNumber: "1001" } }));
    });
    const req = await requestInvoiceDraft(C.FINANCE, {
      projectId: project.id,
      amount: "500",
      description: "Progress",
    });
    await expect(approveAndSyncAccountingRequest(C.FINANCE, req.id)).rejects.toThrow(
      /QuickBooks sync failed/,
    );
    const failed = await db.accountingSyncRequest.findUniqueOrThrow({ where: { id: req.id } });
    expect(failed).toMatchObject({ status: "FAILED" });
    expect(failed.error).toMatch(/Business Validation/);
    expect(
      (await db.integrationConnection.findFirstOrThrow({ where: { orgId: C.orgId, provider: "QUICKBOOKS" } }))
        .lastError,
    ).toMatch(/400/);
    fail = false;
    const ok = await approveAndSyncAccountingRequest(C.FINANCE, req.id, { retry: true });
    expect(ok.externalId).toBe("9001");
    const invoiceCalls = urls.filter((u) => u.includes("/invoice"));
    expect(
      invoiceCalls.every((u) =>
        u.startsWith("https://sandbox-quickbooks.api.intuit.com/v3/company/123/invoice"),
      ),
    ).toBe(true);
    expect(new Set(invoiceCalls.map((u) => new URL(u).searchParams.get("requestid"))).size).toBe(1);
  });

  it("Gmail failures are surfaced and email delivery failures are recorded", async () => {
    await saveConnection(A.orgId, "GOOGLE", {
      mode: "LIVE",
      tokens: { accessToken: "AT", expiresAt: Date.now() + 3_600_000 },
    });
    setIntegrationFetch(
      async () => new Response(JSON.stringify({ error: { message: "insufficient scope" } }), { status: 403 }),
    );
    await expect(sendViaGmail(A.orgId, { to: "a@test.example", subject: "s", text: "t" })).rejects.toThrow(
      /403/,
    );
    expect(
      (await db.integrationConnection.findFirstOrThrow({ where: { orgId: A.orgId, provider: "GOOGLE" } }))
        .lastError,
    ).toMatch(/403/);
    await db.organization.update({ where: { id: A.orgId }, data: { emailDeliveryMode: "SMTP" } });
    const mail = await queueEmail(A.orgId, { to: "x@test.example", subject: "smtp", text: "t" });
    await expect(deliverEmail(mail.id)).rejects.toThrow(/SMTP_URL/);
    expect((await db.emailOutbox.findUniqueOrThrow({ where: { id: mail.id } })).status).toBe("FAILED");
    await db.organization.update({ where: { id: A.orgId }, data: { emailDeliveryMode: "SINK" } });
    const sink = await queueEmail(A.orgId, { to: "x@test.example", subject: "sink", text: "t" });
    expect((await deliverEmail(sink.id))?.status).toBe("CAPTURED");
  });
});
