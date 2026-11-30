import { beforeAll, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { ForbiddenError, NotFoundError } from "@/lib/errors";
import { createBid, getBidDetail, transitionBid, updateBid } from "@/server/services/bids";
import {
  createEstimate,
  decideEstimate,
  saveLineItems,
  submitForApproval,
} from "@/server/services/estimates";
import { getProjectDetail, convertBidToProject } from "@/server/services/projects";
import { approveChangeOrder, createChangeOrder, submitChangeOrder } from "@/server/services/change-orders";
import {
  searchOpportunities,
  getOpportunity,
  createManualOpportunity,
} from "@/server/services/opportunities";
import { inviteMember, changeRole, removeMember } from "@/server/services/settings";
import { createWebhookEndpoint } from "@/server/automation/webhooks";
import { getCompanyDetail, createCompany } from "@/server/services/crm";
import { assertLinksInOrg } from "@/server/services/documents";
import { makeOrg, submittedBid, type Org } from "../support/fixtures";

let A: Org;
let B: Org;

beforeAll(async () => {
  A = await makeOrg("Alpha");
  B = await makeOrg("Bravo");
});

describe("role-based authorization (enforced in services)", () => {
  it("viewers cannot write", async () => {
    await expect(createBid(A.VIEWER, { title: "x", serviceLine: "OTHER" })).rejects.toBeInstanceOf(
      ForbiddenError,
    );
    await expect(createCompany(A.VIEWER, { type: "AGENCY", name: "Nope" })).rejects.toBeInstanceOf(
      ForbiddenError,
    );
  });
  it("estimators cannot approve their own estimates; finance can", async () => {
    const bid = await createBid(A.ESTIMATOR, { title: "Sep of duties", serviceLine: "OTHER" });
    const est = await createEstimate(A.ESTIMATOR, { name: "E", bidId: bid.id });
    await saveLineItems(A.ESTIMATOR, est.versions[0]!.id, [
      { category: "LABOR", description: "x", quantity: "1", unit: "HR", unitCost: "10" },
    ]);
    await submitForApproval(A.ESTIMATOR, est.versions[0]!.id);
    await expect(decideEstimate(A.ESTIMATOR, est.versions[0]!.id, "APPROVE")).rejects.toBeInstanceOf(
      ForbiddenError,
    );
    const v = await decideEstimate(A.FINANCE, est.versions[0]!.id, "APPROVE");
    expect(v.status).toBe("APPROVED");
  });
  it("project managers can request but not approve change orders", async () => {
    const { bidId } = await submittedBid(A, { award: true });
    const { project } = await convertBidToProject(A.PROJECT_MANAGER, bidId);
    const { changeOrder } = await createChangeOrder(A.PROJECT_MANAGER, project.id, {
      title: "t",
      scopeDescription: "s",
      costImpact: "10",
      scheduleImpactDays: 0,
    });
    await submitChangeOrder(A.PROJECT_MANAGER, changeOrder.id);
    await expect(approveChangeOrder(A.PROJECT_MANAGER, changeOrder.id)).rejects.toBeInstanceOf(
      ForbiddenError,
    );
  });
  it("only admins manage the team and integrations; the last admin cannot be demoted", async () => {
    await expect(
      inviteMember(A.ESTIMATOR, { email: "x@test.example", name: "X", role: "ADMIN" }),
    ).rejects.toBeInstanceOf(ForbiddenError);
    await expect(
      createWebhookEndpoint(A.FINANCE, { name: "w", url: "https://hooks.example.com/x" }),
    ).rejects.toBeInstanceOf(ForbiddenError);
    await expect(changeRole(A.ADMIN, A.ADMIN.userId, "VIEWER")).rejects.toThrow(/at least one admin/);
    await expect(removeMember(A.ADMIN, A.ADMIN.userId)).rejects.toThrow(/yourself/);
  });
});

describe("tenant isolation", () => {
  it("cannot read another organization's records", async () => {
    const bid = await createBid(A.ESTIMATOR, { title: "Secret bid", serviceLine: "OTHER" });
    await expect(getBidDetail(B.ADMIN, bid.id)).rejects.toBeInstanceOf(NotFoundError);
    const company = await createCompany(A.ADMIN, { type: "AGENCY", name: "Alpha-only agency" });
    await expect(getCompanyDetail(B.ADMIN, company.id)).rejects.toBeInstanceOf(NotFoundError);
    const opp = await createManualOpportunity(A.ESTIMATOR, { title: "Alpha opp", solicitationNumber: "A-1" });
    await expect(getOpportunity(B.ADMIN, opp.id)).rejects.toBeInstanceOf(NotFoundError);
    const res = await searchOpportunities(B.ADMIN, { q: "Alpha opp", deadline: "any" });
    expect(res.items.find((o) => o.id === opp.id)).toBeUndefined();
  });
  it("cannot modify or transition another organization's records", async () => {
    const bid = await createBid(A.ESTIMATOR, { title: "Alpha bid", serviceLine: "OTHER" });
    await expect(updateBid(B.ADMIN, bid.id, { title: "hijack" })).rejects.toBeInstanceOf(NotFoundError);
    await expect(transitionBid(B.ADMIN, bid.id, "UNDER_REVIEW")).rejects.toBeInstanceOf(NotFoundError);
    expect((await db.bid.findUniqueOrThrow({ where: { id: bid.id } })).title).toBe("Alpha bid");
  });
  it("cannot link records across tenants (e.g. client on a bid, documents)", async () => {
    const bCompany = await createCompany(B.ADMIN, { type: "AGENCY", name: "Bravo agency" });
    await expect(
      createBid(A.ESTIMATOR, { title: "x", serviceLine: "OTHER", clientId: bCompany.id }),
    ).rejects.toBeInstanceOf(NotFoundError);
    await expect(assertLinksInOrg(A.orgId, { companyId: bCompany.id })).rejects.toBeInstanceOf(NotFoundError);
  });
  it("cannot approve another organization's change order or view its project", async () => {
    const { bidId } = await submittedBid(A, { award: true });
    const { project } = await convertBidToProject(A.PROJECT_MANAGER, bidId);
    const { changeOrder } = await createChangeOrder(A.PROJECT_MANAGER, project.id, {
      title: "t",
      scopeDescription: "s",
      costImpact: "10",
      scheduleImpactDays: 0,
    });
    await submitChangeOrder(A.PROJECT_MANAGER, changeOrder.id);
    await expect(approveChangeOrder(B.ADMIN, changeOrder.id)).rejects.toBeInstanceOf(NotFoundError);
    await expect(getProjectDetail(B.ADMIN, project.id)).rejects.toBeInstanceOf(NotFoundError);
    await expect(convertBidToProject(B.ADMIN, bidId)).rejects.toBeInstanceOf(NotFoundError);
  });
});
