export const BUDGET_CATEGORIES = [
  "LABOR",
  "MATERIALS",
  "EQUIPMENT",
  "SUBCONTRACTOR",
  "MOBILIZATION",
  "TRANSPORTATION",
  "PERMITS",
  "OVERHEAD",
  "CONTINGENCY",
  "BONDS_INSURANCE",
  "TAX",
] as const;
export type BudgetCategory = (typeof BUDGET_CATEGORIES)[number];

export const PROJECT_STATUSES = [
  "AWARDED",
  "PRE_CONSTRUCTION",
  "ACTIVE",
  "SUBSTANTIAL_COMPLETION",
  "CLOSEOUT",
  "COMPLETED",
] as const;

/** Forward one step, or back one step (except out of COMPLETED). */
export function canMoveProject(
  from: (typeof PROJECT_STATUSES)[number],
  to: (typeof PROJECT_STATUSES)[number],
): boolean {
  const i = PROJECT_STATUSES.indexOf(from);
  const j = PROJECT_STATUSES.indexOf(to);
  if (from === "COMPLETED") return false;
  return j === i + 1 || j === i - 1;
}
