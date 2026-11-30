import type { Metadata } from "next";
import { requireSession } from "@/server/session";
import { compareEstimateVersions, getEstimate } from "@/server/services/estimates";
import { formatPct, formatUSD } from "@/lib/money";
import { titleCase } from "@/lib/utils";
import { PageHeader, Stat } from "@/components/app/primitives";
import { Card, CardHeader } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Table, TBody, TD, TH, THead, TR } from "@/components/ui/table";
import { Button } from "@/components/ui/button";
import { Select } from "@/components/ui/input";

export const metadata: Metadata = { title: "Compare estimate versions" };

export default async function ComparePage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ a?: string; b?: string }>;
}) {
  const { ctx } = await requireSession();
  const { id } = await params;
  const sp = await searchParams;
  const est = await getEstimate(ctx, id);
  const aId = sp.a ?? est.versions[1]?.id ?? est.versions[0]!.id;
  const bId = sp.b ?? est.versions[0]!.id;
  const { a, b, diff } = await compareEstimateVersions(ctx, aId, bId);
  const signed = (n: { isNegative(): boolean; isZero(): boolean }, s: string) =>
    n.isZero() ? s : n.isNegative() ? s : `+${s}`;
  return (
    <>
      <PageHeader
        breadcrumbs={[
          { label: "Estimates", href: "/app/estimates" },
          { label: est.name, href: `/app/estimates/${est.id}` },
          { label: "Compare" },
        ]}
        title={`Revision comparison: v${a.versionNumber} → v${b.versionNumber}`}
        actions={
          <form method="get" className="flex items-center gap-2">
            <Select name="a" defaultValue={aId} aria-label="Base version" className="w-24">
              {est.versions.map((x) => (
                <option key={x.id} value={x.id}>
                  v{x.versionNumber}
                </option>
              ))}
            </Select>
            <span className="text-xs">→</span>
            <Select name="b" defaultValue={bId} aria-label="Compared version" className="w-24">
              {est.versions.map((x) => (
                <option key={x.id} value={x.id}>
                  v{x.versionNumber}
                </option>
              ))}
            </Select>
            <Button type="submit" variant="outline">
              Compare
            </Button>
          </form>
        }
      />
      <div className="mb-4 grid gap-3 sm:grid-cols-4">
        <Stat
          label="Bid price change"
          value={signed(diff.priceDelta, formatUSD(diff.priceDelta))}
          sub={`${formatUSD(a.totalPrice)} → ${formatUSD(b.totalPrice)}`}
        />
        <Stat label="Total cost change" value={signed(diff.costDelta, formatUSD(diff.costDelta))} />
        <Stat label="Direct cost change" value={signed(diff.directDelta, formatUSD(diff.directDelta))} />
        <Stat
          label="Margin change"
          value={`${signed(diff.marginDelta, diff.marginDelta.toFixed(2))} pts`}
          sub={`${formatPct(a.grossMarginPct)} → ${formatPct(b.grossMarginPct)}`}
        />
      </div>
      <Card>
        <CardHeader
          title="Line-level differences"
          description="Lines are matched by category, cost code and description"
        />
        {diff.lines.length === 0 ? (
          <p className="text-muted-foreground px-4 py-6 text-center text-xs">No line item differences.</p>
        ) : (
          <Table>
            <THead>
              <TR>
                <TH>Change</TH>
                <TH>Category</TH>
                <TH>Description</TH>
                <TH numeric>v{a.versionNumber}</TH>
                <TH numeric>v{b.versionNumber}</TH>
                <TH numeric>Delta</TH>
              </TR>
            </THead>
            <TBody>
              {diff.lines.map((l, i) => (
                <TR key={i}>
                  <TD>
                    <Badge tone={l.kind === "added" ? "green" : l.kind === "removed" ? "red" : "amber"}>
                      {titleCase(l.kind)}
                    </Badge>
                  </TD>
                  <TD className="text-xs">{titleCase(l.category)}</TD>
                  <TD>{l.description}</TD>
                  <TD numeric>
                    {l.kind === "changed"
                      ? formatUSD(l.from)
                      : l.kind === "removed"
                        ? formatUSD(l.amount)
                        : "—"}
                  </TD>
                  <TD numeric>
                    {l.kind === "changed" ? formatUSD(l.to) : l.kind === "added" ? formatUSD(l.amount) : "—"}
                  </TD>
                  <TD numeric className="font-medium">
                    {l.kind === "changed"
                      ? signed(l.delta, formatUSD(l.delta))
                      : l.kind === "added"
                        ? `+${formatUSD(l.amount)}`
                        : `-${formatUSD(l.amount)}`}
                  </TD>
                </TR>
              ))}
            </TBody>
          </Table>
        )}
      </Card>
    </>
  );
}
