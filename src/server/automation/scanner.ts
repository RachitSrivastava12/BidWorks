import { db } from "@/lib/db";
import { logger } from "@/lib/logger";
import { OPEN_STAGES } from "../bids/state-machine";
import { notify } from "../notifications/service";
import { dispatchEvent, recordEvent } from "./events";
import { BID_REMINDER_WINDOWS, CERT_WINDOWS, daysLeft, MILESTONE_WINDOWS, reminderWindow } from "./deadlines";
import { checkBudgetThreshold } from "../services/projects";
import { enqueue, JOBS } from "../jobs/queue";

/**
 * Periodic scan producing time-based events. Every event has a deterministic dedupe key
 * (entity + window), so re-running the scan never produces duplicate reminders.
 */
export async function scanDeadlines(now = new Date()) {
  const created: string[] = [];
  const emit = async (...args: Parameters<typeof recordEvent>) => {
    const r = await recordEvent(...args);
    if (r.created) created.push(r.id);
  };

  const bids = await db.bid.findMany({
    where: { stage: { in: OPEN_STAGES }, dueAt: { gte: now, lte: new Date(now.getTime() + 8 * 86_400_000) } },
  });
  for (const b of bids) {
    const w = reminderWindow(b.dueAt, BID_REMINDER_WINDOWS, now);
    if (w === null) continue;
    const dl = daysLeft(b.dueAt!, now);
    await emit({
      orgId: b.orgId,
      trigger: "BID_DEADLINE_APPROACHING",
      entityType: "Bid",
      entityId: b.id,
      dedupeKey: `bid-deadline:${b.id}:${b.dueAt!.toISOString()}:${w}d`,
      payload: {
        title: `${b.title} is due in ${dl} day(s)`,
        agency: b.agencyName,
        bidId: b.id,
        ownerId: b.ownerId,
        daysUntil: dl,
        dueAt: b.dueAt!.toISOString(),
        link: `/app/bids/${b.id}`,
        summary: `${b.solicitationNumber ?? ""} due ${b.dueAt!.toISOString().slice(0, 10)}`,
      },
    });
    if (b.ownerId)
      await notify({
        orgId: b.orgId,
        userIds: [b.ownerId],
        type: "BID_DEADLINE_APPROACHING",
        title: `Bid due in ${dl} day(s): ${b.title}`,
        link: `/app/bids/${b.id}`,
        dedupeKey: `bid-deadline:${b.id}:${b.dueAt!.toISOString()}:${w}d`,
      });
  }

  const milestones = await db.milestone.findMany({
    where: {
      status: { not: "COMPLETE" },
      dueDate: { gte: now, lte: new Date(now.getTime() + 8 * 86_400_000) },
    },
    include: { project: true },
  });
  for (const m of milestones) {
    const w = reminderWindow(m.dueDate, MILESTONE_WINDOWS, now);
    if (w === null) continue;
    const dl = daysLeft(m.dueDate, now);
    await emit({
      orgId: m.project.orgId,
      trigger: "MILESTONE_APPROACHING",
      entityType: "Milestone",
      entityId: m.id,
      dedupeKey: `milestone:${m.id}:${m.dueDate.toISOString()}:${w}d`,
      payload: {
        title: `${m.project.number}: "${m.name}" due in ${dl} day(s)`,
        projectId: m.projectId,
        ownerId: m.project.pmId,
        daysUntil: dl,
        link: `/app/projects/${m.projectId}?tab=schedule`,
      },
    });
  }

  const submittals = await db.submittal.findMany({
    where: { dueDate: { lt: now }, status: { notIn: ["APPROVED", "APPROVED_AS_NOTED"] } },
    include: { project: true },
  });
  for (const s of submittals) {
    await emit({
      orgId: s.orgId,
      trigger: "SUBMITTAL_OVERDUE",
      entityType: "Submittal",
      entityId: s.id,
      dedupeKey: `submittal-overdue:${s.id}:${s.dueDate!.toISOString()}:rev${s.currentRevision}`,
      payload: {
        title: `Submittal ${s.number} on ${s.project.number} is overdue`,
        projectId: s.projectId,
        ownerId: s.project.pmId,
        daysUntil: daysLeft(s.dueDate!, now),
        link: `/app/projects/${s.projectId}?tab=submittals`,
      },
    });
  }

  const horizon = new Date(now.getTime() + 61 * 86_400_000);
  const certs = await db.certification.findMany({
    where: { expiresAt: { gte: now, lte: horizon } },
    include: { company: true },
  });
  const policies = await db.insurancePolicy.findMany({
    where: { expiresAt: { gte: now, lte: horizon } },
    include: { company: true },
  });
  for (const c of [
    ...certs.map((c) => ({ ...c, label: c.name, type: "Certification" })),
    ...policies.map((p) => ({ ...p, label: `${p.policyType} insurance`, type: "InsurancePolicy" })),
  ]) {
    const w = reminderWindow(c.expiresAt, CERT_WINDOWS, now);
    if (w === null) continue;
    const owner = c.company ? c.company.name : "Your organization";
    await emit({
      orgId: c.orgId,
      trigger: "CERTIFICATION_EXPIRING",
      entityType: c.type,
      entityId: c.id,
      dedupeKey: `cert-expiring:${c.type}:${c.id}:${c.expiresAt!.toISOString()}:${w}d`,
      payload: {
        title: `${owner}: ${c.label} expires in ${daysLeft(c.expiresAt!, now)} day(s)`,
        daysUntil: daysLeft(c.expiresAt!, now),
        link: c.companyId ? `/app/crm/${c.companyId}` : "/app/compliance",
      },
    });
  }

  const projects = await db.project.findMany({
    where: { status: { not: "COMPLETED" } },
    select: { id: true, orgId: true },
  });
  for (const p of projects) await checkBudgetThreshold(p.orgId, p.id);

  for (const id of created) await dispatchEvent(id);
  logger.info({ created: created.length }, "deadline scan complete");
  return created.length;
}

/** Re-enqueue outbox records that were never picked up (lost enqueue, crashed worker). */
export async function sweepOutbox(now = new Date()) {
  const cutoff = new Date(now.getTime() - 60_000);
  const [events, emails, hooks] = await Promise.all([
    db.automationEvent.findMany({
      where: { processedAt: null, createdAt: { lt: cutoff } },
      take: 200,
      select: { id: true },
    }),
    db.emailOutbox.findMany({
      where: { status: "QUEUED", createdAt: { lt: cutoff } },
      take: 200,
      select: { id: true },
    }),
    db.webhookDelivery.findMany({
      where: {
        OR: [
          { status: "PENDING", createdAt: { lt: cutoff } },
          { status: "RETRYING", nextAttemptAt: { lte: now } },
        ],
      },
      take: 200,
      select: { id: true },
    }),
  ]);
  for (const e of events) await enqueue(JOBS.automationProcess, { eventId: e.id }, { singletonKey: e.id });
  for (const e of emails) await enqueue(JOBS.emailSend, { emailId: e.id }, { singletonKey: e.id });
  for (const h of hooks) await enqueue(JOBS.webhookDeliver, { deliveryId: h.id }, { singletonKey: h.id });
  return { events: events.length, emails: emails.length, webhooks: hooks.length };
}
