import Link from "next/link";
import type { Metadata } from "next";
import { BookOpen, Layers } from "lucide-react";
import { db } from "@/lib/db";
import { requireSession } from "@/server/session";
import { formatPct, formatUSD } from "@/lib/money";
import { formatDate, titleCase } from "@/lib/utils";
import { EmptyState, EST_TONES, PageHeader, StatusBadge } from "@/components/app/primitives";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Table, TBody, TD, TH, THead, TR } from "@/components/ui/table";

export const metadata: Metadata = { title: "Estimates" };

export default async function EstimatesPage({
  searchParams,
}: {
  searchParams: Promise<{ status?: string }>;
}) {
  const { ctx } = await requireSession();
  const sp = await searchParams;
  const estimates = await db.estimate.findMany({
    where: { orgId: ctx.orgId },
    include: {
      bid: { select: { id: true, title: true, stage: true } },
      versions: { orderBy: { versionNumber: "desc" } },
    },
    orderBy: { updatedAt: "desc" },
  });
  const rows = estimates
    .map((e) => ({ e, latest: e.versions[0]!, approved: e.versions.find((v) => v.status === "APPROVED") }))
    .filter((r) => !sp.status || r.latest?.status === sp.status);
  const pending = estimates.filter((e) => e.versions.some((v) => v.status === "PENDING_APPROVAL")).length;
  return (
    <>
      <PageHeader
        title="Estimates"
        description="Server-calculated construction estimates with versions, approvals and exports."
        actions={
          <>
            <Button asChild variant="outline">
              <Link href="/app/estimates/cost-codes">
                <BookOpen /> Cost code library
              </Link>
            </Button>
            <Button asChild variant="outline">
              <Link href="/app/estimates/templates">
                <Layers /> Templates
              </Link>
            </Button>
          </>
        }
      />
      <div className="mb-3 flex gap-2 text-xs">
        {[
          ["", "All"],
          ["DRAFT", "Draft"],
          ["PENDING_APPROVAL", `Awaiting approval${pending ? ` (${pending})` : ""}`],
          ["APPROVED", "Approved"],
        ].map(([v, l]) => (
          <Link
            key={v}
            href={v ? `/app/estimates?status=${v}` : "/app/estimates"}
            className={`rounded-full border px-2.5 py-1 ${(sp.status ?? "") === v ? "border-navy-600 bg-navy-50 text-navy-700" : "bg-surface text-muted-foreground hover:text-foreground"}`}
          >
            {l}
          </Link>
        ))}
      </div>
      <Card>
        {rows.length === 0 ? (
          <EmptyState
            title="No estimates"
            description="Create an estimate from a bid's page. Templates and the cost code library speed up pricing."
          />
        ) : (
          <Table>
            <THead>
              <TR>
                <TH>Estimate</TH>
                <TH>Bid</TH>
                <TH>Service line</TH>
                <TH>Latest version</TH>
                <TH numeric>Direct cost</TH>
                <TH numeric>Total price</TH>
                <TH numeric>Margin</TH>
                <TH numeric>Markup</TH>
                <TH>Updated</TH>
              </TR>
            </THead>
            <TBody>
              {rows.map(({ e, latest }) => (
                <TR key={e.id}>
                  <TD>
                    <Link href={`/app/estimates/${e.id}`} className="font-medium hover:underline">
                      {e.name}
                    </Link>
                  </TD>
                  <TD className="max-w-xs text-xs">
                    {e.bid ? (
                      <Link href={`/app/bids/${e.bid.id}`} className="hover:underline">
                        {e.bid.title}
                      </Link>
                    ) : (
                      "—"
                    )}
                  </TD>
                  <TD className="text-xs">{titleCase(e.serviceLine)}</TD>
                  <TD>
                    <span className="mr-1.5 text-xs">v{latest.versionNumber}</span>
                    <StatusBadge value={latest.status} map={EST_TONES} />
                  </TD>
                  <TD numeric>{formatUSD(latest.directCost)}</TD>
                  <TD numeric className="font-medium">
                    {formatUSD(latest.totalPrice)}
                  </TD>
                  <TD numeric>{formatPct(latest.grossMarginPct)}</TD>
                  <TD numeric>{formatPct(latest.markupPct)}</TD>
                  <TD className="text-xs whitespace-nowrap">{formatDate(e.updatedAt)}</TD>
                </TR>
              ))}
            </TBody>
          </Table>
        )}
      </Card>
    </>
  );
}
