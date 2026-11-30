import type { SubmittalStatus } from "@prisma/client";

export const SUBMITTAL_TRANSITIONS: Record<SubmittalStatus, SubmittalStatus[]> = {
  DRAFT: ["SUBMITTED"],
  SUBMITTED: ["UNDER_REVIEW", "APPROVED", "APPROVED_AS_NOTED", "REVISE_AND_RESUBMIT", "REJECTED"],
  UNDER_REVIEW: ["APPROVED", "APPROVED_AS_NOTED", "REVISE_AND_RESUBMIT", "REJECTED"],
  APPROVED: [],
  APPROVED_AS_NOTED: [],
  REVISE_AND_RESUBMIT: ["SUBMITTED"],
  REJECTED: ["SUBMITTED"],
};

export const REVIEW_OUTCOMES: SubmittalStatus[] = [
  "APPROVED",
  "APPROVED_AS_NOTED",
  "REVISE_AND_RESUBMIT",
  "REJECTED",
];

export function canMoveSubmittal(from: SubmittalStatus, to: SubmittalStatus) {
  return SUBMITTAL_TRANSITIONS[from].includes(to);
}

/** A submittal is overdue when past due and not in an approved state. */
export function isSubmittalOverdue(s: { status: SubmittalStatus; dueDate: Date | null }, now = new Date()) {
  return !!s.dueDate && s.dueDate < now && s.status !== "APPROVED" && s.status !== "APPROVED_AS_NOTED";
}
