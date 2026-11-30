"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import {
  BarChart3,
  Bell,
  Building2,
  Calendar,
  ClipboardCheck,
  FileText,
  FolderKanban,
  Gauge,
  HardHat,
  Plug,
  Search,
  Settings,
  ShieldCheck,
  Workflow,
  Calculator,
  Menu,
  X,
  Users,
} from "lucide-react";
import { cn } from "@/lib/utils";

export const NAV = [
  { href: "/app", label: "Overview", icon: Gauge, exact: true },
  { href: "/app/opportunities", label: "Opportunities", icon: Search },
  { href: "/app/bids", label: "Bid Pipeline", icon: FolderKanban },
  { href: "/app/estimates", label: "Estimates", icon: Calculator },
  { href: "/app/projects", label: "Projects", icon: HardHat },
  { href: "/app/crm", label: "CRM", icon: Building2 },
  { href: "/app/subcontractors", label: "Subcontractors", icon: Users },
  { href: "/app/documents", label: "Documents", icon: FileText },
  { href: "/app/compliance", label: "Compliance", icon: ShieldCheck },
  { href: "/app/calendar", label: "Calendar", icon: Calendar },
  { href: "/app/analytics", label: "Analytics", icon: BarChart3 },
  { href: "/app/automations", label: "Automations", icon: Workflow },
  { href: "/app/integrations", label: "Integrations", icon: Plug },
  { href: "/app/settings", label: "Settings", icon: Settings },
];

function NavLinks({ onNavigate }: { onNavigate?: () => void }) {
  const path = usePathname();
  return (
    <ul className="space-y-0.5">
      {NAV.map((n) => {
        const active = n.exact ? path === n.href : path === n.href || path.startsWith(`${n.href}/`);
        return (
          <li key={n.href}>
            <Link
              href={n.href}
              onClick={onNavigate}
              aria-current={active ? "page" : undefined}
              className={cn(
                "flex items-center gap-2.5 rounded-md px-2.5 py-1.5 text-[13px] transition-colors",
                active
                  ? "bg-white/10 font-medium text-white"
                  : "text-navy-100/80 hover:bg-white/5 hover:text-white",
              )}
            >
              <n.icon className={cn("size-4", active ? "text-accent" : "text-navy-100/60")} aria-hidden />
              {n.label}
            </Link>
          </li>
        );
      })}
    </ul>
  );
}

export function Sidebar({ orgName, isDemo }: { orgName: string; isDemo: boolean }) {
  const [open, setOpen] = useState(false);
  const brand = (
    <div className="flex items-center gap-2 px-2.5">
      <span className="bg-accent grid size-7 place-items-center rounded text-[13px] font-bold text-white">
        B
      </span>
      <div className="min-w-0 leading-tight">
        <div className="text-[13px] font-semibold text-white">BidWorks</div>
        <div className="text-navy-100/70 truncate text-[11px]">{orgName}</div>
      </div>
    </div>
  );
  return (
    <>
      <aside className="bg-navy-900 fixed inset-y-0 left-0 z-30 hidden w-56 flex-col py-4 lg:flex">
        {brand}
        <nav aria-label="Main" className="mt-5 flex-1 overflow-y-auto px-2">
          <NavLinks />
        </nav>
        {isDemo ? (
          <p className="text-navy-100/70 mx-3 rounded border border-white/10 px-2 py-1.5 text-[11px]">
            Demo organization — all data is fictional.
          </p>
        ) : null}
      </aside>
      <button
        className="text-charcoal hover:bg-muted fixed top-2.5 left-3 z-40 rounded-md p-1.5 lg:hidden"
        aria-label="Open navigation"
        onClick={() => setOpen(true)}
      >
        <Menu className="size-5" />
      </button>
      {open ? (
        <div className="fixed inset-0 z-50 lg:hidden" role="dialog" aria-modal="true" aria-label="Navigation">
          <div className="absolute inset-0 bg-slate-950/40" onClick={() => setOpen(false)} />
          <div className="bg-navy-900 absolute inset-y-0 left-0 flex w-64 flex-col py-4">
            <div className="flex items-center justify-between pr-3">
              {brand}
              <button
                aria-label="Close navigation"
                className="rounded p-1 text-white/80 hover:bg-white/10"
                onClick={() => setOpen(false)}
              >
                <X className="size-5" />
              </button>
            </div>
            <nav aria-label="Main mobile" className="mt-5 flex-1 overflow-y-auto px-2">
              <NavLinks onNavigate={() => setOpen(false)} />
            </nav>
          </div>
        </div>
      ) : null}
    </>
  );
}

export { Bell, ClipboardCheck };
