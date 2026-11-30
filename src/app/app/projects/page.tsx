import Link from "next/link";
import type { Metadata } from "next";
import type { ProjectStatus } from "@prisma/client";
import { db } from "@/lib/db";
import { requireSession } from "@/server/session";
import { PROJECT_STATUSES } from "@/server/projects/categories";
import { formatUSD, ratioPct, sum } from "@/lib/money";
import { formatDate, titleCase } from "@/lib/utils";
import {
  BudgetMeter,
  EmptyState,
  PageHeader,
  Progress,
  PROJECT_TONES,
  Stat,
  StatusBadge,
} from "@/components/app/primitives";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Table, TBody, TD, TH, THead, TR } from "@/components/ui/table";

export const metadata: Metadata = { title: "Projects" };

export default async function ProjectsPage({ searchParams }: { searchParams: Promise<{ status?: string }> }) {
  const { ctx } = await requireSession();
  const sp = await searchParams;
  const status = PROJECT_STATUSES.includes(sp.status as ProjectStatus)
    ? (sp.status as ProjectStatus)
    : undefined;
  const [projects, costs, counts] = await Promise.all([
    db.project.findMany({
      where: {
        orgId: ctx.orgId,
        ...(status ? { status } : sp.status === "all" ? {} : { status: { not: "COMPLETED" } }),
      },
      include: {
        client: { select: { name: true } },
        _count: { select: { changeOrders: { where: { status: { in: ["SUBMITTED", "UNDER_REVIEW"] } } } } },
      },
      orderBy: { number: "desc" },
    }),
    db.projectCost.groupBy({
      by: ["projectId"],
      where: { project: { orgId: ctx.orgId } },
      _sum: { amount: true },
    }),
    db.project.groupBy({ by: ["status"], where: { orgId: ctx.orgId }, _count: true }),
  ]);
  // Portfolio summary (all non-completed projects, independent of the status filter)
  const [active, pendingCOs] = await Promise.all([
    db.project.findMany({
      where: { orgId: ctx.orgId, status: { not: "COMPLETED" } },
      select: { id: true, revisedContractValue: true, revisedBudget: true, percentComplete: true },
    }),
    db.changeOrder.aggregate({
      where: { orgId: ctx.orgId, status: { in: ["SUBMITTED", "UNDER_REVIEW"] } },
      _count: true,
      _sum: { costImpact: true },
    }),
  ]);
  const spent = new Map(costs.map((c) => [c.projectId, c._sum.amount ?? 0]));
  const countOf = (s: string) => counts.find((c) => c.status === s)?._count ?? 0;
  const contract = sum(active.map((p) => p.revisedContractValue));
  const budget = sum(active.map((p) => p.revisedBudget));
  const actual = sum(active.map((p) => spent.get(p.id) ?? 0));
  const atRisk = active.filter((p) => {
    const r = ratioPct(spent.get(p.id) ?? 0, p.revisedBudget);
    return r !== null && r.greaterThanOrEqualTo(90);
  }).length;
  const avgProgress = active.length
    ? Math.round(active.reduce((a, p) => a + p.percentComplete, 0) / active.length)
    : 0;
  return (
    <>
      <PageHeader
        title="Projects"
        description="Awarded work from pre-construction through closeout. Projects are created by converting an awarded bid."
      />
      <div className="mb-6 grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
        <Stat label="Projects in progress" value={active.length} sub={`Avg. ${avgProgress}% complete`} />
        <Stat
          label="Revised contract value"
          value={formatUSD(contract, { compact: true })}
          sub="Includes approved change orders"
        />
        <Stat label="Revised budget" value={formatUSD(budget, { compact: true })} />
        <Stat
          label="Actual cost to date"
          value={formatUSD(actual, { compact: true })}
          sub={budget.isZero() ? undefined : `${ratioPct(actual, budget)?.toFixed(1)}% of budget`}
        />
        <Stat
          label="Pending change orders"
          value={pendingCOs._count}
          sub={formatUSD(pendingCOs._sum.costImpact ?? 0, { compact: true })}
          tone={pendingCOs._count ? "warn" : "default"}
        />
        <Stat
          label="At or over 90% of budget"
          value={atRisk}
          tone={atRisk ? "bad" : "good"}
          definition="Projects whose actual cost is at least 90% of revised budget"
        />
      </div>
      <div className="mb-3 flex flex-wrap gap-2 text-xs">
        <Link
          href="/app/projects"
          className={`rounded-full border px-2.5 py-1 ${!sp.status ? "border-navy-600 bg-navy-50 text-navy-700" : "bg-surface text-muted-foreground"}`}
        >
          In progress
        </Link>
        {PROJECT_STATUSES.map((s) => (
          <Link
            key={s}
            href={`/app/projects?status=${s}`}
            className={`rounded-full border px-2.5 py-1 ${sp.status === s ? "border-navy-600 bg-navy-50 text-navy-700" : "bg-surface text-muted-foreground hover:text-foreground"}`}
          >
            {titleCase(s)} <span className="tabular">({countOf(s)})</span>
          </Link>
        ))}
        <Link
          href="/app/projects?status=all"
          className={`rounded-full border px-2.5 py-1 ${sp.status === "all" ? "border-navy-600 bg-navy-50 text-navy-700" : "bg-surface text-muted-foreground"}`}
        >
          All
        </Link>
      </div>
      <Card>
        {projects.length === 0 ? (
          <EmptyState
            title="No projects in this view"
            description="Mark a bid as awarded, then use “Convert to project” on the bid page."
          />
        ) : (
          <Table>
            <THead>
              <TR>
                <TH>Project</TH>
                <TH>Client</TH>
                <TH>Status</TH>
                <TH>Progress</TH>
                <TH numeric>Revised contract</TH>
                <TH numeric>Budget</TH>
                <TH numeric>Actual cost</TH>
                <TH>Budget spent</TH>
                <TH>Planned end</TH>
              </TR>
            </THead>
            <TBody>
              {projects.map((p) => {
                const pct = ratioPct(spent.get(p.id) ?? 0, p.revisedBudget);
                return (
                  <TR key={p.id}>
                    <TD>
                      <Link href={`/app/projects/${p.id}`} className="font-medium hover:underline">
                        {p.name}
                      </Link>
                      <div className="text-muted-foreground mt-1 flex flex-wrap items-center gap-1.5 text-[11px]">
                        <span className="font-mono">{p.number}</span>
                        {p._count.changeOrders ? (
                          <Badge tone="amber">{p._count.changeOrders} CO pending</Badge>
                        ) : null}
                        {p.isPublished ? <Badge tone="navy">On website</Badge> : null}
                      </div>
                    </TD>
                    <TD className="text-xs">{p.client?.name ?? "—"}</TD>
                    <TD>
                      <StatusBadge value={p.status} map={PROJECT_TONES} />
                    </TD>
                    <TD className="w-32">
                      <div className="flex items-center gap-2">
                        <Progress value={p.percentComplete} />
                        <span className="tabular text-xs">{p.percentComplete}%</span>
                      </div>
                    </TD>
                    <TD numeric>{formatUSD(p.revisedContractValue)}</TD>
                    <TD numeric>{formatUSD(p.revisedBudget)}</TD>
                    <TD numeric>{formatUSD(spent.get(p.id) ?? 0)}</TD>
                    <TD className="w-40">
                      <BudgetMeter
                        spentPct={pct ? pct.toNumber() : null}
                        label={`${p.number} budget spent`}
                      />
                    </TD>
                    <TD className="text-xs whitespace-nowrap">
                      {formatDate(p.revisedEndDate ?? p.plannedEndDate)}
                    </TD>
                  </TR>
                );
              })}
            </TBody>
          </Table>
        )}
      </Card>
    </>
  );
}
