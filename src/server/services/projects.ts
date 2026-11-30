import type { Prisma, ProjectStatus } from "@prisma/client";
import { db, type Tx } from "@/lib/db";
import { AppError, ConflictError, NotFoundError } from "@/lib/errors";
import { dec, money, ratioPct, sum } from "@/lib/money";
import { slugify } from "@/lib/utils";
import { actorId, assertCan, type Ctx } from "../context";
import { audit, recordActivity } from "../audit";
import { calculateEstimate } from "../estimating/engine";
import { dispatchEvent, recordEvent } from "../automation/events";
import { BUDGET_CATEGORIES, canMoveProject } from "../projects/categories";
import { ensureCloseoutChecklist } from "./closeout";

export async function getProjectOrThrow(ctx: Ctx, projectId: string, tx: Tx = db) {
  const p = await tx.project.findFirst({ where: { id: projectId, orgId: ctx.orgId } });
  if (!p) throw new NotFoundError("Project");
  return p;
}

async function nextProjectNumber(tx: Tx, orgId: string, year: number) {
  const prefix = `P-${year}-`;
  const last = await tx.project.findFirst({
    where: { orgId, number: { startsWith: prefix } },
    orderBy: { number: "desc" },
    select: { number: true },
  });
  const seq = last ? Number(last.number.slice(prefix.length)) + 1 : 1;
  return `${prefix}${String(seq).padStart(3, "0")}`;
}

/**
 * Convert an awarded bid into a project. Transactional and idempotent: calling it twice (or
 * concurrently) returns the same project; Project.bidId is UNIQUE as the final guard.
 */
export async function convertBidToProject(
  ctx: Ctx,
  bidId: string,
): Promise<{ project: { id: string; number: string }; created: boolean }> {
  assertCan(ctx, "project:convert");
  const bid = await db.bid.findFirst({ where: { id: bidId, orgId: ctx.orgId } });
  if (!bid) throw new NotFoundError("Bid");
  const existing = await db.project.findUnique({
    where: { bidId: bid.id },
    select: { id: true, number: true },
  });
  if (existing) return { project: existing, created: false };
  if (bid.stage !== "AWARDED")
    throw new AppError("Only awarded bids can be converted into projects", "INVALID_STATE", 422);
  if (!bid.awardAmount) throw new AppError("Awarded bid has no award amount", "INVALID_STATE", 422);
  try {
    const project = await db.$transaction(
      async (tx) => {
        // Serialize conversions of the same bid.
        await tx.$executeRaw`SELECT id FROM "Bid" WHERE id = ${bid.id} FOR UPDATE`;
        const again = await tx.project.findUnique({
          where: { bidId: bid.id },
          select: { id: true, number: true },
        });
        if (again) return { ...again, _existing: true };
        const approved = await tx.estimateVersion.findFirst({
          where: { status: "APPROVED", estimate: { bidId: bid.id, orgId: ctx.orgId } },
          orderBy: { approvedAt: "desc" },
          include: { lineItems: true },
        });
        const budgetLines: Prisma.BudgetLineCreateManyProjectInput[] = [];
        if (approved) {
          const totals = calculateEstimate(approved.lineItems, approved);
          // One budget line per cost code (or category when uncoded) — direct costs.
          const groups = new Map<
            string,
            {
              category: string;
              costCodeId: string | null;
              description: string;
              amount: ReturnType<typeof dec>;
            }
          >();
          approved.lineItems.forEach((l, i) => {
            const k = `${l.category}|${l.costCodeId ?? "none"}`;
            const g = groups.get(k) ?? {
              category: l.category,
              costCodeId: l.costCodeId,
              description: l.description,
              amount: dec(0),
            };
            g.amount = g.amount.plus(totals.lineExtended[i]!);
            if (groups.has(k) && g.description !== l.description)
              g.description = `${l.category.toLowerCase()} — multiple items`;
            groups.set(k, g);
          });
          for (const g of groups.values())
            budgetLines.push({
              category: g.category,
              costCodeId: g.costCodeId,
              description: g.description,
              amount: money(g.amount).toFixed(2),
              source: "ESTIMATE",
            });
          const indirect: [string, string, ReturnType<typeof dec>][] = [
            ["TAX", "Sales tax on materials", totals.taxAmount],
            ["OVERHEAD", "Overhead", totals.overheadAmount],
            ["CONTINGENCY", "Contingency", totals.contingencyAmount],
            ["BONDS_INSURANCE", "Bonds & insurance", totals.bondInsuranceAmount],
          ];
          for (const [category, description, amount] of indirect)
            if (!amount.isZero())
              budgetLines.push({ category, description, amount: amount.toFixed(2), source: "ESTIMATE" });
        }
        const budget = money(sum(budgetLines.map((b) => b.amount as string)));
        const now = new Date();
        const number = await nextProjectNumber(tx, ctx.orgId, now.getUTCFullYear());
        const ownerIsMember = bid.ownerId
          ? await tx.membership.findUnique({
              where: { orgId_userId: { orgId: ctx.orgId, userId: bid.ownerId } },
            })
          : null;
        const members = new Map<string, string>();
        if (ownerIsMember) members.set(bid.ownerId!, "Estimator / bid owner");
        if (ctx.role === "PROJECT_MANAGER" && ctx.userId !== "system")
          members.set(ctx.userId, "Project manager");
        const p = await tx.project.create({
          data: {
            orgId: ctx.orgId,
            bidId: bid.id,
            clientId: bid.clientId,
            estimateVersionId: approved?.id,
            number,
            name: bid.title,
            location: undefined,
            serviceLine: bid.serviceLine,
            status: "AWARDED",
            originalContractValue: bid.awardAmount!,
            revisedContractValue: bid.awardAmount!,
            originalBudget: budget.toFixed(2),
            revisedBudget: budget.toFixed(2),
            pmId:
              ctx.role === "PROJECT_MANAGER" && ctx.userId !== "system" ? ctx.userId : (bid.ownerId ?? null),
            startDate: now,
            budgetLines: { createMany: { data: budgetLines } },
            members: { createMany: { data: [...members].map(([userId, role]) => ({ userId, role })) } },
            statusHistory: { create: { toStatus: "AWARDED", actorId: actorId(ctx) } },
            milestones: {
              createMany: {
                data: [
                  {
                    name: "Notice to proceed",
                    dueDate: new Date(now.getTime() + 14 * 86_400_000),
                    sortOrder: 0,
                  },
                  {
                    name: "Mobilization complete",
                    dueDate: new Date(now.getTime() + 30 * 86_400_000),
                    sortOrder: 1,
                  },
                  {
                    name: "Substantial completion",
                    dueDate: new Date(now.getTime() + 120 * 86_400_000),
                    sortOrder: 2,
                  },
                  {
                    name: "Final completion & closeout",
                    dueDate: new Date(now.getTime() + 150 * 86_400_000),
                    sortOrder: 3,
                  },
                ],
              },
            },
          },
        });
        // Carry relevant bid documents over to the project (documents stay linked to the bid too).
        await tx.document.updateMany({
          where: {
            orgId: ctx.orgId,
            bidId: bid.id,
            projectId: null,
            category: { in: ["SOLICITATION", "BID_SUBMISSION", "CONTRACT", "ESTIMATE", "COMPLIANCE"] },
          },
          data: { projectId: p.id },
        });
        await recordActivity(
          ctx,
          "Project",
          p.id,
          "SYSTEM",
          `Project created from awarded bid ${bid.solicitationNumber ?? bid.title}`,
          { bidId: bid.id },
          tx,
        );
        await recordActivity(
          ctx,
          "Bid",
          bid.id,
          "SYSTEM",
          `Converted to project ${number}`,
          { projectId: p.id },
          tx,
        );
        await audit(
          ctx,
          "project.created_from_bid",
          "Project",
          p.id,
          { bidId: bid.id, contractValue: bid.awardAmount!.toString(), budget: budget.toFixed(2) },
          tx,
        );
        return { id: p.id, number: p.number, _existing: false };
      },
      { isolationLevel: "ReadCommitted", timeout: 20_000 },
    );
    return { project: { id: project.id, number: project.number }, created: !project._existing };
  } catch (err) {
    if ((err as { code?: string }).code === "P2002") {
      const p = await db.project.findUnique({ where: { bidId: bid.id }, select: { id: true, number: true } });
      if (p) return { project: p, created: false };
    }
    throw err;
  }
}

export async function changeProjectStatus(ctx: Ctx, projectId: string, to: ProjectStatus) {
  assertCan(ctx, "project:write");
  const p = await getProjectOrThrow(ctx, projectId);
  if (!canMoveProject(p.status, to))
    throw new AppError(`Cannot move a project from ${p.status} to ${to}`, "INVALID_TRANSITION", 422);
  if (to === "COMPLETED") {
    const open = await db.closeoutItem.count({
      where: { checklist: { projectId: p.id }, required: true, completedAt: null },
    });
    const hasList = await db.closeoutChecklist.findUnique({ where: { projectId: p.id } });
    if (!hasList || open > 0)
      throw new AppError(
        `Closeout is incomplete: ${hasList ? open : "no"} required item(s) open`,
        "CLOSEOUT_INCOMPLETE",
        422,
      );
  }
  await db.$transaction(async (tx) => {
    const r = await tx.project.updateMany({
      where: { id: p.id, status: p.status },
      data: {
        status: to,
        ...(to === "COMPLETED" ? { actualEndDate: new Date(), percentComplete: 100 } : {}),
      },
    });
    if (!r.count) throw new ConflictError("Project status changed concurrently; reload and retry");
    await tx.projectStatusHistory.create({
      data: { projectId: p.id, fromStatus: p.status, toStatus: to, actorId: actorId(ctx) },
    });
    await recordActivity(
      ctx,
      "Project",
      p.id,
      "STATUS",
      `Status changed from ${p.status} to ${to}`,
      undefined,
      tx,
    );
    await audit(ctx, "project.status_changed", "Project", p.id, { from: p.status, to }, tx);
    if (to === "CLOSEOUT") await ensureCloseoutChecklist(ctx, p.id, tx);
  });
  if (to === "COMPLETED")
    await db.closeoutChecklist.update({ where: { projectId: p.id }, data: { completedAt: new Date() } });
}

export async function updateProject(
  ctx: Ctx,
  projectId: string,
  input: {
    name?: string;
    description?: string;
    location?: string;
    percentComplete?: number;
    plannedEndDate?: Date;
    pmId?: string;
  },
) {
  assertCan(ctx, "project:write");
  const p = await getProjectOrThrow(ctx, projectId);
  if (
    input.pmId &&
    !(await db.membership.findUnique({ where: { orgId_userId: { orgId: ctx.orgId, userId: input.pmId } } }))
  )
    throw new AppError("Project manager must be a member of this organization", "VALIDATION", 422);
  if (input.percentComplete !== undefined && (input.percentComplete < 0 || input.percentComplete > 100))
    throw new AppError("Progress must be 0–100", "VALIDATION", 422);
  const u = await db.project.update({ where: { id: p.id }, data: input });
  if (input.percentComplete !== undefined && input.percentComplete !== p.percentComplete)
    await recordActivity(ctx, "Project", p.id, "PROGRESS", `Progress updated to ${input.percentComplete}%`);
  await audit(ctx, "project.updated", "Project", p.id, { fields: Object.keys(input) });
  return u;
}

export async function addMember(ctx: Ctx, projectId: string, userId: string, role: string) {
  assertCan(ctx, "project:write");
  await getProjectOrThrow(ctx, projectId);
  if (!(await db.membership.findUnique({ where: { orgId_userId: { orgId: ctx.orgId, userId } } })))
    throw new AppError("User is not in this organization", "VALIDATION", 422);
  return db.projectMember.upsert({
    where: { projectId_userId: { projectId, userId } },
    create: { projectId, userId, role },
    update: { role },
  });
}

export async function addMilestone(
  ctx: Ctx,
  projectId: string,
  input: { name: string; dueDate: Date; startDate?: Date },
) {
  assertCan(ctx, "project:write");
  await getProjectOrThrow(ctx, projectId);
  const max = await db.milestone.aggregate({ where: { projectId }, _max: { sortOrder: true } });
  const m = await db.milestone.create({
    data: { projectId, ...input, sortOrder: (max._max.sortOrder ?? 0) + 1 },
  });
  await recordActivity(ctx, "Project", projectId, "SCHEDULE", `Milestone added: ${input.name}`);
  return m;
}

export async function setMilestoneStatus(
  ctx: Ctx,
  milestoneId: string,
  status: "PLANNED" | "IN_PROGRESS" | "COMPLETE",
) {
  assertCan(ctx, "project:write");
  const m = await db.milestone.findFirst({ where: { id: milestoneId, project: { orgId: ctx.orgId } } });
  if (!m) throw new NotFoundError("Milestone");
  await db.milestone.update({
    where: { id: m.id },
    data: { status, completedAt: status === "COMPLETE" ? new Date() : null },
  });
  await recordActivity(
    ctx,
    "Project",
    m.projectId,
    "SCHEDULE",
    `Milestone "${m.name}" marked ${status.toLowerCase().replace("_", " ")}`,
  );
}

export async function addRisk(
  ctx: Ctx,
  projectId: string,
  input: {
    kind: "RISK" | "ISSUE";
    title: string;
    description?: string;
    severity: "LOW" | "MEDIUM" | "HIGH";
    mitigation?: string;
    ownerId?: string;
  },
) {
  assertCan(ctx, "project:write");
  await getProjectOrThrow(ctx, projectId);
  const r = await db.projectRisk.create({ data: { projectId, ...input } });
  await recordActivity(
    ctx,
    "Project",
    projectId,
    "RISK",
    `${input.kind === "RISK" ? "Risk" : "Issue"} logged: ${input.title} (${input.severity})`,
  );
  return r;
}

export async function setRiskStatus(ctx: Ctx, riskId: string, status: "OPEN" | "MITIGATING" | "CLOSED") {
  assertCan(ctx, "project:write");
  const r = await db.projectRisk.findFirst({ where: { id: riskId, project: { orgId: ctx.orgId } } });
  if (!r) throw new NotFoundError("Risk");
  return db.projectRisk.update({ where: { id: r.id }, data: { status } });
}

async function recomputeBudget(projectId: string, tx: Tx) {
  const agg = await tx.budgetLine.aggregate({ where: { projectId }, _sum: { amount: true } });
  await tx.project.update({
    where: { id: projectId },
    data: { revisedBudget: money(agg._sum.amount ?? 0).toFixed(2) },
  });
}

export async function addBudgetLine(
  ctx: Ctx,
  projectId: string,
  input: { category: string; description: string; amount: string; costCodeId?: string },
) {
  assertCan(ctx, "cost:write");
  if (!(BUDGET_CATEGORIES as readonly string[]).includes(input.category))
    throw new AppError("Invalid category", "VALIDATION", 422);
  await getProjectOrThrow(ctx, projectId);
  return db.$transaction(async (tx) => {
    const b = await tx.budgetLine.create({
      data: { projectId, ...input, amount: money(input.amount).toFixed(2), source: "MANUAL" },
    });
    await recomputeBudget(projectId, tx);
    await audit(ctx, "project.budget_line_added", "Project", projectId, { amount: input.amount }, tx);
    return b;
  });
}

/** Record an actual cost; emits BUDGET_THRESHOLD_EXCEEDED when spend crosses the org threshold. */
export async function addProjectCost(
  ctx: Ctx,
  projectId: string,
  input: {
    category: string;
    description: string;
    vendor?: string;
    amount: string;
    incurredAt: Date;
    reference?: string;
    budgetLineId?: string;
    dedupeKey?: string;
    source?: string;
  },
) {
  assertCan(ctx, "cost:write");
  if (!(BUDGET_CATEGORIES as readonly string[]).includes(input.category))
    throw new AppError("Invalid category", "VALIDATION", 422);
  const p = await getProjectOrThrow(ctx, projectId);
  if (
    input.budgetLineId &&
    !(await db.budgetLine.findFirst({ where: { id: input.budgetLineId, projectId } }))
  )
    throw new NotFoundError("Budget line");
  const cost = await db.projectCost.create({
    data: {
      projectId,
      ...input,
      amount: money(input.amount).toFixed(2),
      source: input.source ?? "MANUAL",
      createdById: actorId(ctx),
    },
  });
  await recordActivity(
    ctx,
    "Project",
    p.id,
    "COST",
    `Cost recorded: ${input.description} ($${money(input.amount).toFixed(2)})`,
  );
  await checkBudgetThreshold(p.orgId, p.id);
  return cost;
}

export async function deleteProjectCost(ctx: Ctx, costId: string) {
  assertCan(ctx, "cost:write");
  const c = await db.projectCost.findFirst({ where: { id: costId, project: { orgId: ctx.orgId } } });
  if (!c) throw new NotFoundError("Cost");
  await db.projectCost.delete({ where: { id: c.id } });
  await audit(ctx, "project.cost_deleted", "Project", c.projectId, { amount: c.amount.toString() });
}

export async function checkBudgetThreshold(orgId: string, projectId: string) {
  const [project, org, spent] = await Promise.all([
    db.project.findUniqueOrThrow({ where: { id: projectId } }),
    db.organization.findUniqueOrThrow({ where: { id: orgId } }),
    db.projectCost.aggregate({ where: { projectId }, _sum: { amount: true } }),
  ]);
  const pct = ratioPct(spent._sum.amount ?? 0, project.revisedBudget);
  if (pct === null || pct.lessThan(org.budgetAlertThresholdPct)) return null;
  const ev = await recordEvent({
    orgId,
    trigger: "BUDGET_THRESHOLD_EXCEEDED",
    entityType: "Project",
    entityId: project.id,
    // One alert per threshold per budget revision.
    dedupeKey: `budget:${project.id}:${org.budgetAlertThresholdPct.toString()}:${project.revisedBudget.toString()}`,
    payload: {
      title: `${project.number} ${project.name} has spent ${pct.toFixed(1)}% of budget`,
      projectId: project.id,
      ownerId: project.pmId,
      amount: money(spent._sum.amount ?? 0).toFixed(2),
      budget: project.revisedBudget.toString(),
      percentSpent: pct.toNumber(),
      link: `/app/projects/${project.id}?tab=financials`,
      summary: `Threshold ${org.budgetAlertThresholdPct.toString()}%`,
    },
  });
  if (ev.created) await dispatchEvent(ev.id);
  return ev;
}

/** Budget vs actual financials. All values derive from stored records. */
export async function projectFinancials(projectId: string) {
  const [project, lines, costs, pendingCOs] = await Promise.all([
    db.project.findUniqueOrThrow({ where: { id: projectId } }),
    db.budgetLine.findMany({ where: { projectId }, include: { costs: true } }),
    db.projectCost.findMany({ where: { projectId } }),
    db.changeOrder.aggregate({
      where: { projectId, status: { in: ["SUBMITTED", "UNDER_REVIEW"] } },
      _sum: { costImpact: true },
      _count: true,
    }),
  ]);
  const budget = money(sum(lines.map((l) => l.amount)));
  const actual = money(sum(costs.map((c) => c.amount)));
  const byCategory = BUDGET_CATEGORIES.map((category) => {
    const b = money(sum(lines.filter((l) => l.category === category).map((l) => l.amount)));
    const a = money(sum(costs.filter((c) => c.category === category).map((c) => c.amount)));
    return { category, budget: b, actual: a, variance: b.minus(a) };
  }).filter((r) => !r.budget.isZero() || !r.actual.isZero());
  const projectedMargin = dec(project.revisedContractValue).minus(budget);
  return {
    originalContractValue: dec(project.originalContractValue),
    approvedChangeOrders: dec(project.approvedChangeOrderTotal),
    revisedContractValue: dec(project.revisedContractValue),
    pendingChangeOrderValue: dec(pendingCOs._sum.costImpact ?? 0),
    pendingChangeOrderCount: pendingCOs._count,
    budget,
    actual,
    variance: budget.minus(actual),
    percentSpent: ratioPct(actual, budget),
    projectedMargin,
    projectedMarginPct: ratioPct(projectedMargin, project.revisedContractValue),
    byCategory,
  };
}

export async function getProjectDetail(ctx: Ctx, projectId: string) {
  const project = await db.project.findFirst({
    where: { id: projectId, orgId: ctx.orgId },
    include: {
      client: true,
      bid: { select: { id: true, title: true, solicitationNumber: true } },
      estimateVersion: { select: { id: true, versionNumber: true, estimateId: true, totalPrice: true } },
      members: true,
      milestones: { orderBy: [{ dueDate: "asc" }] },
      risks: { orderBy: { createdAt: "desc" } },
      tasks: { orderBy: [{ status: "asc" }, { dueAt: "asc" }] },
      budgetLines: { orderBy: { category: "asc" } },
      costs: { orderBy: { incurredAt: "desc" }, take: 200 },
      submittals: { orderBy: { number: "asc" } },
      changeOrders: { orderBy: { number: "asc" } },
      closeout: { include: { items: { orderBy: { sortOrder: "asc" } } } },
      documents: { include: { versions: { orderBy: { version: "desc" } } }, orderBy: { updatedAt: "desc" } },
    },
  });
  if (!project) throw new NotFoundError("Project");
  const [activities, financials] = await Promise.all([
    db.activity.findMany({
      where: { orgId: ctx.orgId, entityType: "Project", entityId: project.id },
      orderBy: { createdAt: "desc" },
      take: 100,
    }),
    projectFinancials(project.id),
  ]);
  return { project, activities, financials };
}

/** Approve publishable portfolio fields. Only these explicit fields are shown on the public site. */
export async function publishProject(
  ctx: Ctx,
  projectId: string,
  input: {
    publish: boolean;
    publicTitle?: string;
    publicSummary?: string;
    publicClientLabel?: string;
    publicLocation?: string;
    publicYear?: number;
  },
) {
  assertCan(ctx, "project:publish");
  const p = await getProjectOrThrow(ctx, projectId);
  if (input.publish && (!input.publicTitle || !input.publicSummary))
    throw new AppError("A public title and summary are required to publish", "VALIDATION", 422);
  const updated = await db.project.update({
    where: { id: p.id },
    data: input.publish
      ? {
          isPublished: true,
          publicTitle: input.publicTitle,
          publicSummary: input.publicSummary,
          publicClientLabel: input.publicClientLabel,
          publicLocation: input.publicLocation,
          publicYear: input.publicYear,
          publicSlug: p.publicSlug ?? `${slugify(input.publicTitle!)}-${p.number.toLowerCase()}`,
          publishedAt: new Date(),
          publishedById: actorId(ctx),
        }
      : { isPublished: false },
  });
  await audit(ctx, input.publish ? "project.published" : "project.unpublished", "Project", p.id);
  return updated;
}
