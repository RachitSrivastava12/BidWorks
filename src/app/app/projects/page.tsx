import Link from "next/link";
import type { Metadata } from "next";
import type { ProjectStatus } from "@prisma/client";
import { db } from "@/lib/db";
import { requireSession } from "@/server/session";
import { PROJECT_STATUSES } from "@/server/projects/categories";
import { formatUSD, ratioPct } from "@/lib/money";
import { formatDate, titleCase } from "@/lib/utils";
import { EmptyState, PageHeader, Progress, PROJECT_TONES, StatusBadge } from "@/components/app/primitives";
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
  const spent = new Map(costs.map((c) => [c.projectId, c._sum.amount ?? 0]));
  const countOf = (s: string) => counts.find((c) => c.status === s)?._count ?? 0;
  return (
    <>
      <PageHeader
        title="Projects"
        description="Awarded work from pre-construction through closeout. Projects are created by converting an awarded bid."
      />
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
                <TH numeric>% spent</TH>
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
                      <div className="text-muted-foreground flex items-center gap-1.5 font-mono text-[11px]">
                        {p.number}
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
                    <TD
                      numeric
                      className={
                        pct && pct.greaterThan(100)
                          ? "text-destructive font-semibold"
                          : pct && pct.greaterThanOrEqualTo(90)
                            ? "text-warning"
                            : ""
                      }
                    >
                      {pct ? `${pct.toFixed(1)}%` : "—"}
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
