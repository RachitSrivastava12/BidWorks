"use server";
import { z } from "zod";
import { revalidatePath } from "next/cache";
import { runAction, type ActionResult } from "@/server/action";
import { deleteDocument, linkDriveFile, uploadDocument } from "@/server/services/documents";
import { generateDocument, saveTemplateConfig } from "@/server/documents/generate";
import { uploadToDrive } from "@/server/integrations/google";
import { getObjectBuffer } from "@/server/storage/s3";
import { assertCan } from "@/server/context";
import { db } from "@/lib/db";
import { AppError, NotFoundError } from "@/lib/errors";
import { optId, optStr, reqStr } from "@/lib/validation";

type R = Promise<ActionResult>;
const CATEGORIES = [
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
] as const;
const KINDS = [
  "CAPABILITY_STATEMENT",
  "PAST_PERFORMANCE",
  "ESTIMATE_SUMMARY",
  "BID_COVER_SHEET",
  "INTERNAL_BID_FORM",
  "COMPLIANCE_CHECKLIST",
  "CHANGE_ORDER",
  "PROJECT_STATUS_REPORT",
  "CLOSEOUT_REPORT",
] as const;

export async function uploadDocumentAction(_p: unknown, fd: FormData): R {
  const file = fd.get("file");
  fd.delete("file");
  return runAction(
    z.object({
      documentId: optId,
      name: optStr(200),
      description: optStr(1000),
      category: z.enum(CATEGORIES).default("OTHER"),
      bidId: optId,
      projectId: optId,
      companyId: optId,
      changeOrderId: optId,
      path: optStr(300),
    }),
    fd,
    async (ctx, d) => {
      if (!(file instanceof File) || file.size === 0)
        throw new AppError("Choose a file to upload", "VALIDATION", 422, { file: ["Choose a file"] });
      const bytes = Buffer.from(await file.arrayBuffer());
      const r = await uploadDocument(ctx, {
        documentId: d.documentId,
        name: d.name ?? file.name,
        description: d.description,
        category: d.category,
        links: {
          bidId: d.bidId,
          projectId: d.projectId,
          companyId: d.companyId,
          changeOrderId: d.changeOrderId,
        },
        fileName: file.name,
        contentType: file.type,
        bytes,
      });
      if (d.path?.startsWith("/app")) revalidatePath(d.path);
      revalidatePath("/app/documents");
      return { documentId: r.document.id, version: r.version.version };
    },
  );
}

export async function generateDocumentAction(_p: unknown, fd: FormData): R {
  return runAction(
    z.object({ kind: z.enum(KINDS), ref: z.string().min(1), path: optStr(300) }),
    fd,
    async (ctx, d) => {
      const r = await generateDocument(ctx, d.kind, d.ref);
      if (d.path?.startsWith("/app")) revalidatePath(d.path);
      revalidatePath("/app/documents");
      return r;
    },
  );
}

export async function deleteDocumentAction(_p: unknown, fd: FormData): R {
  return runAction(z.object({ id: z.string(), path: optStr(300) }), fd, async (ctx, d) => {
    await deleteDocument(ctx, d.id);
    if (d.path?.startsWith("/app")) revalidatePath(d.path);
    revalidatePath("/app/documents");
  });
}

/** Copy the latest stored version to the connected Google Drive and record the link as a new version. */
export async function sendToDriveAction(_p: unknown, fd: FormData): R {
  return runAction(z.object({ documentId: z.string() }), fd, async (ctx, d) => {
    assertCan(ctx, "document:write");
    const doc = await db.document.findFirst({
      where: { id: d.documentId, orgId: ctx.orgId },
      include: { versions: { where: { storageKey: { not: null } }, orderBy: { version: "desc" }, take: 1 } },
    });
    const v = doc?.versions[0];
    if (!doc || !v?.storageKey) throw new NotFoundError("Stored file");
    const conn = await db.integrationConnection.findUnique({
      where: { orgId_provider: { orgId: ctx.orgId, provider: "GOOGLE" } },
    });
    const folderId = (conn?.settings as { driveFolderId?: string } | null)?.driveFolderId;
    const up = await uploadToDrive(ctx.orgId, {
      name: v.fileName,
      contentType: v.contentType,
      body: await getObjectBuffer(v.storageKey),
      folderId,
    });
    await linkDriveFile(ctx, {
      documentId: doc.id,
      driveFileId: up.id,
      driveUrl: up.webViewLink ?? `https://drive.google.com/file/d/${up.id}/view`,
      fileName: up.name,
    });
    revalidatePath("/app/documents");
    return up.id;
  });
}

export async function saveTemplateConfigAction(_p: unknown, fd: FormData): R {
  return runAction(
    z.object({
      kind: z.enum(KINDS),
      accentColor: z.string().regex(/^#[0-9a-fA-F]{6}$/),
      headerText: z.string().max(200).default(""),
      footerText: z.string().max(300).default(""),
      sections: z.union([z.string(), z.array(z.string())]).optional(),
      allSections: reqStr(2000),
    }),
    fd,
    async (ctx, d) => {
      const enabled = new Set(Array.isArray(d.sections) ? d.sections : d.sections ? [d.sections] : []);
      const sections = Object.fromEntries(d.allSections.split(",").map((k) => [k, enabled.has(k)]));
      await saveTemplateConfig(ctx, d.kind, {
        accentColor: d.accentColor,
        headerText: d.headerText,
        footerText: d.footerText,
        sections,
      });
      revalidatePath("/app/documents/templates");
    },
  );
}
