/** Deadline rules: which reminder window (if any) a due date currently falls into. */
export const BID_REMINDER_WINDOWS = [7, 3, 1] as const;
export const MILESTONE_WINDOWS = [7, 1] as const;
export const CERT_WINDOWS = [60, 30, 7] as const;

/**
 * Returns the smallest window (in days) that the deadline is inside, e.g. due in 2.5 days → 3.
 * Returns null when the deadline is past or further out than the largest window.
 */
export function reminderWindow(
  due: Date | null | undefined,
  windows: readonly number[],
  now = new Date(),
): number | null {
  if (!due) return null;
  const msLeft = due.getTime() - now.getTime();
  if (msLeft < 0) return null;
  const days = msLeft / 86_400_000;
  const sorted = [...windows].sort((a, b) => a - b);
  for (const w of sorted) if (days <= w) return w;
  return null;
}

export function daysLeft(due: Date, now = new Date()): number {
  return Math.ceil((due.getTime() - now.getTime()) / 86_400_000);
}
