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
      <a
        href="#app-main"
        className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-[60] focus:rounded-md focus:bg-white focus:px-3 focus:py-2 focus:shadow"
      >
        Skip to content
      </a>
      <Sidebar orgName={s.org.name} isDemo={s.org.isDemo} />
      <div className="lg:pl-60">
        <header className="bg-surface/90 supports-[backdrop-filter]:bg-surface/75 sticky top-0 z-20 flex h-14 items-center justify-end gap-1 border-b px-4 backdrop-blur sm:px-6">
          <Link
            href="/app/notifications"
            className="hover:bg-muted hover:text-foreground relative rounded-md p-2 text-slate-600"
            aria-label={`Notifications${unread ? ` (${unread} unread)` : ""}`}
          >
            <Bell className="size-[18px]" />
            {unread ? (
              <span className="bg-accent tabular ring-surface absolute top-0.5 right-0.5 min-w-4 rounded-full px-1 text-center text-[10px] leading-4 font-semibold text-white ring-2">
                {unread > 99 ? "99+" : unread}
              </span>
            ) : null}
          </Link>
          <div className="bg-border mx-2 h-6 w-px" aria-hidden />
          <div className="flex items-center gap-2.5">
            <span
              className="bg-navy-100 text-navy-800 grid size-8 place-items-center rounded-full text-[11.5px] font-semibold"
              aria-hidden
            >
              {initials(s.user.name)}
            </span>
            <div className="hidden leading-tight sm:block">
              <div className="text-foreground text-[13px] font-medium">{s.user.name}</div>
              <div className="text-muted-foreground text-[11.5px]">
                {ROLE_LABELS[s.ctx.role]} · {s.org.name}
              </div>
            </div>
          </div>
          <form action={signOutAction}>
            <button
              type="submit"
              className="hover:bg-muted hover:text-foreground ml-1 rounded-md p-2 text-slate-600"
              aria-label="Sign out"
              title="Sign out"
            >
              <LogOut className="size-4" />
            </button>
          </form>
        </header>
        <main id="app-main" className="mx-auto w-full max-w-[1600px] px-4 py-6 sm:px-6 lg:px-8">
          {children}
        </main>
      </div>
    </div>
  );
}
