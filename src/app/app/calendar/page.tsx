import Link from "next/link";
import type { Metadata } from "next";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { db } from "@/lib/db";
import { requireSession } from "@/server/session";
import { can } from "@/server/auth/rbac";
import { OPEN_STAGES } from "@/server/bids/state-machine";
import { cn, formatDate, requestNow } from "@/lib/utils";
import { PageHeader, TabNav } from "@/components/app/primitives";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { TaskList } from "@/components/app/tasks";

export const metadata: Metadata = { title: "Calendar" };

type Ev = {
  date: Date;
  label: string;
  href: string;
  kind: "bid" | "milestone" | "task" | "submittal" | "quote" | "credential";
};
const KIND_STYLE: Record<Ev["kind"], string> = {
  bid: "bg-orange-50 text-orange-700 border-orange-500/30",
  milestone: "bg-violet-50 text-violet-800 border-violet-600/20",
  task: "bg-navy-50 text-navy-700 border-navy-100",
  submittal: "bg-amber-50 text-amber-800 border-amber-600/25",
  quote: "bg-green-50 text-green-800 border-green-600/20",
  credential: "bg-red-50 text-red-800 border-red-600/20",
};
const KIND_LABEL: Record<Ev["kind"], string> = {
  bid: "Bid due",
  milestone: "Milestone",
  task: "Task",
  submittal: "Submittal",
  quote: "Quotes due",
  credential: "Expiration",
};

export default async function CalendarPage({
  searchParams,
}: {
  searchParams: Promise<{ month?: string; view?: string; mine?: string }>;
}) {
  const { ctx } = await requireSession();
  const sp = await searchParams;
  const view = sp.view === "tasks" ? "tasks" : "month";
  const now = new Date();
  const [y, m] = /^\d{4}-\d{2}$/.test(sp.month ?? "")
    ? sp.month!.split("-").map(Number)
    : [now.getUTCFullYear(), now.getUTCMonth() + 1];
  const first = new Date(Date.UTC(y!, m! - 1, 1));
  const gridStart = new Date(first.getTime() - first.getUTCDay() * 86_400_000);
  const gridEnd = new Date(gridStart.getTime() + 42 * 86_400_000);
  const range = { gte: gridStart, lt: gridEnd };
  const members = await db.membership.findMany({
    where: { orgId: ctx.orgId },
    include: { user: { select: { id: true, name: true } } },
  });
  const names = new Map(members.map((x) => [x.userId, x.user.name]));

  if (view === "tasks") {
    const tasks = await db.task.findMany({
      where: { orgId: ctx.orgId, ...(sp.mine ? { assigneeId: ctx.userId } : {}) },
      orderBy: [{ status: "asc" }, { dueAt: { sort: "asc", nulls: "last" } }],
      take: 300,
    });
    return (
      <>
        <PageHeader
          title="Calendar"
          description="Bid deadlines, milestones, submittals, quote due dates, expirations and tasks."
        />
        <TabNav
          active="tasks"
          tabs={[
            { key: "month", label: "Month", href: "/app/calendar" },
            { key: "tasks", label: "Tasks", href: "/app/calendar?view=tasks" },
          ]}
        />
        <div className="mb-3 flex gap-2 text-xs">
          <Link
            href="/app/calendar?view=tasks"
            className={cn(
              "rounded-full border px-2.5 py-1",
              !sp.mine ? "border-navy-600 bg-navy-50" : "bg-surface",
            )}
          >
            All tasks
          </Link>
          <Link
            href="/app/calendar?view=tasks&mine=1"
            className={cn(
              "rounded-full border px-2.5 py-1",
              sp.mine ? "border-navy-600 bg-navy-50" : "bg-surface",
            )}
          >
            Assigned to me
          </Link>
        </div>
        <Card>
          <TaskList
            canWrite={can(ctx.role, "task:write")}
            path="/app/calendar"
            tasks={tasks.map((t) => ({
              id: t.id,
              title: t.title,
              status: t.status,
              dueAt: t.dueAt?.toISOString() ?? null,
              assignee: t.assigneeId ? (names.get(t.assigneeId) ?? null) : null,
              overdue: t.status !== "DONE" && !!t.dueAt && t.dueAt.getTime() < requestNow(),
            }))}
          />
        </Card>
      </>
    );
  }

  const [bids, milestones, tasks, submittals, quotes, certs] = await Promise.all([
    db.bid.findMany({
      where: { orgId: ctx.orgId, dueAt: range, stage: { in: [...OPEN_STAGES, "SUBMITTED"] } },
      select: { id: true, title: true, dueAt: true },
    }),
    db.milestone.findMany({
      where: { project: { orgId: ctx.orgId }, dueDate: range },
      select: { name: true, dueDate: true, projectId: true, project: { select: { number: true } } },
    }),
    db.task.findMany({
      where: { orgId: ctx.orgId, dueAt: range, status: { not: "DONE" } },
      select: { title: true, dueAt: true, bidId: true, projectId: true },
    }),
    db.submittal.findMany({
      where: { orgId: ctx.orgId, dueDate: range, status: { notIn: ["APPROVED", "APPROVED_AS_NOTED"] } },
      select: {
        id: true,
        number: true,
        projectId: true,
        dueDate: true,
        project: { select: { number: true } },
      },
    }),
    db.quoteRequest.findMany({
      where: { orgId: ctx.orgId, dueAt: range, status: { not: "CLOSED" } },
      select: { id: true, title: true, dueAt: true },
    }),
    db.certification.findMany({
      where: { orgId: ctx.orgId, expiresAt: range },
      select: { name: true, expiresAt: true, companyId: true },
    }),
  ]);
  const events: Ev[] = [
    ...bids.map((b) => ({ date: b.dueAt!, label: b.title, href: `/app/bids/${b.id}`, kind: "bid" as const })),
    ...milestones.map((x) => ({
      date: x.dueDate,
      label: `${x.project.number}: ${x.name}`,
      href: `/app/projects/${x.projectId}?tab=schedule`,
      kind: "milestone" as const,
    })),
    ...tasks.map((t) => ({
      date: t.dueAt!,
      label: t.title,
      href: t.bidId
        ? `/app/bids/${t.bidId}`
        : t.projectId
          ? `/app/projects/${t.projectId}?tab=schedule`
          : "/app/calendar?view=tasks",
      kind: "task" as const,
    })),
    ...submittals.map((s) => ({
      date: s.dueDate!,
      label: `${s.project.number} submittal ${s.number}`,
      href: `/app/projects/${s.projectId}/submittals/${s.id}`,
      kind: "submittal" as const,
    })),
    ...quotes.map((q) => ({
      date: q.dueAt,
      label: q.title,
      href: `/app/subcontractors/quotes/${q.id}`,
      kind: "quote" as const,
    })),
    ...certs.map((c) => ({
      date: c.expiresAt!,
      label: `${c.name} expires`,
      href: c.companyId ? `/app/crm/${c.companyId}` : "/app/compliance?tab=credentials",
      kind: "credential" as const,
    })),
  ];
  const byDay = new Map<string, Ev[]>();
  for (const e of events) {
    const k = e.date.toISOString().slice(0, 10);
    byDay.set(k, [...(byDay.get(k) ?? []), e]);
  }
  const prev = new Date(Date.UTC(y!, m! - 2, 1));
  const next = new Date(Date.UTC(y!, m!, 1));
  const fmtMonth = (d: Date) => `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
  const todayKey = now.toISOString().slice(0, 10);
  return (
    <>
      <PageHeader
        title="Calendar"
        description="Bid deadlines, milestones, submittals, quote due dates, expirations and tasks."
        actions={
          <div className="flex items-center gap-1">
            <Button asChild variant="outline" size="icon">
              <Link href={`/app/calendar?month=${fmtMonth(prev)}`} aria-label="Previous month">
                <ChevronLeft />
              </Link>
            </Button>
            <span className="w-36 text-center text-sm font-semibold">
              {first.toLocaleDateString("en-US", { month: "long", year: "numeric", timeZone: "UTC" })}
            </span>
            <Button asChild variant="outline" size="icon">
              <Link href={`/app/calendar?month=${fmtMonth(next)}`} aria-label="Next month">
                <ChevronRight />
              </Link>
            </Button>
            <Button asChild variant="ghost">
              <Link href="/app/calendar">Today</Link>
            </Button>
          </div>
        }
      />
      <TabNav
        active="month"
        tabs={[
          { key: "month", label: "Month", href: "/app/calendar" },
          { key: "tasks", label: "Tasks", href: "/app/calendar?view=tasks" },
        ]}
      />
      <div className="mb-2 flex flex-wrap gap-2 text-[11px]">
        {(Object.keys(KIND_LABEL) as Ev["kind"][]).map((k) => (
          <span key={k} className={cn("rounded border px-1.5 py-0.5", KIND_STYLE[k])}>
            {KIND_LABEL[k]}
          </span>
        ))}
      </div>
      <Card className="overflow-hidden">
        <div className="bg-muted/60 text-muted-foreground grid grid-cols-7 border-b text-center text-[11px] font-semibold uppercase">
          {["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].map((d) => (
            <div key={d} className="py-1.5">
              {d}
            </div>
          ))}
        </div>
        <div className="grid grid-cols-7">
          {Array.from({ length: 42 }).map((_, i) => {
            const d = new Date(gridStart.getTime() + i * 86_400_000);
            const k = d.toISOString().slice(0, 10);
            const evs = byDay.get(k) ?? [];
            const inMonth = d.getUTCMonth() === m! - 1;
            return (
              <div
                key={k}
                className={cn(
                  "min-h-28 border-r border-b p-1",
                  !inMonth && "bg-muted/30",
                  i % 7 === 6 && "border-r-0",
                )}
              >
                <div
                  className={cn(
                    "tabular mb-1 text-right text-[11px]",
                    k === todayKey
                      ? "text-accent font-bold"
                      : inMonth
                        ? "text-charcoal"
                        : "text-muted-foreground",
                  )}
                >
                  {d.getUTCDate()}
                </div>
                <ul className="space-y-0.5">
                  {evs.slice(0, 4).map((e, j) => (
                    <li key={j}>
                      <Link
                        href={e.href}
                        title={`${KIND_LABEL[e.kind]}: ${e.label} (${formatDate(e.date)})`}
                        className={cn(
                          "block truncate rounded border px-1 text-[10.5px] leading-4",
                          KIND_STYLE[e.kind],
                        )}
                      >
                        {e.label}
                      </Link>
                    </li>
                  ))}
                  {evs.length > 4 ? (
                    <li className="text-muted-foreground text-[10px]">+{evs.length - 4} more</li>
                  ) : null}
                </ul>
              </div>
            );
          })}
        </div>
      </Card>
    </>
  );
}
