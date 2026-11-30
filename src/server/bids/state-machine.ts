import type { BidStage } from "@prisma/client";

export const BID_STAGES: BidStage[] = [
  "DISCOVERED",
  "UNDER_REVIEW",
  "QUALIFIED",
  "ESTIMATING",
  "READY_TO_SUBMIT",
  "SUBMITTED",
  "AWARDED",
  "LOST",
  "NO_BID",
  "CANCELLED",
];

export const TERMINAL_STAGES: BidStage[] = ["AWARDED", "LOST", "NO_BID", "CANCELLED"];
export const OPEN_STAGES: BidStage[] = [
  "DISCOVERED",
  "UNDER_REVIEW",
  "QUALIFIED",
  "ESTIMATING",
  "READY_TO_SUBMIT",
];

/** Allowed stage transitions. Backward moves are allowed only before submission. */
export const TRANSITIONS: Record<BidStage, BidStage[]> = {
  DISCOVERED: ["UNDER_REVIEW", "NO_BID", "CANCELLED"],
  UNDER_REVIEW: ["QUALIFIED", "DISCOVERED", "NO_BID", "CANCELLED"],
  QUALIFIED: ["ESTIMATING", "UNDER_REVIEW", "NO_BID", "CANCELLED"],
  ESTIMATING: ["READY_TO_SUBMIT", "QUALIFIED", "NO_BID", "CANCELLED"],
  READY_TO_SUBMIT: ["SUBMITTED", "ESTIMATING", "NO_BID", "CANCELLED"],
  SUBMITTED: ["AWARDED", "LOST", "CANCELLED"],
  AWARDED: [],
  LOST: [],
  NO_BID: ["UNDER_REVIEW"], // a no-bid decision may be reconsidered before the deadline
  CANCELLED: [],
};

export interface TransitionContext {
  reason?: string | null;
  bidValue?: unknown;
  awardAmount?: unknown;
  hasApprovedEstimate?: boolean;
  requiredChecklistOpen?: number;
}

export type TransitionCheck = { ok: true } | { ok: false; error: string };

export function canTransition(from: BidStage, to: BidStage): boolean {
  return TRANSITIONS[from].includes(to);
}

/** Validate a transition including business guards. */
export function validateTransition(from: BidStage, to: BidStage, c: TransitionContext = {}): TransitionCheck {
  if (from === to) return { ok: false, error: `Bid is already ${label(to)}` };
  if (!canTransition(from, to))
    return { ok: false, error: `Cannot move a bid from ${label(from)} to ${label(to)}` };
  const hasReason = !!c.reason && c.reason.trim().length >= 3;
  if ((to === "NO_BID" || to === "LOST" || to === "CANCELLED") && !hasReason)
    return { ok: false, error: `A reason is required to mark a bid ${label(to)}` };
  if (to === "SUBMITTED") {
    if (!c.hasApprovedEstimate)
      return { ok: false, error: "An approved estimate is required before submission" };
    if ((c.requiredChecklistOpen ?? 0) > 0)
      return {
        ok: false,
        error: `${c.requiredChecklistOpen} required submission checklist item(s) are incomplete`,
      };
  }
  if (to === "AWARDED" && (c.awardAmount === undefined || c.awardAmount === null || c.awardAmount === ""))
    return { ok: false, error: "Award amount is required to mark a bid awarded" };
  return { ok: true };
}

export function label(stage: BidStage): string {
  return STAGE_LABELS[stage];
}

export const STAGE_LABELS: Record<BidStage, string> = {
  DISCOVERED: "Discovered",
  UNDER_REVIEW: "Under review",
  QUALIFIED: "Qualified",
  ESTIMATING: "Estimating",
  READY_TO_SUBMIT: "Ready to submit",
  SUBMITTED: "Submitted",
  AWARDED: "Awarded",
  LOST: "Lost",
  NO_BID: "No-bid",
  CANCELLED: "Cancelled",
};
