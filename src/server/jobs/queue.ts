import { PgBoss } from "pg-boss";
import { logger } from "@/lib/logger";

/**
 * Job names. The database tables (AutomationEvent, EmailOutbox, WebhookDelivery, ...) are the
 * source of truth (transactional outbox); pg-boss jobs are the delivery mechanism, and a periodic
 * sweeper re-enqueues anything left unprocessed, so a lost enqueue never loses work.
 */
export const JOBS = {
  automationProcess: "automation-process",
  emailSend: "email-send",
  webhookDeliver: "webhook-deliver",
  opportunitySync: "opportunity-sync",
  scanDeadlines: "scan-deadlines",
  outboxSweep: "outbox-sweep",
  documentGenerate: "document-generate",
  accountingSync: "accounting-sync",
} as const;
export type JobName = (typeof JOBS)[keyof typeof JOBS];

/**
 * pg-boss uses node-postgres, which does not understand Prisma's `schema` parameter. Remove only that
 * parameter and keep the rest (e.g. `sslmode=require` on managed databases).
 */
export function pgBossConnectionString(databaseUrl: string): string {
  const u = new URL(databaseUrl);
  u.searchParams.delete("schema");
  return u.toString();
}

const g = globalThis as unknown as { __boss?: Promise<PgBoss> };

export function queueDisabled() {
  return process.env.BIDWORKS_DISABLE_QUEUE === "1";
}

/** Producer-side boss (no maintenance/scheduling) for the web process. */
export function getBoss(opts: { worker?: boolean } = {}): Promise<PgBoss> {
  if (!g.__boss) {
    g.__boss = (async () => {
      const boss = new PgBoss({
        connectionString: pgBossConnectionString(process.env.DATABASE_URL!),
        schema: "pgboss",
        ...(opts.worker ? {} : { supervise: false, schedule: false }),
      });
      boss.on("error", (err: unknown) => logger.error({ err }, "pg-boss error"));
      await boss.start();
      for (const name of Object.values(JOBS)) {
        if (!(await boss.getQueue(name))) {
          await boss.createQueue(name, {
            retryLimit: 5,
            retryDelay: 15,
            retryBackoff: true,
            retryDelayMax: 3600,
            expireInSeconds: 900,
          });
        }
      }
      return boss;
    })().catch((err) => {
      g.__boss = undefined;
      throw err;
    });
  }
  return g.__boss;
}

/**
 * Enqueue a job. Failures are logged, not thrown: the outbox sweeper guarantees eventual processing.
 */
export async function enqueue(
  name: JobName,
  data: Record<string, unknown>,
  options: { singletonKey?: string; startAfter?: number | Date; retryLimit?: number } = {},
): Promise<string | null> {
  if (queueDisabled()) return null;
  try {
    const boss = await getBoss();
    return await boss.send(name, data, options);
  } catch (err) {
    logger.warn({ err, job: name }, "enqueue failed; sweeper will retry");
    return null;
  }
}
