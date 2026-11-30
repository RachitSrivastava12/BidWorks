"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import {
  BarChart3,
  Building2,
  Calculator,
  Calendar,
  FileText,
  FolderKanban,
  Gauge,
  HardHat,
  Menu,
  Plug,
  Search,
  Settings,
  ShieldCheck,
  Users,
  Workflow,
  X,
} from "lucide-react";
import { cn } from "@/lib/utils";
import type { LucideIcon } from "lucide-react";

type NavItem = { href: string; label: string; icon: LucideIcon; exact?: boolean };

export const NAV_GROUPS: { label: string | null; items: NavItem[] }[] = [
  { label: null, items: [{ href: "/app", label: "Overview", icon: Gauge, exact: true }] },
  {
    label: "Pursuit",
    items: [
      { href: "/app/opportunities", label: "Opportunities", icon: Search },
      { href: "/app/bids", label: "Bid Pipeline", icon: FolderKanban },
      { href: "/app/estimates", label: "Estimates", icon: Calculator },
    ],
  },
  {
    label: "Delivery",
    items: [
      { href: "/app/projects", label: "Projects", icon: HardHat },
      { href: "/app/subcontractors", label: "Subcontractors", icon: Users },
      { href: "/app/documents", label: "Documents", icon: FileText },
      { href: "/app/compliance", label: "Compliance", icon: ShieldCheck },
    ],
  },
  {
    label: "Business",
    items: [
      { href: "/app/crm", label: "CRM", icon: Building2 },
      { href: "/app/calendar", label: "Calendar", icon: Calendar },
      { href: "/app/analytics", label: "Analytics", icon: BarChart3 },
    ],
  },
  {
    label: "Platform",
    items: [
      { href: "/app/automations", label: "Automations", icon: Workflow },
      { href: "/app/integrations", label: "Integrations", icon: Plug },
      { href: "/app/settings", label: "Settings", icon: Settings },
    ],
  },
];

export const NAV = NAV_GROUPS.flatMap((g) => g.items);

function NavLinks({ onNavigate }: { onNavigate?: () => void }) {
  const path = usePathname();
  return (
    <div className="space-y-5">
      {NAV_GROUPS.map((g, gi) => (
        <div key={gi}>
          {g.label ? (
            <p className="text-navy-100/45 mb-1.5 px-2.5 text-[10.5px] font-semibold tracking-[0.12em] uppercase">
              {g.label}
            </p>
          ) : null}
          <ul className="space-y-0.5">
            {g.items.map((n) => {
              const active = n.exact ? path === n.href : path === n.href || path.startsWith(`${n.href}/`);
              return (
                <li key={n.href}>
                  <Link
                    href={n.href}
                    onClick={onNavigate}
                    aria-current={active ? "page" : undefined}
                    className={cn(
                      "relative flex items-center gap-2.5 rounded-md px-2.5 py-[7px] text-[13.5px] transition-colors focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-white",
                      active
                        ? "bg-white/[0.09] font-medium text-white"
                        : "text-navy-100/75 hover:bg-white/[0.05] hover:text-white",
                    )}
                  >
                    {active ? (
                      <span
                        aria-hidden
                        className="bg-accent absolute top-1.5 bottom-1.5 -left-2 w-[3px] rounded-r"
                      />
                    ) : null}
                    <n.icon
                      className={cn("size-4 shrink-0", active ? "text-orange-500" : "text-navy-100/50")}
                      aria-hidden
                    />
                    {n.label}
                  </Link>
                </li>
              );
            })}
          </ul>
        </div>
      ))}
    </div>
  );
}

function Brand({ orgName }: { orgName: string }) {
  return (
    <Link
      href="/app"
      className="flex items-center gap-2.5 rounded-md px-2.5 focus-visible:outline-2 focus-visible:outline-white"
    >
      <span className="bg-accent grid size-8 shrink-0 place-items-center rounded-md text-[13px] font-bold text-white shadow-sm">
        B
      </span>
      <span className="min-w-0 leading-tight">
        <span className="block text-[14px] font-semibold text-white">BidWorks</span>
        <span className="text-navy-100/65 block truncate text-[11.5px]">{orgName}</span>
      </span>
    </Link>
  );
}

export function Sidebar({ orgName, isDemo }: { orgName: string; isDemo: boolean }) {
  const path = usePathname();
  const [openFor, setOpenFor] = useState<string | null>(null);
  const open = openFor === path; // closes on navigation
  const closeRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!open) return;
    closeRef.current?.focus();
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpenFor(null);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);
  const demo = isDemo ? (
    <p className="text-navy-100/70 mx-3 rounded-md border border-white/10 bg-white/[0.03] px-2.5 py-2 text-[11px] leading-snug">
      Demo organization — all data is fictional.
    </p>
  ) : null;
  return (
    <>
      <aside className="bg-navy-950 fixed inset-y-0 left-0 z-30 hidden w-60 flex-col border-r border-white/5 pt-4 pb-3 lg:flex">
        <Brand orgName={orgName} />
        <nav aria-label="Main" className="mt-6 flex-1 overflow-y-auto px-3 pb-4">
          <NavLinks />
        </nav>
        {demo}
      </aside>
      <button
        className="text-charcoal hover:bg-muted fixed top-2 left-3 z-40 rounded-md p-2 lg:hidden"
        aria-label="Open navigation"
        aria-expanded={open}
        onClick={() => setOpenFor(path)}
      >
        <Menu className="size-5" />
      </button>
      {open ? (
        <div className="fixed inset-0 z-50 lg:hidden" role="dialog" aria-modal="true" aria-label="Navigation">
          <div className="absolute inset-0 bg-slate-950/50" onClick={() => setOpenFor(null)} />
          <div className="bg-navy-950 absolute inset-y-0 left-0 flex w-72 max-w-[85vw] flex-col pt-4 pb-3 shadow-2xl">
            <div className="flex items-center justify-between pr-3">
              <Brand orgName={orgName} />
              <button
                ref={closeRef}
                aria-label="Close navigation"
                className="rounded-md p-1.5 text-white/80 hover:bg-white/10"
                onClick={() => setOpenFor(null)}
              >
                <X className="size-5" />
              </button>
            </div>
            <nav aria-label="Main mobile" className="mt-6 flex-1 overflow-y-auto px-3 pb-4">
              <NavLinks onNavigate={() => setOpenFor(null)} />
            </nav>
            {demo}
          </div>
        </div>
      ) : null}
    </>
  );
}
