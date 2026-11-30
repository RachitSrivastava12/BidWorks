import Link from "next/link";
import type { Metadata } from "next";
import { Download } from "lucide-react";
import { db } from "@/lib/db";
import { requireSession } from "@/server/session";
import { can } from "@/server/auth/rbac";
import { SPECS } from "@/server/imports/specs";
import { formatDateTime, titleCase } from "@/lib/utils";
import { EmptyState, PageHeader } from "@/components/app/primitives";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Table, TBody, TD, TH, THead, TR } from "@/components/ui/table";
import { UploadImportForm } from "./upload-form";

export const metadata: Metadata = { title: "Data import & export" };

const EXPORTS: [string, string][] = [
  ["opportunities", "Opportunities"],
  ["clients", "Clients (agencies & commercial)"],
  ["contacts", "Contacts"],
  ["subcontractors", "Subcontractors"],
  ["suppliers", "Suppliers"],
  ["cost-codes", "Cost codes"],
  ["bids", "Bids (incl. historical)"],
  ["project-costs", "Project costs"],
];

export default async function DataPage({ searchParams }: { searchParams: Promise<{ entity?: string }> }) {
  const { ctx } = await requireSession();
  const sp = await searchParams;
  const jobs = await db.importJob.findMany({
    where: { orgId: ctx.orgId },
    orderBy: { createdAt: "desc" },
    take: 50,
    select: {
      id: true,
      entity: true,
      fileName: true,
      status: true,
      totalRows: true,
      validRows: true,
      invalidRows: true,
      duplicateRows: true,
      createdCount: true,
      createdAt: true,
      committedAt: true,
    },
  });
  return (
    <>
      <PageHeader
        breadcrumbs={[{ label: "Settings", href: "/app/settings" }, { label: "Data" }]}
        title="Data import & export"
        description="CSV import with preview, column mapping, validation, normalization and duplicate detection. Nothing is written until you commit."
      />
      <div className="grid gap-4 xl:grid-cols-3">
        <Card className="xl:col-span-2">
          <CardHeader title="Import a CSV" />
          <CardBody>
            {can(ctx.role, "import:run") ? (
              <UploadImportForm
                entities={Object.values(SPECS).map((s) => ({
                  key: s.entity,
                  label: s.label,
                  fields: s.fields.map((f) => `${f.key}${f.required ? "*" : ""}`).join(", "),
                }))}
                initial={sp.entity}
              />
            ) : (
              <p className="text-muted-foreground text-[13px]">Your role cannot run imports.</p>
            )}
          </CardBody>
        </Card>
        <Card>
          <CardHeader
            title="Export CSV"
            description="Values that look like spreadsheet formulas are escaped"
          />
          <ul className="divide-y">
            {EXPORTS.map(([k, l]) => (
              <li key={k} className="flex items-center justify-between px-4 py-2 text-[13px]">
                {l}
                <a
                  href={`/api/export/${k}`}
                  className="text-navy-600 inline-flex items-center gap-1 text-xs hover:underline"
                >
                  <Download className="size-3.5" /> CSV
                </a>
              </li>
            ))}
          </ul>
        </Card>
      </div>
      <Card className="mt-4">
        <CardHeader title="Import history" />
        {jobs.length === 0 ? (
          <EmptyState title="No imports yet" />
        ) : (
          <Table>
            <THead>
              <TR>
                <TH>Uploaded</TH>
                <TH>Entity</TH>
                <TH>File</TH>
                <TH>Status</TH>
                <TH numeric>Rows</TH>
                <TH numeric>Valid</TH>
                <TH numeric>Invalid</TH>
                <TH numeric>Duplicate / existing</TH>
                <TH numeric>Written</TH>
              </TR>
            </THead>
            <TBody>
              {jobs.map((j) => (
                <TR key={j.id}>
                  <TD className="text-xs whitespace-nowrap">{formatDateTime(j.createdAt)}</TD>
                  <TD className="text-xs">{titleCase(j.entity)}</TD>
                  <TD>
                    <Link
                      href={`/app/settings/data/${j.id}`}
                      className="text-[13px] font-medium hover:underline"
                    >
                      {j.fileName}
                    </Link>
                  </TD>
                  <TD>
                    {j.status === "COMMITTED" ? (
                      <Badge tone="green">Committed</Badge>
                    ) : j.status === "FAILED" ? (
                      <Badge tone="red">Failed</Badge>
                    ) : (
                      <Badge tone="amber">Preview</Badge>
                    )}
                  </TD>
                  <TD numeric>{j.totalRows}</TD>
                  <TD numeric>{j.validRows}</TD>
                  <TD numeric className={j.invalidRows ? "text-destructive" : ""}>
                    {j.invalidRows}
                  </TD>
                  <TD numeric>{j.duplicateRows}</TD>
                  <TD numeric>{j.status === "COMMITTED" ? j.createdCount : "—"}</TD>
                </TR>
              ))}
            </TBody>
          </Table>
        )}
      </Card>
    </>
  );
}
