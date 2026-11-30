import Link from "next/link";
import type { Metadata } from "next";
import { Download, GitCompare, Send, Copy } from "lucide-react";
import { db } from "@/lib/db";
import { requireSession } from "@/server/session";
import { can } from "@/server/auth/rbac";
import { getEstimate } from "@/server/services/estimates";
import { calculateEstimate } from "@/server/estimating/engine";
import { dec, formatPct, formatUSD } from "@/lib/money";
import { formatDateTime, titleCase } from "@/lib/utils";
import { EST_TONES, PageHeader, Progress, Stat, StatusBadge } from "@/components/app/primitives";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { ActionButton } from "@/components/ui/form";
import { Table, TBody, TD, TH, THead, TR } from "@/components/ui/table";
import { HorizontalValueChart } from "@/components/app/charts";
import { GenerateDocButtons } from "@/components/app/generate-doc";
import { LineItemEditor } from "./editor";
import { DecideButtons, RatesForm, SaveTemplateButton } from "./client";
import { createRevisionAction, submitEstimateAction } from "../actions";

export const metadata: Metadata = { title: "Estimate" };

export default async function EstimatePage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ v?: string }>;
}) {
  const { ctx } = await requireSession();
  const { id } = await params;
  const sp = await searchParams;
  const est = await getEstimate(ctx, id);
  const v = est.versions.find((x) => x.id === sp.v) ?? est.versions[0]!;
  const [costCodes, quoteRequests, people] = await Promise.all([
    db.costCode.findMany({ where: { orgId: ctx.orgId, isActive: true }, orderBy: { code: "asc" } }),
    est.bidId
      ? db.quoteRequest.findMany({
          where: { orgId: ctx.orgId, bidId: est.bidId },
          include: { _count: { select: { quotes: true } } },
        })
      : Promise.resolve([]),
    db.user.findMany({
      where: {
        id: {
          in: est.versions.flatMap((x) => [x.createdById, x.approvedById]).filter((x): x is string => !!x),
        },
      },
      select: { id: true, name: true },
    }),
  ]);
  const names = new Map(people.map((p) => [p.id, p.name]));
  const t = calculateEstimate(v.lineItems, v);
  const editable = (v.status === "DRAFT" || v.status === "REJECTED") && can(ctx.role, "estimate:write");
  const path = `/app/estimates/${est.id}`;
  const breakdown = Object.entries(t.byCategory)
    .filter(([, a]) => !a.isZero())
    .map(([k, a]) => ({ key: titleCase(k), value: a.toNumber() }))
    .sort((a, b) => b.value - a.value);
  const prev = est.versions.find((x) => x.versionNumber === v.versionNumber - 1);
  return (
    <>
      <PageHeader
        breadcrumbs={[
          { label: "Estimates", href: "/app/estimates" },
          ...(est.bid ? [{ label: est.bid.title.slice(0, 40), href: `/app/bids/${est.bid.id}` }] : []),
          { label: `v${v.versionNumber}` },
        ]}
        title={est.name}
        description={
          <span className="flex items-center gap-2">
            Version {v.versionNumber} <StatusBadge value={v.status} map={EST_TONES} />
            {v.approvedAt ? (
              <span>
                · approved {formatDateTime(v.approvedAt)} by {names.get(v.approvedById ?? "") ?? "—"}
              </span>
            ) : null}
            {v.rejectionReason ? (
              <span className="text-destructive">· rejected: {v.rejectionReason}</span>
            ) : null}
          </span>
        }
        actions={
          <>
            {v.status === "DRAFT" || v.status === "REJECTED" ? (
              can(ctx.role, "estimate:write") ? (
                <ActionButton
                  action={submitEstimateAction}
                  fields={{ versionId: v.id, estimateId: est.id }}
                  success="Submitted for approval"
                >
                  <Send /> Submit for approval
                </ActionButton>
              ) : null
            ) : v.status === "PENDING_APPROVAL" && can(ctx.role, "estimate:approve") ? (
              <DecideButtons versionId={v.id} estimateId={est.id} />
            ) : null}
            {can(ctx.role, "estimate:write") ? (
              <ActionButton
                action={createRevisionAction}
                fields={{ versionId: v.id, estimateId: est.id }}
                variant="outline"
                success="New revision created"
                redirectTo={`/app/estimates/${est.id}?v={versionId}`}
              >
                <Copy /> New revision
              </ActionButton>
            ) : null}
            {prev ? (
              <Button asChild variant="outline">
                <Link href={`/app/estimates/${est.id}/compare?a=${prev.id}&b=${v.id}`}>
                  <GitCompare /> Compare to v{prev.versionNumber}
                </Link>
              </Button>
            ) : null}
            <Button asChild variant="outline">
              <a href={`/api/export/estimate/${v.id}`}>
                <Download /> CSV
              </a>
            </Button>
            {can(ctx.role, "estimate:write") ? (
              <SaveTemplateButton versionId={v.id} defaultName={`${est.name} template`.slice(0, 200)} />
            ) : null}
          </>
        }
      />
      <div className="mb-6 grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
        <Stat label="Bid price" value={formatUSD(t.totalPrice)} sub="Calculated on the server" />
        <Stat
          label="Total cost"
          value={formatUSD(t.totalCost)}
          sub={`Direct ${formatUSD(t.directCost, { compact: true })}`}
        />
        <Stat
          label="Profit"
          value={formatUSD(t.profitAmount)}
          sub={`${dec(v.profitPct).toString()}% markup input`}
        />
        <Stat label="Markup" value={formatPct(t.markupPct, 2)} sub="Profit ÷ total cost" />
        <Stat
          label="Gross margin"
          value={formatPct(t.grossMarginPct, 2)}
          sub="Profit ÷ bid price"
          tone="good"
        />
        <Stat
          label="Approval"
          value={<StatusBadge value={v.status} map={EST_TONES} />}
          sub={
            v.approvedAt
              ? `By ${names.get(v.approvedById ?? "") ?? "—"} · ${formatDateTime(v.approvedAt)}`
              : v.status === "PENDING_APPROVAL"
                ? "Awaiting Finance/Admin"
                : `Version ${v.versionNumber}`
          }
        />
      </div>
      <div className="@container">
        <div className="grid gap-5 @min-[1350px]:grid-cols-[minmax(0,1fr)_360px]">
          <div className="min-w-0 space-y-4">
            <Card>
              <CardHeader
                title="Line items"
                description={
                  editable
                    ? "Quantities × unit costs. Choose a cost code to prefill category, unit and rate."
                    : "This version is locked. Create a new revision to make changes."
                }
              />
              {editable ? (
                <LineItemEditor
                  versionId={v.id}
                  estimateId={est.id}
                  costCodes={costCodes.map((c) => ({
                    id: c.id,
                    code: c.code,
                    description: c.description,
                    category: c.category,
                    defaultUnit: c.defaultUnit,
                    defaultUnitCost: c.defaultUnitCost.toString(),
                  }))}
                  initial={v.lineItems.map((l) => ({
                    key: l.id,
                    costCodeId: l.costCodeId,
                    category: l.category,
                    description: l.description,
                    quantity: dec(l.quantity).toString(),
                    unit: l.unit,
                    unitCost: dec(l.unitCost).toString(),
                    taxable: l.taxable,
                  }))}
                />
              ) : (
                <Table>
                  <THead>
                    <TR>
                      <TH>Code</TH>
                      <TH>Category</TH>
                      <TH>Description</TH>
                      <TH numeric>Qty</TH>
                      <TH>Unit</TH>
                      <TH numeric>Unit cost</TH>
                      <TH>Tax</TH>
                      <TH numeric>Extended</TH>
                    </TR>
                  </THead>
                  <TBody>
                    {v.lineItems.map((l) => (
                      <TR key={l.id}>
                        <TD className="font-mono text-xs">{l.costCode?.code ?? "—"}</TD>
                        <TD className="text-xs">{titleCase(l.category)}</TD>
                        <TD>{l.description}</TD>
                        <TD numeric>{dec(l.quantity).toString()}</TD>
                        <TD className="text-xs">{l.unit}</TD>
                        <TD numeric>{formatUSD(l.unitCost)}</TD>
                        <TD className="text-xs">{l.taxable ? "Yes" : ""}</TD>
                        <TD numeric>{formatUSD(l.extendedCost)}</TD>
                      </TR>
                    ))}
                  </TBody>
                </Table>
              )}
            </Card>
            <div className="grid gap-4 lg:grid-cols-2">
              <Card>
                <CardHeader title="Direct cost breakdown" />
                <CardBody className="h-64">
                  <HorizontalValueChart data={breakdown} labelWidth={110} />
                </CardBody>
                <CardBody className="border-t pt-4">
                  <ul className="space-y-2.5">
                    {breakdown.map((b) => {
                      const pct = t.directCost.isZero() ? 0 : (b.value / t.directCost.toNumber()) * 100;
                      return (
                        <li
                          key={b.key}
                          className="grid grid-cols-[110px_1fr_88px_44px] items-center gap-3 text-[12.5px]"
                        >
                          <span className="truncate text-slate-700">{b.key}</span>
                          <Progress value={pct} label={`${b.key} share of direct cost`} />
                          <span className="tabular text-right font-medium">
                            {formatUSD(b.value, { compact: true })}
                          </span>
                          <span className="tabular text-right text-slate-600">{pct.toFixed(0)}%</span>
                        </li>
                      );
                    })}
                  </ul>
                </CardBody>
              </Card>
              <Card>
                <CardHeader title="Versions" />
                <ul className="divide-y">
                  {est.versions.map((x) => (
                    <li
                      key={x.id}
                      className={`flex items-center justify-between px-4 py-2 ${x.id === v.id ? "bg-navy-50/60" : ""}`}
                    >
                      <Link
                        href={`/app/estimates/${est.id}?v=${x.id}`}
                        className="text-[13px] hover:underline"
                      >
                        v{x.versionNumber}{" "}
                        <span className="text-muted-foreground text-xs">· {formatDateTime(x.createdAt)}</span>
                      </Link>
                      <span className="flex items-center gap-2">
                        <span className="tabular text-xs">{formatUSD(x.totalPrice)}</span>
                        <StatusBadge value={x.status} map={EST_TONES} />
                      </span>
                    </li>
                  ))}
                </ul>
              </Card>
            </div>
            {quoteRequests.length ? (
              <Card>
                <CardHeader
                  title="Subcontractor quotations for this bid"
                  description="Compare quotes side by side before carrying a number into the estimate"
                />
                <ul className="divide-y">
                  {quoteRequests.map((q) => (
                    <li key={q.id} className="flex items-center justify-between px-4 py-2 text-[13px]">
                      <Link href={`/app/subcontractors/quotes/${q.id}`} className="hover:underline">
                        {q.title}
                      </Link>
                      <span className="text-muted-foreground text-xs">{q._count.quotes} quotes</span>
                    </li>
                  ))}
                </ul>
              </Card>
            ) : null}
          </div>

          <div className="grid content-start gap-5 @min-[1350px]:grid-cols-1 @3xl:grid-cols-2">
            <Card>
              <CardHeader
                title="Pricing"
                description="Calculated on the server from saved line items"
                actions={
                  <GenerateDocButtons
                    kind="ESTIMATE_SUMMARY"
                    refId={v.id}
                    path={path}
                    label="PDF"
                    canGenerate={can(ctx.role, "document:generate")}
                  />
                }
              />
              <CardBody className="space-y-1.5 text-[13px]">
                {(
                  [
                    ["Direct cost", t.directCost],
                    [`Sales tax (${dec(v.taxPct)}% of ${formatUSD(t.taxableBase)})`, t.taxAmount],
                    [`Overhead (${dec(v.overheadPct)}%)`, t.overheadAmount],
                    [`Contingency (${dec(v.contingencyPct)}%)`, t.contingencyAmount],
                    [`Bonds & insurance (${dec(v.bondInsurancePct)}%)`, t.bondInsuranceAmount],
                  ] as [string, ReturnType<typeof dec>][]
                ).map(([l, a]) => (
                  <div key={l} className="flex justify-between">
                    <span className="text-muted-foreground">{l}</span>
                    <span className="tabular">{formatUSD(a)}</span>
                  </div>
                ))}
                <div className="flex justify-between border-t pt-1.5 font-medium">
                  <span>Total cost</span>
                  <span className="tabular">{formatUSD(t.totalCost)}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-muted-foreground">
                    Profit ({dec(v.profitPct).toString()}% markup)
                  </span>
                  <span className="tabular">{formatUSD(t.profitAmount)}</span>
                </div>
                <div className="flex justify-between border-t pt-1.5 text-base font-semibold">
                  <span>Bid price</span>
                  <span className="tabular">{formatUSD(t.totalPrice)}</span>
                </div>
                <div className="mt-2 grid grid-cols-2 gap-2">
                  <div className="bg-muted rounded-md p-2">
                    <div className="text-muted-foreground text-[11px] uppercase">Markup</div>
                    <div className="tabular font-semibold">{formatPct(t.markupPct, 2)}</div>
                    <div className="text-muted-foreground text-[11px]">profit ÷ total cost</div>
                  </div>
                  <div className="bg-muted rounded-md p-2">
                    <div className="text-muted-foreground text-[11px] uppercase">Gross margin</div>
                    <div className="tabular font-semibold">{formatPct(t.grossMarginPct, 2)}</div>
                    <div className="text-muted-foreground text-[11px]">profit ÷ bid price</div>
                  </div>
                </div>
                {!dec(v.totalPrice).equals(t.totalPrice) ? (
                  <p className="text-warning text-xs">
                    Stored totals are being refreshed; save to recalculate.
                  </p>
                ) : null}
              </CardBody>
            </Card>
            <Card>
              <CardHeader title="Markups & rates" />
              <CardBody>
                <RatesForm
                  versionId={v.id}
                  estimateId={est.id}
                  editable={editable}
                  notes={v.notes ?? ""}
                  rates={{
                    overheadPct: dec(v.overheadPct).toString(),
                    contingencyPct: dec(v.contingencyPct).toString(),
                    taxPct: dec(v.taxPct).toString(),
                    profitPct: dec(v.profitPct).toString(),
                    bondInsurancePct: dec(v.bondInsurancePct).toString(),
                  }}
                />
              </CardBody>
            </Card>
          </div>
        </div>
      </div>
    </>
  );
}
