import Link from "next/link";
import type { Metadata } from "next";
import { db } from "@/lib/db";
import { requireSession } from "@/server/session";
import { can } from "@/server/auth/rbac";
import { getChecklist } from "@/server/services/compliance";
import { COMPLIANCE_DISCLAIMER } from "@/server/compliance/logic";
import { daysUntil, formatDate, formatDateTime, titleCase } from "@/lib/utils";
import { PageHeader, Progress, Stat } from "@/components/app/primitives";
import { Card, CardHeader } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Table, TBody, TD, TH, THead, TR } from "@/components/ui/table";
import { GenerateDocButtons } from "@/components/app/generate-doc";
import { AddItemForm, ItemDialog, VerifyDialog } from "./client";

export const metadata: Metadata = { title: "Compliance checklist" };

const STATUS_TONE = {
  NOT_STARTED: "neutral",
  IN_PROGRESS: "navy",
  COMPLETE: "green",
  NOT_APPLICABLE: "neutral",
} as const;

export default async function ChecklistPage({ params }: { params: Promise<{ id: string }> }) {
  const { ctx } = await requireSession();
  const { id } = await params;
  const { list, progress: p } = await getChecklist(ctx, id);
  const [members, docs] = await Promise.all([
    db.membership.findMany({
      where: { orgId: ctx.orgId },
      include: { user: { select: { id: true, name: true } } },
    }),
    db.document.findMany({
      where: { orgId: ctx.orgId, ...(list.bidId ? { bidId: list.bidId } : {}) },
      select: { id: true, name: true },
      orderBy: { updatedAt: "desc" },
      take: 200,
    }),
  ]);
  const names = new Map(members.map((m) => [m.userId, m.user.name]));
  const w = can(ctx.role, "compliance:write");
  const verifier = list.verifiedById
    ? (await db.user.findUnique({ where: { id: list.verifiedById }, select: { name: true } }))?.name
    : null;
  return (
    <>
      <PageHeader
        breadcrumbs={[{ label: "Compliance", href: "/app/compliance" }, { label: list.name.slice(0, 40) }]}
        title={list.name}
        description={
          list.bid ? (
            <Link href={`/app/bids/${list.bid.id}`} className="text-navy-600 hover:underline">
              {list.bid.title} · due {formatDateTime(list.bid.dueAt)}
            </Link>
          ) : (
            titleCase(list.jurisdiction)
          )
        }
        actions={
          <>
            <GenerateDocButtons
              kind="COMPLIANCE_CHECKLIST"
              refId={list.id}
              path={`/app/compliance/${list.id}`}
              label="PDF"
              canGenerate={can(ctx.role, "document:generate")}
            />
            {can(ctx.role, "compliance:verify") && !list.verifiedAt ? (
              <VerifyDialog id={list.id} ready={p.ready} />
            ) : null}
          </>
        }
      />
      <p className="mb-4 rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
        {COMPLIANCE_DISCLAIMER}
      </p>
      <div className="mb-4 grid grid-cols-2 gap-3 md:grid-cols-5">
        <Stat label="Progress" value={`${p.percent}%`} sub={`${p.complete} of ${p.applicable} applicable`} />
        <Stat label="Required open" value={p.requiredOpen} tone={p.requiredOpen ? "warn" : "good"} />
        <Stat label="Overdue" value={p.overdue} tone={p.overdue ? "bad" : "good"} />
        <Stat label="Due in 3 days" value={p.dueSoon} />
        <Stat
          label="Verified"
          value={list.verifiedAt ? "Yes" : "No"}
          sub={
            list.verifiedAt
              ? `${verifier ?? ""} · ${formatDate(list.verifiedAt)}`
              : "Requires an admin attestation"
          }
          tone={list.verifiedAt ? "good" : "default"}
        />
      </div>
      <Card>
        <CardHeader
          title="Requirements"
          description="Responsible party, deadline, status and supporting evidence for each item"
        />
        <div className="px-4 pt-3">
          <Progress value={p.percent} tone={p.ready ? "green" : "navy"} />
        </div>
        <Table>
          <THead>
            <TR>
              <TH>Type</TH>
              <TH>Requirement</TH>
              <TH>Responsible</TH>
              <TH>Due</TH>
              <TH>Evidence</TH>
              <TH>Status</TH>
              <TH />
            </TR>
          </THead>
          <TBody>
            {list.items.map((i) => {
              const d = daysUntil(i.dueDate);
              const evidence = docs.find((x) => x.id === i.evidenceDocumentId);
              return (
                <TR key={i.id}>
                  <TD className="text-xs">{titleCase(i.type)}</TD>
                  <TD>
                    {i.label}{" "}
                    {i.required ? null : (
                      <span className="text-muted-foreground text-[11px]">(optional)</span>
                    )}
                    {i.notes ? <div className="text-muted-foreground text-xs">{i.notes}</div> : null}
                  </TD>
                  <TD className="text-xs">{i.responsibleId ? names.get(i.responsibleId) : "—"}</TD>
                  <TD
                    className={`text-xs whitespace-nowrap ${d !== null && d < 0 && i.status !== "COMPLETE" && i.status !== "NOT_APPLICABLE" ? "text-destructive font-semibold" : ""}`}
                  >
                    {formatDate(i.dueDate)}
                  </TD>
                  <TD className="text-xs">{evidence?.name ?? "—"}</TD>
                  <TD>
                    <Badge tone={STATUS_TONE[i.status]}>{titleCase(i.status)}</Badge>
                  </TD>
                  <TD className="text-right">
                    {w ? (
                      <ItemDialog
                        checklistId={list.id}
                        members={members.map((m) => ({ id: m.userId, name: m.user.name }))}
                        docs={docs}
                        item={{
                          id: i.id,
                          label: i.label,
                          status: i.status,
                          responsibleId: i.responsibleId ?? "",
                          dueDate: i.dueDate?.toISOString().slice(0, 10) ?? "",
                          notes: i.notes ?? "",
                          evidenceDocumentId: i.evidenceDocumentId ?? "",
                        }}
                      />
                    ) : null}
                  </TD>
                </TR>
              );
            })}
          </TBody>
        </Table>
        {w ? <AddItemForm checklistId={list.id} /> : null}
      </Card>
    </>
  );
}
