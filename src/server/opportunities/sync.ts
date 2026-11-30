import type { OpportunitySource, Prisma, SyncTrigger } from "@prisma/client";
import { db } from "@/lib/db";
import { env } from "@/lib/env";
import { decrypt } from "@/lib/crypto";
import { AppError, ConflictError } from "@/lib/errors";
import { logger } from "@/lib/logger";
import { recordEvent, dispatchEvent } from "../automation/events";
import { notify } from "../notifications/service";
import { notifySavedSearchMatches } from "./saved-search";
import { contentHash, dedupeBatch, diffOpportunity, normalizeSamOpportunity } from "./normalize";
import { scoreOpportunity, type CapabilityProfile } from "./relevance";
import { SAM_MAX_WINDOW_DAYS, SamGovProvider } from "./sam-provider";
import type { NormalizedOpportunity } from "./types";
import type { FetchLike, RetryOptions } from "./http";

export const MATCH_THRESHOLD = 60;

export async function capabilityProfile(orgId: string): Promise<CapabilityProfile> {
  const org = await db.organization.findUniqueOrThrow({ where: { id: orgId } });
  return {
    naicsCodes: org.naicsCodes,
    pscCodes: org.pscCodes,
    keywords: org.keywords,
    serviceStates: org.serviceStates,
    socioEconomicStatuses: org.socioEconomicStatuses,
  };
}

export interface UpsertStats {
  created: number;
  updated: number;
  unchanged: number;
  failed: number;
  errors: string[];
  newMatchEventIds: string[];
  createdIds: string[];
}

/** Insert or update normalized opportunities; amendments create revision records. */
export async function upsertOpportunities(
  orgId: string,
  items: NormalizedOpportunity[],
  syncRunId?: string,
): Promise<UpsertStats> {
  const stats: UpsertStats = {
    created: 0,
    updated: 0,
    unchanged: 0,
    failed: 0,
    errors: [],
    newMatchEventIds: [],
    createdIds: [],
  };
  const profile = await capabilityProfile(orgId);
  const now = new Date();
  for (const item of dedupeBatch(items)) {
    try {
      const hash = contentHash(item);
      const { attachments, contacts, ...scalar } = item;
      const data = {
        ...scalar,
        attachments: attachments as unknown as Prisma.InputJsonValue,
        contacts: contacts as unknown as Prisma.InputJsonValue,
        contentHash: hash,
        lastSyncedAt: now,
      };
      await db.$transaction(async (tx) => {
        const existing = await tx.opportunity.findUnique({
          where: { orgId_source_externalId: { orgId, source: item.source, externalId: item.externalId } },
        });
        if (!existing) {
          const created = await tx.opportunity.create({ data: { orgId, ...data } });
          stats.created++;
          stats.createdIds.push(created.id);
          const { score } = scoreOpportunity(item, profile, now);
          if (
            score >= MATCH_THRESHOLD &&
            item.active &&
            (!item.responseDeadline || item.responseDeadline > now)
          ) {
            const ev = await recordEvent(
              {
                orgId,
                trigger: "NEW_MATCHING_OPPORTUNITY",
                entityType: "Opportunity",
                entityId: created.id,
                dedupeKey: `opportunity-match:${created.id}`,
                payload: {
                  title: created.title,
                  agency: created.agency,
                  score,
                  solicitationNumber: created.solicitationNumber,
                  responseDeadline: created.responseDeadline?.toISOString() ?? null,
                  link: `/app/opportunities/${created.id}`,
                  summary: `${created.agency ?? "Agency"} · relevance ${score}/100`,
                },
              },
              tx,
            );
            if (ev.created) stats.newMatchEventIds.push(ev.id);
          }
          return;
        }
        if (existing.contentHash === hash) {
          await tx.opportunity.update({ where: { id: existing.id }, data: { lastSyncedAt: now } });
          stats.unchanged++;
          return;
        }
        const changes = diffOpportunity(existing, item);
        const version = existing.version + 1;
        await tx.opportunity.update({ where: { id: existing.id }, data: { ...data, version } });
        await tx.opportunityRevision.create({
          data: { opportunityId: existing.id, version, changes: changes as Prisma.InputJsonValue, syncRunId },
        });
        stats.updated++;
      });
    } catch (err) {
      stats.failed++;
      if (stats.errors.length < 25)
        stats.errors.push(`${item.externalId}: ${err instanceof Error ? err.message : String(err)}`);
    }
  }
  return stats;
}

async function samApiKey(orgId: string): Promise<string | null> {
  const cfg = await db.providerConfig.findUnique({ where: { orgId_source: { orgId, source: "SAM_GOV" } } });
  if (cfg?.encryptedApiKey) return decrypt(cfg.encryptedApiKey);
  return env().SAM_API_KEY ?? null;
}

/** Incremental window: from the last successful window end (1-day overlap) or 30 days back. */
export async function computeSyncWindow(orgId: string, source: OpportunitySource, now = new Date()) {
  const last = await db.opportunitySyncRun.findFirst({
    where: { orgId, source, status: { in: ["SUCCEEDED", "PARTIAL"] } },
    orderBy: { startedAt: "desc" },
  });
  const fallback = new Date(now.getTime() - 30 * 86_400_000);
  let from = last?.windowTo ? new Date(last.windowTo.getTime() - 86_400_000) : fallback;
  const earliest = new Date(now.getTime() - SAM_MAX_WINDOW_DAYS * 86_400_000);
  if (from < earliest) from = earliest;
  return { from, to: now };
}

export interface SamSyncOptions {
  trigger: SyncTrigger;
  triggeredById?: string | null;
  fetcher?: FetchLike;
  retry?: RetryOptions;
  now?: Date;
  window?: { from: Date; to: Date };
  maxPages?: number;
}

/** Run a SAM.gov synchronization for one organization and record its history. */
export async function runSamSync(orgId: string, opts: SamSyncOptions) {
  const apiKey = await samApiKey(orgId);
  if (!apiKey)
    throw new AppError(
      "SAM.gov API key is not configured. Add one under Integrations → SAM.gov.",
      "NOT_CONFIGURED",
      400,
    );
  const stale = new Date(Date.now() - 30 * 60_000);
  await db.opportunitySyncRun.updateMany({
    where: { orgId, source: "SAM_GOV", status: "RUNNING", startedAt: { lt: stale } },
    data: { status: "FAILED", error: "Abandoned (worker stopped before completion)", finishedAt: new Date() },
  });
  const running = await db.opportunitySyncRun.findFirst({
    where: { orgId, source: "SAM_GOV", status: "RUNNING" },
  });
  if (running) throw new ConflictError("A SAM.gov sync is already running for this organization");
  const window = opts.window ?? (await computeSyncWindow(orgId, "SAM_GOV", opts.now));
  const org = await db.organization.findUniqueOrThrow({ where: { id: orgId } });
  const run = await db.opportunitySyncRun.create({
    data: {
      orgId,
      source: "SAM_GOV",
      trigger: opts.trigger,
      windowFrom: window.from,
      windowTo: window.to,
      triggeredById: opts.triggeredById ?? null,
    },
  });
  const provider = new SamGovProvider({
    apiKey,
    baseUrl: env().SAM_API_BASE_URL,
    fetcher: opts.fetcher,
    retry: opts.retry,
  });
  const totals = { pages: 0, fetched: 0, created: 0, updated: 0, unchanged: 0, failed: 0 };
  const errors: string[] = [];
  const eventIds: string[] = [];
  const createdIds: string[] = [];
  // One query per configured NAICS code keeps result sets relevant; without NAICS we query unfiltered.
  const naicsList = org.naicsCodes.length ? org.naicsCodes : [undefined];
  let fatal: string | null = null;
  try {
    for (const ncode of naicsList) {
      for await (const page of provider.paginate(
        { postedFrom: window.from, postedTo: window.to, ncode, ptype: ["o", "k", "p", "r"] },
        opts.maxPages ?? 10,
      )) {
        totals.pages++;
        totals.fetched += page.items.length;
        const normalized: NormalizedOpportunity[] = [];
        for (const raw of page.items) {
          try {
            normalized.push(normalizeSamOpportunity(raw));
          } catch (err) {
            totals.failed++;
            if (errors.length < 25)
              errors.push(
                `normalize: ${err instanceof Error ? err.message.slice(0, 200) : "invalid record"}`,
              );
          }
        }
        const s = await upsertOpportunities(orgId, normalized, run.id);
        totals.created += s.created;
        totals.updated += s.updated;
        totals.unchanged += s.unchanged;
        totals.failed += s.failed;
        errors.push(...s.errors.slice(0, 25 - errors.length));
        eventIds.push(...s.newMatchEventIds);
        createdIds.push(...s.createdIds);
        await db.opportunitySyncRun.update({
          where: { id: run.id },
          data: { pagesFetched: totals.pages, fetched: totals.fetched },
        });
      }
    }
  } catch (err) {
    fatal = err instanceof Error ? err.message : String(err);
    logger.error({ orgId, runId: run.id, err: fatal }, "SAM.gov sync failed");
  }
  const status = fatal
    ? totals.created + totals.updated + totals.unchanged > 0
      ? "PARTIAL"
      : "FAILED"
    : totals.failed
      ? "PARTIAL"
      : "SUCCEEDED";
  const finished = await db.opportunitySyncRun.update({
    where: { id: run.id },
    data: {
      status,
      pagesFetched: totals.pages,
      fetched: totals.fetched,
      created: totals.created,
      updated: totals.updated,
      unchanged: totals.unchanged,
      failed: totals.failed,
      error: fatal,
      details: errors.length ? { errors } : undefined,
      finishedAt: new Date(),
      // Only advance the incremental cursor when the whole window was processed.
      ...(fatal ? { windowTo: null } : {}),
    },
  });
  if (!fatal)
    await db.providerConfig.upsert({
      where: { orgId_source: { orgId, source: "SAM_GOV" } },
      create: { orgId, source: "SAM_GOV", enabled: true, lastSuccessAt: new Date() },
      update: { lastSuccessAt: new Date() },
    });
  for (const id of eventIds) await dispatchEvent(id);
  if (createdIds.length) await notifySavedSearchMatches(orgId, createdIds);
  if (status === "FAILED") {
    await notify({
      orgId,
      roles: ["ADMIN"],
      type: "SYNC_FAILED",
      title: "SAM.gov synchronization failed",
      body: fatal ?? undefined,
      link: "/app/opportunities/sync",
      dedupeKey: `sync-failed:${run.id}`,
    });
  }
  return finished;
}
