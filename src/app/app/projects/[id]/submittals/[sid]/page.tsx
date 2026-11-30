import type { Metadata } from "next";
import { db } from "@/lib/db";
import { requireSession } from "@/server/session";
import { can } from "@/server/auth/rbac";
import { getSubmittalDetail } from "@/server/services/submittals";
import { canMoveSubmittal, isSubmittalOverdue } from "@/server/submittals/workflow";
import { formatDate, formatDateTime, titleCase } from "@/lib/utils";
import { KV, PageHeader, StatusBadge, SUBMITTAL_TONES } from "@/components/app/primitives";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { ActionButton } from "@/components/ui/form";
import { Table, TBody, TD, TH, THead, TR } from "@/components/ui/table";
import { submittalStepAction } from "../../../actions";
import { ReviewDialog, SubmitDialog } from "./client";

export const metadata: Metadata = { title: "Submittal" };

export default async function SubmittalPage({ params }: { params: Promise<{ id: string; sid: string }> }) {
  const { ctx } = await requireSession();
  const { sid } = await params;
  const s = await getSubmittalDetail(ctx, sid);
  const people = await db.user.findMany({
    where: {
      id: {
        in: [...s.events.map((e) => e.actorId), ...s.revisions.map((r) => r.reviewerId)].filter(
          (x): x is string => !!x,
        ),
      },
    },
    select: { id: true, name: true },
  });
  const names = new Map(people.map((p) => [p.id, p.name]));
  const versions = s.documents.flatMap((d) => d.versions);
  const w = can(ctx.role, "submittal:write");
  return (
    <>
      <PageHeader
        breadcrumbs={[
          { label: "Projects", href: "/app/projects" },
          { label: s.project.number, href: `/app/projects/${s.projectId}?tab=submittals` },
          { label: `Submittal ${s.number}` },
        ]}
        title={`${s.number} — ${s.description}`}
        description={
          <span className="flex items-center gap-2">
            <StatusBadge value={s.status} map={SUBMITTAL_TONES} /> Spec {s.specSection} · revision{" "}
            {s.currentRevision}
            {isSubmittalOverdue(s) ? <Badge tone="red">Overdue</Badge> : null}
          </span>
        }
        actions={
          w ? (
            <>
              {canMoveSubmittal(s.status, "SUBMITTED") ? (
                <SubmitDialog id={s.id} projectId={s.projectId} resubmit={s.currentRevision > 0} />
              ) : null}
              {canMoveSubmittal(s.status, "UNDER_REVIEW") ? (
                <ActionButton
                  action={submittalStepAction}
                  fields={{ id: s.id, projectId: s.projectId, step: "review" }}
                  variant="outline"
                  success="Marked under review"
                >
                  Start review
                </ActionButton>
              ) : null}
              {canMoveSubmittal(s.status, "APPROVED") ? (
                <ReviewDialog id={s.id} projectId={s.projectId} />
              ) : null}
            </>
          ) : null
        }
      />
      <div className="grid gap-4 lg:grid-cols-3">
        <div className="space-y-4 lg:col-span-2">
          <Card>
            <CardHeader title="Register entry" />
            <CardBody>
              <KV
                cols={3}
                items={[
                  ["Submittal number", s.number],
                  ["Specification section", s.specSection],
                  ["Responsible party", s.responsibleParty],
                  ["Due date", formatDate(s.dueDate)],
                  ["Last submitted", formatDate(s.submittedDate)],
                  ["Reviewer comments", s.reviewerComments ?? "—"],
                ]}
              />
            </CardBody>
          </Card>
          <Card>
            <CardHeader
              title="Revisions"
              description="Each submission creates a new revision; files are preserved per revision"
            />
            <Table>
              <THead>
                <TR>
                  <TH>Rev.</TH>
                  <TH>Submitted</TH>
                  <TH>Reviewed</TH>
                  <TH>Outcome</TH>
                  <TH>Comments</TH>
                  <TH>File</TH>
                </TR>
              </THead>
              <TBody>
                {s.revisions.map((r) => {
                  const file = versions.find((v) => v.id === r.documentVersionId);
                  return (
                    <TR key={r.id}>
                      <TD className="font-mono">{r.revision}</TD>
                      <TD className="text-xs">{formatDate(r.submittedAt)}</TD>
                      <TD className="text-xs">
                        {r.reviewedAt
                          ? `${formatDate(r.reviewedAt)} · ${names.get(r.reviewerId ?? "") ?? ""}`
                          : "—"}
                      </TD>
                      <TD>
                        {r.outcome ? (
                          <StatusBadge value={r.outcome} map={SUBMITTAL_TONES} />
                        ) : (
                          <span className="text-muted-foreground text-xs">Pending</span>
                        )}
                      </TD>
                      <TD className="max-w-xs text-xs">{r.reviewerComments ?? "—"}</TD>
                      <TD className="text-xs">
                        {file ? (
                          <a className="text-navy-600 hover:underline" href={`/api/files/${file.id}`}>
                            {file.fileName}
                          </a>
                        ) : (
                          "—"
                        )}
                      </TD>
                    </TR>
                  );
                })}
                {s.revisions.length === 0 ? (
                  <TR>
                    <TD colSpan={6} className="text-muted-foreground py-6 text-center text-xs">
                      Not yet submitted.
                    </TD>
                  </TR>
                ) : null}
              </TBody>
            </Table>
          </Card>
        </div>
        <Card>
          <CardHeader title="Status history" />
          <ol className="divide-y">
            {s.events.map((e) => (
              <li key={e.id} className="px-4 py-2 text-xs">
                <div className="font-medium">
                  {e.fromStatus ? `${titleCase(e.fromStatus)} → ` : ""}
                  {titleCase(e.toStatus)}
                </div>
                <div className="text-muted-foreground">
                  {formatDateTime(e.createdAt)} · {e.actorId ? names.get(e.actorId) : "System"}
                </div>
                {e.comment ? <div className="mt-0.5">{e.comment}</div> : null}
              </li>
            ))}
          </ol>
        </Card>
      </div>
    </>
  );
}
