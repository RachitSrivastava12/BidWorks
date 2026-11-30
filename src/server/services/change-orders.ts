import type { ChangeOrder, Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { AppError, ConflictError, NotFoundError } from "@/lib/errors";
import { dec, money } from "@/lib/money";
import { actorId, assertCan, type Ctx } from "../context";
import { audit, recordActivity } from "../audit";
import { dispatchEvent, recordEvent } from "../automation/events";
import { getProjectOrThrow } from "./projects";

function snapshot(co: ChangeOrder): Prisma.InputJsonValue {
  return {
    title: co.title,
    scopeDescription: co.scopeDescription,
    reason: co.reason,
    costImpact: co.costImpact.toString(),
    budgetImpact: co.budgetImpact.toString(),
    scheduleImpactDays: co.scheduleImpactDays,
    status: co.status,
  };
}

export interface ChangeOrderInput {
  title: string;
  scopeDescription: string;
  reason?: string;
  costImpact: string;
  budgetImpact?: string;
  scheduleImpactDays: number;
}

/**
 * Create a change order request. `idempotencyKey` (generated when the form is rendered) makes
 * double-submits return the original record instead of creating a duplicate.
 */
export async function createChangeOrder(
  ctx: Ctx,
  projectId: string,
  input: ChangeOrderInput & { idempotencyKey?: string },
) {
  assertCan(ctx, "changeorder:write");
  const project = await getProjectOrThrow(ctx, projectId);
  if (project.status === "COMPLETED")
    throw new AppError("Completed projects cannot receive change orders", "INVALID_STATE", 422);
  if (input.idempotencyKey) {
    const dup = await db.changeOrder.findUnique({
      where: { orgId_idempotencyKey: { orgId: ctx.orgId, idempotencyKey: input.idempotencyKey } },
    });
    if (dup) return { changeOrder: dup, created: false };
  }
  try {
    const co = await db.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT id FROM "Project" WHERE id = ${project.id} FOR UPDATE`;
      const max = await tx.changeOrder.aggregate({
        where: { projectId: project.id },
        _max: { number: true },
      });
      const created = await tx.changeOrder.create({
        data: {
          orgId: ctx.orgId,
          projectId: project.id,
          number: (max._max.number ?? 0) + 1,
          title: input.title,
          scopeDescription: input.scopeDescription,
          reason: input.reason,
          costImpact: money(input.costImpact).toFixed(2),
          budgetImpact: money(input.budgetImpact ?? input.costImpact).toFixed(2),
          scheduleImpactDays: input.scheduleImpactDays,
          idempotencyKey: input.idempotencyKey,
          requestedById: actorId(ctx),
        },
      });
      await tx.changeOrderRevision.create({
        data: {
          changeOrderId: created.id,
          revision: 1,
          action: "CREATED",
          snapshot: snapshot(created),
          actorId: actorId(ctx),
        },
      });
      await recordActivity(
        ctx,
        "Project",
        project.id,
        "CHANGE_ORDER",
        `CO #${created.number} requested: ${created.title} (${money(input.costImpact).toFixed(2)})`,
        undefined,
        tx,
      );
      await audit(
        ctx,
        "change_order.created",
        "ChangeOrder",
        created.id,
        { costImpact: created.costImpact.toString() },
        tx,
      );
      return created;
    });
    return { changeOrder: co, created: true };
  } catch (err) {
    if ((err as { code?: string }).code === "P2002" && input.idempotencyKey) {
      const dup = await db.changeOrder.findUnique({
        where: { orgId_idempotencyKey: { orgId: ctx.orgId, idempotencyKey: input.idempotencyKey } },
      });
      if (dup) return { changeOrder: dup, created: false };
    }
    throw err;
  }
}

async function getCO(ctx: Ctx, id: string) {
  const co = await db.changeOrder.findFirst({ where: { id, orgId: ctx.orgId } });
  if (!co) throw new NotFoundError("Change order");
  return co;
}

/** Edit a draft/submitted CO; each edit is preserved as a revision. */
export async function reviseChangeOrder(ctx: Ctx, id: string, input: ChangeOrderInput) {
  assertCan(ctx, "changeorder:write");
  const co = await getCO(ctx, id);
  return db.$transaction(async (tx) => {
    const r = await tx.changeOrder.updateMany({
      where: { id: co.id, status: { in: ["DRAFT", "SUBMITTED"] }, revision: co.revision },
      data: {
        title: input.title,
        scopeDescription: input.scopeDescription,
        reason: input.reason,
        costImpact: money(input.costImpact).toFixed(2),
        budgetImpact: money(input.budgetImpact ?? input.costImpact).toFixed(2),
        scheduleImpactDays: input.scheduleImpactDays,
        revision: { increment: 1 },
      },
    });
    if (!r.count)
      throw new ConflictError(
        "Only draft or submitted change orders can be revised (or it was changed concurrently)",
      );
    const updated = await tx.changeOrder.findUniqueOrThrow({ where: { id: co.id } });
    await tx.changeOrderRevision.create({
      data: {
        changeOrderId: co.id,
        revision: updated.revision,
        action: "REVISED",
        snapshot: snapshot(updated),
        actorId: actorId(ctx),
      },
    });
    await audit(ctx, "change_order.revised", "ChangeOrder", co.id, { revision: updated.revision }, tx);
    return updated;
  });
}

async function move(
  ctx: Ctx,
  id: string,
  from: ChangeOrder["status"][],
  to: ChangeOrder["status"],
  action: string,
) {
  const co = await getCO(ctx, id);
  return db.$transaction(async (tx) => {
    const r = await tx.changeOrder.updateMany({
      where: { id: co.id, status: { in: from } },
      data: { status: to },
    });
    if (!r.count)
      throw new ConflictError(
        `Change order is ${co.status.toLowerCase().replace("_", " ")}; cannot ${action.toLowerCase()}`,
      );
    const updated = await tx.changeOrder.findUniqueOrThrow({ where: { id: co.id } });
    await tx.changeOrderRevision.create({
      data: {
        changeOrderId: co.id,
        revision: updated.revision,
        action,
        snapshot: snapshot(updated),
        actorId: actorId(ctx),
      },
    });
    await recordActivity(
      ctx,
      "Project",
      co.projectId,
      "CHANGE_ORDER",
      `CO #${co.number} ${action.toLowerCase()}`,
      undefined,
      tx,
    );
    await audit(ctx, `change_order.${action.toLowerCase()}`, "ChangeOrder", co.id, undefined, tx);
    return updated;
  });
}

export async function submitChangeOrder(ctx: Ctx, id: string) {
  assertCan(ctx, "changeorder:write");
  return move(ctx, id, ["DRAFT"], "SUBMITTED", "SUBMITTED");
}

export async function startChangeOrderReview(ctx: Ctx, id: string) {
  assertCan(ctx, "changeorder:approve");
  return move(ctx, id, ["SUBMITTED"], "UNDER_REVIEW", "REVIEW_STARTED");
}

export async function rejectChangeOrder(ctx: Ctx, id: string, notes: string) {
  assertCan(ctx, "changeorder:approve");
  if (!notes?.trim()) throw new AppError("Rejection notes are required", "VALIDATION", 422);
  const co = await getCO(ctx, id);
  const r = await db.changeOrder.updateMany({
    where: { id: co.id, status: { in: ["SUBMITTED", "UNDER_REVIEW"] } },
    data: { status: "REJECTED", decidedById: actorId(ctx), decidedAt: new Date(), decisionNotes: notes },
  });
  if (!r.count) throw new ConflictError("Change order is not awaiting a decision");
  const updated = await db.changeOrder.findUniqueOrThrow({ where: { id: co.id } });
  await db.changeOrderRevision.create({
    data: {
      changeOrderId: co.id,
      revision: updated.revision,
      action: "REJECTED",
      snapshot: snapshot(updated),
      actorId: actorId(ctx),
    },
  });
  await recordActivity(ctx, "Project", co.projectId, "CHANGE_ORDER", `CO #${co.number} rejected: ${notes}`);
  await audit(ctx, "change_order.rejected", "ChangeOrder", co.id, { notes });
  return updated;
}

/**
 * Approve a change order and apply it to the project's financials EXACTLY ONCE.
 *  1. Lock the project row (serializes concurrent approvals on the same project).
 *  2. Compare-and-set the CO: status ∈ {SUBMITTED, UNDER_REVIEW} AND appliedAt IS NULL → APPROVED.
 *     A second/concurrent approval updates 0 rows and fails with a conflict.
 *  3. Increment contract value + CO total + schedule atomically; add a budget line keyed by the CO
 *     (BudgetLine.changeOrderId is UNIQUE as a second guard).
 */
export async function approveChangeOrder(ctx: Ctx, id: string, notes?: string) {
  assertCan(ctx, "changeorder:approve");
  const co = await getCO(ctx, id);
  const eventId = await db.$transaction(
    async (tx) => {
      await tx.$executeRaw`SELECT id FROM "Project" WHERE id = ${co.projectId} AND "orgId" = ${ctx.orgId} FOR UPDATE`;
      const now = new Date();
      const claimed = await tx.changeOrder.updateMany({
        where: {
          id: co.id,
          orgId: ctx.orgId,
          status: { in: ["SUBMITTED", "UNDER_REVIEW"] },
          appliedAt: null,
        },
        data: {
          status: "APPROVED",
          decidedById: actorId(ctx),
          decidedAt: now,
          decisionNotes: notes,
          appliedAt: now,
        },
      });
      if (claimed.count !== 1)
        throw new ConflictError("Change order was already decided or is not awaiting approval");
      const fresh = await tx.changeOrder.findUniqueOrThrow({ where: { id: co.id } });
      const project = await tx.project.findUniqueOrThrow({ where: { id: co.projectId } });
      const baseEnd = project.revisedEndDate ?? project.plannedEndDate;
      await tx.project.update({
        where: { id: project.id },
        data: {
          approvedChangeOrderTotal: { increment: fresh.costImpact },
          revisedContractValue: { increment: fresh.costImpact },
          ...(fresh.scheduleImpactDays && baseEnd
            ? { revisedEndDate: new Date(baseEnd.getTime() + fresh.scheduleImpactDays * 86_400_000) }
            : {}),
        },
      });
      if (!dec(fresh.budgetImpact).isZero()) {
        await tx.budgetLine.create({
          data: {
            projectId: project.id,
            category: "SUBCONTRACTOR",
            description: `CO #${fresh.number}: ${fresh.title}`.slice(0, 200),
            amount: fresh.budgetImpact,
            source: "CHANGE_ORDER",
            changeOrderId: fresh.id,
          },
        });
        const agg = await tx.budgetLine.aggregate({
          where: { projectId: project.id },
          _sum: { amount: true },
        });
        await tx.project.update({ where: { id: project.id }, data: { revisedBudget: agg._sum.amount ?? 0 } });
      }
      await tx.changeOrderRevision.create({
        data: {
          changeOrderId: co.id,
          revision: fresh.revision,
          action: "APPROVED",
          snapshot: snapshot(fresh),
          actorId: actorId(ctx),
        },
      });
      await recordActivity(
        ctx,
        "Project",
        project.id,
        "CHANGE_ORDER",
        `CO #${fresh.number} approved: contract value ${dec(fresh.costImpact).isNegative() ? "" : "+"}${fresh.costImpact.toString()}`,
        undefined,
        tx,
      );
      await audit(
        ctx,
        "change_order.approved",
        "ChangeOrder",
        co.id,
        { costImpact: fresh.costImpact.toString(), projectId: project.id },
        tx,
      );
      const ev = await recordEvent(
        {
          orgId: ctx.orgId,
          trigger: "CHANGE_ORDER_APPROVED",
          entityType: "ChangeOrder",
          entityId: co.id,
          dedupeKey: `co-approved:${co.id}`,
          payload: {
            title: `CO #${fresh.number} approved on ${project.number}: ${fresh.title}`,
            projectId: project.id,
            ownerId: project.pmId,
            amount: fresh.costImpact.toString(),
            scheduleImpactDays: fresh.scheduleImpactDays,
            link: `/app/projects/${project.id}?tab=change-orders`,
            summary: `Revised contract value updated`,
          },
        },
        tx,
      );
      return ev.created ? ev.id : null;
    },
    { timeout: 20_000 },
  );
  if (eventId) await dispatchEvent(eventId);
  return db.changeOrder.findUniqueOrThrow({ where: { id: co.id } });
}

export async function voidChangeOrder(ctx: Ctx, id: string) {
  assertCan(ctx, "changeorder:write");
  return move(ctx, id, ["DRAFT", "SUBMITTED"], "VOID", "VOIDED");
}

export async function getChangeOrder(ctx: Ctx, id: string) {
  const co = await db.changeOrder.findFirst({
    where: { id, orgId: ctx.orgId },
    include: {
      project: { select: { id: true, number: true, name: true } },
      revisions: { orderBy: { createdAt: "desc" } },
      documents: { include: { versions: { orderBy: { version: "desc" } } } },
    },
  });
  if (!co) throw new NotFoundError("Change order");
  return co;
}
