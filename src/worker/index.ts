/**
 * BidWorks background worker (separate process): `pnpm worker`.
 * Consumes pg-boss queues and runs scheduled scans. Graceful shutdown on SIGTERM/SIGINT.
 */
import "./process-name"; // must be first: labels structured logs from this process
import type { Job } from "pg-boss";
import { db } from "@/lib/db";
import { env } from "@/lib/env";
import { logger } from "@/lib/logger";
import { getBoss, JOBS } from "@/server/jobs/queue";
import { processEvent } from "@/server/automation/engine";
import { deliverEmail } from "@/server/email/service";
import { deliverWebhook } from "@/server/automation/webhooks";
import { runSamSync } from "@/server/opportunities/sync";
import { scanDeadlines, sweepOutbox } from "@/server/automation/scanner";
import { generateDocument } from "@/server/documents/generate";
import { systemCtx } from "@/server/context";
import type { DocumentKind } from "@prisma/client";

type Data = Record<string, unknown>;

function handler<T extends Data>(name: string, fn: (data: T) => Promise<unknown>) {
  return async (jobs: Job<T>[]) => {
    for (const job of jobs) {
      const started = Date.now();
      try {
        await fn(job.data);
        logger.info({ job: name, id: job.id, ms: Date.now() - started }, "job completed");
      } catch (err) {
        logger.error(
          { job: name, id: job.id, err: err instanceof Error ? err.message : String(err) },
          "job failed",
        );
        throw err; // pg-boss retries with backoff and records the failure
      }
    }
  };
}

async function main() {
  env();
  const boss = await getBoss({ worker: true });
  await boss.work(
    JOBS.automationProcess,
    { batchSize: 5 },
    handler<{ eventId: string }>(JOBS.automationProcess, (d) => processEvent(d.eventId)),
  );
  await boss.work(
    JOBS.emailSend,
    { batchSize: 5 },
    handler<{ emailId: string }>(JOBS.emailSend, (d) => deliverEmail(d.emailId)),
  );
  await boss.work(
    JOBS.webhookDeliver,
    { batchSize: 5 },
    handler<{ deliveryId: string }>(JOBS.webhookDeliver, (d) => deliverWebhook(d.deliveryId)),
  );
  await boss.work(
    JOBS.documentGenerate,
    handler<{ orgId: string; kind: DocumentKind; ref: string }>(JOBS.documentGenerate, (d) =>
      generateDocument(systemCtx(d.orgId), d.kind, d.ref),
    ),
  );
  await boss.work(
    JOBS.scanDeadlines,
    handler(JOBS.scanDeadlines, () => scanDeadlines()),
  );
  await boss.work(
    JOBS.outboxSweep,
    handler(JOBS.outboxSweep, () => sweepOutbox()),
  );
  await boss.work(
    JOBS.opportunitySync,
    handler<{ orgId?: string; triggeredById?: string; manual?: boolean }>(JOBS.opportunitySync, async (d) => {
      const orgIds = d.orgId
        ? [d.orgId]
        : (
            await db.providerConfig.findMany({
              where: { source: "SAM_GOV", enabled: true },
              select: { orgId: true },
            })
          ).map((c) => c.orgId);
      for (const orgId of orgIds) {
        try {
          await runSamSync(orgId, {
            trigger: d.manual ? "MANUAL" : "SCHEDULED",
            triggeredById: d.triggeredById ?? null,
          });
        } catch (err) {
          logger.warn({ orgId, err: err instanceof Error ? err.message : String(err) }, "sam sync skipped");
          if (d.orgId) throw err;
        }
      }
    }),
  );
  await boss.schedule(JOBS.scanDeadlines, "15 * * * *");
  await boss.schedule(JOBS.outboxSweep, "*/2 * * * *");
  await boss.schedule(JOBS.opportunitySync, env().SYNC_CRON, {});
  logger.info("worker started");

  let stopping = false;
  const shutdown = async (signal: string) => {
    if (stopping) return;
    stopping = true;
    logger.info({ signal }, "worker shutting down (waiting for in-flight jobs)");
    try {
      await boss.stop({ graceful: true, timeout: 30_000 });
      await db.$disconnect();
    } finally {
      process.exit(0);
    }
  };
  process.on("SIGTERM", () => void shutdown("SIGTERM"));
  process.on("SIGINT", () => void shutdown("SIGINT"));
}

main().catch((err) => {
  logger.fatal({ err }, "worker failed to start");
  process.exit(1);
});
