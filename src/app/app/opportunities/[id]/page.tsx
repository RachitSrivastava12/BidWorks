import Link from "next/link";
import type { Metadata } from "next";
import { ExternalLink, Plus, Bookmark, BookmarkCheck } from "lucide-react";
import { requireSession } from "@/server/session";
import { getOpportunity } from "@/server/services/opportunities";
import { RELEVANCE_DISCLAIMER } from "@/server/opportunities/relevance";
import { can } from "@/server/auth/rbac";
import { STAGE_LABELS } from "@/server/bids/state-machine";
import { daysUntil, formatDate, formatDateTime, titleCase } from "@/lib/utils";
import { KV, PageHeader } from "@/components/app/primitives";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ActionButton } from "@/components/ui/form";
import { addToPipelineAction, toggleBookmarkAction } from "../actions";

export const metadata: Metadata = { title: "Opportunity" };

type Contact = { name?: string; email?: string; phone?: string; title?: string; type?: string };
type Attachment = { url: string; name?: string };

export default async function OpportunityPage({ params }: { params: Promise<{ id: string }> }) {
  const { ctx } = await requireSession();
  const { id } = await params;
  const o = await getOpportunity(ctx, id);
  const contacts = (o.contacts as Contact[]) ?? [];
  const attachments = (o.attachments as Attachment[]) ?? [];
  const d = daysUntil(o.responseDeadline);
  const bid = o.bids[0];
  return (
    <>
      <PageHeader
        breadcrumbs={[
          { label: "Opportunities", href: "/app/opportunities" },
          { label: o.solicitationNumber ?? o.externalId },
        ]}
        title={o.title}
        description={
          <span className="flex flex-wrap items-center gap-1.5">
            {o.source === "SAMPLE" ? (
              <Badge tone="purple">Sample data — fictional</Badge>
            ) : o.source === "SAM_GOV" ? (
              <Badge tone="navy">SAM.gov</Badge>
            ) : (
              <Badge>{titleCase(o.source)} (import)</Badge>
            )}
            {!o.active ? <Badge tone="red">Inactive / archived</Badge> : null}
            {o.version > 1 ? <Badge tone="orange">Amended · v{o.version}</Badge> : null}
            <span>Last synchronized {formatDateTime(o.lastSyncedAt)}</span>
          </span>
        }
        actions={
          <>
            <ActionButton action={toggleBookmarkAction} fields={{ id: o.id }} variant="outline">
              {o.bookmarks.length ? <BookmarkCheck className="text-accent" /> : <Bookmark />}{" "}
              {o.bookmarks.length ? "Bookmarked" : "Bookmark"}
            </ActionButton>
            {o.sourceUrl ? (
              <Button asChild variant="outline">
                <a href={o.sourceUrl} target="_blank" rel="noopener noreferrer">
                  <ExternalLink /> Official source
                </a>
              </Button>
            ) : null}
            {bid ? (
              <Button asChild>
                <Link href={`/app/bids/${bid.id}`}>Open bid ({STAGE_LABELS[bid.stage]})</Link>
              </Button>
            ) : can(ctx.role, "bid:write") ? (
              <ActionButton
                action={addToPipelineAction}
                fields={{ id: o.id }}
                success="Added to bid pipeline"
                redirectTo="/app/bids/{bidId}"
              >
                <Plus /> Add to bid pipeline
              </ActionButton>
            ) : null}
          </>
        }
      />
      <div className="grid gap-4 lg:grid-cols-3">
        <div className="space-y-4 lg:col-span-2">
          <Card>
            <CardHeader title="Solicitation details" />
            <CardBody>
              <KV
                cols={3}
                items={[
                  [
                    "Solicitation number",
                    <span key="s" className="font-mono">
                      {o.solicitationNumber ?? "—"}
                    </span>,
                  ],
                  ["Notice type", o.noticeType ?? "—"],
                  [
                    "Classification",
                    titleCase(o.solicitationType)
                      .replace("Rfp", "RFP")
                      .replace("Rfq", "RFQ")
                      .replace("Itb", "ITB"),
                  ],
                  ["Agency", o.agency ?? "—"],
                  ["Department", o.department ?? "—"],
                  ["Office", o.office ?? "—"],
                  [
                    "NAICS",
                    <span key="n" className="font-mono">
                      {o.naicsCode ?? "—"}
                    </span>,
                  ],
                  [
                    "PSC",
                    <span key="p" className="font-mono">
                      {o.pscCode ?? "—"}
                    </span>,
                  ],
                  ["Set-aside", o.setAside ?? "None listed"],
                  [
                    "Place of performance",
                    [o.popCity, o.popState, o.popZip].filter(Boolean).join(", ") || "—",
                  ],
                  ["Posted", formatDate(o.postedDate)],
                  [
                    "Response deadline",
                    <span
                      key="r"
                      className={d !== null && d <= 7 && d >= 0 ? "text-destructive font-semibold" : ""}
                    >
                      {o.responseDeadline
                        ? `${formatDateTime(o.responseDeadline)}${d !== null ? ` (${d < 0 ? "closed" : `${d} days`})` : ""}`
                        : "—"}
                    </span>,
                  ],
                ]}
              />
            </CardBody>
          </Card>
          <Card>
            <CardHeader title="Description" />
            <CardBody>
              {o.description ? (
                <p className="text-[13px] whitespace-pre-wrap">{o.description}</p>
              ) : o.descriptionUrl ? (
                <p className="text-muted-foreground text-[13px]">
                  SAM.gov provides the full description through its description endpoint, which requires an
                  API key. Open the{" "}
                  {o.sourceUrl ? (
                    <a
                      href={o.sourceUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-navy-600 hover:underline"
                    >
                      official notice
                    </a>
                  ) : (
                    "official notice"
                  )}{" "}
                  to read it.
                </p>
              ) : (
                <p className="text-muted-foreground text-[13px]">No description provided by the source.</p>
              )}
            </CardBody>
          </Card>
          <Card>
            <CardHeader
              title="Attachments"
              description="Links to documents published by the issuing agency"
            />
            <CardBody>
              {attachments.length === 0 ? (
                <p className="text-muted-foreground text-[13px]">
                  No attachments listed. Check the official source for the solicitation package.
                </p>
              ) : (
                <ul className="space-y-1 text-[13px]">
                  {attachments.map((a) => (
                    <li key={a.url}>
                      <a
                        href={a.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-navy-600 hover:underline"
                      >
                        {a.name ?? a.url}
                      </a>
                    </li>
                  ))}
                </ul>
              )}
            </CardBody>
          </Card>
          <Card>
            <CardHeader title="Amendment history" description="Changes detected between synchronizations" />
            {o.revisions.length === 0 ? (
              <CardBody>
                <p className="text-muted-foreground text-[13px]">
                  No changes since first seen on {formatDate(o.firstSeenAt)}.
                </p>
              </CardBody>
            ) : (
              <ul className="divide-y">
                {o.revisions.map((r) => (
                  <li key={r.id} className="px-4 py-2.5 text-[13px]">
                    <div className="font-medium">
                      Version {r.version} · {formatDateTime(r.createdAt)}
                    </div>
                    <ul className="text-muted-foreground mt-1 space-y-0.5 text-xs">
                      {Object.entries(r.changes as Record<string, { from: unknown; to: unknown }>).map(
                        ([field, ch]) => (
                          <li key={field}>
                            <span className="text-foreground font-medium">{field}</span>:{" "}
                            {String(ch.from ?? "—").slice(0, 80)} → {String(ch.to ?? "—").slice(0, 80)}
                          </li>
                        ),
                      )}
                    </ul>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </div>
        <div className="space-y-4">
          <Card>
            <CardHeader
              title={`Relevance ${o.relevance.score}/100`}
              description="Based on your capability profile"
            />
            <CardBody className="space-y-2">
              {o.relevance.factors.map((f) => (
                <div key={f.key}>
                  <div className="flex justify-between text-xs">
                    <span className="font-medium">{f.label}</span>
                    <span className="tabular">
                      {f.points}/{f.max}
                    </span>
                  </div>
                  <div className="bg-muted mt-1 h-1.5 rounded-full">
                    <div
                      className="bg-navy-600 h-1.5 rounded-full"
                      style={{ width: `${(f.points / f.max) * 100}%` }}
                    />
                  </div>
                  <p className="text-muted-foreground mt-0.5 text-[11px]">{f.detail}</p>
                </div>
              ))}
              <p className="rounded-md bg-amber-50 p-2 text-[11px] text-amber-900">{RELEVANCE_DISCLAIMER}</p>
            </CardBody>
          </Card>
          <Card>
            <CardHeader title="Contacts" />
            <CardBody>
              {contacts.length === 0 ? (
                <p className="text-muted-foreground text-[13px]">No contacts listed.</p>
              ) : (
                <ul className="space-y-2 text-[13px]">
                  {contacts.map((c, i) => (
                    <li key={i}>
                      <div className="font-medium">{c.name ?? "Unnamed contact"}</div>
                      {c.title ? <div className="text-muted-foreground text-xs">{c.title}</div> : null}
                      {c.email ? (
                        <a className="text-navy-600 text-xs hover:underline" href={`mailto:${c.email}`}>
                          {c.email}
                        </a>
                      ) : null}
                      {c.phone ? <div className="text-xs">{c.phone}</div> : null}
                    </li>
                  ))}
                </ul>
              )}
            </CardBody>
          </Card>
          <Card>
            <CardHeader title="Record" />
            <CardBody>
              <KV
                items={[
                  ["Source", titleCase(o.source)],
                  [
                    "External ID",
                    <span key="e" className="font-mono text-xs">
                      {o.externalId}
                    </span>,
                  ],
                  ["First seen", formatDate(o.firstSeenAt)],
                  ["Last synchronized", formatDateTime(o.lastSyncedAt)],
                ]}
              />
            </CardBody>
          </Card>
        </div>
      </div>
    </>
  );
}
