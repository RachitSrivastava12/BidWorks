import { z } from "zod";
import type { AutomationTrigger } from "@prisma/client";

export const TRIGGER_INFO: Record<AutomationTrigger, { label: string; description: string; entity: string }> =
  {
    NEW_MATCHING_OPPORTUNITY: {
      label: "New matching opportunity",
      description: "A synced or imported opportunity scores at or above the minimum relevance.",
      entity: "Opportunity",
    },
    BID_DEADLINE_APPROACHING: {
      label: "Bid deadline approaching",
      description: "An open bid is due within the configured number of days.",
      entity: "Bid",
    },
    BID_AWARDED: { label: "Bid awarded", description: "A bid moves to Awarded.", entity: "Bid" },
    BID_LOST: { label: "Bid lost", description: "A bid moves to Lost.", entity: "Bid" },
    MILESTONE_APPROACHING: {
      label: "Project milestone approaching",
      description: "An incomplete milestone is due within the configured number of days.",
      entity: "Milestone",
    },
    SUBMITTAL_OVERDUE: {
      label: "Submittal overdue",
      description: "A submittal passed its due date without approval.",
      entity: "Submittal",
    },
    CHANGE_ORDER_APPROVED: {
      label: "Change order approved",
      description: "A change order is approved and applied to the contract.",
      entity: "ChangeOrder",
    },
    CERTIFICATION_EXPIRING: {
      label: "Certification expiring",
      description:
        "A certification, license, registration or insurance policy expires within the configured days.",
      entity: "Certification",
    },
    BUDGET_THRESHOLD_EXCEEDED: {
      label: "Project budget threshold exceeded",
      description: "Actual costs exceed the organization's budget alert threshold.",
      entity: "Project",
    },
  };

export const conditionsSchema = z
  .object({
    minScore: z.coerce.number().int().min(0).max(100).optional(),
    daysBefore: z.coerce.number().int().min(0).max(365).optional(),
    agencyContains: z.string().max(200).optional(),
    minAmount: z.coerce.number().nonnegative().optional(),
  })
  .strict();
export type Conditions = z.infer<typeof conditionsSchema>;

const roleEnum = z.enum(["ADMIN", "ESTIMATOR", "PROJECT_MANAGER", "FINANCE", "VIEWER"]);

export const actionSchema = z.discriminatedUnion("type", [
  z.object({
    type: z.literal("notify"),
    roles: z.array(roleEnum).default([]),
    includeOwner: z.boolean().default(true),
    title: z.string().max(200).optional(),
  }),
  z.object({
    type: z.literal("email"),
    to: z.union([z.literal("org_mailbox"), z.string().email()]),
    subject: z.string().min(1).max(200),
    body: z.string().min(1).max(5000),
  }),
  z.object({
    type: z.literal("task"),
    title: z.string().min(1).max(200),
    assignTo: z.enum(["owner", "none"]).default("owner"),
    dueInDays: z.coerce.number().int().min(0).max(365).default(2),
  }),
  z.object({ type: z.literal("webhook"), endpointId: z.string().min(1) }),
  z.object({
    type: z.literal("document"),
    kind: z.enum(["PROJECT_STATUS_REPORT", "CHANGE_ORDER", "BID_COVER_SHEET", "INTERNAL_BID_FORM"]),
  }),
]);
export type AutomationAction = z.infer<typeof actionSchema>;
export const actionsSchema = z.array(actionSchema).min(1).max(10);

/** Replace {{key}} tokens with event payload values (plain text). */
export function renderTemplate(tpl: string, vars: Record<string, unknown>): string {
  return tpl.replace(/\{\{\s*([a-zA-Z0-9_.]+)\s*\}\}/g, (_, k: string) => {
    const v = k
      .split(".")
      .reduce<unknown>(
        (o, p) => (o && typeof o === "object" ? (o as Record<string, unknown>)[p] : undefined),
        vars,
      );
    return v === undefined || v === null ? "" : String(v).slice(0, 1000);
  });
}

/** Does the event payload satisfy the rule's conditions? */
export function matchesConditions(
  conditions: Conditions,
  payload: Record<string, unknown>,
): { ok: boolean; reason?: string } {
  if (
    conditions.minScore !== undefined &&
    typeof payload.score === "number" &&
    payload.score < conditions.minScore
  )
    return { ok: false, reason: `score ${payload.score} below minimum ${conditions.minScore}` };
  if (
    conditions.daysBefore !== undefined &&
    typeof payload.daysUntil === "number" &&
    payload.daysUntil > conditions.daysBefore
  )
    return { ok: false, reason: `${payload.daysUntil} days out exceeds ${conditions.daysBefore}` };
  if (conditions.agencyContains) {
    const agency = String(payload.agency ?? "").toLowerCase();
    if (!agency.includes(conditions.agencyContains.toLowerCase()))
      return { ok: false, reason: "agency does not match" };
  }
  if (
    conditions.minAmount !== undefined &&
    payload.amount !== undefined &&
    Number(payload.amount) < conditions.minAmount
  )
    return { ok: false, reason: `amount below ${conditions.minAmount}` };
  return { ok: true };
}
