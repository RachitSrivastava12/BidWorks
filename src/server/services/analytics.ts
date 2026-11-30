import { db } from "@/lib/db";
import { assertCan, type Ctx } from "../context";
import { computeAnalytics, type Range } from "../analytics/metrics";
import { toCsv } from "@/lib/csv";

export function parseRange(from?: string, to?: string, now = new Date()): Range {
  const t = to && /^\d{4}-\d{2}-\d{2}$/.test(to) ? new Date(`${to}T23:59:59Z`) : now;
  const f =
    from && /^\d{4}-\d{2}-\d{2}$/.test(from)
      ? new Date(`${from}T00:00:00Z`)
      : new Date(Date.UTC(t.getUTCFullYear() - 1, t.getUTCMonth() + 1, 1));
  return f <= t ? { from: f, to: t } : { from: t, to: f };
}

export async function loadAnalytics(ctx: Ctx, range: Range, now = new Date()) {
  const orgId = ctx.orgId;
  const [bids, projects, costs, activeOpportunityCount, changeOrders, submittals] = await Promise.all([
    db.bid.findMany({
      where: { orgId },
      select: {
        id: true,
        stage: true,
        agencyName: true,
        serviceLine: true,
        bidValue: true,
        expectedMarginPct: true,
        awardAmount: true,
        dueAt: true,
        createdAt: true,
        submittedAt: true,
        awardedAt: true,
        closedAt: true,
        stageHistory: { select: { toStage: true } },
      },
    }),
    db.project.findMany({
      where: { orgId },
      select: {
        id: true,
        number: true,
        name: true,
        status: true,
        revisedContractValue: true,
        revisedBudget: true,
      },
    }),
    db.projectCost.groupBy({ by: ["projectId"], where: { project: { orgId } }, _sum: { amount: true } }),
    db.opportunity.count({
      where: { orgId, active: true, OR: [{ responseDeadline: { gte: now } }, { responseDeadline: null }] },
    }),
    db.changeOrder.findMany({ where: { orgId }, select: { status: true, costImpact: true } }),
    db.submittal.findMany({ where: { orgId }, select: { status: true, dueDate: true } }),
  ]);
  const costMap = new Map(costs.map((c) => [c.projectId, c._sum.amount ?? 0]));
  return computeAnalytics(
    {
      bids: bids.map((b) => ({ ...b, reachedStages: b.stageHistory.map((h) => h.toStage) })),
      projects: projects.map((p) => ({ ...p, actualCost: costMap.get(p.id) ?? 0 })),
      activeOpportunityCount,
      changeOrders,
      submittals,
    },
    range,
    now,
  );
}

export async function analyticsCsv(ctx: Ctx, range: Range) {
  assertCan(ctx, "analytics:export");
  const a = await loadAnalytics(ctx, range);
  const rows: Record<string, unknown>[] = [];
  for (const [k, v] of Object.entries(a.kpis))
    rows.push({ section: "kpi", key: k, value: v === null ? "" : String(v) });
  for (const m of a.monthly)
    for (const [k, v] of Object.entries(m))
      if (k !== "month") rows.push({ section: "monthly", key: `${m.month}:${k}`, value: v ?? "" });
  for (const x of a.byAgency) rows.push({ section: "value_by_agency", key: x.key, value: x.value });
  for (const x of a.byServiceLine)
    rows.push({ section: "value_by_service_line", key: x.key, value: x.value });
  for (const x of a.projectPerformance)
    rows.push({
      section: "project_financials",
      key: x.name,
      value: `contract=${x.contract};budget=${x.budget};actual=${x.actual}`,
    });
  for (const x of a.deadlineDistribution)
    rows.push({ section: "deadline_distribution", key: x.bucket, value: x.count });
  for (const x of a.funnel) rows.push({ section: "funnel", key: x.stage, value: x.count });
  return toCsv(rows, ["section", "key", "value"]);
}
