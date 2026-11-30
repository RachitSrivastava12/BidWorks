import type { AutomationTrigger, Prisma } from "@prisma/client";
import { db, type Tx } from "@/lib/db";
import { enqueue, JOBS } from "../jobs/queue";

export interface EmitInput {
  orgId: string;
  trigger: AutomationTrigger;
  entityType: string;
  entityId: string;
  payload: Prisma.InputJsonObject;
  /** Unique per logical occurrence; the same occurrence is never processed twice. */
  dedupeKey: string;
}

/**
 * Record a domain event (idempotent by dedupeKey). Pass a transaction client so the event commits
 * atomically with the change that caused it; call dispatchEvent() after commit.
 */
export async function recordEvent(input: EmitInput, tx: Tx = db): Promise<{ id: string; created: boolean }> {
  const existing = await tx.automationEvent.findUnique({
    where: { orgId_dedupeKey: { orgId: input.orgId, dedupeKey: input.dedupeKey } },
  });
  if (existing) return { id: existing.id, created: false };
  const res = await tx.automationEvent.createManyAndReturn({
    data: [input],
    skipDuplicates: true,
    select: { id: true },
  });
  if (res[0]) return { id: res[0].id, created: true };
  const again = await tx.automationEvent.findUniqueOrThrow({
    where: { orgId_dedupeKey: { orgId: input.orgId, dedupeKey: input.dedupeKey } },
  });
  return { id: again.id, created: false };
}

export async function dispatchEvent(eventId: string) {
  await enqueue(JOBS.automationProcess, { eventId }, { singletonKey: eventId });
}

export async function emitEvent(input: EmitInput) {
  const r = await recordEvent(input);
  if (r.created) await dispatchEvent(r.id);
  return r;
}
