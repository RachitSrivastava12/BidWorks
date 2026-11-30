import Link from "next/link";
import type { Metadata } from "next";
import { Check, CircleDashed, HardHat, Trash2 } from "lucide-react";
import { db } from "@/lib/db";
import { requireSession } from "@/server/session";
import { can } from "@/server/auth/rbac";
import { getBidDetail } from "@/server/services/bids";
import { STAGE_LABELS, TRANSITIONS } from "@/server/bids/state-machine";
import { complianceProgress } from "@/server/compliance/logic";
import { formatPct, formatUSD } from "@/lib/money";
import { daysUntil, formatDate, formatDateTime, titleCase, requestNow } from "@/lib/utils";
import {
  BID_STAGE_TONES,
  EST_TONES,
  KV,
  PageHeader,
  Progress,
  StatusBadge,
} from "@/components/app/primitives";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ActionButton } from "@/components/ui/form";
import { DocumentsList } from "@/components/app/documents-panel";
import { NewTaskButton, TaskList } from "@/components/app/tasks";
import { GenerateDocButtons } from "@/components/app/generate-doc";
import { StageMover } from "../stage-mover";
import { convertToProjectAction, removeCompetitorAction, toggleChecklistAction } from "../actions";
import {
  AddChecklistItem,
  AddCompetitor,
  DecisionButton,
  EditBidButton,
  NewComplianceChecklistButton,
  NewEstimateButton,
  NewQuoteRequestButton,
  NoteForm,
} from "./client";

export const metadata: Metadata = { title: "Bid" };

export default async function BidPage({ params }: { params: Promise<{ id: string }> }) {
  const { ctx } = await requireSession();
  const { id } = await params;
  const { bid, activities } = await getBidDetail(ctx, id);
  const [members, clients, templates, complianceTemplates] = await Promise.all([
    db.membership.findMany({
      where: { orgId: ctx.orgId },
      include: { user: { select: { id: true, name: true } } },
    }),
    db.company.findMany({
      where: { orgId: ctx.orgId, type: { in: ["AGENCY", "COMMERCIAL_CLIENT"] } },
      select: { id: true, name: true },
      orderBy: { name: "asc" },
    }),
    db.estimateTemplate.findMany({ where: { orgId: ctx.orgId }, select: { id: true, name: true } }),
    db.checklistTemplate.findMany({
      where: { orgId: ctx.orgId, kind: "COMPLIANCE" },
      select: { id: true, name: true },
    }),
  ]);
  const names = new Map(members.map((m) => [m.userId, m.user.name]));
  const memberList = members.map((m) => ({ id: m.userId, name: m.user.name }));
  const w = can(ctx.role, "bid:write");
  const path = `/app/bids/${bid.id}`;
  const openRequired = bid.checklist.filter((c) => c.required && !c.completedAt).length;
  const approved = bid.estimates.flatMap((e) => e.versions).find((v) => v.status === "APPROVED");
  const d = daysUntil(bid.dueAt);
  return (
    <>
      <PageHeader
        breadcrumbs={[
          { label: "Bid pipeline", href: "/app/bids" },
          { label: bid.solicitationNumber ?? "Bid" },
        ]}
        title={bid.title}
        description={
          <span className="flex flex-wrap items-center gap-2">
            <StatusBadge value={bid.stage} map={BID_STAGE_TONES} />
            {bid.decision !== "PENDING" ? (
              <Badge tone={bid.decision === "BID" ? "green" : "neutral"}>
                Decision: {bid.decision === "BID" ? "Bid" : "No-bid"}
              </Badge>
            ) : null}
            {bid.isHistorical ? <Badge>Imported history</Badge> : null}
            <span>{bid.agencyName ?? bid.client?.name ?? "No agency"}</span>
            {bid.dueAt ? (
              <span className={d !== null && d >= 0 && d <= 3 ? "text-destructive font-medium" : ""}>
                · Due {formatDateTime(bid.dueAt)}
              </span>
            ) : null}
          </span>
        }
        actions={
          <>
            {w ? (
              <EditBidButton
                values={{
                  id: bid.id,
                  title: bid.title,
                  solicitationNumber: bid.solicitationNumber,
                  agencyName: bid.agencyName,
                  clientId: bid.clientId,
                  ownerId: bid.ownerId,
                  serviceLine: bid.serviceLine,
                  dueAt: bid.dueAt?.toISOString().slice(0, 10),
                  bidValue: bid.bidValue?.toString(),
                  expectedMarginPct: bid.expectedMarginPct?.toString(),
                }}
                clients={clients}
                members={memberList}
              />
            ) : null}
            {w && ["DISCOVERED", "UNDER_REVIEW", "QUALIFIED"].includes(bid.stage) ? (
              <DecisionButton bidId={bid.id} />
            ) : null}
            {w ? (
              <StageMover
                bidId={bid.id}
                allowed={TRANSITIONS[bid.stage]}
                labels={STAGE_LABELS}
                defaultAward={approved?.totalPrice.toString() ?? bid.bidValue?.toString()}
              />
            ) : null}
            {bid.project ? (
              <Button asChild>
                <Link href={`/app/projects/${bid.project.id}`}>
                  <HardHat /> Project {bid.project.number}
                </Link>
              </Button>
            ) : bid.stage === "AWARDED" && can(ctx.role, "project:convert") ? (
              <ActionButton
                action={convertToProjectAction}
                fields={{ id: bid.id }}
                success="Project created"
                redirectTo="/app/projects/{projectId}"
                variant="accent"
              >
                <HardHat /> Convert to project
              </ActionButton>
            ) : null}
          </>
        }
      />
      <div className="grid gap-4 xl:grid-cols-3">
        <div className="space-y-4 xl:col-span-2">
          <Card>
            <CardHeader title="Summary" />
            <CardBody>
              <KV
                cols={4}
                items={[
                  ["Owner", bid.ownerId ? names.get(bid.ownerId) : "Unassigned"],
                  ["Service line", titleCase(bid.serviceLine)],
                  ["Bid value", formatUSD(bid.bidValue)],
                  ["Expected margin", bid.expectedMarginPct ? formatPct(bid.expectedMarginPct) : "—"],
                  [
                    "Client record",
                    bid.client ? (
                      <Link
                        key="c"
                        href={`/app/crm/${bid.client.id}`}
                        className="text-navy-600 hover:underline"
                      >
                        {bid.client.name}
                      </Link>
                    ) : (
                      "—"
                    ),
                  ],
                  [
                    "Opportunity",
                    bid.opportunity ? (
                      <Link
                        key="o"
                        href={`/app/opportunities/${bid.opportunity.id}`}
                        className="text-navy-600 hover:underline"
                      >
                        {bid.opportunity.source === "SAMPLE" ? "Sample record" : "View notice"}
                      </Link>
                    ) : (
                      "Manual"
                    ),
                  ],
                  ["Submitted", formatDate(bid.submittedAt)],
                  ["Award amount", bid.awardAmount ? formatUSD(bid.awardAmount) : "—"],
                  ["Decision rationale", bid.decisionReason ?? "—"],
                  ["Win / loss reason", bid.winLossReason ?? "—"],
                ]}
              />
            </CardBody>
          </Card>

          <Card>
            <CardHeader
              title="Estimates"
              description="An approved estimate is required before submission"
              actions={
                can(ctx.role, "estimate:write") ? (
                  <NewEstimateButton
                    bidId={bid.id}
                    templates={templates}
                    defaultName={`${bid.title} — estimate`.slice(0, 200)}
                  />
                ) : null
              }
            />
            {bid.estimates.length === 0 ? (
              <p className="text-muted-foreground px-4 py-6 text-center text-xs">No estimates yet.</p>
            ) : (
              <ul className="divide-y">
                {bid.estimates.map((e) => {
                  const v = e.versions[0];
                  return (
                    <li key={e.id} className="flex items-center justify-between gap-3 px-4 py-2.5">
                      <div>
                        <Link
                          href={`/app/estimates/${e.id}`}
                          className="text-[13px] font-medium hover:underline"
                        >
                          {e.name}
                        </Link>
                        <div className="text-muted-foreground mt-0.5 flex items-center gap-2 text-xs">
                          v{v?.versionNumber} {v ? <StatusBadge value={v.status} map={EST_TONES} /> : null}
                        </div>
                      </div>
                      <div className="text-right text-xs">
                        <div className="tabular text-[13px] font-semibold">{formatUSD(v?.totalPrice)}</div>
                        <div className="text-muted-foreground tabular">
                          margin {formatPct(v?.grossMarginPct)}
                        </div>
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </Card>

          <div className="grid gap-4 lg:grid-cols-2">
            <Card>
              <CardHeader
                title="Submission checklist"
                description={
                  openRequired ? `${openRequired} required item(s) open` : "All required items complete"
                }
              />
              <ul className="divide-y">
                {bid.checklist.map((c) => (
                  <li key={c.id} className="flex items-start gap-2 px-4 py-2">
                    {w ? (
                      <ActionButton
                        action={toggleChecklistAction}
                        fields={{ itemId: c.id, done: c.completedAt ? "0" : "1", bidId: bid.id }}
                        variant="ghost"
                        size="icon"
                        title={c.completedAt ? "Mark incomplete" : "Mark complete"}
                      >
                        {c.completedAt ? (
                          <Check className="text-success" />
                        ) : (
                          <CircleDashed className="text-muted-foreground" />
                        )}
                        <span className="sr-only">{c.completedAt ? "Mark incomplete" : "Mark complete"}</span>
                      </ActionButton>
                    ) : c.completedAt ? (
                      <Check className="text-success mt-1 size-4" />
                    ) : (
                      <CircleDashed className="text-muted-foreground mt-1 size-4" />
                    )}
                    <div className="pt-1.5 text-[13px]">
                      <span className={c.completedAt ? "text-muted-foreground line-through" : ""}>
                        {c.label}
                      </span>
                      {c.required ? null : (
                        <span className="text-muted-foreground ml-1 text-[11px]">(optional)</span>
                      )}
                    </div>
                  </li>
                ))}
              </ul>
              {w ? <AddChecklistItem bidId={bid.id} /> : null}
            </Card>
            <Card>
              <CardHeader
                title="Tasks & deadlines"
                actions={
                  can(ctx.role, "task:write") ? (
                    <NewTaskButton links={{ bidId: bid.id }} members={memberList} />
                  ) : null
                }
              />
              <TaskList
                canWrite={can(ctx.role, "task:write")}
                path={path}
                tasks={bid.tasks.map((t) => ({
                  id: t.id,
                  title: t.title,
                  status: t.status,
                  dueAt: t.dueAt?.toISOString() ?? null,
                  assignee: t.assigneeId ? (names.get(t.assigneeId) ?? null) : null,
                  overdue: t.status !== "DONE" && !!t.dueAt && t.dueAt.getTime() < requestNow(),
                }))}
              />
            </Card>
          </div>

          <Card>
            <CardHeader
              title="Documents"
              description="Solicitation files, submission package and generated forms"
              actions={
                <div className="flex flex-wrap gap-1">
                  <GenerateDocButtons
                    kind="BID_COVER_SHEET"
                    refId={bid.id}
                    path={path}
                    label="Cover sheet"
                    canGenerate={can(ctx.role, "document:generate")}
                  />
                  <GenerateDocButtons
                    kind="INTERNAL_BID_FORM"
                    refId={bid.id}
                    path={path}
                    label="Bid/no-bid form"
                    canGenerate={can(ctx.role, "document:generate")}
                  />
                </div>
              }
            />
            <DocumentsList
              docs={bid.documents}
              links={{ bidId: bid.id }}
              path={path}
              canWrite={can(ctx.role, "document:write")}
              defaultCategory="SOLICITATION"
            />
          </Card>

          <div className="grid gap-4 lg:grid-cols-2">
            <Card>
              <CardHeader
                title="Compliance"
                actions={
                  can(ctx.role, "compliance:write") ? (
                    <NewComplianceChecklistButton bidId={bid.id} templates={complianceTemplates} />
                  ) : null
                }
              />
              {bid.complianceLists.length === 0 ? (
                <p className="text-muted-foreground px-4 py-6 text-center text-xs">
                  No compliance checklist yet.
                </p>
              ) : (
                <ul className="divide-y">
                  {bid.complianceLists.map((l) => {
                    const p = complianceProgress(l.items);
                    return (
                      <li key={l.id} className="px-4 py-2.5">
                        <Link
                          href={`/app/compliance/${l.id}`}
                          className="text-[13px] font-medium hover:underline"
                        >
                          {l.name}
                        </Link>
                        <div className="mt-1.5 flex items-center gap-2">
                          <Progress value={p.percent} tone={p.ready ? "green" : p.overdue ? "red" : "navy"} />
                          <span className="text-muted-foreground tabular text-xs whitespace-nowrap">
                            {p.percent}%
                          </span>
                        </div>
                        <div className="text-muted-foreground mt-1 text-[11px]">
                          {l.verifiedAt
                            ? `Verified ${formatDate(l.verifiedAt)}`
                            : `${p.requiredOpen} required open · not verified`}
                        </div>
                      </li>
                    );
                  })}
                </ul>
              )}
            </Card>
            <Card>
              <CardHeader
                title="Subcontractor quotes"
                actions={can(ctx.role, "quote:write") ? <NewQuoteRequestButton bidId={bid.id} /> : null}
              />
              {bid.quoteRequests.length === 0 ? (
                <p className="text-muted-foreground px-4 py-6 text-center text-xs">No quote requests.</p>
              ) : (
                <ul className="divide-y">
                  {bid.quoteRequests.map((q) => (
                    <li key={q.id} className="flex items-center justify-between px-4 py-2.5">
                      <div>
                        <Link
                          href={`/app/subcontractors/quotes/${q.id}`}
                          className="text-[13px] font-medium hover:underline"
                        >
                          {q.title}
                        </Link>
                        <div className="text-muted-foreground text-xs">
                          {q.trade} · due {formatDate(q.dueAt)}
                        </div>
                      </div>
                      <div className="flex items-center gap-2">
                        {q.isPublished ? (
                          <Badge tone="green">Published</Badge>
                        ) : (
                          <Badge>{titleCase(q.status)}</Badge>
                        )}
                        <span className="tabular text-xs">{q._count.quotes} quotes</span>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </Card>
          </div>

          <Card>
            <CardHeader
              title="Competitors"
              description="Manually recorded from public bid tabulations or debriefs"
              actions={w ? <AddCompetitor bidId={bid.id} /> : null}
            />
            {bid.competitors.length === 0 ? (
              <p className="text-muted-foreground px-4 py-6 text-center text-xs">
                No competitor information recorded.
              </p>
            ) : (
              <ul className="divide-y">
                {bid.competitors.map((c) => (
                  <li key={c.id} className="flex items-center justify-between px-4 py-2 text-[13px]">
                    <span>
                      {c.name} {c.isWinner ? <Badge tone="green">Awardee</Badge> : null}
                      {c.notes ? (
                        <span className="text-muted-foreground block text-xs">{c.notes}</span>
                      ) : null}
                    </span>
                    <span className="flex items-center gap-2">
                      <span className="tabular">
                        {c.bidAmount ? formatUSD(c.bidAmount) : "Amount unknown"}
                      </span>
                      {w ? (
                        <ActionButton
                          action={removeCompetitorAction}
                          fields={{ id: c.id, bidId: bid.id }}
                          variant="ghost"
                          size="icon"
                          confirm="Remove this competitor record?"
                          title="Remove"
                        >
                          <Trash2 />
                          <span className="sr-only">Remove</span>
                        </ActionButton>
                      ) : null}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </div>

        <div className="space-y-4">
          <Card>
            <CardHeader title="Notes & activity" />
            {w ? <NoteForm bidId={bid.id} /> : null}
            <ol className="max-h-[640px] divide-y overflow-y-auto">
              {activities.map((a) => (
                <li key={a.id} className="px-4 py-2.5">
                  <div className="text-muted-foreground flex items-center justify-between text-[11px]">
                    <span>
                      {a.actorId ? (names.get(a.actorId) ?? "Former member") : "System"} · {titleCase(a.type)}
                    </span>
                    <span>{formatDateTime(a.createdAt)}</span>
                  </div>
                  <p className="mt-0.5 text-[13px] whitespace-pre-wrap">{a.message}</p>
                </li>
              ))}
            </ol>
          </Card>
          <Card>
            <CardHeader title="Stage history" />
            <ol className="divide-y">
              {bid.stageHistory.map((h) => (
                <li key={h.id} className="px-4 py-2 text-xs">
                  <div className="font-medium">
                    {h.fromStage ? `${STAGE_LABELS[h.fromStage]} → ` : ""}
                    {STAGE_LABELS[h.toStage]}
                  </div>
                  <div className="text-muted-foreground">
                    {formatDateTime(h.createdAt)} · {h.actorId ? names.get(h.actorId) : "System"}
                  </div>
                  {h.reason ? <div className="mt-0.5">{h.reason}</div> : null}
                </li>
              ))}
            </ol>
          </Card>
        </div>
      </div>
    </>
  );
}
