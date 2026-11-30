import { randomUUID } from "node:crypto";
import type { DocumentCategory, DocumentSource } from "@prisma/client";
import { db } from "@/lib/db";
import { env } from "@/lib/env";
import { sha256 } from "@/lib/crypto";
import { AppError, NotFoundError } from "@/lib/errors";
import { actorId, assertCan, type Ctx } from "../context";
import { audit } from "../audit";
import { putObject, signedDownloadUrl } from "../storage/s3";
import { sanitizeFileName, validateUpload } from "../storage/validate";

export interface DocumentLinks {
  bidId?: string;
  projectId?: string;
  companyId?: string;
  quoteId?: string;
  submittalId?: string;
  changeOrderId?: string;
}

/** Verify every linked entity belongs to the caller's organization (prevents cross-tenant linking). */
export async function assertLinksInOrg(orgId: string, links: DocumentLinks) {
  const checks: [unknown, string][] = [];
  if (links.bidId)
    checks.push([await db.bid.findFirst({ where: { id: links.bidId, orgId }, select: { id: true } }), "Bid"]);
  if (links.projectId)
    checks.push([
      await db.project.findFirst({ where: { id: links.projectId, orgId }, select: { id: true } }),
      "Project",
    ]);
  if (links.companyId)
    checks.push([
      await db.company.findFirst({ where: { id: links.companyId, orgId }, select: { id: true } }),
      "Company",
    ]);
  if (links.quoteId)
    checks.push([
      await db.subcontractorQuote.findFirst({ where: { id: links.quoteId, orgId }, select: { id: true } }),
      "Quote",
    ]);
  if (links.submittalId)
    checks.push([
      await db.submittal.findFirst({ where: { id: links.submittalId, orgId }, select: { id: true } }),
      "Submittal",
    ]);
  if (links.changeOrderId)
    checks.push([
      await db.changeOrder.findFirst({ where: { id: links.changeOrderId, orgId }, select: { id: true } }),
      "Change order",
    ]);
  for (const [row, name] of checks) if (!row) throw new NotFoundError(name);
}

export function storageKey(orgId: string, documentId: string, version: number, fileName: string) {
  return `org/${orgId}/documents/${documentId}/v${version}/${randomUUID()}-${sanitizeFileName(fileName)}`;
}

/** Store bytes as a new version of a document (creating the document when documentId is absent). */
export async function storeDocumentVersion(
  ctx: Ctx,
  input: {
    documentId?: string;
    name?: string;
    description?: string;
    category: DocumentCategory;
    links?: DocumentLinks;
    fileName: string;
    contentType: string;
    bytes: Buffer;
    source?: DocumentSource;
    generatorKind?: string;
    generatorRef?: string;
    skipValidation?: boolean;
  },
) {
  const links = input.links ?? {};
  await assertLinksInOrg(ctx.orgId, links);
  let mime = input.contentType;
  if (!input.skipValidation) {
    const v = validateUpload(input.fileName, input.bytes, env().MAX_UPLOAD_MB);
    if (!v.ok) throw new AppError(v.error, "VALIDATION", 422, { file: [v.error] });
    mime = v.mime;
  }
  const fileName = sanitizeFileName(input.fileName);
  return db.$transaction(
    async (tx) => {
      let doc = input.documentId
        ? await tx.document.findFirst({ where: { id: input.documentId, orgId: ctx.orgId } })
        : input.generatorKind && input.generatorRef
          ? await tx.document.findUnique({
              where: {
                orgId_generatorKind_generatorRef: {
                  orgId: ctx.orgId,
                  generatorKind: input.generatorKind,
                  generatorRef: input.generatorRef,
                },
              },
            })
          : null;
      if (input.documentId && !doc) throw new NotFoundError("Document");
      if (!doc) {
        doc = await tx.document.create({
          data: {
            orgId: ctx.orgId,
            category: input.category,
            name: input.name ?? fileName,
            description: input.description,
            ...links,
            generatorKind: input.generatorKind,
            generatorRef: input.generatorRef,
            createdById: actorId(ctx),
          },
        });
      }
      // Row lock serializes concurrent uploads of new versions to the same document.
      await tx.$executeRaw`SELECT id FROM "Document" WHERE id = ${doc.id} FOR UPDATE`;
      const current = await tx.document.findUniqueOrThrow({ where: { id: doc.id } });
      const version = current.latestVersion + 1;
      const key = storageKey(ctx.orgId, doc.id, version, fileName);
      await putObject(key, input.bytes, mime);
      const v = await tx.documentVersion.create({
        data: {
          documentId: doc.id,
          version,
          source: input.source ?? "UPLOAD",
          storageKey: key,
          fileName,
          contentType: mime,
          sizeBytes: input.bytes.length,
          sha256: sha256(input.bytes),
          uploadedById: actorId(ctx),
        },
      });
      await tx.document.update({ where: { id: doc.id }, data: { latestVersion: version } });
      await audit(
        ctx,
        version === 1 ? "document.created" : "document.version_added",
        "Document",
        doc.id,
        { version, fileName, size: input.bytes.length },
        tx,
      );
      return { document: { ...current, latestVersion: version }, version: v };
    },
    { timeout: 30_000 },
  );
}

export async function uploadDocument(
  ctx: Ctx,
  input: Omit<Parameters<typeof storeDocumentVersion>[1], "source" | "skipValidation">,
) {
  assertCan(ctx, "document:write");
  return storeDocumentVersion(ctx, { ...input, source: "UPLOAD" });
}

/** Authorize a download and return a short-lived signed URL. Cross-org access → NotFound. */
export async function authorizeDownload(ctx: Ctx, versionId: string) {
  const v = await db.documentVersion.findFirst({
    where: { id: versionId, document: { orgId: ctx.orgId } },
    include: { document: true },
  });
  if (!v) throw new NotFoundError("Document");
  if (v.source === "DRIVE_LINK") return { url: v.driveUrl!, version: v };
  if (!v.storageKey) throw new NotFoundError("File");
  await audit(ctx, "document.downloaded", "Document", v.documentId, { version: v.version });
  return { url: await signedDownloadUrl(v.storageKey, v.fileName), version: v };
}

export async function linkDriveFile(
  ctx: Ctx,
  input: { documentId: string; driveFileId: string; driveUrl: string; fileName: string },
) {
  assertCan(ctx, "document:write");
  const doc = await db.document.findFirst({ where: { id: input.documentId, orgId: ctx.orgId } });
  if (!doc) throw new NotFoundError("Document");
  if (!/^https:\/\/(drive|docs)\.google\.com\//.test(input.driveUrl))
    throw new AppError("Only Google Drive links are allowed", "VALIDATION", 422);
  return db.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT id FROM "Document" WHERE id = ${doc.id} FOR UPDATE`;
    const current = await tx.document.findUniqueOrThrow({ where: { id: doc.id } });
    const version = current.latestVersion + 1;
    const v = await tx.documentVersion.create({
      data: {
        documentId: doc.id,
        version,
        source: "DRIVE_LINK",
        driveFileId: input.driveFileId,
        driveUrl: input.driveUrl,
        fileName: input.fileName,
        contentType: "application/vnd.google-apps.file",
        sizeBytes: 0,
        uploadedById: actorId(ctx),
      },
    });
    await tx.document.update({ where: { id: doc.id }, data: { latestVersion: version } });
    await audit(ctx, "document.drive_linked", "Document", doc.id, { driveFileId: input.driveFileId }, tx);
    return v;
  });
}

export async function deleteDocument(ctx: Ctx, documentId: string) {
  assertCan(ctx, "document:write");
  const doc = await db.document.findFirst({ where: { id: documentId, orgId: ctx.orgId } });
  if (!doc) throw new NotFoundError("Document");
  await db.document.delete({ where: { id: doc.id } });
  await audit(ctx, "document.deleted", "Document", doc.id, { name: doc.name });
}
