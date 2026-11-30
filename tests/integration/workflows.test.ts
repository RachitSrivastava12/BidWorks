import { beforeAll, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { ConflictError } from "@/lib/errors";
import { convertBidToProject, projectFinancials, changeProjectStatus } from "@/server/services/projects";
import {
  approveChangeOrder,
  createChangeOrder,
  rejectChangeOrder,
  submitChangeOrder,
} from "@/server/services/change-orders";
import { transitionBid } from "@/server/services/bids";
import { calculateEstimate } from "@/server/estimating/engine";
import { updateCloseoutItem } from "@/server/services/closeout";
import { makeOrg, submittedBid, type Org } from "../support/fixtures";

let A: Org;
beforeAll(async () => {
  A = await makeOrg("Workflow");
});

describe("awarded bid → project conversion", () => {
  it("rejects bids that are not awarded", async () => {
    const { bidId } = await submittedBid(A);
    await expect(convertBidToProject(A.PROJECT_MANAGER, bidId)).rejects.toThrow(/awarded/);
  });

  it("carries over client, contract value, approved estimate budget and team", async () => {
    const { bidId, versionId } = await submittedBid(A, { award: true });
    await db.document.create({ data: { orgId: A.orgId, bidId, category: "SOLICITATION", name: "RFP.pdf" } });
    const { project, created } = await convertBidToProject(A.PROJECT_MANAGER, bidId);
    expect(created).toBe(true);
    const p = await db.project.findUniqueOrThrow({
      where: { id: project.id },
      include: { budgetLines: true, members: true, documents: true },
    });
    const v = await db.estimateVersion.findUniqueOrThrow({
      where: { id: versionId },
      include: { lineItems: true },
    });
    const t = calculateEstimate(v.lineItems, v);
    expect(p.originalContractValue.toFixed(2)).toBe("25000.00");
    expect(p.revisedContractValue.toFixed(2)).toBe("25000.00");
    expect(p.estimateVersionId).toBe(versionId);
    expect(p.revisedBudget.toFixed(2)).toBe(t.totalCost.toFixed(2)); // budget = cost to perform, excluding profit
    expect(p.status).toBe("AWARDED");
    expect(p.members.map((m) => m.userId)).toEqual(expect.arrayContaining([A.PROJECT_MANAGER.userId]));
    expect(p.documents.map((d) => d.name)).toContain("RFP.pdf");
  });

  it("is idempotent, including under concurrent requests", async () => {
    const { bidId } = await submittedBid(A, { award: true });
    const results = await Promise.all(
      Array.from({ length: 6 }, () => convertBidToProject(A.PROJECT_MANAGER, bidId)),
    );
    const ids = new Set(results.map((r) => r.project.id));
    expect(ids.size).toBe(1);
    expect(results.filter((r) => r.created)).toHaveLength(1);
    expect(await db.project.count({ where: { bidId } })).toBe(1);
    const again = await convertBidToProject(A.ADMIN, bidId);
    expect(again).toMatchObject({ created: false, project: { id: [...ids][0] } });
  });
});

describe("change orders", () => {
  async function project() {
    const { bidId } = await submittedBid(A, { award: true });
    return (await convertBidToProject(A.PROJECT_MANAGER, bidId)).project.id;
  }

  it("applies approved change orders exactly once under concurrent approvals", async () => {
    const pid = await project();
    const { changeOrder } = await createChangeOrder(A.PROJECT_MANAGER, pid, {
      title: "Extra base repair",
      scopeDescription: "s",
      costImpact: "1234.56",
      budgetImpact: "1000.00",
      scheduleImpactDays: 5,
    });
    await submitChangeOrder(A.PROJECT_MANAGER, changeOrder.id);
    const before = await db.project.findUniqueOrThrow({ where: { id: pid } });
    const results = await Promise.allSettled(
      Array.from({ length: 8 }, (_, i) => approveChangeOrder(i % 2 ? A.FINANCE : A.ADMIN, changeOrder.id)),
    );
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    for (const r of results.filter((x) => x.status === "rejected"))
      expect((r as PromiseRejectedResult).reason).toBeInstanceOf(ConflictError);
    const after = await db.project.findUniqueOrThrow({ where: { id: pid } });
    expect(after.revisedContractValue.minus(before.revisedContractValue).toFixed(2)).toBe("1234.56");
    expect(after.approvedChangeOrderTotal.toFixed(2)).toBe("1234.56");
    expect(after.revisedBudget.minus(before.revisedBudget).toFixed(2)).toBe("1000.00");
    expect(await db.budgetLine.count({ where: { changeOrderId: changeOrder.id } })).toBe(1);
    // A later, sequential re-approval is also refused.
    await expect(approveChangeOrder(A.ADMIN, changeOrder.id)).rejects.toBeInstanceOf(ConflictError);
    const ev = await db.automationEvent.findMany({
      where: { orgId: A.orgId, dedupeKey: `co-approved:${changeOrder.id}` },
    });
    expect(ev).toHaveLength(1);
  });

  it("pending and rejected change orders never change contract totals", async () => {
    const pid = await project();
    const f0 = await projectFinancials(pid);
    const { changeOrder: pending } = await createChangeOrder(A.PROJECT_MANAGER, pid, {
      title: "pending",
      scopeDescription: "s",
      costImpact: "500",
      scheduleImpactDays: 0,
    });
    await submitChangeOrder(A.PROJECT_MANAGER, pending.id);
    const { changeOrder: rejected } = await createChangeOrder(A.PROJECT_MANAGER, pid, {
      title: "rejected",
      scopeDescription: "s",
      costImpact: "900",
      scheduleImpactDays: 0,
    });
    await submitChangeOrder(A.PROJECT_MANAGER, rejected.id);
    await rejectChangeOrder(A.FINANCE, rejected.id, "Not owner-directed");
    const f1 = await projectFinancials(pid);
    expect(f1.revisedContractValue.equals(f0.revisedContractValue)).toBe(true);
    expect(f1.budget.equals(f0.budget)).toBe(true);
    expect(f1.pendingChangeOrderValue.toFixed(2)).toBe("500.00");
    await expect(approveChangeOrder(A.FINANCE, rejected.id)).rejects.toBeInstanceOf(ConflictError);
  });

  it("deduplicates double-submitted change order requests by idempotency key", async () => {
    const pid = await project();
    const key = "11111111-1111-4111-8111-111111111111";
    const input = {
      title: "dup",
      scopeDescription: "s",
      costImpact: "1",
      scheduleImpactDays: 0,
      idempotencyKey: key,
    };
    const r = await Promise.all([
      createChangeOrder(A.PROJECT_MANAGER, pid, input),
      createChangeOrder(A.PROJECT_MANAGER, pid, input),
      createChangeOrder(A.PROJECT_MANAGER, pid, input),
    ]);
    expect(new Set(r.map((x) => x.changeOrder.id)).size).toBe(1);
    expect(await db.changeOrder.count({ where: { projectId: pid } })).toBe(1);
  });
});

describe("closeout gate", () => {
  it("requires every required closeout item (with evidence or note) before completion", async () => {
    const { bidId } = await submittedBid(A, { award: true });
    const pid = (await convertBidToProject(A.PROJECT_MANAGER, bidId)).project.id;
    for (const s of ["PRE_CONSTRUCTION", "ACTIVE", "SUBSTANTIAL_COMPLETION", "CLOSEOUT"] as const)
      await changeProjectStatus(A.PROJECT_MANAGER, pid, s);
    await expect(changeProjectStatus(A.PROJECT_MANAGER, pid, "COMPLETED")).rejects.toThrow(
      /Closeout is incomplete/,
    );
    const items = await db.closeoutItem.findMany({ where: { checklist: { projectId: pid } } });
    expect(items.length).toBeGreaterThan(5);
    await expect(updateCloseoutItem(A.PROJECT_MANAGER, items[0]!.id, { complete: true })).rejects.toThrow(
      /evidence/,
    );
    for (const i of items)
      await updateCloseoutItem(A.PROJECT_MANAGER, i.id, { complete: true, notes: "Verified" });
    await changeProjectStatus(A.PROJECT_MANAGER, pid, "COMPLETED");
    const p = await db.project.findUniqueOrThrow({ where: { id: pid } });
    expect(p.status).toBe("COMPLETED");
    expect(p.percentComplete).toBe(100);
  });

  it("bid transitions are race-safe", async () => {
    const { bidId } = await submittedBid(A);
    const r = await Promise.allSettled([
      transitionBid(A.ADMIN, bidId, "AWARDED", { awardAmount: "10" }),
      transitionBid(A.ADMIN, bidId, "LOST", { reason: "Lost on price" }),
    ]);
    expect(r.filter((x) => x.status === "fulfilled")).toHaveLength(1);
    expect(await db.bidStageHistory.count({ where: { bidId, toStage: { in: ["AWARDED", "LOST"] } } })).toBe(
      1,
    );
  });
});
