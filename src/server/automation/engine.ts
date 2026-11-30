import type { AutomationExecution, AutomationRule, Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { AppError, NotFoundError } from "@/lib/errors";
import { logger } from "@/lib/logger";
import { assertCan, systemCtx, type Ctx } from "../context";
import { audit } from "../audit";
import { notify } from "../notifications/service";
import { queueEmail } from "../email/service";
import { queueWebhook } from "./webhooks";
import {
  actionsSchema,
  conditionsSchema,
  matchesConditions,
  renderTemplate,
  TRIGGER_INFO,
  type AutomationAction,
} from "./schema";
import { recordEvent } from "./events";

interface ActionResult {
  type: AutomationAction["type"];
  ok: boolean;
  detail: string;
}

/** Process an event: run every enabled, matching rule exactly once (unique ruleId+eventId). */
export async function processEvent(eventId: string) {
  const event = await db.automationEvent.findUnique({ where: { id: eventId } });
  if (!event) return [];
  const rules = await db.automationRule.findMany({
    where: { orgId: event.orgId, trigger: event.trigger, enabled: true },
  });
  const results: AutomationExecution[] = [];
  for (const rule of rules) {
    const conds = conditionsSchema.safeParse(rule.conditions ?? {});
    const payload = event.payload as Record<string, unknown>;
    const match = conds.success
      ? matchesConditions(conds.data, payload)
      : { ok: false, reason: "invalid rule conditions" };
    // Claim: unique(ruleId, eventId) means concurrent workers cannot both create an execution.
    const created = await db.automationExecution.createManyAndReturn({
      data: [
        {
          orgId: event.orgId,
          ruleId: rule.id,
          eventId: event.id,
          status: match.ok ? "PENDING" : "SKIPPED",
          results: match.ok ? undefined : { reason: match.reason ?? "conditions not met" },
        },
      ],
      skipDuplicates: true,
    });
    const exec = created[0];
    if (!exec) continue; // already processed (idempotent)
    results.push(match.ok ? await runExecution(exec.id) : exec);
  }
  await db.automationEvent.update({ where: { id: event.id }, data: { processedAt: new Date() } });
  return results;
}

/** Run (or re-run) an execution. Each action uses a deterministic idempotency key, so retries never duplicate side effects. */
export async function runExecution(executionId: string): Promise<AutomationExecution> {
  const claimed = await db.automationExecution.updateMany({
    where: { id: executionId, status: { in: ["PENDING", "FAILED"] } },
    data: { status: "RUNNING", startedAt: new Date(), attempts: { increment: 1 } },
  });
  const exec = await db.automationExecution.findUniqueOrThrow({
    where: { id: executionId },
    include: { rule: true, event: true },
  });
  if (!claimed.count) return exec;
  const results: ActionResult[] = [];
  let failed = false;
  const parsed = actionsSchema.safeParse(exec.rule.actions);
  if (!parsed.success) {
    return db.automationExecution.update({
      where: { id: exec.id },
      data: { status: "FAILED", error: "Rule actions are invalid", finishedAt: new Date() },
    });
  }
  for (const [i, action] of parsed.data.entries()) {
    try {
      results.push(await runAction(exec.rule, exec.event, action, `${exec.id}:${i}`, exec.isTest));
    } catch (err) {
      failed = true;
      // Keep execution history readable: last meaningful line only (no stack/query dumps).
      const detail =
        (err instanceof Error ? err.message : String(err))
          .split("\n")
          .map((l) => l.trim())
          .filter(Boolean)
          .pop()
          ?.slice(0, 500) ?? "Action failed";
      logger.warn({ executionId, action: action.type, err: detail }, "automation action failed");
      results.push({ type: action.type, ok: false, detail });
    }
  }
  await db.automationRule.update({ where: { id: exec.ruleId }, data: { lastRunAt: new Date() } });
  return db.automationExecution.update({
    where: { id: exec.id },
    data: {
      status: failed ? "FAILED" : "SUCCEEDED",
      results: results as unknown as Prisma.InputJsonValue,
      error: failed
        ? results
            .filter((r) => !r.ok)
            .map((r) => `${r.type}: ${r.detail}`)
            .join("; ")
            .slice(0, 2000)
        : null,
      finishedAt: new Date(),
    },
  });
}

async function runAction(
  rule: AutomationRule,
  event: {
    id: string;
    orgId: string;
    trigger: AutomationRule["trigger"];
    entityType: string;
    entityId: string;
    payload: Prisma.JsonValue;
  },
  action: AutomationAction,
  key: string,
  isTest: boolean,
): Promise<ActionResult> {
  const payload = (event.payload ?? {}) as Record<string, unknown>;
  const vars = { ...payload, rule: rule.name, trigger: TRIGGER_INFO[event.trigger].label };
  const title = String(payload.title ?? TRIGGER_INFO[event.trigger].label);
  const link = typeof payload.link === "string" ? payload.link : undefined;
  const ownerId = typeof payload.ownerId === "string" ? payload.ownerId : undefined;
  const testerId = typeof payload.testerId === "string" ? payload.testerId : undefined;
  switch (action.type) {
    case "notify": {
      const userIds = isTest ? (testerId ? [testerId] : []) : action.includeOwner && ownerId ? [ownerId] : [];
      const n = await notify({
        orgId: event.orgId,
        userIds,
        roles: isTest ? [] : action.roles,
        type: event.trigger,
        title: `${isTest ? "[Test] " : ""}${action.title ? renderTemplate(action.title, vars) : title}`,
        body: typeof payload.summary === "string" ? payload.summary : undefined,
        link,
        dedupeKey: key,
      });
      return { type: "notify", ok: true, detail: `${n} notification(s) created` };
    }
    case "email": {
      let to = action.to;
      if (to === "org_mailbox") {
        const org = await db.organization.findUniqueOrThrow({ where: { id: event.orgId } });
        if (!org.bidNotificationEmail) throw new Error("No bid notification mailbox configured in Settings");
        to = org.bidNotificationEmail;
      }
      const email = await queueEmail(event.orgId, {
        to,
        subject: `${isTest ? "[Test] " : ""}${renderTemplate(action.subject, vars)}`,
        text: renderTemplate(action.body, vars),
        dedupeKey: `automation:${key}`,
        forceSink: isTest,
      });
      return {
        type: "email",
        ok: true,
        detail: `Email ${email.id} queued via ${email.transport}${isTest ? " (test → local sink only)" : ""}`,
      };
    }
    case "task": {
      if (isTest)
        return {
          type: "task",
          ok: true,
          detail: `Dry run: would create task "${renderTemplate(action.title, vars)}"`,
        };
      const bidRef =
        event.entityType === "Bid"
          ? event.entityId
          : typeof payload.bidId === "string"
            ? payload.bidId
            : undefined;
      const projectRef =
        event.entityType === "Project"
          ? event.entityId
          : typeof payload.projectId === "string"
            ? payload.projectId
            : undefined;
      // Only link to records that still exist in this organization.
      const bidId = bidRef
        ? (await db.bid.findFirst({ where: { id: bidRef, orgId: event.orgId }, select: { id: true } }))?.id
        : undefined;
      const projectId = projectRef
        ? (
            await db.project.findFirst({
              where: { id: projectRef, orgId: event.orgId },
              select: { id: true },
            })
          )?.id
        : undefined;
      const res = await db.task.createMany({
        data: [
          {
            orgId: event.orgId,
            title: renderTemplate(action.title, vars).slice(0, 200),
            description: `Created by automation "${rule.name}"`,
            assigneeId: action.assignTo === "owner" ? (ownerId ?? null) : null,
            dueAt: new Date(Date.now() + action.dueInDays * 86_400_000),
            bidId: bidId ?? null,
            projectId: projectId ?? null,
            dedupeKey: `automation:${key}`,
          },
        ],
        skipDuplicates: true,
      });
      return {
        type: "task",
        ok: true,
        detail: res.count ? "Task created" : "Task already existed (idempotent)",
      };
    }
    case "webhook": {
      const d = await queueWebhook(
        event.orgId,
        action.endpointId,
        `bidworks.${event.trigger.toLowerCase()}`,
        {
          ...payload,
          test: isTest,
          rule: { id: rule.id, name: rule.name },
          entity: { type: event.entityType, id: event.entityId },
        },
        `automation:${key}`,
      );
      return { type: "webhook", ok: true, detail: `Delivery ${d.id} queued` };
    }
    case "document": {
      if (isTest) return { type: "document", ok: true, detail: `Dry run: would generate ${action.kind}` };
      const { generateDocument } = await import("../documents/generate");
      const ref =
        action.kind === "PROJECT_STATUS_REPORT"
          ? typeof payload.projectId === "string"
            ? payload.projectId
            : event.entityId
          : action.kind === "CHANGE_ORDER"
            ? event.entityId
            : typeof payload.bidId === "string"
              ? payload.bidId
              : event.entityId;
      const doc = await generateDocument(systemCtx(event.orgId), action.kind, ref);
      return { type: "document", ok: true, detail: `Generated ${action.kind} v${doc.version}` };
    }
  }
}

// ── Admin-facing operations ──────────────────────────────────────────────────

export async function retryExecution(ctx: Ctx, executionId: string) {
  assertCan(ctx, "automation:manage");
  const exec = await db.automationExecution.findFirst({ where: { id: executionId, orgId: ctx.orgId } });
  if (!exec) throw new NotFoundError("Execution");
  if (exec.status !== "FAILED") throw new AppError("Only failed executions can be retried", "CONFLICT", 409);
  await audit(ctx, "automation.execution.retried", "AutomationExecution", exec.id);
  return runExecution(exec.id);
}

/** Fire a rule against a synthetic event. Emails go to the local sink; tasks/documents are dry-run. */
export async function testRule(ctx: Ctx, ruleId: string) {
  assertCan(ctx, "automation:manage");
  const rule = await db.automationRule.findFirst({ where: { id: ruleId, orgId: ctx.orgId } });
  if (!rule) throw new NotFoundError("Automation rule");
  const ev = await recordEvent({
    orgId: ctx.orgId,
    trigger: rule.trigger,
    entityType: TRIGGER_INFO[rule.trigger].entity,
    entityId: "test",
    dedupeKey: `test:${rule.id}:${Date.now()}`,
    payload: {
      title: `Test event for "${rule.name}"`,
      summary: "This is a test execution triggered from the Automations page.",
      testerId: ctx.userId,
      score: 100,
      daysUntil: 0,
      agency: "Test Agency",
      amount: 0,
      link: "/app/automations",
    },
  });
  const exec = await db.automationExecution.create({
    data: { orgId: ctx.orgId, ruleId: rule.id, eventId: ev.id, isTest: true },
  });
  await db.automationEvent.update({ where: { id: ev.id }, data: { processedAt: new Date() } });
  await audit(ctx, "automation.rule.tested", "AutomationRule", rule.id);
  return runExecution(exec.id);
}
