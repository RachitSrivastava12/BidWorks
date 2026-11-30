"use server";
import { z } from "zod";
import { revalidatePath } from "next/cache";
import { runAction, parseInput, type ActionResult } from "@/server/action";
import { assertCan } from "@/server/context";
import { audit } from "@/server/audit";
import { db } from "@/lib/db";
import { NotFoundError, ValidationError } from "@/lib/errors";
import { actionsSchema, conditionsSchema } from "@/server/automation/schema";
import { retryExecution, testRule } from "@/server/automation/engine";
import {
  createWebhookEndpoint,
  retryWebhookDelivery,
  rotateWebhookSecret,
} from "@/server/automation/webhooks";
import { deliverEmail } from "@/server/email/service";
import { optStr, reqStr } from "@/lib/validation";

type R = Promise<ActionResult>;
const TRIGGERS = [
  "NEW_MATCHING_OPPORTUNITY",
  "BID_DEADLINE_APPROACHING",
  "BID_AWARDED",
  "BID_LOST",
  "MILESTONE_APPROACHING",
  "SUBMITTAL_OVERDUE",
  "CHANGE_ORDER_APPROVED",
  "CERTIFICATION_EXPIRING",
  "BUDGET_THRESHOLD_EXCEEDED",
] as const;

function parseJson(s: string, field: string): unknown {
  try {
    return JSON.parse(s);
  } catch {
    throw new ValidationError(`${field} is not valid JSON`, { [field]: ["Invalid JSON"] });
  }
}

export async function saveRuleAction(_p: unknown, fd: FormData): R {
  return runAction(
    z.object({
      id: z.string().optional(),
      name: reqStr(200),
      description: optStr(1000),
      trigger: z.enum(TRIGGERS),
      conditions: z.string().max(5000),
      actions: z.string().max(20000),
    }),
    fd,
    async (ctx, d) => {
      assertCan(ctx, "automation:manage");
      const conditions = parseInput(conditionsSchema, parseJson(d.conditions || "{}", "conditions"));
      const actions = parseInput(actionsSchema, parseJson(d.actions, "actions"));
      for (const a of actions) {
        if (
          a.type === "webhook" &&
          !(await db.webhookEndpoint.findFirst({ where: { id: a.endpointId, orgId: ctx.orgId } }))
        )
          throw new NotFoundError("Webhook endpoint");
      }
      const data = {
        name: d.name,
        description: d.description ?? null,
        trigger: d.trigger,
        conditions,
        actions,
      };
      let id = d.id;
      if (id) {
        const r = await db.automationRule.updateMany({ where: { id, orgId: ctx.orgId }, data });
        if (!r.count) throw new NotFoundError("Rule");
      } else {
        id = (
          await db.automationRule.create({ data: { orgId: ctx.orgId, createdById: ctx.userId, ...data } })
        ).id;
      }
      await audit(ctx, d.id ? "automation.rule.updated" : "automation.rule.created", "AutomationRule", id);
      revalidatePath("/app/automations");
      return { id };
    },
  );
}

export async function toggleRuleAction(_p: unknown, fd: FormData): R {
  return runAction(z.object({ id: z.string(), enabled: z.enum(["1", "0"]) }), fd, async (ctx, d) => {
    assertCan(ctx, "automation:manage");
    const r = await db.automationRule.updateMany({
      where: { id: d.id, orgId: ctx.orgId },
      data: { enabled: d.enabled === "1" },
    });
    if (!r.count) throw new NotFoundError("Rule");
    await audit(
      ctx,
      d.enabled === "1" ? "automation.rule.enabled" : "automation.rule.disabled",
      "AutomationRule",
      d.id,
    );
    revalidatePath("/app/automations");
  });
}

export async function deleteRuleAction(_p: unknown, fd: FormData): R {
  return runAction(z.object({ id: z.string() }), fd, async (ctx, d) => {
    assertCan(ctx, "automation:manage");
    const r = await db.automationRule.deleteMany({ where: { id: d.id, orgId: ctx.orgId } });
    if (!r.count) throw new NotFoundError("Rule");
    await audit(ctx, "automation.rule.deleted", "AutomationRule", d.id);
    revalidatePath("/app/automations");
  });
}

export async function testRuleAction(_p: unknown, fd: FormData): R {
  return runAction(z.object({ id: z.string() }), fd, async (ctx, d) => {
    const exec = await testRule(ctx, d.id);
    revalidatePath("/app/automations");
    revalidatePath(`/app/automations/${d.id}`);
    return { status: exec.status, error: exec.error };
  });
}

export async function retryExecutionAction(_p: unknown, fd: FormData): R {
  return runAction(z.object({ id: z.string(), ruleId: z.string().optional() }), fd, async (ctx, d) => {
    const exec = await retryExecution(ctx, d.id);
    revalidatePath("/app/automations");
    if (d.ruleId) revalidatePath(`/app/automations/${d.ruleId}`);
    return { status: exec.status };
  });
}

export async function createWebhookAction(_p: unknown, fd: FormData): R {
  return runAction(z.object({ name: reqStr(100), url: reqStr(2000) }), fd, async (ctx, d) => {
    const r = await createWebhookEndpoint(ctx, d);
    revalidatePath("/app/automations");
    return { id: r.endpoint.id, secret: r.secret };
  });
}

export async function rotateWebhookAction(_p: unknown, fd: FormData): R {
  return runAction(z.object({ id: z.string() }), fd, async (ctx, d) => {
    const secret = await rotateWebhookSecret(ctx, d.id);
    return { secret };
  });
}

export async function toggleWebhookAction(_p: unknown, fd: FormData): R {
  return runAction(z.object({ id: z.string(), enabled: z.enum(["1", "0"]) }), fd, async (ctx, d) => {
    assertCan(ctx, "automation:manage");
    const r = await db.webhookEndpoint.updateMany({
      where: { id: d.id, orgId: ctx.orgId },
      data: { enabled: d.enabled === "1" },
    });
    if (!r.count) throw new NotFoundError("Webhook endpoint");
    await audit(ctx, "webhook.toggled", "WebhookEndpoint", d.id, { enabled: d.enabled === "1" });
    revalidatePath("/app/automations");
  });
}

export async function deleteWebhookAction(_p: unknown, fd: FormData): R {
  return runAction(z.object({ id: z.string() }), fd, async (ctx, d) => {
    assertCan(ctx, "automation:manage");
    const r = await db.webhookEndpoint.deleteMany({ where: { id: d.id, orgId: ctx.orgId } });
    if (!r.count) throw new NotFoundError("Webhook endpoint");
    await audit(ctx, "webhook.deleted", "WebhookEndpoint", d.id);
    revalidatePath("/app/automations");
  });
}

export async function retryDeliveryAction(_p: unknown, fd: FormData): R {
  return runAction(z.object({ id: z.string() }), fd, async (ctx, d) => {
    const r = await retryWebhookDelivery(ctx, d.id);
    revalidatePath("/app/automations");
    return { status: r?.status };
  });
}

export async function retryEmailAction(_p: unknown, fd: FormData): R {
  return runAction(z.object({ id: z.string() }), fd, async (ctx, d) => {
    assertCan(ctx, "automation:manage");
    const e = await db.emailOutbox.findFirst({ where: { id: d.id, orgId: ctx.orgId } });
    if (!e) throw new NotFoundError("Email");
    await db.emailOutbox.update({ where: { id: e.id }, data: { status: "QUEUED" } });
    await deliverEmail(e.id).catch(() => undefined);
    revalidatePath("/app/automations");
  });
}
