import http from "node:http";
import https from "node:https";
import type { LookupFunction } from "node:net";
import { db } from "@/lib/db";
import { decrypt, encrypt, randomToken } from "@/lib/crypto";
import { env } from "@/lib/env";
import { AppError, NotFoundError } from "@/lib/errors";
import { logger } from "@/lib/logger";
import { assertCan, type Ctx } from "../context";
import { audit } from "../audit";
import { assertNotSharedDemo } from "../demo";
import { enqueue, JOBS } from "../jobs/queue";
import {
  assertSafeWebhookUrl,
  signPayload,
  SIGNATURE_HEADER,
  validateWebhookUrlShape,
} from "./webhook-security";

export const RETRY_SCHEDULE_SECONDS = [60, 300, 1800, 7200, 21600];
export const MAX_ATTEMPTS = RETRY_SCHEDULE_SECONDS.length + 1;

export interface SendResult {
  status: number;
  body: string;
}
export type WebhookSender = (req: {
  url: URL;
  address: string;
  family: 4 | 6;
  headers: Record<string, string>;
  body: string;
}) => Promise<SendResult>;

/** POST to the pre-validated IP (pins DNS to defeat rebinding), no redirects, 10s timeout. */
export const defaultSender: WebhookSender = ({ url, address, family, headers, body }) =>
  new Promise((resolve, reject) => {
    const lib = url.protocol === "https:" ? https : http;
    const pinnedLookup: LookupFunction = (_host, options, cb) => {
      if (typeof options === "object" && options && "all" in options && options.all)
        cb(null, [{ address, family }]);
      else cb(null, address, family);
    };
    const req = lib.request(
      url,
      {
        method: "POST",
        headers: { ...headers, "Content-Length": Buffer.byteLength(body).toString() },
        lookup: pinnedLookup,
        timeout: 10_000,
      },
      (res) => {
        let data = "";
        res.setEncoding("utf8");
        res.on("data", (c: string) => {
          if (data.length < 2000) data += c;
        });
        res.on("end", () => resolve({ status: res.statusCode ?? 0, body: data.slice(0, 500) }));
      },
    );
    req.on("timeout", () => req.destroy(new Error("Webhook request timed out")));
    req.on("error", reject);
    req.end(body);
  });

let sender: WebhookSender = defaultSender;
let resolver: ((h: string) => Promise<{ address: string }[]>) | undefined;
export function setWebhookTransport(
  s: WebhookSender | null,
  r?: (h: string) => Promise<{ address: string }[]>,
) {
  sender = s ?? defaultSender;
  resolver = r;
}

export async function createWebhookEndpoint(ctx: Ctx, input: { name: string; url: string }) {
  assertCan(ctx, "automation:manage");
  await assertNotSharedDemo(ctx, "add webhook endpoints");
  const shape = validateWebhookUrlShape(input.url, { allowPrivate: env().WEBHOOK_ALLOW_PRIVATE });
  if (!shape.ok) throw new AppError(shape.reason, "VALIDATION", 422, { url: [shape.reason] });
  const secret = `whsec_${randomToken(24)}`;
  const ep = await db.webhookEndpoint.create({
    data: { orgId: ctx.orgId, name: input.name, url: shape.url.toString(), encryptedSecret: encrypt(secret) },
  });
  await audit(ctx, "webhook.created", "WebhookEndpoint", ep.id, { url: ep.url });
  return { endpoint: ep, secret }; // secret shown once
}

export async function rotateWebhookSecret(ctx: Ctx, endpointId: string) {
  assertCan(ctx, "automation:manage");
  const ep = await db.webhookEndpoint.findFirst({ where: { id: endpointId, orgId: ctx.orgId } });
  if (!ep) throw new NotFoundError("Webhook endpoint");
  const secret = `whsec_${randomToken(24)}`;
  await db.webhookEndpoint.update({ where: { id: ep.id }, data: { encryptedSecret: encrypt(secret) } });
  await audit(ctx, "webhook.secret_rotated", "WebhookEndpoint", ep.id);
  return secret;
}

/** Create a delivery (idempotent on endpoint + key) and enqueue it. */
export async function queueWebhook(
  orgId: string,
  endpointId: string,
  eventType: string,
  data: Record<string, unknown>,
  idempotencyKey: string,
) {
  const ep = await db.webhookEndpoint.findFirst({ where: { id: endpointId, orgId } });
  if (!ep) throw new NotFoundError("Webhook endpoint");
  if (!ep.enabled) throw new AppError("Webhook endpoint is disabled", "DISABLED", 400);
  const existing = await db.webhookDelivery.findUnique({
    where: { endpointId_idempotencyKey: { endpointId, idempotencyKey } },
  });
  if (existing) return existing;
  const delivery = await db.webhookDelivery.create({
    data: {
      orgId,
      endpointId,
      eventType,
      idempotencyKey,
      payload: { type: eventType, createdAt: new Date().toISOString(), data } as never,
    },
  });
  await enqueue(JOBS.webhookDeliver, { deliveryId: delivery.id }, { singletonKey: delivery.id });
  return delivery;
}

/** Attempt delivery. Retries on network errors, 408/425/429 and 5xx using RETRY_SCHEDULE_SECONDS. */
export async function deliverWebhook(deliveryId: string) {
  const d = await db.webhookDelivery.findUnique({ where: { id: deliveryId }, include: { endpoint: true } });
  if (!d || d.status === "DELIVERED" || d.status === "FAILED") return d;
  // Disabling an endpoint stops queued retries as well as new deliveries.
  if (!d.endpoint.enabled)
    return db.webhookDelivery.update({
      where: { id: d.id },
      data: { status: "FAILED", lastError: "Endpoint disabled", nextAttemptAt: null },
    });
  const body = JSON.stringify({ id: d.id, ...(d.payload as object) });
  const timestamp = Math.floor(Date.now() / 1000);
  const attempt = d.attempts + 1;
  let status: number | null = null;
  let snippet: string | null = null;
  let error: string | null = null;
  try {
    const target = await assertSafeWebhookUrl(d.endpoint.url, {
      allowPrivate: env().WEBHOOK_ALLOW_PRIVATE,
      resolver,
    });
    const res = await sender({
      ...target,
      body,
      headers: {
        "Content-Type": "application/json",
        "User-Agent": "BidWorks-Webhooks/1.0",
        [SIGNATURE_HEADER]: signPayload(decrypt(d.endpoint.encryptedSecret), body, timestamp),
        "BidWorks-Event": d.eventType,
        "BidWorks-Delivery": d.id,
        "Idempotency-Key": d.idempotencyKey,
      },
    });
    status = res.status;
    snippet = res.body;
    if (res.status >= 200 && res.status < 300) {
      return db.webhookDelivery.update({
        where: { id: d.id },
        data: {
          status: "DELIVERED",
          attempts: attempt,
          responseStatus: status,
          responseSnippet: snippet,
          deliveredAt: new Date(),
          lastError: null,
          nextAttemptAt: null,
        },
      });
    }
    error = `Endpoint responded HTTP ${res.status}`;
  } catch (err) {
    error = err instanceof Error ? err.message : String(err);
  }
  const retryable = status === null || status === 408 || status === 425 || status === 429 || status >= 500;
  const blocked = /private|reserved|not allowed|https|Hostname/i.test(error ?? "") && status === null;
  const giveUp = !retryable || blocked || attempt >= MAX_ATTEMPTS;
  const delay = RETRY_SCHEDULE_SECONDS[Math.min(attempt - 1, RETRY_SCHEDULE_SECONDS.length - 1)]!;
  const nextAttemptAt = giveUp ? null : new Date(Date.now() + delay * 1000);
  logger.warn({ deliveryId, attempt, status, error }, "webhook delivery failed");
  const updated = await db.webhookDelivery.update({
    where: { id: d.id },
    data: {
      status: giveUp ? "FAILED" : "RETRYING",
      attempts: attempt,
      responseStatus: status,
      responseSnippet: snippet,
      lastError: error,
      nextAttemptAt,
    },
  });
  if (nextAttemptAt) await enqueue(JOBS.webhookDeliver, { deliveryId: d.id }, { startAfter: nextAttemptAt });
  return updated;
}

export async function retryWebhookDelivery(ctx: Ctx, deliveryId: string) {
  assertCan(ctx, "automation:manage");
  const d = await db.webhookDelivery.findFirst({ where: { id: deliveryId, orgId: ctx.orgId } });
  if (!d) throw new NotFoundError("Webhook delivery");
  if (d.status === "DELIVERED") throw new AppError("Delivery already succeeded", "CONFLICT", 409);
  await db.webhookDelivery.update({
    where: { id: d.id },
    data: { status: "PENDING", attempts: 0, nextAttemptAt: null },
  });
  await audit(ctx, "webhook.delivery.retried", "WebhookDelivery", d.id);
  return deliverWebhook(d.id);
}
