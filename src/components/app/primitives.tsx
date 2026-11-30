import Link from "next/link";
import * as React from "react";
import { ChevronRight, Lock } from "lucide-react";
import { cn } from "@/lib/utils";
import { Badge, type Tone } from "@/components/ui/badge";

export function PageHeader({
  title,
  description,
  actions,
  breadcrumbs,
}: {
  title: React.ReactNode;
  description?: React.ReactNode;
  actions?: React.ReactNode;
  breadcrumbs?: { label: string; href?: string }[];
}) {
  return (
    <header className="border-border/70 mb-6 flex flex-col gap-4 border-b pb-5 xl:flex-row xl:items-end xl:justify-between">
      <div className="min-w-0">
        {breadcrumbs?.length ? (
          <nav aria-label="Breadcrumb" className="mb-2">
            <ol className="text-muted-foreground flex flex-wrap items-center gap-1 text-[12.5px]">
              {breadcrumbs.map((b, i) => (
                <li key={i} className="flex min-w-0 items-center gap-1">
                  {b.href ? (
                    <Link href={b.href} className="hover:text-foreground truncate rounded hover:underline">
                      {b.label}
                    </Link>
                  ) : (
                    <span aria-current="page" className="text-foreground/80 truncate">
                      {b.label}
                    </span>
                  )}
                  {i < breadcrumbs.length - 1 ? (
                    <ChevronRight aria-hidden className="size-3.5 shrink-0 text-slate-400" />
                  ) : null}
                </li>
              ))}
            </ol>
          </nav>
        ) : null}
        <h1 className="text-foreground text-[22px] leading-tight font-semibold tracking-[-0.015em] text-balance sm:text-2xl">
          {title}
        </h1>
        {description ? (
          <div className="text-muted-foreground mt-1.5 max-w-3xl text-[13.5px] leading-relaxed">
            {description}
          </div>
        ) : null}
      </div>
      {actions ? (
        <div className="flex min-w-0 flex-wrap items-center gap-2 xl:max-w-[62%] xl:justify-end">
          {actions}
        </div>
      ) : null}
    </header>
  );
}

export function EmptyState({
  title,
  description,
  action,
  icon,
}: {
  title: string;
  description?: string;
  action?: React.ReactNode;
  icon?: React.ReactNode;
}) {
  return (
    <div className="m-4 flex flex-col items-center justify-center rounded-lg border border-dashed border-slate-300 bg-slate-50/60 px-6 py-12 text-center">
      {icon ? (
        <div className="ring-border mb-3 rounded-full bg-white p-3 text-slate-500 shadow-sm ring-1 [&_svg]:size-5">
          {icon}
        </div>
      ) : null}
      <p className="text-foreground text-sm font-semibold">{title}</p>
      {description ? (
        <p className="text-muted-foreground mt-1 max-w-md text-[13px] leading-relaxed">{description}</p>
      ) : null}
      {action ? <div className="mt-4">{action}</div> : null}
    </div>
  );
}

export function Stat({
  label,
  value,
  sub,
  href,
  tone,
  definition,
  icon,
}: {
  label: string;
  value: React.ReactNode;
  sub?: React.ReactNode;
  href?: string;
  tone?: "default" | "warn" | "bad" | "good";
  definition?: string;
  icon?: React.ReactNode;
}) {
  const body = (
    <div
      className={cn(
        "bg-surface flex h-full min-w-0 flex-col rounded-xl border px-4 py-3.5 shadow-[0_1px_2px_rgba(16,24,40,0.04)]",
        href && "group-hover:border-navy-600/40 transition-colors group-hover:bg-slate-50/60",
      )}
      title={definition}
    >
      <div className="flex items-start justify-between gap-2">
        <div className="text-[11.5px] leading-snug font-medium text-slate-600">{label}</div>
        {icon ? <span className="shrink-0 text-slate-400 [&_svg]:size-4">{icon}</span> : null}
      </div>
      <div
        className={cn(
          "tabular mt-1.5 truncate text-[22px] leading-tight font-semibold tracking-tight",
          tone === "warn" && "text-warning",
          tone === "bad" && "text-destructive",
          tone === "good" && "text-success",
        )}
      >
        {value}
      </div>
      {sub ? <div className="text-muted-foreground mt-1 text-[12px] leading-snug">{sub}</div> : null}
    </div>
  );
  return href ? (
    <Link href={href} className="group block min-w-0 rounded-xl">
      {body}
    </Link>
  ) : (
    body
  );
}

export function TabNav({
  tabs,
  active,
}: {
  tabs: { key: string; label: string; href: string; count?: number }[];
  active: string;
}) {
  return (
    <nav aria-label="Sections" className="-mx-4 mb-5 overflow-x-auto px-4 sm:mx-0 sm:px-0">
      <ul className="flex min-w-max gap-1 border-b">
        {tabs.map((t) => (
          <li key={t.key}>
            <Link
              href={t.href}
              aria-current={t.key === active ? "page" : undefined}
              className={cn(
                "-mb-px flex items-center gap-1.5 border-b-2 px-3 py-2.5 text-[13px] whitespace-nowrap transition-colors",
                t.key === active
                  ? "border-accent text-foreground font-semibold"
                  : "hover:text-foreground border-transparent text-slate-600 hover:border-slate-300",
              )}
            >
              {t.label}
              {t.count !== undefined ? (
                <span
                  className={cn(
                    "tabular rounded-full px-1.5 text-[11px] leading-4",
                    t.key === active ? "bg-navy-50 text-navy-700" : "bg-muted text-slate-600",
                  )}
                >
                  {t.count}
                </span>
              ) : null}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}

export function KV({ items, cols = 2 }: { items: [string, React.ReactNode][]; cols?: 2 | 3 | 4 }) {
  return (
    <dl
      className={cn(
        "grid gap-x-6 gap-y-4",
        cols === 2 && "sm:grid-cols-2",
        cols === 3 && "sm:grid-cols-2 lg:grid-cols-3",
        cols === 4 && "sm:grid-cols-2 lg:grid-cols-4",
      )}
    >
      {items.map(([k, v]) => (
        <div key={k} className="min-w-0">
          <dt className="text-[11.5px] font-medium text-slate-600">{k}</dt>
          <dd className="text-foreground mt-0.5 text-[13.5px] break-words">{v ?? "—"}</dd>
        </div>
      ))}
    </dl>
  );
}

export function StatusBadge({ value, map }: { value: string; map: Record<string, Tone> }) {
  return (
    <Badge tone={map[value] ?? "neutral"} dot>
      {value
        .toLowerCase()
        .replaceAll("_", " ")
        .replace(/^./, (c) => c.toUpperCase())}
    </Badge>
  );
}

export function Progress({
  value,
  tone = "navy",
  label,
}: {
  value: number;
  tone?: "navy" | "orange" | "red" | "green";
  label?: string;
}) {
  const v = Math.max(0, Math.min(100, value));
  const c = { navy: "bg-navy-600", orange: "bg-orange-500", red: "bg-red-600", green: "bg-emerald-600" }[
    tone
  ];
  return (
    <div
      className="h-2 w-full overflow-hidden rounded-full bg-slate-200/80"
      role="progressbar"
      aria-valuenow={Math.round(v)}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-label={label ?? "Progress"}
    >
      <div className={cn("h-full rounded-full", c)} style={{ width: `${v}%` }} />
    </div>
  );
}

/** Budget meter: spent vs budget with an overrun segment beyond 100%. */
export function BudgetMeter({ spentPct, label }: { spentPct: number | null; label?: string }) {
  if (spentPct === null) return <span className="text-muted-foreground text-xs">No budget</span>;
  const tone = spentPct > 100 ? "red" : spentPct >= 90 ? "orange" : "navy";
  return (
    <div className="flex min-w-[120px] items-center gap-2">
      <Progress value={spentPct} tone={tone} label={label ?? "Budget spent"} />
      <span
        className={cn(
          "tabular w-11 shrink-0 text-right text-xs",
          spentPct > 100
            ? "text-destructive font-semibold"
            : spentPct >= 90
              ? "text-warning font-medium"
              : "text-slate-600",
        )}
      >
        {spentPct.toFixed(0)}%
      </span>
    </div>
  );
}

export const BID_STAGE_TONES: Record<string, Tone> = {
  DISCOVERED: "neutral",
  UNDER_REVIEW: "navy",
  QUALIFIED: "navy",
  ESTIMATING: "purple",
  READY_TO_SUBMIT: "orange",
  SUBMITTED: "amber",
  AWARDED: "green",
  LOST: "red",
  NO_BID: "neutral",
  CANCELLED: "neutral",
};
export const PROJECT_TONES: Record<string, Tone> = {
  AWARDED: "navy",
  PRE_CONSTRUCTION: "purple",
  ACTIVE: "green",
  SUBSTANTIAL_COMPLETION: "amber",
  CLOSEOUT: "orange",
  COMPLETED: "neutral",
};
export const CO_TONES: Record<string, Tone> = {
  DRAFT: "neutral",
  SUBMITTED: "amber",
  UNDER_REVIEW: "navy",
  APPROVED: "green",
  REJECTED: "red",
  VOID: "neutral",
};
export const SUBMITTAL_TONES: Record<string, Tone> = {
  DRAFT: "neutral",
  SUBMITTED: "amber",
  UNDER_REVIEW: "navy",
  APPROVED: "green",
  APPROVED_AS_NOTED: "green",
  REVISE_AND_RESUBMIT: "orange",
  REJECTED: "red",
};
export const EST_TONES: Record<string, Tone> = {
  DRAFT: "neutral",
  PENDING_APPROVAL: "amber",
  APPROVED: "green",
  REJECTED: "red",
  SUPERSEDED: "neutral",
};
export const EXEC_TONES: Record<string, Tone> = {
  PENDING: "neutral",
  RUNNING: "navy",
  SUCCEEDED: "green",
  FAILED: "red",
  SKIPPED: "neutral",
  DELIVERED: "green",
  RETRYING: "amber",
  QUEUED: "neutral",
  SENT: "green",
  CAPTURED: "navy",
  SYNCED: "green",
  PENDING_APPROVAL: "amber",
  APPROVED: "navy",
  REJECTED: "neutral",
  PARTIAL: "amber",
};

export function NoAccess({ what = "this page" }: { what?: string }) {
  return (
    <div className="mx-auto max-w-md py-16 text-center">
      <div className="mx-auto mb-4 grid size-11 place-items-center rounded-full bg-slate-100 text-slate-500">
        <Lock className="size-5" aria-hidden />
      </div>
      <h1 className="text-lg font-semibold">You don&apos;t have access to {what}</h1>
      <p className="text-muted-foreground mt-2 text-[13px]">
        Your role does not include this permission. Ask an organization admin if you need access.
      </p>
    </div>
  );
}
