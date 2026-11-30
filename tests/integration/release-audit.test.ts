import { beforeAll, describe, expect, it } from "vitest";
import bcrypt from "bcryptjs";
import { db } from "@/lib/db";
import { changePassword, inviteMember, removeMember, updateEmailSettings } from "@/server/services/settings";
import { createWebhookEndpoint, deliverWebhook, setWebhookTransport } from "@/server/automation/webhooks";
import { makeOrg, type Org } from "../support/fixtures";

// Regression tests for defects found in the pre-release audit (2026-11-30).

let Demo: Org;
let Real: Org;

beforeAll(async () => {
  Demo = await makeOrg("SharedDemo");
  await db.organization.update({ where: { id: Demo.orgId }, data: { isDemo: true } });
  Real = await makeOrg("Customer");
});

describe("shared demo organization (published credentials)", () => {
  it("refuses account takeover / lockout actions", async () => {
    const hash = await bcrypt.hash("BidWorksDemo!2026", 4);
    await db.user.update({ where: { id: Demo.ADMIN.userId }, data: { passwordHash: hash } });
    await expect(changePassword(Demo.ADMIN, "BidWorksDemo!2026", "attacker-password-123")).rejects.toThrow(
      /shared demo/,
    );
    expect((await db.user.findUniqueOrThrow({ where: { id: Demo.ADMIN.userId } })).passwordHash).toBe(hash);
    await expect(removeMember(Demo.ADMIN, Demo.ESTIMATOR.userId)).rejects.toThrow(/shared demo/);
    await expect(
      inviteMember(Demo.ADMIN, { email: "intruder@test.example", name: "I", role: "ADMIN" }),
    ).rejects.toThrow(/shared demo/);
  });

  it("refuses real outbound email and webhooks, but keeps the local email sink", async () => {
    await expect(
      updateEmailSettings(Demo.ADMIN, { emailDeliveryMode: "SMTP", confirmExternal: true }),
    ).rejects.toThrow(/shared demo/);
    await expect(
      createWebhookEndpoint(Demo.ADMIN, { name: "x", url: "https://hooks.example.com/x" }),
    ).rejects.toThrow(/shared demo/);
    await expect(
      updateEmailSettings(Demo.ADMIN, { emailDeliveryMode: "SINK", confirmExternal: false }),
    ).resolves.toBeUndefined();
  });

  it("does not restrict regular organizations", async () => {
    await expect(
      inviteMember(Real.ADMIN, { email: `new-${Real.orgId}@test.example`, name: "N", role: "VIEWER" }),
    ).resolves.toMatchObject({ userId: expect.any(String) });
  });
});

describe("webhook delivery after an endpoint is disabled", () => {
  it("stops queued retries instead of sending", async () => {
    const { endpoint } = await createWebhookEndpoint(Real.ADMIN, {
      name: "later disabled",
      url: "https://hooks.example.com/disabled",
    });
    const d = await db.webhookDelivery.create({
      data: {
        orgId: Real.orgId,
        endpointId: endpoint.id,
        eventType: "t",
        payload: {},
        idempotencyKey: "retry-after-disable",
        status: "RETRYING",
        attempts: 1,
      },
    });
    await db.webhookEndpoint.update({ where: { id: endpoint.id }, data: { enabled: false } });
    let called = false;
    setWebhookTransport(
      async () => ((called = true), { status: 200, body: "" }),
      async () => [{ address: "93.184.216.34" }],
    );
    try {
      expect(await deliverWebhook(d.id)).toMatchObject({ status: "FAILED", lastError: "Endpoint disabled" });
      expect(called).toBe(false);
    } finally {
      setWebhookTransport(null);
    }
  });
});
