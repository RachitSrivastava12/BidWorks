import Link from "next/link";
import type { Metadata } from "next";
import { ExternalLink } from "lucide-react";
import { db } from "@/lib/db";
import { requireSession } from "@/server/session";
import { can } from "@/server/auth/rbac";
import { getQuoteComparison } from "@/server/services/quotes";
import { formatUSD } from "@/lib/money";
import { formatDate, formatDateTime, titleCase } from "@/lib/utils";
import { KV, PageHeader } from "@/components/app/primitives";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ActionButton } from "@/components/ui/form";
import { publishQuoteRequestAction, closeQuoteRequestAction, quoteStatusAction } from "../../actions";
import { RecordQuoteDialog } from "./client";

export const metadata: Metadata = { title: "Quote comparison" };

export default async function QuoteComparisonPage({ params }: { params: Promise<{ id: string }> }) {
  const { ctx } = await requireSession();
  const { id } = await params;
  const { request: r, comparison, all } = await getQuoteComparison(ctx, id);
  const subs = await db.company.findMany({
    where: { orgId: ctx.orgId, type: "SUBCONTRACTOR" },
    select: { id: true, name: true },
    orderBy: { name: "asc" },
  });
  const w = can(ctx.role, "quote:write");
  const withdrawn = all.filter((q) => q.status === "WITHDRAWN" || q.status === "DECLINED");
  return (
    <>
      <PageHeader
        breadcrumbs={[
          { label: "Subcontractors", href: "/app/subcontractors?tab=quotes" },
          { label: r.title.slice(0, 40) },
        ]}
        title={r.title}
        description={
          <span className="flex items-center gap-2">
            {r.isPublished ? (
              <Badge tone="green">Published on portal</Badge>
            ) : (
              <Badge>{titleCase(r.status)}</Badge>
            )}{" "}
            {r.trade} · quotes due {formatDateTime(r.dueAt)}
          </span>
        }
        actions={
          w ? (
            <>
              {r.isPublished ? (
                <Button asChild variant="outline">
                  <a href={`/subcontractors/${r.publicSlug}`} target="_blank" rel="noopener">
                    <ExternalLink /> View on portal
                  </a>
                </Button>
              ) : null}
              {r.status !== "CLOSED" ? (
                <ActionButton
                  action={publishQuoteRequestAction}
                  fields={{ id: r.id, publish: r.isPublished ? "0" : "1" }}
                  variant={r.isPublished ? "outline" : "default"}
                  success={r.isPublished ? "Unpublished" : "Published to the subcontractor portal"}
                  confirm={
                    r.isPublished
                      ? undefined
                      : "Publish this scope publicly? Only the title, trade, scope, general location and due date are shown."
                  }
                >
                  {r.isPublished ? "Unpublish" : "Publish to portal"}
                </ActionButton>
              ) : null}
              {r.status !== "CLOSED" ? (
                <ActionButton
                  action={closeQuoteRequestAction}
                  fields={{ id: r.id }}
                  variant="ghost"
                  confirm="Close this request? It will be removed from the portal."
                  success="Closed"
                >
                  Close
                </ActionButton>
              ) : null}
              <RecordQuoteDialog requestId={r.id} subs={subs} />
            </>
          ) : null
        }
      />
      <div className="mb-4 grid gap-4 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader title="Public scope" description="Exactly what subcontractors see on the portal" />
          <CardBody>
            <p className="text-[13px] whitespace-pre-wrap">{r.scope}</p>
            <p className="text-muted-foreground mt-2 text-xs">Location: {r.location ?? "—"}</p>
          </CardBody>
        </Card>
        <Card>
          <CardHeader title="Summary" />
          <CardBody>
            <KV
              items={[
                ["Quotes received", String(comparison.ranked.length)],
                ["Low quote", comparison.ranked.length ? formatUSD(comparison.low) : "—"],
                ["Average", comparison.ranked.length ? formatUSD(comparison.average) : "—"],
                [
                  "Bid",
                  r.bid ? (
                    <Link key="b" href={`/app/bids/${r.bid.id}`} className="text-navy-600 hover:underline">
                      {r.bid.title}
                    </Link>
                  ) : (
                    "—"
                  ),
                ],
              ]}
            />
          </CardBody>
        </Card>
      </div>
      <Card>
        <CardHeader
          title="Side-by-side comparison"
          description="Ranked low to high. Compare inclusions and exclusions before selecting — the low number is not always the low cost."
        />
        {comparison.ranked.length === 0 ? (
          <p className="text-muted-foreground px-4 py-8 text-center text-xs">No quotes yet.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[720px] border-collapse text-[13px]">
              <thead>
                <tr className="bg-muted/60 text-left">
                  <th
                    scope="row"
                    className="text-muted-foreground w-40 px-3 py-2 text-[11px] font-semibold uppercase"
                  >
                    Quote
                  </th>
                  {comparison.ranked.map((q) => (
                    <th key={q.id} scope="col" className="min-w-52 border-l px-3 py-2 align-top">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-semibold">{q.companyName}</span>
                        {q.rank === 1 ? <Badge tone="green">Low</Badge> : null}
                      </div>
                      <div className="text-muted-foreground text-xs font-normal">{q.contactName}</div>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y">
                {(
                  [
                    [
                      "Amount",
                      (q: (typeof comparison.ranked)[number]) => (
                        <span className="tabular text-base font-semibold">{formatUSD(q.amount)}</span>
                      ),
                    ],
                    [
                      "vs. low",
                      (q: (typeof comparison.ranked)[number]) =>
                        q.rank === 1 ? (
                          "—"
                        ) : (
                          <span className="tabular">
                            +{formatUSD(q.deltaFromLow)} ({q.pctAboveLow.toFixed(1)}%)
                          </span>
                        ),
                    ],
                    ["Inclusions", (q: (typeof comparison.ranked)[number]) => q.inclusions ?? "—"],
                    [
                      "Exclusions",
                      (q: (typeof comparison.ranked)[number]) => (
                        <span className={q.exclusions ? "text-warning" : ""}>{q.exclusions ?? "—"}</span>
                      ),
                    ],
                    ["Notes", (q: (typeof comparison.ranked)[number]) => q.notes ?? "—"],
                    ["Valid until", (q: (typeof comparison.ranked)[number]) => formatDate(q.validUntil)],
                    [
                      "Submitted",
                      (q: (typeof comparison.ranked)[number]) =>
                        `${formatDateTime(q.submittedAt)} · ${q.source === "PORTAL" ? "portal" : "entered by staff"}`,
                    ],
                    [
                      "Files",
                      (q: (typeof comparison.ranked)[number]) =>
                        q.documents.length
                          ? q.documents.map((d) => (
                              <a
                                key={d.id}
                                href={`/api/files/${d.versions[0]?.id}`}
                                className="text-navy-600 block hover:underline"
                              >
                                {d.name}
                              </a>
                            ))
                          : "—",
                    ],
                    [
                      "Status",
                      (q: (typeof comparison.ranked)[number]) => (
                        <Badge
                          tone={
                            q.status === "SELECTED"
                              ? "green"
                              : q.status === "UNDER_REVIEW"
                                ? "navy"
                                : "neutral"
                          }
                        >
                          {titleCase(q.status)}
                        </Badge>
                      ),
                    ],
                  ] as [string, (q: (typeof comparison.ranked)[number]) => React.ReactNode][]
                ).map(([label, render]) => (
                  <tr key={label}>
                    <th scope="row" className="text-muted-foreground px-3 py-2 text-left text-xs font-medium">
                      {label}
                    </th>
                    {comparison.ranked.map((q) => (
                      <td key={q.id} className="border-l px-3 py-2 align-top text-xs">
                        {render(q)}
                      </td>
                    ))}
                  </tr>
                ))}
                {w ? (
                  <tr>
                    <th scope="row" className="text-muted-foreground px-3 py-2 text-left text-xs font-medium">
                      Actions
                    </th>
                    {comparison.ranked.map((q) => (
                      <td key={q.id} className="space-x-1 border-l px-3 py-2">
                        {q.status !== "SELECTED" ? (
                          <ActionButton
                            action={quoteStatusAction}
                            fields={{ id: q.id, requestId: r.id, status: "SELECTED" }}
                            size="sm"
                            success={`${q.companyName} selected`}
                          >
                            Select
                          </ActionButton>
                        ) : null}
                        {q.status === "SUBMITTED" ? (
                          <ActionButton
                            action={quoteStatusAction}
                            fields={{ id: q.id, requestId: r.id, status: "UNDER_REVIEW" }}
                            size="sm"
                            variant="outline"
                          >
                            Review
                          </ActionButton>
                        ) : null}
                        <ActionButton
                          action={quoteStatusAction}
                          fields={{ id: q.id, requestId: r.id, status: "DECLINED" }}
                          size="sm"
                          variant="ghost"
                        >
                          Decline
                        </ActionButton>
                      </td>
                    ))}
                  </tr>
                ) : null}
              </tbody>
            </table>
          </div>
        )}
        {withdrawn.length ? (
          <p className="text-muted-foreground border-t px-4 py-2 text-xs">
            Excluded from comparison:{" "}
            {withdrawn.map((q) => `${q.companyName} (${titleCase(q.status)})`).join(", ")}
          </p>
        ) : null}
      </Card>
    </>
  );
}
