import Link from "next/link";
import type { Metadata } from "next";
import { Bell } from "lucide-react";
import { db } from "@/lib/db";
import { requireSession } from "@/server/session";
import { formatDateTime, titleCase } from "@/lib/utils";
import { EmptyState, PageHeader } from "@/components/app/primitives";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { ActionButton } from "@/components/ui/form";
import { markNotificationsReadAction } from "../shell-actions";

export const metadata: Metadata = { title: "Notifications" };

export default async function NotificationsPage() {
  const { ctx } = await requireSession();
  const items = await db.notification.findMany({
    where: { orgId: ctx.orgId, userId: ctx.userId },
    orderBy: { createdAt: "desc" },
    take: 200,
  });
  const unread = items.filter((n) => !n.readAt).length;
  return (
    <>
      <PageHeader
        title="Notifications"
        description={
          <>
            {unread} unread · configure what you receive in{" "}
            <Link href="/app/settings?tab=notifications" className="text-navy-600 hover:underline">
              notification preferences
            </Link>
          </>
        }
        actions={
          unread ? (
            <ActionButton action={markNotificationsReadAction} variant="outline" success="All marked read">
              Mark all read
            </ActionButton>
          ) : null
        }
      />
      <Card>
        {items.length === 0 ? (
          <EmptyState icon={<Bell />} title="You're all caught up" />
        ) : (
          <ul className="divide-y">
            {items.map((n) => (
              <li
                key={n.id}
                className={`flex items-start justify-between gap-3 px-4 py-3 ${n.readAt ? "" : "bg-navy-50/40"}`}
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    {!n.readAt ? (
                      <span className="bg-accent size-2 rounded-full" aria-label="Unread" />
                    ) : null}
                    {n.link ? (
                      <Link href={n.link} className="text-[13px] font-medium hover:underline">
                        {n.title}
                      </Link>
                    ) : (
                      <span className="text-[13px] font-medium">{n.title}</span>
                    )}
                  </div>
                  {n.body ? <p className="text-muted-foreground mt-0.5 text-xs">{n.body}</p> : null}
                  <div className="text-muted-foreground mt-1 flex items-center gap-2 text-[11px]">
                    <Badge>{titleCase(n.type)}</Badge> {formatDateTime(n.createdAt)}
                  </div>
                </div>
                {!n.readAt ? (
                  <ActionButton
                    action={markNotificationsReadAction}
                    fields={{ id: n.id }}
                    variant="ghost"
                    size="sm"
                  >
                    Mark read
                  </ActionButton>
                ) : null}
              </li>
            ))}
          </ul>
        )}
      </Card>
    </>
  );
}
