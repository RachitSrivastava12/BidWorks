import type { Metadata } from "next";
import { requireSession } from "@/server/session";
import { can } from "@/server/auth/rbac";
import { getImportPreview } from "@/server/imports/service";
import { formatDateTime, titleCase } from "@/lib/utils";
import { PageHeader, Stat } from "@/components/app/primitives";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Table, TBody, TD, TH, THead, TR } from "@/components/ui/table";
import { CommitForm, MappingForm } from "./client";

export const metadata: Metadata = { title: "Import preview" };

export default async function ImportPreviewPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ show?: string }>;
}) {
  const { ctx } = await requireSession();
  const { id } = await params;
  const sp = await searchParams;
  const { job, spec, analysis: a } = await getImportPreview(ctx, id);
  const committed = job.status === "COMMITTED";
  const show = sp.show === "all" ? "all" : "problems";
  const rows = show === "all" ? a.reports : a.reports.filter((r) => r.status !== "valid");
  const tone = { valid: "green", invalid: "red", duplicate: "amber", existing: "navy" } as const;
  return (
    <>
      <PageHeader
        breadcrumbs={[
          { label: "Settings", href: "/app/settings" },
          { label: "Data", href: "/app/settings/data" },
          { label: job.fileName },
        ]}
        title={`Import: ${spec.label}`}
        description={
          <span className="flex items-center gap-2">
            {committed ? (
              <Badge tone="green">
                Committed {formatDateTime(job.committedAt)} · {job.createdCount} written
              </Badge>
            ) : (
              <Badge tone="amber">Preview — nothing written yet</Badge>
            )}
            {job.fileName} · uploaded {formatDateTime(job.createdAt)}
            {(job.options as { source?: string }).source
              ? ` · source ${titleCase((job.options as { source: string }).source)}`
              : ""}
          </span>
        }
      />
      <div className="mb-4 grid grid-cols-2 gap-3 md:grid-cols-5">
        <Stat label="Rows" value={a.totals.total} />
        <Stat label="Valid & new" value={a.totals.valid} tone="good" />
        <Stat label="Invalid" value={a.totals.invalid} tone={a.totals.invalid ? "bad" : "default"} />
        <Stat
          label="Duplicate in file"
          value={a.totals.duplicate}
          tone={a.totals.duplicate ? "warn" : "default"}
        />
        <Stat
          label="Already in BidWorks"
          value={a.totals.existing}
          sub={job.entity === "OPPORTUNITIES" ? "will update (amendments)" : "will be skipped"}
        />
      </div>
      {a.parseErrors.length ? (
        <p className="mb-4 rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-800">
          CSV parse warnings: {a.parseErrors.slice(0, 5).join("; ")}
        </p>
      ) : null}
      <div className="grid gap-4 xl:grid-cols-[380px_1fr]">
        <div className="space-y-4">
          <Card>
            <CardHeader title="Column mapping" description="Match BidWorks fields to your file's headers" />
            <CardBody>
              <MappingForm
                id={job.id}
                disabled={committed || !can(ctx.role, "import:run")}
                headers={a.headers}
                fields={spec.fields.map((f) => ({
                  key: f.key,
                  label: f.label,
                  required: Boolean(f.required),
                }))}
                mapping={job.mapping as Record<string, string>}
              />
            </CardBody>
          </Card>
          {!committed && can(ctx.role, "import:run") ? (
            <Card>
              <CardHeader title="Commit" />
              <CardBody>
                <CommitForm
                  id={job.id}
                  invalid={a.totals.invalid}
                  valid={a.totals.valid + (job.entity === "OPPORTUNITIES" ? a.totals.existing : 0)}
                  missing={a.missingRequired}
                />
              </CardBody>
            </Card>
          ) : null}
        </div>
        <Card>
          <CardHeader
            title="Row-level report"
            description="Every invalid or duplicate row is listed with the reason; nothing is silently discarded."
            actions={
              <a
                href={`?show=${show === "all" ? "problems" : "all"}`}
                className="text-navy-600 text-xs hover:underline"
              >
                {show === "all" ? "Show problems only" : "Show all rows"}
              </a>
            }
          />
          {rows.length === 0 ? (
            <p className="text-muted-foreground px-4 py-6 text-center text-xs">No problems found.</p>
          ) : (
            <Table>
              <THead>
                <TR>
                  <TH>Row</TH>
                  <TH>Status</TH>
                  <TH>Messages</TH>
                  <TH>Data</TH>
                </TR>
              </THead>
              <TBody>
                {rows.slice(0, 500).map((r) => (
                  <TR key={r.row}>
                    <TD className="font-mono text-xs">{r.row + 1}</TD>
                    <TD>
                      <Badge tone={tone[r.status]}>{titleCase(r.status)}</Badge>
                    </TD>
                    <TD className="max-w-sm text-xs">{r.errors.join("; ") || "OK"}</TD>
                    <TD className="text-muted-foreground max-w-md truncate font-mono text-[11px]">
                      {r.data
                        ? Object.entries(r.data)
                            .filter(([, v]) => v)
                            .map(([k, v]) => `${k}=${v}`)
                            .join(" · ")
                        : ""}
                    </TD>
                  </TR>
                ))}
              </TBody>
            </Table>
          )}
          {rows.length > 500 ? (
            <p className="text-muted-foreground border-t px-4 py-2 text-xs">
              Showing first 500 of {rows.length} rows.
            </p>
          ) : null}
        </Card>
      </div>
    </>
  );
}
