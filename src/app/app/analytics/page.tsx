import type { Metadata } from "next";
import { Download } from "lucide-react";
import { requireSession } from "@/server/session";
import { loadAnalytics, parseRange } from "@/server/services/analytics";
import { METRIC_DEFINITIONS } from "@/server/analytics/metrics";
import { can } from "@/server/auth/rbac";
import { formatPct, formatUSD } from "@/lib/money";
import { titleCase } from "@/lib/utils";
import { PageHeader, Stat } from "@/components/app/primitives";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { Input, Label } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import {
  CountBarChart,
  FunnelChart,
  HorizontalValueChart,
  MonthlyActivityChart,
  ProjectFinancialChart,
  WinLossChart,
} from "@/components/app/charts";

export const metadata: Metadata = { title: "Analytics" };

export default async function AnalyticsPage({
  searchParams,
}: {
  searchParams: Promise<{ from?: string; to?: string }>;
}) {
  const { ctx } = await requireSession();
  const sp = await searchParams;
  const range = parseRange(sp.from, sp.to);
  const a = await loadAnalytics(ctx, range);
  const k = a.kpis;
  const fromStr = range.from.toISOString().slice(0, 10);
  const toStr = range.to.toISOString().slice(0, 10);
  const kpis: [string, string, string, ("default" | "warn" | "bad" | "good")?][] = [
    ["Active opportunities", String(k.activeOpportunities), "activeOpportunities"],
    ["Bids in preparation", String(k.bidsInPreparation), "bidsInPreparation"],
    [
      "Deadlines (14 days)",
      String(k.upcomingDeadlines),
      "upcomingDeadlines",
      k.upcomingDeadlines ? "warn" : undefined,
    ],
    ["Submitted bids", String(k.submittedBids), "submittedBids"],
    ["Awarded bids", String(k.awardedBids), "awardedBids", "good"],
    ["Lost bids", String(k.lostBids), "lostBids"],
    ["Win rate", k.winRate === null ? "—" : `${k.winRate}%`, "winRate"],
    ["Pipeline value", formatUSD(k.pipelineValue, { compact: true }), "pipelineValue"],
    ["Awarded value", formatUSD(k.awardedValue, { compact: true }), "awardedValue"],
    ["Avg. expected margin", k.averageMargin === null ? "—" : formatPct(k.averageMargin), "averageMargin"],
    ["Active projects", String(k.activeProjects), "activeProjects"],
    [
      "Budget variance",
      formatUSD(k.budgetVariance, { compact: true }),
      "budgetVariance",
      k.budgetVariance.isNegative() ? "bad" : "good",
    ],
    [
      "Pending change orders",
      `${k.pendingChangeOrders} · ${formatUSD(k.pendingChangeOrderValue, { compact: true })}`,
      "pendingChangeOrders",
    ],
    [
      "Overdue submittals",
      String(k.overdueSubmittals),
      "overdueSubmittals",
      k.overdueSubmittals ? "bad" : undefined,
    ],
  ];
  return (
    <>
      <PageHeader
        title="Analytics"
        description="Every figure is calculated from database records. Hover a metric for its formula."
        actions={
          <form className="flex flex-wrap items-end gap-2" method="get">
            <div>
              <Label htmlFor="from">From</Label>
              <Input id="from" name="from" type="date" defaultValue={fromStr} className="w-36" />
            </div>
            <div>
              <Label htmlFor="to">To</Label>
              <Input id="to" name="to" type="date" defaultValue={toStr} className="w-36" />
            </div>
            <Button type="submit" variant="outline">
              Apply
            </Button>
            {can(ctx.role, "analytics:export") ? (
              <Button asChild variant="outline">
                <a href={`/api/export/analytics?from=${fromStr}&to=${toStr}`}>
                  <Download /> CSV
                </a>
              </Button>
            ) : null}
          </form>
        }
      />
      <div className="mb-5 grid grid-cols-2 gap-3 md:grid-cols-4 xl:grid-cols-7">
        {kpis.map(([label, value, key, tone]) => (
          <Stat key={key} label={label} value={value} tone={tone} definition={METRIC_DEFINITIONS[key]} />
        ))}
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader title="Monthly bid activity" />
          <CardBody className="h-72">
            <MonthlyActivityChart data={a.monthly} />
          </CardBody>
        </Card>
        <Card>
          <CardHeader
            title="Win / loss trend"
            description="Decisions by month; win rate = won ÷ (won + lost)"
          />
          <CardBody className="h-72">
            <WinLossChart data={a.monthly} />
          </CardBody>
        </Card>
        <Card>
          <CardHeader
            title="Bid value by agency"
            description="Award amount for won bids, bid value otherwise; no-bid & cancelled excluded"
          />
          <CardBody className="h-72">
            <HorizontalValueChart data={a.byAgency} labelWidth={170} />
          </CardBody>
        </Card>
        <Card>
          <CardHeader title="Bid value by service line" />
          <CardBody className="h-72">
            <HorizontalValueChart
              data={a.byServiceLine.map((x) => ({ ...x, key: titleCase(x.key) }))}
              color="orange"
              labelWidth={140}
            />
          </CardBody>
        </Card>
        <Card>
          <CardHeader
            title="Project financial performance"
            description="Active projects: revised contract vs. revised budget vs. actual cost"
          />
          <CardBody className="h-72">
            <ProjectFinancialChart data={a.projectPerformance} />
          </CardBody>
        </Card>
        <Card>
          <CardHeader title="Upcoming deadline distribution" description="Open bids by days until due" />
          <CardBody className="h-72">
            <CountBarChart data={a.deadlineDistribution} xKey="bucket" highlightFirst />
          </CardBody>
        </Card>
        <Card className="lg:col-span-2">
          <CardHeader
            title="Bid pipeline funnel"
            description="Bids created in the period that reached each stage (from stage history)"
          />
          <CardBody>
            <FunnelChart data={a.funnel} />
          </CardBody>
        </Card>
      </div>
      <Card className="mt-4">
        <CardHeader title="Metric definitions" />
        <CardBody>
          <dl className="grid gap-x-8 gap-y-2 text-xs md:grid-cols-2">
            {Object.entries(METRIC_DEFINITIONS).map(([k2, v]) => (
              <div key={k2}>
                <dt className="font-medium">
                  {k2.replace(/([A-Z])/g, " $1").replace(/^./, (c) => c.toUpperCase())}
                </dt>
                <dd className="text-muted-foreground">{v}</dd>
              </div>
            ))}
          </dl>
        </CardBody>
      </Card>
    </>
  );
}
