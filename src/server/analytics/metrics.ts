import type {
  BidStage,
  ChangeOrderStatus,
  ProjectStatus,
  ServiceLine,
  SubmittalStatus,
} from "@prisma/client";
import { dec, money, ratioPct, sum, type Dec, type Numeric } from "@/lib/money";
import { OPEN_STAGES } from "../bids/state-machine";
import { isSubmittalOverdue } from "../submittals/workflow";

/** Metric definitions shown in the UI next to each figure. */
export const METRIC_DEFINITIONS: Record<string, string> = {
  activeOpportunities:
    "Opportunities marked active whose response deadline is today or later (or not stated). Not date-filtered.",
  bidsInPreparation:
    "Bids currently in Discovered, Under review, Qualified, Estimating or Ready to submit. Not date-filtered.",
  upcomingDeadlines: "Bids in preparation with a due date in the next 14 days.",
  submittedBids: "Bids with a submission date inside the selected period (regardless of current stage).",
  awardedBids: "Bids awarded inside the selected period.",
  lostBids: "Bids marked lost inside the selected period.",
  winRate:
    "Awarded ÷ (Awarded + Lost) for bids decided in the period. No-bid and cancelled bids are excluded. Shown as — when no bids were decided.",
  pipelineValue:
    "Sum of bid value for bids in preparation or submitted-and-pending. Bids without a value count as $0.",
  awardedValue: "Sum of award amounts for bids awarded in the period.",
  averageMargin:
    "Simple average of expected gross margin % across bids submitted in the period that have a margin recorded (not value-weighted).",
  activeProjects: "Projects in any status other than Completed.",
  budgetVariance: "Σ revised budget − Σ actual cost across active projects. Positive = under budget.",
  pendingChangeOrders:
    "Change orders Submitted or Under review (not yet approved or rejected), with their total contract value impact.",
  overdueSubmittals: "Submittals past their due date that are not Approved or Approved as noted.",
};

export interface BidRow {
  id: string;
  stage: BidStage;
  agencyName: string | null;
  serviceLine: ServiceLine;
  bidValue: Numeric;
  expectedMarginPct: Numeric;
  awardAmount: Numeric;
  dueAt: Date | null;
  createdAt: Date;
  submittedAt: Date | null;
  awardedAt: Date | null;
  closedAt: Date | null;
  reachedStages: BidStage[];
}

export interface ProjectRow {
  id: string;
  number: string;
  name: string;
  status: ProjectStatus;
  revisedContractValue: Numeric;
  revisedBudget: Numeric;
  actualCost: Numeric;
}

export interface AnalyticsInput {
  bids: BidRow[];
  projects: ProjectRow[];
  activeOpportunityCount: number;
  changeOrders: { status: ChangeOrderStatus; costImpact: Numeric }[];
  submittals: { status: SubmittalStatus; dueDate: Date | null }[];
}

export const FUNNEL_STEPS: { label: string; stages: BidStage[] }[] = [
  { label: "Discovered", stages: ["DISCOVERED", "UNDER_REVIEW"] },
  { label: "Qualified", stages: ["QUALIFIED"] },
  { label: "Estimating", stages: ["ESTIMATING", "READY_TO_SUBMIT"] },
  { label: "Submitted", stages: ["SUBMITTED", "LOST"] },
  { label: "Awarded", stages: ["AWARDED"] },
];

/** Index of the furthest funnel step a bid reached (0 = discovered). No-bid/cancelled count where they stopped. */
export function furthestFunnelStep(stages: BidStage[]): number {
  let max = 0;
  for (const s of stages) {
    const i = FUNNEL_STEPS.findIndex((f) => f.stages.includes(s));
    if (i > max) max = i;
  }
  return max;
}

export interface Range {
  from: Date;
  to: Date;
}

const inRange = (d: Date | null | undefined, r: Range) => !!d && d >= r.from && d <= r.to;

export function winRate(awarded: number, lost: number): number | null {
  const denom = awarded + lost;
  return denom === 0 ? null : Math.round((awarded / denom) * 1000) / 10;
}

export function monthKeys(r: Range): string[] {
  const keys: string[] = [];
  const d = new Date(Date.UTC(r.from.getUTCFullYear(), r.from.getUTCMonth(), 1));
  while (d <= r.to && keys.length < 60) {
    keys.push(`${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`);
    d.setUTCMonth(d.getUTCMonth() + 1);
  }
  return keys;
}
const monthOf = (d: Date) => `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;

export function computeAnalytics(input: AnalyticsInput, range: Range, now = new Date()) {
  const { bids, projects } = input;
  const open = bids.filter((b) => OPEN_STAGES.includes(b.stage));
  const submittedInRange = bids.filter((b) => inRange(b.submittedAt, range));
  const awardedInRange = bids.filter((b) => b.stage === "AWARDED" && inRange(b.awardedAt, range));
  const lostInRange = bids.filter((b) => b.stage === "LOST" && inRange(b.closedAt, range));
  const pipeline = bids.filter((b) => OPEN_STAGES.includes(b.stage) || b.stage === "SUBMITTED");
  const margins = submittedInRange
    .filter((b) => b.expectedMarginPct !== null && b.expectedMarginPct !== undefined)
    .map((b) => dec(b.expectedMarginPct));
  const activeProjects = projects.filter((p) => p.status !== "COMPLETED");
  const budget = sum(activeProjects.map((p) => p.revisedBudget));
  const actual = sum(activeProjects.map((p) => p.actualCost));
  const pendingCOs = input.changeOrders.filter(
    (c) => c.status === "SUBMITTED" || c.status === "UNDER_REVIEW",
  );
  const in14 = new Date(now.getTime() + 14 * 86_400_000);

  const kpis = {
    activeOpportunities: input.activeOpportunityCount,
    bidsInPreparation: open.length,
    upcomingDeadlines: open.filter((b) => b.dueAt && b.dueAt >= now && b.dueAt <= in14).length,
    submittedBids: submittedInRange.length,
    awardedBids: awardedInRange.length,
    lostBids: lostInRange.length,
    winRate: winRate(awardedInRange.length, lostInRange.length),
    pipelineValue: money(sum(pipeline.map((b) => b.bidValue))),
    awardedValue: money(sum(awardedInRange.map((b) => b.awardAmount))),
    averageMargin: margins.length ? sum(margins).dividedBy(margins.length).toDecimalPlaces(2) : null,
    activeProjects: activeProjects.length,
    budgetVariance: money(budget.minus(actual)),
    budgetVariancePct: ratioPct(budget.minus(actual), budget),
    pendingChangeOrders: pendingCOs.length,
    pendingChangeOrderValue: money(sum(pendingCOs.map((c) => c.costImpact))),
    overdueSubmittals: input.submittals.filter((s) => isSubmittalOverdue(s, now)).length,
  };

  const months = monthKeys(range);
  const monthly = months.map((m) => {
    const created = bids.filter((b) => inRange(b.createdAt, range) && monthOf(b.createdAt) === m).length;
    const submitted = submittedInRange.filter((b) => monthOf(b.submittedAt!) === m).length;
    const awarded = awardedInRange.filter((b) => monthOf(b.awardedAt!) === m).length;
    const lost = lostInRange.filter((b) => monthOf(b.closedAt!) === m).length;
    return { month: m, created, submitted, awarded, lost, winRate: winRate(awarded, lost) };
  });

  const decided = bids.filter(
    (b) => inRange(b.submittedAt, range) || inRange(b.awardedAt, range) || inRange(b.createdAt, range),
  );
  const groupValue = <K extends string>(keyOf: (b: BidRow) => K) => {
    const map = new Map<K, Dec>();
    for (const b of decided) {
      if (b.stage === "NO_BID" || b.stage === "CANCELLED") continue;
      const v = b.stage === "AWARDED" ? dec(b.awardAmount ?? b.bidValue) : dec(b.bidValue);
      map.set(keyOf(b), (map.get(keyOf(b)) ?? dec(0)).plus(v));
    }
    return [...map.entries()]
      .map(([key, value]) => ({ key, value: money(value).toNumber() }))
      .sort((a, b) => b.value - a.value);
  };
  const byAgencyAll = groupValue((b) => b.agencyName ?? "Unspecified");
  const byAgency = byAgencyAll.slice(0, 8);
  if (byAgencyAll.length > 8)
    byAgency.push({
      key: "All other agencies",
      value: byAgencyAll.slice(8).reduce((s, x) => s + x.value, 0),
    });
  const byServiceLine = groupValue((b) => b.serviceLine);

  const projectPerformance = activeProjects
    .map((p) => ({
      name: p.number,
      label: p.name,
      contract: dec(p.revisedContractValue).toNumber(),
      budget: dec(p.revisedBudget).toNumber(),
      actual: dec(p.actualCost).toNumber(),
    }))
    .sort((a, b) => b.contract - a.contract)
    .slice(0, 10);

  const buckets = [
    { label: "Overdue", test: (d: number) => d < 0 },
    { label: "0–7 days", test: (d: number) => d >= 0 && d <= 7 },
    { label: "8–14 days", test: (d: number) => d > 7 && d <= 14 },
    { label: "15–30 days", test: (d: number) => d > 14 && d <= 30 },
    { label: "31–60 days", test: (d: number) => d > 30 && d <= 60 },
    { label: "60+ days", test: (d: number) => d > 60 },
  ];
  const deadlineDistribution = buckets.map((bk) => ({
    bucket: bk.label,
    count: open.filter(
      (b) => b.dueAt && bk.test(Math.floor((b.dueAt.getTime() - now.getTime()) / 86_400_000)),
    ).length,
  }));

  // Funnel is cumulative: a bid that reached a later stage is counted in every earlier stage,
  // even when imported history skips intermediate steps.
  const cohort = bids.filter((b) => inRange(b.createdAt, range));
  const funnel = FUNNEL_STEPS.map((step, i) => ({
    stage: step.label,
    count: cohort.filter((b) => furthestFunnelStep([...b.reachedStages, b.stage]) >= i).length,
  }));

  return { kpis, monthly, byAgency, byServiceLine, projectPerformance, deadlineDistribution, funnel };
}

export type AnalyticsResult = ReturnType<typeof computeAnalytics>;
