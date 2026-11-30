import Link from "next/link";
import { Bell, LogOut } from "lucide-react";
import { db } from "@/lib/db";
import { requireSession } from "@/server/session";
import { ROLE_LABELS } from "@/server/auth/rbac";
import { Sidebar } from "@/components/app/sidebar";
import { initials } from "@/lib/utils";
import { signOutAction } from "./shell-actions";

export const dynamic = "force-dynamic";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const s = await requireSession();
  const unread = await db.notification.count({
    where: { orgId: s.ctx.orgId, userId: s.user.id, readAt: null },
  });
  return (
    <div className="min-h-screen">
      <Sidebar orgName={s.org.name} isDemo={s.org.isDemo} />
      <div className="lg:pl-56">
        <header className="bg-surface/95 sticky top-0 z-20 flex h-12 items-center justify-end gap-2 border-b px-4 backdrop-blur">
          <Link
            href="/app/notifications"
            className="text-charcoal hover:bg-muted relative rounded-md p-1.5"
            aria-label={`Notifications${unread ? ` (${unread} unread)` : ""}`}
          >
            <Bell className="size-[18px]" />
            {unread ? (
              <span className="bg-accent tabular absolute -top-0.5 -right-0.5 min-w-4 rounded-full px-1 text-center text-[10px] leading-4 font-semibold text-white">
                {unread > 99 ? "99+" : unread}
              </span>
            ) : null}
          </Link>
          <div className="bg-border mx-1 h-5 w-px" />
          <div className="flex items-center gap-2">
            <span
              className="bg-navy-100 text-navy-800 grid size-7 place-items-center rounded-full text-[11px] font-semibold"
              aria-hidden
            >
              {initials(s.user.name)}
            </span>
            <div className="hidden leading-tight sm:block">
              <div className="text-[13px] font-medium">{s.user.name}</div>
              <div className="text-muted-foreground text-[11px]">{ROLE_LABELS[s.ctx.role]}</div>
            </div>
          </div>
          <form action={signOutAction}>
            <button
              type="submit"
              className="text-muted-foreground hover:bg-muted hover:text-foreground ml-1 rounded-md p-1.5"
              aria-label="Sign out"
              title="Sign out"
            >
              <LogOut className="size-4" />
            </button>
          </form>
        </header>
        <main className="mx-auto max-w-[1440px] px-4 py-5 sm:px-6">{children}</main>
      </div>
    </div>
  );
}
