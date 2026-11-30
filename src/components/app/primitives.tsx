import Link from "next/link";
import * as React from "react";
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
    <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
      <div className="min-w-0">
        {breadcrumbs?.length ? (
          <nav
            aria-label="Breadcrumb"
            className="text-muted-foreground mb-1 flex flex-wrap items-center gap-1 text-xs"
          >
            {breadcrumbs.map((b, i) => (
              <span key={i} className="flex items-center gap-1">
                {b.href ? (
                  <Link href={b.href} className="hover:text-foreground hover:underline">
                    {b.label}
                  </Link>
                ) : (
                  <span>{b.label}</span>
                )}
                {i < breadcrumbs.length - 1 ? <span aria-hidden>/</span> : null}
              </span>
            ))}
          </nav>
        ) : null}
        <h1 className="text-foreground truncate text-xl font-semibold">{title}</h1>
        {description ? <div className="text-muted-foreground mt-1 text-[13px]">{description}</div> : null}
      </div>
      {actions ? <div className="flex flex-wrap items-center gap-2">{actions}</div> : null}
    </div>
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
    <div className="flex flex-col items-center justify-center px-6 py-12 text-center">
      {icon ? (
        <div className="bg-muted text-muted-foreground mb-3 rounded-full p-3 [&_svg]:size-5">{icon}</div>
      ) : null}
      <p className="text-foreground text-sm font-medium">{title}</p>
      {description ? <p className="text-muted-foreground mt-1 max-w-md text-xs">{description}</p> : null}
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
}: {
  label: string;
  value: React.ReactNode;
  sub?: React.ReactNode;
  href?: string;
  tone?: "default" | "warn" | "bad" | "good";
  definition?: string;
}) {
  const body = (
    <div
      className={cn(
        "bg-surface h-full rounded-lg border px-4 py-3",
        href && "hover:border-navy-600/40 transition-colors",
      )}
      title={definition}
    >
      <div className="text-muted-foreground text-[11px] font-medium tracking-wide uppercase">{label}</div>
      <div
        className={cn(
          "tabular mt-1 text-xl font-semibold",
          tone === "warn" && "text-warning",
          tone === "bad" && "text-destructive",
          tone === "good" && "text-success",
        )}
      >
        {value}
      </div>
      {sub ? <div className="text-muted-foreground mt-0.5 text-xs">{sub}</div> : null}
    </div>
  );
  return href ? (
    <Link href={href} className="block">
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
    <nav aria-label="Sections" className="mb-4 flex gap-1 overflow-x-auto border-b">
      {tabs.map((t) => (
        <Link
          key={t.key}
          href={t.href}
          aria-current={t.key === active ? "page" : undefined}
          className={cn(
            "-mb-px flex items-center gap-1.5 border-b-2 px-3 py-2 text-[13px] whitespace-nowrap",
            t.key === active
              ? "border-accent text-foreground font-medium"
              : "text-muted-foreground hover:text-foreground border-transparent",
          )}
        >
          {t.label}
          {t.count !== undefined ? (
            <span className="bg-muted tabular rounded px-1 text-[11px]">{t.count}</span>
          ) : null}
        </Link>
      ))}
    </nav>
  );
}

export function KV({ items, cols = 2 }: { items: [string, React.ReactNode][]; cols?: 2 | 3 | 4 }) {
  return (
    <dl
      className={cn(
        "grid gap-x-6 gap-y-3",
        cols === 2 && "sm:grid-cols-2",
        cols === 3 && "sm:grid-cols-3",
        cols === 4 && "sm:grid-cols-2 lg:grid-cols-4",
      )}
    >
      {items.map(([k, v]) => (
        <div key={k} className="min-w-0">
          <dt className="text-muted-foreground text-[11px] font-medium tracking-wide uppercase">{k}</dt>
          <dd className="mt-0.5 text-[13px] break-words">{v ?? "—"}</dd>
        </div>
      ))}
    </dl>
  );
}

export function StatusBadge({ value, map }: { value: string; map: Record<string, Tone> }) {
  return (
    <Badge tone={map[value] ?? "neutral"}>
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
}: {
  value: number;
  tone?: "navy" | "orange" | "red" | "green";
}) {
  const v = Math.max(0, Math.min(100, value));
  const c = { navy: "bg-navy-600", orange: "bg-orange-500", red: "bg-red-600", green: "bg-green-600" }[tone];
  return (
    <div
      className="bg-muted h-1.5 w-full overflow-hidden rounded-full"
      role="progressbar"
      aria-valuenow={v}
      aria-valuemin={0}
      aria-valuemax={100}
    >
      <div className={cn("h-full rounded-full", c)} style={{ width: `${v}%` }} />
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
      <h1 className="text-lg font-semibold">You don&apos;t have access to {what}</h1>
      <p className="text-muted-foreground mt-2 text-[13px]">
        Your role does not include this permission. Ask an organization admin if you need access.
      </p>
    </div>
  );
}
