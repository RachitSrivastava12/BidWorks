import { describe, expect, it } from "vitest";
import { canTransition, validateTransition, TRANSITIONS, BID_STAGES } from "@/server/bids/state-machine";
import { computeAnalytics, furthestFunnelStep, winRate, type BidRow } from "@/server/analytics/metrics";
import { reminderWindow, BID_REMINDER_WINDOWS, CERT_WINDOWS } from "@/server/automation/deadlines";
import { complianceProgress, dueFromOffset } from "@/server/compliance/logic";
import { canMoveSubmittal, isSubmittalOverdue } from "@/server/submittals/workflow";
import { canMoveProject } from "@/server/projects/categories";
import { matchesConditions, renderTemplate, actionsSchema } from "@/server/automation/schema";
import { can } from "@/server/auth/rbac";

describe("bid state machine", () => {
  it("allows the happy path and blocks skips", () => {
    expect(canTransition("DISCOVERED", "UNDER_REVIEW")).toBe(true);
    expect(canTransition("DISCOVERED", "SUBMITTED")).toBe(false);
    expect(canTransition("SUBMITTED", "ESTIMATING")).toBe(false);
    expect(canTransition("AWARDED", "LOST")).toBe(false);
  });
  it("terminal stages have no exits except reconsidering a no-bid", () => {
    expect(TRANSITIONS.AWARDED).toEqual([]);
    expect(TRANSITIONS.LOST).toEqual([]);
    expect(TRANSITIONS.NO_BID).toEqual(["UNDER_REVIEW"]);
    for (const s of BID_STAGES) expect(TRANSITIONS[s]).not.toContain(s);
  });
  it("requires reasons, approved estimates, complete checklists and award amounts", () => {
    expect(validateTransition("UNDER_REVIEW", "NO_BID", {})).toMatchObject({ ok: false });
    expect(validateTransition("UNDER_REVIEW", "NO_BID", { reason: "Out of area" })).toEqual({ ok: true });
    expect(validateTransition("READY_TO_SUBMIT", "SUBMITTED", { hasApprovedEstimate: false })).toMatchObject({
      ok: false,
      error: expect.stringMatching(/approved estimate/),
    });
    expect(
      validateTransition("READY_TO_SUBMIT", "SUBMITTED", {
        hasApprovedEstimate: true,
        requiredChecklistOpen: 2,
      }),
    ).toMatchObject({ ok: false, error: expect.stringMatching(/2 required/) });
    expect(
      validateTransition("READY_TO_SUBMIT", "SUBMITTED", {
        hasApprovedEstimate: true,
        requiredChecklistOpen: 0,
      }),
    ).toEqual({ ok: true });
    expect(validateTransition("SUBMITTED", "AWARDED", {})).toMatchObject({ ok: false });
    expect(validateTransition("SUBMITTED", "AWARDED", { awardAmount: "100" })).toEqual({ ok: true });
    expect(validateTransition("SUBMITTED", "LOST", { reason: "x" })).toMatchObject({ ok: false }); // reason too short
    expect(validateTransition("QUALIFIED", "QUALIFIED")).toMatchObject({ ok: false });
  });
});

describe("analytics", () => {
  const range = { from: new Date("2026-01-01T00:00:00Z"), to: new Date("2026-12-31T23:59:59Z") };
  const now = new Date("2026-06-15T00:00:00Z");
  const bid = (o: Partial<BidRow>): BidRow => ({
    id: Math.random().toString(),
    stage: "DISCOVERED",
    agencyName: "NPS",
    serviceLine: "ASPHALT_PAVING",
    bidValue: null,
    expectedMarginPct: null,
    awardAmount: null,
    dueAt: null,
    createdAt: new Date("2026-02-01"),
    submittedAt: null,
    awardedAt: null,
    closedAt: null,
    reachedStages: [],
    ...o,
  });
  it("win rate excludes no-bids and is null with no decisions", () => {
    expect(winRate(0, 0)).toBeNull();
    expect(winRate(3, 1)).toBe(75);
    const a = computeAnalytics(
      {
        bids: [bid({ stage: "NO_BID", closedAt: new Date("2026-03-01") })],
        projects: [],
        activeOpportunityCount: 0,
        changeOrders: [],
        submittals: [],
      },
      range,
      now,
    );
    expect(a.kpis.winRate).toBeNull();
  });
  it("computes KPIs from records with documented denominators", () => {
    const bids = [
      bid({
        stage: "AWARDED",
        bidValue: "100",
        awardAmount: "120",
        submittedAt: new Date("2026-03-01"),
        awardedAt: new Date("2026-04-01"),
        closedAt: new Date("2026-04-01"),
        expectedMarginPct: "10",
      }),
      bid({
        stage: "LOST",
        bidValue: "200",
        submittedAt: new Date("2026-03-05"),
        closedAt: new Date("2026-04-05"),
        expectedMarginPct: "14",
      }),
      bid({ stage: "ESTIMATING", bidValue: "300", dueAt: new Date("2026-06-20") }),
      bid({ stage: "SUBMITTED", bidValue: "400", submittedAt: new Date("2026-06-01") }),
      bid({ stage: "LOST", submittedAt: new Date("2025-05-01"), closedAt: new Date("2025-06-01") }), // outside range
    ];
    const a = computeAnalytics(
      {
        bids,
        projects: [
          {
            id: "p",
            number: "P-1",
            name: "x",
            status: "ACTIVE",
            revisedContractValue: 1000,
            revisedBudget: 800,
            actualCost: 850,
          },
        ],
        activeOpportunityCount: 7,
        changeOrders: [
          { status: "SUBMITTED", costImpact: "50" },
          { status: "APPROVED", costImpact: "99" },
        ],
        submittals: [
          { status: "SUBMITTED", dueDate: new Date("2026-06-01") },
          { status: "APPROVED", dueDate: new Date("2026-06-01") },
        ],
      },
      range,
      now,
    );
    expect(a.kpis.winRate).toBe(50);
    expect(a.kpis.awardedValue.toFixed(2)).toBe("120.00");
    expect(a.kpis.pipelineValue.toFixed(2)).toBe("700.00");
    expect(a.kpis.upcomingDeadlines).toBe(1);
    expect(a.kpis.averageMargin?.toFixed(2)).toBe("12.00");
    expect(a.kpis.budgetVariance.toFixed(2)).toBe("-50.00");
    expect(a.kpis.pendingChangeOrders).toBe(1);
    expect(a.kpis.overdueSubmittals).toBe(1);
    expect(a.kpis.activeOpportunities).toBe(7);
  });
  it("funnel is cumulative even when history skips stages", () => {
    expect(furthestFunnelStep(["DISCOVERED", "SUBMITTED", "AWARDED"])).toBe(4);
    const a = computeAnalytics(
      {
        bids: [
          bid({ stage: "AWARDED", reachedStages: ["DISCOVERED", "SUBMITTED", "AWARDED"] }),
          bid({ stage: "QUALIFIED" }),
        ],
        projects: [],
        activeOpportunityCount: 0,
        changeOrders: [],
        submittals: [],
      },
      range,
      now,
    );
    expect(a.funnel.map((f) => f.count)).toEqual([2, 2, 1, 1, 1]);
    for (let i = 1; i < a.funnel.length; i++)
      expect(a.funnel[i]!.count).toBeLessThanOrEqual(a.funnel[i - 1]!.count);
  });
});

describe("deadline rules", () => {
  const now = new Date("2026-06-01T00:00:00Z");
  it("picks the smallest containing window", () => {
    expect(reminderWindow(new Date("2026-06-03T12:00:00Z"), BID_REMINDER_WINDOWS, now)).toBe(3);
    expect(reminderWindow(new Date("2026-06-01T20:00:00Z"), BID_REMINDER_WINDOWS, now)).toBe(1);
    expect(reminderWindow(new Date("2026-06-07T00:00:00Z"), BID_REMINDER_WINDOWS, now)).toBe(7);
    expect(reminderWindow(new Date("2026-06-20T00:00:00Z"), BID_REMINDER_WINDOWS, now)).toBeNull();
    expect(reminderWindow(new Date("2026-05-31T00:00:00Z"), BID_REMINDER_WINDOWS, now)).toBeNull();
    expect(reminderWindow(new Date("2026-07-15T00:00:00Z"), CERT_WINDOWS, now)).toBe(60);
    expect(reminderWindow(null, CERT_WINDOWS, now)).toBeNull();
  });
});

describe("compliance checklist logic", () => {
  const now = new Date("2026-06-01T00:00:00Z");
  it("counts N/A as satisfied and flags overdue required items", () => {
    const p = complianceProgress(
      [
        { required: true, status: "COMPLETE", dueDate: null },
        { required: true, status: "NOT_APPLICABLE", dueDate: null },
        { required: true, status: "IN_PROGRESS", dueDate: new Date("2026-05-30") },
        { required: false, status: "NOT_STARTED", dueDate: new Date("2026-06-02") },
      ],
      now,
    );
    expect(p).toMatchObject({
      total: 4,
      applicable: 3,
      complete: 1,
      percent: 33,
      requiredOpen: 1,
      overdue: 1,
      ready: false,
    });
    expect(complianceProgress([], now)).toMatchObject({ percent: 100, ready: true });
  });
  it("derives due dates from the bid deadline", () => {
    expect(dueFromOffset(new Date("2026-06-10T19:00:00Z"), -3)?.toISOString()).toBe(
      "2026-06-07T19:00:00.000Z",
    );
    expect(dueFromOffset(null, -3)).toBeNull();
  });
});

describe("submittal and project workflows", () => {
  it("submittal transitions", () => {
    expect(canMoveSubmittal("DRAFT", "SUBMITTED")).toBe(true);
    expect(canMoveSubmittal("APPROVED", "SUBMITTED")).toBe(false);
    expect(canMoveSubmittal("REVISE_AND_RESUBMIT", "SUBMITTED")).toBe(true);
    expect(isSubmittalOverdue({ status: "UNDER_REVIEW", dueDate: new Date("2020-01-01") })).toBe(true);
    expect(isSubmittalOverdue({ status: "APPROVED_AS_NOTED", dueDate: new Date("2020-01-01") })).toBe(false);
  });
  it("project lifecycle moves one step at a time and completion is final", () => {
    expect(canMoveProject("AWARDED", "PRE_CONSTRUCTION")).toBe(true);
    expect(canMoveProject("AWARDED", "ACTIVE")).toBe(false);
    expect(canMoveProject("ACTIVE", "PRE_CONSTRUCTION")).toBe(true);
    expect(canMoveProject("COMPLETED", "CLOSEOUT")).toBe(false);
  });
});

describe("automation rule helpers", () => {
  it("evaluates conditions", () => {
    expect(matchesConditions({ minScore: 70 }, { score: 60 }).ok).toBe(false);
    expect(matchesConditions({ daysBefore: 3 }, { daysUntil: 2 }).ok).toBe(true);
    expect(matchesConditions({ agencyContains: "park" }, { agency: "National Park Service" }).ok).toBe(true);
    expect(matchesConditions({ minAmount: 1000 }, { amount: "500" }).ok).toBe(false);
  });
  it("renders templates without executing anything", () => {
    expect(
      renderTemplate("Bid {{title}} due {{ dueAt }} {{missing}}", { title: "<b>X</b>", dueAt: "2026-01-01" }),
    ).toBe("Bid <b>X</b> due 2026-01-01 ");
  });
  it("validates action definitions", () => {
    expect(
      actionsSchema.safeParse([{ type: "email", to: "not-an-email", subject: "s", body: "b" }]).success,
    ).toBe(false);
    expect(actionsSchema.safeParse([{ type: "task", title: "t" }]).success).toBe(true);
    expect(actionsSchema.safeParse([]).success).toBe(false);
  });
});

describe("RBAC matrix", () => {
  it("separates duties", () => {
    expect(can("ESTIMATOR", "estimate:write")).toBe(true);
    expect(can("ESTIMATOR", "estimate:approve")).toBe(false);
    expect(can("FINANCE", "changeorder:approve")).toBe(true);
    expect(can("PROJECT_MANAGER", "changeorder:approve")).toBe(false);
    expect(can("VIEWER", "bid:write")).toBe(false);
    expect(can("ADMIN", "integration:manage")).toBe(true);
    expect(can("FINANCE", "integration:manage")).toBe(false);
  });
});
