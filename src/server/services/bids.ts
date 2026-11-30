import type { BidDecision, BidStage, Prisma, ServiceLine } from "@prisma/client";
import { db } from "@/lib/db";
import { AppError, ConflictError, NotFoundError } from "@/lib/errors";
import { money } from "@/lib/money";
import { actorId, assertCan, type Ctx } from "../context";
import { audit, recordActivity } from "../audit";
import { STAGE_LABELS, validateTransition } from "../bids/state-machine";
import { dispatchEvent, recordEvent } from "../automation/events";
import { notify } from "../notifications/service";

export function defaultChecklist(): Prisma.BidChecklistItemCreateWithoutBidInput[] {
  return [
    "Solicitation documents and all amendments reviewed",
    "Pre-bid meeting / site visit attended or waived",
    "Bid bond or guarantee obtained (if required)",
    "Required certifications and representations completed",
    "Subcontractor quotes received and leveled",
    "Pricing schedule completed and checked",
    "Final submission package reviewed by second person",
  ].map((label, i) => ({ label, sortOrder: i, required: i !== 1 }));
}

async function getBidOrThrow(ctx: Ctx, bidId: string) {
  const bid = await db.bid.findFirst({ where: { id: bidId, orgId: ctx.orgId } });
  if (!bid) throw new NotFoundError("Bid");
  return bid;
}

async function assertMember(ctx: Ctx, userId: string | null | undefined) {
  if (!userId) return;
  const m = await db.membership.findUnique({ where: { orgId_userId: { orgId: ctx.orgId, userId } } });
  if (!m) throw new AppError("Assignee is not a member of this organization", "VALIDATION", 422);
}

export interface BidInput {
  title: string;
  solicitationNumber?: string;
  agencyName?: string;
  clientId?: string;
  ownerId?: string;
  serviceLine: ServiceLine;
  dueAt?: Date;
  bidValue?: string;
  expectedMarginPct?: string;
}

export async function createBid(ctx: Ctx, input: BidInput) {
  assertCan(ctx, "bid:write");
  await assertMember(ctx, input.ownerId);
  if (input.clientId && !(await db.company.findFirst({ where: { id: input.clientId, orgId: ctx.orgId } })))
    throw new NotFoundError("Client");
  return db.$transaction(async (tx) => {
    const bid = await tx.bid.create({
      data: {
        orgId: ctx.orgId,
        title: input.title,
        solicitationNumber: input.solicitationNumber,
        agencyName: input.agencyName,
        clientId: input.clientId,
        ownerId: input.ownerId ?? actorId(ctx),
        serviceLine: input.serviceLine,
        dueAt: input.dueAt,
        bidValue: input.bidValue ? money(input.bidValue).toFixed(2) : null,
        expectedMarginPct: input.expectedMarginPct ?? null,
        stageHistory: {
          create: { toStage: "DISCOVERED", actorId: actorId(ctx), reason: "Created manually" },
        },
        checklist: { create: defaultChecklist() },
      },
    });
    await audit(ctx, "bid.created", "Bid", bid.id, undefined, tx);
    await recordActivity(ctx, "Bid", bid.id, "SYSTEM", "Bid created", undefined, tx);
    return bid;
  });
}

export async function updateBid(ctx: Ctx, bidId: string, input: Partial<BidInput>) {
  assertCan(ctx, "bid:write");
  const bid = await getBidOrThrow(ctx, bidId);
  await assertMember(ctx, input.ownerId);
  if (input.clientId && !(await db.company.findFirst({ where: { id: input.clientId, orgId: ctx.orgId } })))
    throw new NotFoundError("Client");
  const data: Prisma.BidUncheckedUpdateInput = {
    ...(input.title !== undefined && { title: input.title }),
    ...(input.solicitationNumber !== undefined && { solicitationNumber: input.solicitationNumber }),
    ...(input.agencyName !== undefined && { agencyName: input.agencyName }),
    ...(input.clientId !== undefined && { clientId: input.clientId }),
    ...(input.ownerId !== undefined && { ownerId: input.ownerId }),
    ...(input.serviceLine !== undefined && { serviceLine: input.serviceLine }),
    ...(input.dueAt !== undefined && { dueAt: input.dueAt }),
    ...(input.bidValue !== undefined && {
      bidValue: input.bidValue ? money(input.bidValue).toFixed(2) : null,
    }),
    ...(input.expectedMarginPct !== undefined && { expectedMarginPct: input.expectedMarginPct || null }),
  };
  const changed = Object.keys(data);
  const updated = await db.bid.update({ where: { id: bid.id }, data });
  if (input.ownerId && input.ownerId !== bid.ownerId) {
    await notify({
      orgId: ctx.orgId,
      userIds: [input.ownerId],
      type: "TASK_ASSIGNED",
      title: `You are now the owner of bid "${bid.title}"`,
      link: `/app/bids/${bid.id}`,
    });
  }
  if (input.dueAt && bid.dueAt?.getTime() !== input.dueAt.getTime()) {
    await recordActivity(
      ctx,
      "Bid",
      bid.id,
      "DEADLINE",
      `Due date changed to ${input.dueAt.toISOString().slice(0, 10)}`,
    );
  }
  await audit(ctx, "bid.updated", "Bid", bid.id, { fields: changed });
  return updated;
}

/** Validated, race-safe stage transition (optimistic compare-and-set on the current stage). */
export async function transitionBid(
  ctx: Ctx,
  bidId: string,
  to: BidStage,
  opts: { reason?: string; awardAmount?: string } = {},
) {
  assertCan(ctx, "bid:write");
  const bid = await getBidOrThrow(ctx, bidId);
  const [approvedEstimate, openRequired] = await Promise.all([
    db.estimateVersion.findFirst({
      where: { status: "APPROVED", estimate: { bidId: bid.id, orgId: ctx.orgId } },
      orderBy: { approvedAt: "desc" },
    }),
    db.bidChecklistItem.count({ where: { bidId: bid.id, required: true, completedAt: null } }),
  ]);
  const check = validateTransition(bid.stage, to, {
    reason: opts.reason,
    awardAmount: opts.awardAmount,
    hasApprovedEstimate: Boolean(approvedEstimate),
    requiredChecklistOpen: openRequired,
  });
  if (!check.ok) throw new AppError(check.error, "INVALID_TRANSITION", 422);
  const now = new Date();
  const data: Prisma.BidUncheckedUpdateManyInput = { stage: to, stageChangedAt: now };
  if (to === "SUBMITTED") {
    data.submittedAt = now;
    if (!bid.bidValue && approvedEstimate) data.bidValue = approvedEstimate.totalPrice;
    if (!bid.expectedMarginPct && approvedEstimate) data.expectedMarginPct = approvedEstimate.grossMarginPct;
  }
  if (to === "AWARDED")
    Object.assign(data, {
      awardAmount: money(opts.awardAmount!).toFixed(2),
      awardedAt: now,
      closedAt: now,
      winLossReason: opts.reason ?? null,
      decision: "BID",
    });
  if (to === "LOST") Object.assign(data, { winLossReason: opts.reason, closedAt: now });
  if (to === "NO_BID")
    Object.assign(data, { decision: "NO_BID", decisionReason: opts.reason, closedAt: now });
  if (to === "CANCELLED") Object.assign(data, { closedAt: now, winLossReason: opts.reason });
  if (bid.stage === "NO_BID" && to === "UNDER_REVIEW")
    Object.assign(data, { decision: "PENDING", closedAt: null });
  const eventId = await db.$transaction(async (tx) => {
    const r = await tx.bid.updateMany({ where: { id: bid.id, orgId: ctx.orgId, stage: bid.stage }, data });
    if (r.count !== 1) throw new ConflictError("This bid was changed by someone else. Reload and try again.");
    await tx.bidStageHistory.create({
      data: { bidId: bid.id, fromStage: bid.stage, toStage: to, actorId: actorId(ctx), reason: opts.reason },
    });
    await recordActivity(
      ctx,
      "Bid",
      bid.id,
      "STAGE_CHANGE",
      `Moved from ${STAGE_LABELS[bid.stage]} to ${STAGE_LABELS[to]}${opts.reason ? ` — ${opts.reason}` : ""}`,
      undefined,
      tx,
    );
    await audit(
      ctx,
      "bid.stage_changed",
      "Bid",
      bid.id,
      { from: bid.stage, to, reason: opts.reason ?? null },
      tx,
    );
    if (to === "AWARDED" || to === "LOST") {
      const ev = await recordEvent(
        {
          orgId: ctx.orgId,
          trigger: to === "AWARDED" ? "BID_AWARDED" : "BID_LOST",
          entityType: "Bid",
          entityId: bid.id,
          dedupeKey: `bid-${to.toLowerCase()}:${bid.id}`,
          payload: {
            title: bid.title,
            agency: bid.agencyName,
            bidId: bid.id,
            ownerId: bid.ownerId,
            amount:
              to === "AWARDED" ? money(opts.awardAmount!).toFixed(2) : (bid.bidValue?.toString() ?? null),
            reason: opts.reason ?? null,
            link: `/app/bids/${bid.id}`,
            summary: `${bid.agencyName ?? ""} ${bid.solicitationNumber ?? ""}`.trim(),
          },
        },
        tx,
      );
      return ev.created ? ev.id : null;
    }
    return null;
  });
  if (eventId) await dispatchEvent(eventId);
  return db.bid.findUniqueOrThrow({ where: { id: bid.id } });
}

export async function recordBidDecision(ctx: Ctx, bidId: string, decision: BidDecision, reason: string) {
  assertCan(ctx, "bid:write");
  const bid = await getBidOrThrow(ctx, bidId);
  if (!reason || reason.trim().length < 3)
    throw new AppError("Please give a reason for the decision", "VALIDATION", 422);
  if (decision === "NO_BID") return transitionBid(ctx, bid.id, "NO_BID", { reason });
  await db.bid.update({ where: { id: bid.id }, data: { decision, decisionReason: reason } });
  await recordActivity(
    ctx,
    "Bid",
    bid.id,
    "DECISION",
    `Decision: ${decision === "BID" ? "Bid" : "Pending"} — ${reason}`,
  );
  await audit(ctx, "bid.decision", "Bid", bid.id, { decision, reason });
  if (decision === "BID" && (bid.stage === "DISCOVERED" || bid.stage === "UNDER_REVIEW")) {
    if (bid.stage === "DISCOVERED")
      await transitionBid(ctx, bid.id, "UNDER_REVIEW", { reason: "Go decision" });
    return transitionBid(ctx, bid.id, "QUALIFIED", { reason: `Go decision: ${reason}` });
  }
  return db.bid.findUniqueOrThrow({ where: { id: bid.id } });
}

export async function addBidNote(ctx: Ctx, bidId: string, body: string) {
  assertCan(ctx, "bid:write");
  const bid = await getBidOrThrow(ctx, bidId);
  const note = await db.bidNote.create({ data: { bidId: bid.id, authorId: actorId(ctx), body } });
  await recordActivity(ctx, "Bid", bid.id, "NOTE", body.slice(0, 280));
  return note;
}

export async function toggleChecklistItem(ctx: Ctx, itemId: string, done: boolean) {
  assertCan(ctx, "bid:write");
  const item = await db.bidChecklistItem.findFirst({ where: { id: itemId, bid: { orgId: ctx.orgId } } });
  if (!item) throw new NotFoundError("Checklist item");
  await db.bidChecklistItem.update({
    where: { id: item.id },
    data: done
      ? { completedAt: new Date(), completedById: actorId(ctx) }
      : { completedAt: null, completedById: null },
  });
  await recordActivity(
    ctx,
    "Bid",
    item.bidId,
    "CHECKLIST",
    `${done ? "Completed" : "Reopened"}: ${item.label}`,
  );
}

export async function addChecklistItem(ctx: Ctx, bidId: string, label: string, required: boolean) {
  assertCan(ctx, "bid:write");
  const bid = await getBidOrThrow(ctx, bidId);
  const max = await db.bidChecklistItem.aggregate({ where: { bidId: bid.id }, _max: { sortOrder: true } });
  return db.bidChecklistItem.create({
    data: { bidId: bid.id, label, required, sortOrder: (max._max.sortOrder ?? 0) + 1 },
  });
}

export async function addCompetitor(
  ctx: Ctx,
  bidId: string,
  input: { name: string; bidAmount?: string; isWinner: boolean; notes?: string },
) {
  assertCan(ctx, "bid:write");
  const bid = await getBidOrThrow(ctx, bidId);
  const c = await db.bidCompetitor.create({
    data: {
      bidId: bid.id,
      name: input.name,
      bidAmount: input.bidAmount ? money(input.bidAmount).toFixed(2) : null,
      isWinner: input.isWinner,
      notes: input.notes,
    },
  });
  await recordActivity(
    ctx,
    "Bid",
    bid.id,
    "COMPETITOR",
    `Competitor recorded: ${input.name}${input.bidAmount ? ` at $${input.bidAmount}` : ""}`,
  );
  return c;
}

export async function removeCompetitor(ctx: Ctx, competitorId: string) {
  assertCan(ctx, "bid:write");
  const r = await db.bidCompetitor.deleteMany({ where: { id: competitorId, bid: { orgId: ctx.orgId } } });
  if (!r.count) throw new NotFoundError("Competitor");
}

// ── Tasks (shared by bids and projects) ──────────────────────────────────────
export async function createTask(
  ctx: Ctx,
  input: {
    title: string;
    description?: string;
    assigneeId?: string;
    dueAt?: Date;
    bidId?: string;
    projectId?: string;
  },
) {
  assertCan(ctx, "task:write");
  await assertMember(ctx, input.assigneeId);
  if (input.bidId) await getBidOrThrow(ctx, input.bidId);
  if (input.projectId && !(await db.project.findFirst({ where: { id: input.projectId, orgId: ctx.orgId } })))
    throw new NotFoundError("Project");
  const task = await db.task.create({ data: { orgId: ctx.orgId, ...input, createdById: actorId(ctx) } });
  if (input.assigneeId && input.assigneeId !== ctx.userId) {
    await notify({
      orgId: ctx.orgId,
      userIds: [input.assigneeId],
      type: "TASK_ASSIGNED",
      title: `New task: ${input.title}`,
      link: input.bidId
        ? `/app/bids/${input.bidId}`
        : input.projectId
          ? `/app/projects/${input.projectId}`
          : "/app/calendar",
    });
  }
  if (input.bidId) await recordActivity(ctx, "Bid", input.bidId, "TASK", `Task added: ${input.title}`);
  if (input.projectId)
    await recordActivity(ctx, "Project", input.projectId, "TASK", `Task added: ${input.title}`);
  return task;
}

export async function setTaskStatus(ctx: Ctx, taskId: string, status: "OPEN" | "IN_PROGRESS" | "DONE") {
  assertCan(ctx, "task:write");
  const t = await db.task.findFirst({ where: { id: taskId, orgId: ctx.orgId } });
  if (!t) throw new NotFoundError("Task");
  return db.task.update({
    where: { id: t.id },
    data: { status, completedAt: status === "DONE" ? new Date() : null },
  });
}

export async function getBidDetail(ctx: Ctx, bidId: string) {
  const bid = await db.bid.findFirst({
    where: { id: bidId, orgId: ctx.orgId },
    include: {
      opportunity: true,
      client: true,
      stageHistory: { orderBy: { createdAt: "desc" } },
      notes: { orderBy: { createdAt: "desc" } },
      checklist: { orderBy: { sortOrder: "asc" } },
      competitors: { orderBy: { bidAmount: "asc" } },
      tasks: { orderBy: [{ status: "asc" }, { dueAt: "asc" }] },
      estimates: { include: { versions: { orderBy: { versionNumber: "desc" }, take: 1 } } },
      documents: {
        include: { versions: { orderBy: { version: "desc" }, take: 1 } },
        orderBy: { updatedAt: "desc" },
      },
      quoteRequests: { include: { _count: { select: { quotes: true } } } },
      project: { select: { id: true, number: true, name: true } },
      complianceLists: { include: { items: true } },
    },
  });
  if (!bid) throw new NotFoundError("Bid");
  const activities = await db.activity.findMany({
    where: { orgId: ctx.orgId, entityType: "Bid", entityId: bid.id },
    orderBy: { createdAt: "desc" },
    take: 100,
  });
  return { bid, activities };
}
