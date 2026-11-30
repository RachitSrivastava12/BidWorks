import type { Role } from "@prisma/client";
import { db } from "@/lib/db";
import { queueEmail } from "../email/service";

export interface NotifyInput {
  orgId: string;
  userIds?: string[];
  roles?: Role[];
  type: string;
  title: string;
  body?: string;
  link?: string;
  dedupeKey?: string;
}

/** Create in-app notifications (and optional emails) honouring each user's preferences. */
export async function notify(input: NotifyInput): Promise<number> {
  const members = await db.membership.findMany({
    where: {
      orgId: input.orgId,
      OR: [
        ...(input.userIds?.length ? [{ userId: { in: input.userIds } }] : []),
        ...(input.roles?.length ? [{ role: { in: input.roles } }] : []),
      ],
    },
    include: { user: { select: { id: true, email: true, isActive: true } } },
  });
  if (!input.userIds?.length && !input.roles?.length) return 0;
  const prefs = await db.notificationPreference.findMany({
    where: { orgId: input.orgId, eventType: input.type, userId: { in: members.map((m) => m.userId) } },
  });
  let created = 0;
  for (const m of members) {
    if (!m.user.isActive) continue;
    const pref = prefs.find((p) => p.userId === m.userId);
    const dedupeKey = input.dedupeKey ? `${input.dedupeKey}:${m.userId}` : null;
    if (pref?.inApp !== false) {
      if (dedupeKey) {
        const res = await db.notification.createMany({
          data: [
            {
              orgId: input.orgId,
              userId: m.userId,
              type: input.type,
              title: input.title,
              body: input.body,
              link: input.link,
              dedupeKey,
            },
          ],
          skipDuplicates: true,
        });
        created += res.count;
      } else {
        await db.notification.create({
          data: {
            orgId: input.orgId,
            userId: m.userId,
            type: input.type,
            title: input.title,
            body: input.body,
            link: input.link,
          },
        });
        created++;
      }
    }
    if (pref?.email) {
      await queueEmail(input.orgId, {
        to: m.user.email,
        subject: input.title,
        text: `${input.body ?? input.title}\n\n${input.link ? `Open in BidWorks: ${process.env.APP_URL ?? ""}${input.link}` : ""}`,
        dedupeKey: dedupeKey ? `notif:${dedupeKey}` : undefined,
      });
    }
  }
  return created;
}

export const NOTIFICATION_TYPES = [
  { type: "NEW_MATCHING_OPPORTUNITY", label: "New matching opportunities" },
  { type: "BID_DEADLINE_APPROACHING", label: "Bid deadlines approaching" },
  { type: "BID_AWARDED", label: "Bids awarded" },
  { type: "BID_LOST", label: "Bids lost" },
  { type: "MILESTONE_APPROACHING", label: "Project milestones approaching" },
  { type: "SUBMITTAL_OVERDUE", label: "Overdue submittals" },
  { type: "CHANGE_ORDER_APPROVED", label: "Change orders approved" },
  { type: "CERTIFICATION_EXPIRING", label: "Certifications & insurance expiring" },
  { type: "BUDGET_THRESHOLD_EXCEEDED", label: "Budget thresholds exceeded" },
  { type: "TASK_ASSIGNED", label: "Tasks assigned to me" },
  { type: "SYNC_FAILED", label: "Integration & sync failures" },
] as const;
