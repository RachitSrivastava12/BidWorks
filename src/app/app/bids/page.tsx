import Link from "next/link";
import type { Metadata } from "next";
import { Columns3, Download, List, Plus } from "lucide-react";
import type { BidStage, Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { requireSession } from "@/server/session";
import { can } from "@/server/auth/rbac";
import { BID_STAGES, STAGE_LABELS, TRANSITIONS } from "@/server/bids/state-machine";
import { formatUSD } from "@/lib/money";
import { cn, daysUntil, formatDate, initials, requestNow, titleCase } from "@/lib/utils";
import { BID_STAGE_TONES, EmptyState, PageHeader, StatusBadge } from "@/components/app/primitives";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input, Select } from "@/components/ui/input";
import { Table, TBody, TD, TH, THead, TR } from "@/components/ui/table";
import { StageMover } from "./stage-mover";

export const metadata: Metadata = { title: "Bid pipeline" };

const BOARD: BidStage[] = [
  "DISCOVERED",
  "UNDER_REVIEW",
  "QUALIFIED",
  "ESTIMATING",
  "READY_TO_SUBMIT",
  "SUBMITTED",
  "AWARDED",
  "LOST",
];

export default async function BidsPage({
  searchParams,
}: {
  searchParams: Promise<{ view?: string; q?: string; owner?: string; stage?: string; closed?: string }>;
}) {
  const { ctx } = await requireSession();
  const sp = await searchParams;
  const view = sp.view === "table" ? "table" : "board";
  const where: Prisma.BidWhereInput = { orgId: ctx.orgId };
  if (sp.q)
    where.OR = [
      { title: { contains: sp.q, mode: "insensitive" } },
      { solicitationNumber: { contains: sp.q, mode: "insensitive" } },
      { agencyName: { contains: sp.q, mode: "insensitive" } },
    ];
  if (sp.owner) where.ownerId = sp.owner;
  if (sp.stage && BID_STAGES.includes(sp.stage as BidStage)) where.stage = sp.stage as BidStage;
  // Board shows the last 120 days of closed bids unless "show all" is selected.
  const closedCutoff = new Date(requestNow() - 120 * 86_400_000);
  const boardFilter: Prisma.BidWhereInput = sp.closed
    ? {}
    : { OR: [{ closedAt: null }, { closedAt: { gte: closedCutoff } }] };
  const [bids, members] = await Promise.all([
    db.bid.findMany({
      where:
        view === "board"
          ? {
              AND: [
                where.OR ? { OR: where.OR } : {},
                { orgId: ctx.orgId, ...(sp.owner ? { ownerId: sp.owner } : {}) },
                boardFilter,
              ],
            }
          : where,
      orderBy: [{ dueAt: { sort: "asc", nulls: "last" } }],
      include: { _count: { select: { tasks: { where: { status: { not: "DONE" } } } } } },
    }),
    db.membership.findMany({
      where: { orgId: ctx.orgId },
      include: { user: { select: { id: true, name: true } } },
    }),
  ]);
  const names = new Map(members.map((m) => [m.userId, m.user.name]));
  const writable = can(ctx.role, "bid:write");
  const link = (over: Record<string, string | undefined>) =>
    `/app/bids?${new URLSearchParams(Object.entries({ ...sp, ...over }).filter(([, v]) => v) as [string, string][]).toString()}`;
  const total = (stage: BidStage) =>
    bids.filter((b) => b.stage === stage).reduce((s, b) => s + Number(b.bidValue ?? b.awardAmount ?? 0), 0);
  return (
    <>
      <PageHeader
        title="Bid pipeline"
        description="Track every pursuit from discovery to award. Stage changes are validated and recorded."
        actions={
          <>
            <div className="bg-surface flex rounded-md border p-0.5" role="group" aria-label="View">
              <Link
                href={link({ view: undefined })}
                aria-current={view === "board" ? "page" : undefined}
                className={cn(
                  "flex items-center gap-1 rounded px-2 py-1 text-xs",
                  view === "board" ? "bg-muted font-medium" : "text-muted-foreground",
                )}
              >
                <Columns3 className="size-3.5" /> Board
              </Link>
              <Link
                href={link({ view: "table" })}
                aria-current={view === "table" ? "page" : undefined}
                className={cn(
                  "flex items-center gap-1 rounded px-2 py-1 text-xs",
                  view === "table" ? "bg-muted font-medium" : "text-muted-foreground",
                )}
              >
                <List className="size-3.5" /> Table
              </Link>
            </div>
            <Button asChild variant="outline">
              <a href="/api/export/bids">
                <Download /> Export CSV
              </a>
            </Button>
            {writable ? (
              <Button asChild>
                <Link href="/app/bids/new">
                  <Plus /> New bid
                </Link>
              </Button>
            ) : null}
          </>
        }
      />
      <form method="get" className="mb-3 flex flex-wrap items-center gap-2">
        {view === "table" ? <input type="hidden" name="view" value="table" /> : null}
        <Input
          name="q"
          defaultValue={sp.q}
          placeholder="Search title, solicitation, agency"
          className="w-64"
          aria-label="Search bids"
        />
        <Select name="owner" defaultValue={sp.owner ?? ""} className="w-44" aria-label="Owner">
          <option value="">All owners</option>
          {members.map((m) => (
            <option key={m.userId} value={m.userId}>
              {m.user.name}
            </option>
          ))}
        </Select>
        {view === "table" ? (
          <Select name="stage" defaultValue={sp.stage ?? ""} className="w-40" aria-label="Stage">
            <option value="">All stages</option>
            {BID_STAGES.map((s) => (
              <option key={s} value={s}>
                {STAGE_LABELS[s]}
              </option>
            ))}
          </Select>
        ) : (
          <label className="text-muted-foreground flex items-center gap-1.5 text-xs">
            <input
              type="checkbox"
              name="closed"
              value="1"
              defaultChecked={!!sp.closed}
              className="accent-navy-700"
            />{" "}
            Include older closed bids
          </label>
        )}
        <Button type="submit" variant="outline">
          Filter
        </Button>
      </form>

      {view === "board" ? (
        <div className="-mx-4 overflow-x-auto px-4 pb-2 sm:-mx-6 sm:px-6">
          <div className="grid min-w-[1400px] grid-cols-8 gap-3">
            {BOARD.map((stage) => {
              const col = bids.filter((b) => b.stage === stage);
              return (
                <section
                  key={stage}
                  aria-label={STAGE_LABELS[stage]}
                  className="bg-muted/60 flex min-h-[200px] flex-col rounded-lg"
                >
                  <header className="flex items-center justify-between px-3 py-2">
                    <h2 className="text-charcoal text-xs font-semibold tracking-wide uppercase">
                      {STAGE_LABELS[stage]}
                    </h2>
                    <span className="text-muted-foreground tabular text-[11px]">{col.length}</span>
                  </header>
                  <div className="text-muted-foreground tabular px-3 pb-1 text-[11px]">
                    {formatUSD(total(stage), { compact: true })}
                  </div>
                  <ol className="flex-1 space-y-2 p-2">
                    {col.map((b) => {
                      const d = daysUntil(b.dueAt);
                      return (
                        <li key={b.id} className="bg-surface rounded-md border p-2.5 shadow-xs">
                          <Link
                            href={`/app/bids/${b.id}`}
                            className="line-clamp-2 text-[13px] leading-snug font-medium hover:underline"
                          >
                            {b.title}
                          </Link>
                          <div className="text-muted-foreground mt-1 truncate text-[11px]">
                            {b.agencyName ?? "—"}
                          </div>
                          <div className="mt-2 flex items-center justify-between text-[11px]">
                            <span
                              className={cn(
                                "tabular",
                                d !== null &&
                                  d >= 0 &&
                                  d <= 3 &&
                                  !["AWARDED", "LOST", "SUBMITTED"].includes(b.stage)
                                  ? "text-destructive font-semibold"
                                  : "text-muted-foreground",
                              )}
                            >
                              {b.dueAt ? `Due ${formatDate(b.dueAt).replace(/, \d{4}$/, "")}` : "No due date"}
                            </span>
                            <span className="tabular font-medium">
                              {(b.awardAmount ?? b.bidValue)
                                ? formatUSD(b.awardAmount ?? b.bidValue, { compact: true })
                                : ""}
                            </span>
                          </div>
                          <div className="mt-2 flex items-center justify-between">
                            <span
                              className="bg-navy-50 text-navy-700 grid size-5 place-items-center rounded-full text-[9px] font-semibold"
                              title={b.ownerId ? names.get(b.ownerId) : "Unassigned"}
                            >
                              {b.ownerId ? initials(names.get(b.ownerId) ?? "?") : "–"}
                            </span>
                            {writable ? (
                              <StageMover
                                bidId={b.id}
                                allowed={TRANSITIONS[b.stage]}
                                labels={STAGE_LABELS}
                                compact
                                defaultAward={b.bidValue?.toString()}
                              />
                            ) : null}
                          </div>
                        </li>
                      );
                    })}
                    {col.length === 0 ? (
                      <li className="text-muted-foreground py-6 text-center text-[11px]">No bids</li>
                    ) : null}
                  </ol>
                </section>
              );
            })}
          </div>
          <p className="text-muted-foreground mt-2 text-[11px]">
            No-bid and cancelled pursuits are listed in the table view.
          </p>
        </div>
      ) : (
        <Card>
          {bids.length === 0 ? (
            <EmptyState
              title="No bids match"
              description="Add opportunities to the pipeline from the Opportunities page, or create a bid manually."
            />
          ) : (
            <Table>
              <THead>
                <TR>
                  <TH>Bid</TH>
                  <TH>Agency / client</TH>
                  <TH>Stage</TH>
                  <TH>Service line</TH>
                  <TH>Owner</TH>
                  <TH>Due</TH>
                  <TH numeric>Bid value</TH>
                  <TH numeric>Exp. margin</TH>
                  <TH numeric>Open tasks</TH>
                </TR>
              </THead>
              <TBody>
                {bids.map((b) => (
                  <TR key={b.id}>
                    <TD className="max-w-sm">
                      <Link href={`/app/bids/${b.id}`} className="font-medium hover:underline">
                        {b.title}
                      </Link>
                      <div className="text-muted-foreground font-mono text-[11px]">
                        {b.solicitationNumber ?? "—"}
                      </div>
                    </TD>
                    <TD className="text-xs">{b.agencyName ?? "—"}</TD>
                    <TD>
                      <StatusBadge value={b.stage} map={BID_STAGE_TONES} />
                    </TD>
                    <TD className="text-xs">{titleCase(b.serviceLine)}</TD>
                    <TD className="text-xs">{b.ownerId ? names.get(b.ownerId) : "—"}</TD>
                    <TD className="text-xs whitespace-nowrap">{formatDate(b.dueAt)}</TD>
                    <TD numeric>{formatUSD(b.awardAmount ?? b.bidValue)}</TD>
                    <TD numeric>
                      {b.expectedMarginPct ? `${Number(b.expectedMarginPct).toFixed(1)}%` : "—"}
                    </TD>
                    <TD numeric>{b._count.tasks}</TD>
                  </TR>
                ))}
              </TBody>
            </Table>
          )}
        </Card>
      )}
    </>
  );
}
