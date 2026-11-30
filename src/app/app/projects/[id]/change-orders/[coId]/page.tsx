import type { Metadata } from "next";
import { db } from "@/lib/db";
import { requireSession } from "@/server/session";
import { can } from "@/server/auth/rbac";
import { getChangeOrder } from "@/server/services/change-orders";
import { formatUSD } from "@/lib/money";
import { formatDate, formatDateTime, titleCase } from "@/lib/utils";
import { CO_TONES, KV, PageHeader, StatusBadge } from "@/components/app/primitives";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { ActionButton } from "@/components/ui/form";
import { DocumentsList } from "@/components/app/documents-panel";
import { GenerateDocButtons } from "@/components/app/generate-doc";
import { changeOrderStepAction } from "../../../actions";
import { ApproveCODialog, RejectCODialog, ReviseCODialog } from "./client";

export const metadata: Metadata = { title: "Change order" };

export default async function ChangeOrderPage({ params }: { params: Promise<{ id: string; coId: string }> }) {
  const { ctx } = await requireSession();
  const { coId } = await params;
  const co = await getChangeOrder(ctx, coId);
  const people = await db.user.findMany({
    where: {
      id: {
        in: [co.requestedById, co.decidedById, ...co.revisions.map((r) => r.actorId)].filter(
          (x): x is string => !!x,
        ),
      },
    },
    select: { id: true, name: true },
  });
  const names = new Map(people.map((p) => [p.id, p.name]));
  const path = `/app/projects/${co.projectId}/change-orders/${co.id}`;
  const f = { id: co.id, projectId: co.projectId };
  const canWrite = can(ctx.role, "changeorder:write");
  const canApprove = can(ctx.role, "changeorder:approve");
  return (
    <>
      <PageHeader
        breadcrumbs={[
          { label: "Projects", href: "/app/projects" },
          { label: co.project.number, href: `/app/projects/${co.projectId}?tab=change-orders` },
          { label: `CO #${co.number}` },
        ]}
        title={`Change order #${co.number}: ${co.title}`}
        description={
          <span className="flex items-center gap-2">
            <StatusBadge value={co.status} map={CO_TONES} /> Revision {co.revision} · requested by{" "}
            {names.get(co.requestedById ?? "") ?? "—"} on {formatDate(co.createdAt)}
          </span>
        }
        actions={
          <>
            <GenerateDocButtons
              kind="CHANGE_ORDER"
              refId={co.id}
              path={path}
              label="CO document"
              canGenerate={can(ctx.role, "document:generate")}
            />
            {canWrite && (co.status === "DRAFT" || co.status === "SUBMITTED") ? (
              <ReviseCODialog
                v={{
                  id: co.id,
                  projectId: co.projectId,
                  title: co.title,
                  scopeDescription: co.scopeDescription,
                  reason: co.reason ?? "",
                  costImpact: co.costImpact.toString(),
                  budgetImpact: co.budgetImpact.toString(),
                  scheduleImpactDays: co.scheduleImpactDays,
                }}
              />
            ) : null}
            {canWrite && co.status === "DRAFT" ? (
              <ActionButton
                action={changeOrderStepAction}
                fields={{ ...f, step: "submit" }}
                success="Submitted for approval"
              >
                Submit for approval
              </ActionButton>
            ) : null}
            {canApprove && co.status === "SUBMITTED" ? (
              <ActionButton
                action={changeOrderStepAction}
                fields={{ ...f, step: "review" }}
                variant="outline"
                success="Review started"
              >
                Start review
              </ActionButton>
            ) : null}
            {canApprove && (co.status === "SUBMITTED" || co.status === "UNDER_REVIEW") ? (
              <>
                <ApproveCODialog id={co.id} projectId={co.projectId} amount={formatUSD(co.costImpact)} />
                <RejectCODialog id={co.id} projectId={co.projectId} />
              </>
            ) : null}
            {canWrite && (co.status === "DRAFT" || co.status === "SUBMITTED") ? (
              <ActionButton
                action={changeOrderStepAction}
                fields={{ ...f, step: "void" }}
                variant="ghost"
                confirm="Void this change order?"
                success="Change order voided"
              >
                Void
              </ActionButton>
            ) : null}
          </>
        }
      />
      <div className="grid gap-4 lg:grid-cols-3">
        <div className="space-y-4 lg:col-span-2">
          <Card>
            <CardHeader title="Change details" />
            <CardBody>
              <KV
                cols={3}
                items={[
                  [
                    "Contract value impact",
                    <span key="c" className="tabular font-semibold">
                      {formatUSD(co.costImpact)}
                    </span>,
                  ],
                  ["Cost budget impact", formatUSD(co.budgetImpact)],
                  ["Schedule impact", `${co.scheduleImpactDays} days`],
                  ["Reason", co.reason ?? "—"],
                  [
                    "Decision",
                    co.decidedAt
                      ? `${titleCase(co.status)} by ${names.get(co.decidedById ?? "") ?? "—"} on ${formatDate(co.decidedAt)}`
                      : "Pending",
                  ],
                  ["Applied to contract", co.appliedAt ? formatDateTime(co.appliedAt) : "Not applied"],
                ]}
              />
              <h3 className="text-muted-foreground mt-5 mb-1 text-xs font-semibold uppercase">
                Scope description
              </h3>
              <p className="text-[13px] whitespace-pre-wrap">{co.scopeDescription}</p>
              {co.decisionNotes ? (
                <>
                  <h3 className="text-muted-foreground mt-4 mb-1 text-xs font-semibold uppercase">
                    Decision notes
                  </h3>
                  <p className="text-[13px]">{co.decisionNotes}</p>
                </>
              ) : null}
            </CardBody>
          </Card>
          <Card>
            <CardHeader title="Supporting documents" />
            <DocumentsList
              docs={co.documents}
              links={{ changeOrderId: co.id, projectId: co.projectId }}
              path={path}
              canWrite={can(ctx.role, "document:write")}
              defaultCategory="CHANGE_ORDER"
            />
          </Card>
        </div>
        <Card>
          <CardHeader title="Revision & approval history" />
          <ol className="divide-y">
            {co.revisions.map((r) => {
              const snap = r.snapshot as { costImpact?: string; scheduleImpactDays?: number; title?: string };
              return (
                <li key={r.id} className="px-4 py-2.5 text-xs">
                  <div className="font-medium">
                    {titleCase(r.action)} · rev {r.revision}
                  </div>
                  <div className="text-muted-foreground">
                    {formatDateTime(r.createdAt)} · {r.actorId ? names.get(r.actorId) : "System"}
                  </div>
                  <div className="mt-0.5">
                    {snap.title} — {snap.costImpact ? formatUSD(snap.costImpact) : ""},{" "}
                    {snap.scheduleImpactDays ?? 0} days
                  </div>
                </li>
              );
            })}
          </ol>
        </Card>
      </div>
    </>
  );
}
