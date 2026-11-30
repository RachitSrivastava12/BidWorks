import { Download, FileText } from "lucide-react";
import type { Document, DocumentVersion } from "@prisma/client";
import { formatDate, titleCase } from "@/lib/utils";
import { Badge } from "@/components/ui/badge";
import { EmptyState } from "./primitives";
import { UploadDocumentButton } from "./upload-document";

export function formatBytes(n: number) {
  if (!n) return "—";
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(0)} KB`;
  return `${(n / 1024 / 1024).toFixed(1)} MB`;
}

export function DocumentsList({
  docs,
  links,
  path,
  canWrite,
  defaultCategory = "OTHER",
}: {
  docs: (Document & { versions: DocumentVersion[] })[];
  links: Record<string, string>;
  path: string;
  canWrite: boolean;
  defaultCategory?: string;
}) {
  return (
    <div>
      {canWrite ? (
        <div className="flex justify-end border-b px-4 py-2">
          <UploadDocumentButton links={links} path={path} defaultCategory={defaultCategory} />
        </div>
      ) : null}
      {docs.length === 0 ? (
        <EmptyState
          icon={<FileText />}
          title="No documents yet"
          description="Upload solicitation packages, drawings, quotes or correspondence. Every upload is versioned and audited."
        />
      ) : (
        <ul className="divide-y">
          {docs.map((d) => {
            const v = d.versions[0];
            return (
              <li key={d.id} className="flex items-center justify-between gap-3 px-4 py-2.5">
                <div className="min-w-0">
                  <div className="truncate text-[13px] font-medium">{d.name}</div>
                  <div className="text-muted-foreground flex flex-wrap items-center gap-1.5 text-xs">
                    <Badge>{titleCase(d.category)}</Badge>
                    <span>v{d.latestVersion}</span>
                    {v ? <span>· {formatBytes(v.sizeBytes)}</span> : null}
                    <span>· {formatDate(d.updatedAt)}</span>
                    {v?.source === "GENERATED" ? <Badge tone="navy">Generated</Badge> : null}
                    {v?.source === "DRIVE_LINK" ? <Badge tone="green">Google Drive</Badge> : null}
                  </div>
                </div>
                <div className="flex shrink-0 items-center gap-1">
                  {canWrite ? (
                    <UploadDocumentButton
                      links={links}
                      path={path}
                      documentId={d.id}
                      label="New version"
                      defaultCategory={d.category}
                    />
                  ) : null}
                  {v ? (
                    <a
                      href={`/api/files/${v.id}`}
                      className="hover:bg-muted inline-flex h-7 items-center gap-1 rounded-md border px-2 text-xs"
                      target={v.source === "DRIVE_LINK" ? "_blank" : undefined}
                      rel="noopener noreferrer"
                    >
                      <Download className="size-3.5" /> {v.source === "DRIVE_LINK" ? "Open" : "Download"}
                    </a>
                  ) : null}
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
