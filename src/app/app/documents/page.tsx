import Link from "next/link";
import type { Metadata } from "next";
import type { DocumentCategory, Prisma } from "@prisma/client";
import { Cloud, Download, Settings2, Trash2 } from "lucide-react";
import { db } from "@/lib/db";
import { requireSession } from "@/server/session";
import { can } from "@/server/auth/rbac";
import { DOCUMENT_KINDS } from "@/server/documents/model";
import { formatDateTime, titleCase } from "@/lib/utils";
import { EmptyState, PageHeader } from "@/components/app/primitives";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input, Select } from "@/components/ui/input";
import { ActionButton } from "@/components/ui/form";
import { Table, TBody, TD, TH, THead, TR } from "@/components/ui/table";
import { formatBytes } from "@/components/app/documents-panel";
import { UploadDocumentButton } from "@/components/app/upload-document";
import { GenerateDocButtons } from "@/components/app/generate-doc";
import { deleteDocumentAction, sendToDriveAction } from "./actions";

export const metadata: Metadata = { title: "Documents" };

const CATS: DocumentCategory[] = [
  "SOLICITATION",
  "BID_SUBMISSION",
  "ESTIMATE",
  "CONTRACT",
  "SUBMITTAL",
  "CHANGE_ORDER",
  "CLOSEOUT",
  "COMPLIANCE",
  "CERTIFICATE",
  "INSURANCE",
  "QUOTE",
  "DRAWING",
  "PHOTO",
  "GENERATED",
  "OTHER",
];

export default async function DocumentsPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; category?: string; doc?: string }>;
}) {
  const { ctx, org } = await requireSession();
  const sp = await searchParams;
  const where: Prisma.DocumentWhereInput = { orgId: ctx.orgId };
  if (sp.q) where.name = { contains: sp.q, mode: "insensitive" };
  if (sp.category && CATS.includes(sp.category as DocumentCategory))
    where.category = sp.category as DocumentCategory;
  const [docs, drive, selected] = await Promise.all([
    db.document.findMany({
      where,
      include: {
        versions: { orderBy: { version: "desc" }, take: 1 },
        bid: { select: { id: true, title: true } },
        project: { select: { id: true, number: true } },
        company: { select: { id: true, name: true } },
      },
      orderBy: { updatedAt: "desc" },
      take: 300,
    }),
    db.integrationConnection.findUnique({
      where: { orgId_provider: { orgId: ctx.orgId, provider: "GOOGLE" } },
    }),
    sp.doc
      ? db.document.findFirst({
          where: { id: sp.doc, orgId: ctx.orgId },
          include: { versions: { orderBy: { version: "desc" } } },
        })
      : null,
  ]);
  const driveReady = drive?.status === "CONNECTED" && drive.mode !== "DEMO";
  const w = can(ctx.role, "document:write");
  const gen = can(ctx.role, "document:generate");
  return (
    <>
      <PageHeader
        title="Documents"
        description="Every bid, project and company file with version history. Generated PDFs are versioned on each regeneration."
        actions={
          <>
            {can(ctx.role, "org:manage") ? (
              <Button asChild variant="outline">
                <Link href="/app/documents/templates">
                  <Settings2 /> Templates
                </Link>
              </Button>
            ) : null}
            {w ? <UploadDocumentButton links={{}} path="/app/documents" /> : null}
          </>
        }
      />
      <Card className="mb-4">
        <CardHeader
          title="Company documents"
          description="Generated from organization settings, certifications and actual project records"
        />
        <CardBody className="flex flex-wrap gap-3">
          <div className="flex items-center gap-2 rounded-md border px-3 py-2">
            <span className="text-[13px] font-medium">{DOCUMENT_KINDS.CAPABILITY_STATEMENT.label}</span>
            <GenerateDocButtons
              kind="CAPABILITY_STATEMENT"
              refId={org.id}
              path="/app/documents"
              label="Generate"
              docName={DOCUMENT_KINDS.CAPABILITY_STATEMENT.label}
              canGenerate={gen}
            />
          </div>
          <div className="flex items-center gap-2 rounded-md border px-3 py-2">
            <span className="text-[13px] font-medium">{DOCUMENT_KINDS.PAST_PERFORMANCE.label}</span>
            <GenerateDocButtons
              kind="PAST_PERFORMANCE"
              refId={org.id}
              path="/app/documents"
              label="Generate"
              docName={DOCUMENT_KINDS.PAST_PERFORMANCE.label}
              canGenerate={gen}
            />
          </div>
          <p className="text-muted-foreground w-full text-xs">
            Bid cover sheets, bid/no-bid forms, estimate summaries, compliance checklists, change orders,
            status and closeout reports are generated from their record pages.
          </p>
        </CardBody>
      </Card>
      <div className="grid gap-4 xl:grid-cols-[1fr_340px]">
        <Card>
          <form method="get" className="flex flex-wrap gap-2 border-b p-3">
            <Input
              name="q"
              defaultValue={sp.q}
              placeholder="Search documents"
              className="w-64"
              aria-label="Search documents"
            />
            <Select name="category" defaultValue={sp.category ?? ""} className="w-48" aria-label="Category">
              <option value="">All categories</option>
              {CATS.map((c) => (
                <option key={c} value={c}>
                  {titleCase(c)}
                </option>
              ))}
            </Select>
            <Button type="submit" variant="outline">
              Filter
            </Button>
          </form>
          {docs.length === 0 ? (
            <EmptyState title="No documents found" />
          ) : (
            <Table>
              <THead>
                <TR>
                  <TH>Name</TH>
                  <TH>Category</TH>
                  <TH>Linked to</TH>
                  <TH>Version</TH>
                  <TH numeric>Size</TH>
                  <TH>Updated</TH>
                  <TH />
                </TR>
              </THead>
              <TBody>
                {docs.map((d) => {
                  const v = d.versions[0];
                  return (
                    <TR key={d.id}>
                      <TD className="max-w-sm">
                        <Link
                          href={`/app/documents?doc=${d.id}${sp.q ? `&q=${encodeURIComponent(sp.q)}` : ""}`}
                          className="font-medium hover:underline"
                        >
                          {d.name}
                        </Link>
                        {v?.source === "GENERATED" ? (
                          <Badge tone="navy" className="ml-1.5">
                            Generated
                          </Badge>
                        ) : null}
                      </TD>
                      <TD className="text-xs">{titleCase(d.category)}</TD>
                      <TD className="text-xs">
                        {d.project ? (
                          <Link
                            className="hover:underline"
                            href={`/app/projects/${d.project.id}?tab=documents`}
                          >
                            {d.project.number}
                          </Link>
                        ) : d.bid ? (
                          <Link className="hover:underline" href={`/app/bids/${d.bid.id}`}>
                            {d.bid.title.slice(0, 32)}
                          </Link>
                        ) : d.company ? (
                          <Link className="hover:underline" href={`/app/crm/${d.company.id}`}>
                            {d.company.name}
                          </Link>
                        ) : (
                          "Organization"
                        )}
                      </TD>
                      <TD className="text-xs">v{d.latestVersion}</TD>
                      <TD numeric className="text-xs">
                        {formatBytes(v?.sizeBytes ?? 0)}
                      </TD>
                      <TD className="text-xs whitespace-nowrap">{formatDateTime(d.updatedAt)}</TD>
                      <TD className="text-right whitespace-nowrap">
                        {v ? (
                          <a
                            href={`/api/files/${v.id}`}
                            className="hover:bg-muted inline-flex h-7 items-center gap-1 rounded-md border px-2 text-xs"
                            aria-label={`Download ${d.name}`}
                          >
                            <Download className="size-3.5" />
                          </a>
                        ) : null}
                      </TD>
                    </TR>
                  );
                })}
              </TBody>
            </Table>
          )}
        </Card>
        <Card>
          <CardHeader
            title={selected ? selected.name : "Version history"}
            description={
              selected
                ? `${titleCase(selected.category)} · ${selected.versions.length} version(s)`
                : "Select a document to see all versions"
            }
          />
          {selected ? (
            <>
              <ul className="divide-y">
                {selected.versions.map((v) => (
                  <li key={v.id} className="flex items-center justify-between gap-2 px-4 py-2 text-xs">
                    <span>
                      <span className="font-medium">v{v.version}</span> · {v.fileName}
                      <span className="text-muted-foreground block">
                        {formatDateTime(v.createdAt)} · {titleCase(v.source)} · {formatBytes(v.sizeBytes)}
                        {v.sha256 ? <span className="font-mono"> · {v.sha256.slice(0, 10)}</span> : null}
                      </span>
                    </span>
                    <a
                      href={`/api/files/${v.id}`}
                      className="text-navy-600 hover:underline"
                      target={v.source === "DRIVE_LINK" ? "_blank" : undefined}
                      rel="noopener noreferrer"
                    >
                      {v.source === "DRIVE_LINK" ? "Open" : "Download"}
                    </a>
                  </li>
                ))}
              </ul>
              <div className="flex flex-wrap gap-2 border-t p-3">
                {w ? (
                  <UploadDocumentButton
                    links={{}}
                    path="/app/documents"
                    documentId={selected.id}
                    label="Upload new version"
                    defaultCategory={selected.category}
                  />
                ) : null}
                {w && driveReady ? (
                  <ActionButton
                    action={sendToDriveAction}
                    fields={{ documentId: selected.id }}
                    size="sm"
                    variant="outline"
                    success="Copied to Google Drive"
                  >
                    <Cloud /> Copy to Drive
                  </ActionButton>
                ) : null}
                {w ? (
                  <ActionButton
                    action={deleteDocumentAction}
                    fields={{ id: selected.id }}
                    size="sm"
                    variant="ghost"
                    confirm="Delete this document and all versions?"
                    success="Document deleted"
                    redirectTo="/app/documents"
                  >
                    <Trash2 /> Delete
                  </ActionButton>
                ) : null}
              </div>
              {!driveReady && w ? (
                <p className="text-muted-foreground px-4 pb-3 text-[11px]">
                  Connect Google Workspace under Integrations to copy files to Drive.
                </p>
              ) : null}
            </>
          ) : (
            <p className="text-muted-foreground px-4 py-6 text-xs">
              Downloads use short-lived signed URLs and are recorded in the audit log.
            </p>
          )}
        </Card>
      </div>
    </>
  );
}
