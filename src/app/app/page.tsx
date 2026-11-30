import Link from "next/link";
import type { Metadata } from "next";
import { ArrowRight } from "lucide-react";
import { db } from "@/lib/db";
import { requireSession } from "@/server/session";
import { loadAnalytics, parseRange } from "@/server/services/analytics";
import { METRIC_DEFINITIONS } from "@/server/analytics/metrics";
import { capabilityProfile } from "@/server/opportunities/sync";
import { scoreOpportunity } from "@/server/opportunities/relevance";
import { OPEN_STAGES, STAGE_LABELS } from "@/server/bids/state-machine";
import { formatPct, formatUSD } from "@/lib/money";
import { daysUntil, formatDate } from "@/lib/utils";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { BID_STAGE_TONES, EmptyState, PageHeader, Stat, StatusBadge } from "@/components/app/primitives";
import { MonthlyActivityChart } from "@/components/app/charts";
import { Table, TBody, TD, TH, THead, TR } from "@/components/ui/table";

export const metadata: Metadata = { title: "Overview" };

export default async function OverviewPage() {
  const s = await requireSession();
  const { ctx } = s;
  const now = new Date();
  const in14 = new Date(now.getTime() + 14 * 86_400_000);
  const [a, deadlines, milestones, tasks, opps, profile, activity] = await Promise.all([
    loadAnalytics(ctx, parseRange()),
    db.bid.findMany({
      where: { orgId: ctx.orgId, stage: { in: OPEN_STAGES }, dueAt: { gte: now, lte: in14 } },
      orderBy: { dueAt: "asc" },
      take: 8,
    }),
    db.milestone.findMany({
      where: { project: { orgId: ctx.orgId }, status: { not: "COMPLETE" }, dueDate: { gte: now, lte: in14 } },
      include: { project: { select: { id: true, number: true } } },
      orderBy: { dueDate: "asc" },
      take: 5,
    }),
    db.task.findMany({
      where: { orgId: ctx.orgId, assigneeId: ctx.userId, status: { not: "DONE" } },
      orderBy: [{ dueAt: { sort: "asc", nulls: "last" } }],
      take: 6,
    }),
    db.opportunity.findMany({
      where: { orgId: ctx.orgId, active: true, responseDeadline: { gte: now }, bids: { none: {} } },
      take: 200,
      orderBy: { postedDate: "desc" },
    }),
    capabilityProfile(ctx.orgId),
    db.activity.findMany({ where: { orgId: ctx.orgId }, orderBy: { createdAt: "desc" }, take: 8 }),
  ]);
  const topOpps = opps
    .map((o) => ({ o, score: scoreOpportunity(o, profile, now).score }))
    .sort((x, y) => y.score - x.score)
    .slice(0, 5);
  const k = a.kpis;
  return (
    <>
      <PageHeader
        title={`Welcome back, ${s.user.name.split(" ")[0]}`}
        description={`${s.org.name} · trailing 12 months`}
      />
      <div className="mb-6 grid grid-cols-[repeat(auto-fill,minmax(min(100%,150px),1fr))] gap-3 sm:grid-cols-2 md:grid-cols-4 2xl:grid-cols-8">
        <Stat
          label="Active opportunities"
          value={k.activeOpportunities}
          href="/app/opportunities"
          definition={METRIC_DEFINITIONS.activeOpportunities}
        />
        <Stat
          label="Bids in preparation"
          value={k.bidsInPreparation}
          href="/app/bids"
          definition={METRIC_DEFINITIONS.bidsInPreparation}
        />
        <Stat
          label="Due in 14 days"
          value={k.upcomingDeadlines}
          tone={k.upcomingDeadlines ? "warn" : "default"}
          href="/app/calendar"
          definition={METRIC_DEFINITIONS.upcomingDeadlines}
        />
        <Stat
          label="Win rate"
          value={k.winRate === null ? "—" : `${k.winRate}%`}
          sub={`${k.awardedBids} won · ${k.lostBids} lost`}
          definition={METRIC_DEFINITIONS.winRate}
          href="/app/analytics"
        />
        <Stat
          label="Pipeline value"
          value={formatUSD(k.pipelineValue, { compact: true })}
          definition={METRIC_DEFINITIONS.pipelineValue}
        />
        <Stat
          label="Active projects"
          value={k.activeProjects}
          href="/app/projects"
          definition={METRIC_DEFINITIONS.activeProjects}
        />
        <Stat
          label="Pending COs"
          value={k.pendingChangeOrders}
          sub={formatUSD(k.pendingChangeOrderValue, { compact: true })}
          definition={METRIC_DEFINITIONS.pendingChangeOrders}
        />
        <Stat
          label="Overdue submittals"
          value={k.overdueSubmittals}
          tone={k.overdueSubmittals ? "bad" : "good"}
          definition={METRIC_DEFINITIONS.overdueSubmittals}
        />
      </div>

      <div className="grid gap-5 xl:grid-cols-3">
        <Card className="xl:col-span-2">
          <CardHeader
            title="Upcoming deadlines"
            description="Open bids and project milestones in the next 14 days"
            actions={
              <Link href="/app/calendar" className="text-navy-600 text-xs hover:underline">
                Calendar
              </Link>
            }
          />
          {deadlines.length + milestones.length === 0 ? (
            <EmptyState
              title="Nothing due in the next two weeks"
              description="Bid deadlines and milestones appear here as they approach."
            />
          ) : (
            <Table>
              <THead>
                <TR>
                  <TH>Item</TH>
                  <TH>Type</TH>
                  <TH>Due</TH>
                  <TH numeric>Days</TH>
                </TR>
              </THead>
              <TBody>
                {deadlines.map((b) => (
                  <TR key={b.id}>
                    <TD>
                      <Link href={`/app/bids/${b.id}`} className="font-medium hover:underline">
                        {b.title}
                      </Link>
                      <div className="text-muted-foreground text-xs">{b.agencyName}</div>
                    </TD>
                    <TD>
                      <StatusBadge value={b.stage} map={BID_STAGE_TONES} />
                    </TD>
                    <TD className="whitespace-nowrap">{formatDate(b.dueAt)}</TD>
                    <TD
                      numeric
                      className={(daysUntil(b.dueAt) ?? 99) <= 3 ? "text-destructive font-semibold" : ""}
                    >
                      {daysUntil(b.dueAt)}
                    </TD>
                  </TR>
                ))}
                {milestones.map((m) => (
                  <TR key={m.id}>
                    <TD>
                      <Link
                        href={`/app/projects/${m.project.id}?tab=schedule`}
                        className="font-medium hover:underline"
                      >
                        {m.name}
                      </Link>
                      <div className="text-muted-foreground text-xs">{m.project.number}</div>
                    </TD>
                    <TD>
                      <Badge tone="purple">Milestone</Badge>
                    </TD>
                    <TD className="whitespace-nowrap">{formatDate(m.dueDate)}</TD>
                    <TD numeric>{daysUntil(m.dueDate)}</TD>
                  </TR>
                ))}
              </TBody>
            </Table>
          )}
        </Card>

        <Card>
          <CardHeader
            title="My open tasks"
            actions={
              <Link href="/app/calendar?view=tasks" className="text-navy-600 text-xs hover:underline">
                All tasks
              </Link>
            }
          />
          {tasks.length === 0 ? (
            <EmptyState
              title="No open tasks"
              description="Tasks assigned to you by teammates or automations show up here."
            />
          ) : (
            <ul className="divide-y">
              {tasks.map((t) => {
                const overdue = !!t.dueAt && t.dueAt < now;
                return (
                  <li key={t.id} className="px-4 py-2.5">
                    <Link
                      href={
                        t.bidId
                          ? `/app/bids/${t.bidId}`
                          : t.projectId
                            ? `/app/projects/${t.projectId}`
                            : "/app/calendar?view=tasks"
                      }
                      className="text-[13px] font-medium hover:underline"
                    >
                      {t.title}
                    </Link>
                    <div
                      className={`text-xs ${overdue ? "text-destructive font-medium" : "text-muted-foreground"}`}
                    >
                      {t.dueAt ? `Due ${formatDate(t.dueAt)}${overdue ? " · overdue" : ""}` : "No due date"}
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </Card>

        <Card className="xl:col-span-2">
          <CardHeader
            title="Monthly bid activity"
            description="New bids, submissions and awards by month"
            actions={
              <Link href="/app/analytics" className="text-navy-600 text-xs hover:underline">
                Analytics
              </Link>
            }
          />
          <CardBody className="h-64">
            <MonthlyActivityChart data={a.monthly} />
          </CardBody>
        </Card>

        <Card>
          <CardHeader
            title="Best-fit new opportunities"
            description="Not yet in the pipeline, ranked by relevance"
          />
          {topOpps.length === 0 ? (
            <EmptyState
              title="No open opportunities"
              description="Sync SAM.gov or import a CSV to discover opportunities."
              action={
                <Link className="text-navy-600 text-xs hover:underline" href="/app/opportunities/sync">
                  Sources & sync
                </Link>
              }
            />
          ) : (
            <ul className="divide-y">
              {topOpps.map(({ o, score }) => (
                <li key={o.id} className="flex items-start justify-between gap-3 px-4 py-2.5">
                  <div className="min-w-0">
                    <Link
                      href={`/app/opportunities/${o.id}`}
                      className="line-clamp-1 text-[13px] font-medium hover:underline"
                    >
                      {o.title}
                    </Link>
                    <div className="text-muted-foreground truncate text-xs">
                      {o.agency} · due {formatDate(o.responseDeadline)}
                    </div>
                  </div>
                  <Badge tone={score >= 75 ? "green" : score >= 50 ? "amber" : "neutral"} className="tabular">
                    {score}
                  </Badge>
                </li>
              ))}
            </ul>
          )}
          <div className="border-t px-4 py-2">
            <Link
              href="/app/opportunities"
              className="text-navy-600 inline-flex items-center gap-1 text-xs hover:underline"
            >
              Search all opportunities <ArrowRight className="size-3" />
            </Link>
          </div>
        </Card>

        <Card className="xl:col-span-3">
          <CardHeader title="Recent activity" />
          {activity.length === 0 ? (
            <EmptyState title="No activity yet" />
          ) : (
            <ul className="divide-y">
              {activity.map((x) => (
                <li key={x.id} className="flex items-center justify-between gap-4 px-4 py-2 text-[13px]">
                  <span className="min-w-0 truncate">
                    <Badge tone="neutral" className="mr-2">
                      {x.entityType}
                    </Badge>
                    <Link
                      href={
                        x.entityType === "Bid"
                          ? `/app/bids/${x.entityId}`
                          : x.entityType === "Project"
                            ? `/app/projects/${x.entityId}`
                            : x.entityType === "Company"
                              ? `/app/crm/${x.entityId}`
                              : "/app"
                      }
                      className="hover:underline"
                    >
                      {x.message}
                    </Link>
                  </span>
                  <span className="text-muted-foreground shrink-0 text-xs">{formatDate(x.createdAt)}</span>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>
      <p className="text-muted-foreground mt-4 text-[11px]">
        Average expected margin on bids submitted in the last 12 months:{" "}
        {k.averageMargin === null ? "—" : formatPct(k.averageMargin)} · Stages counted as in preparation:{" "}
        {OPEN_STAGES.map((st) => STAGE_LABELS[st]).join(", ")}.
      </p>
    </>
  );
}
