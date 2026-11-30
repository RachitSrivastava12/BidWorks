import type { DocumentKind, Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { assertCan, type Ctx } from "../context";
import { audit } from "../audit";
import { storeDocumentVersion, type DocumentLinks } from "../services/documents";
import { buildModel } from "./generators";
import { DOCUMENT_KINDS, templateConfigSchema, type TemplateConfig } from "./model";
import { renderPdf } from "./render";

export async function templateConfig(orgId: string, kind: DocumentKind): Promise<TemplateConfig> {
  const t = await db.documentTemplate.findFirst({ where: { orgId, kind, isDefault: true } });
  const parsed = templateConfigSchema.safeParse(t?.config ?? {});
  return parsed.success ? parsed.data : templateConfigSchema.parse({});
}

export async function saveTemplateConfig(ctx: Ctx, kind: DocumentKind, config: TemplateConfig) {
  assertCan(ctx, "org:manage");
  const c = templateConfigSchema.parse(config);
  const name = `${DOCUMENT_KINDS[kind].label} (default)`;
  await db.documentTemplate.upsert({
    where: { orgId_kind_name: { orgId: ctx.orgId, kind, name } },
    create: { orgId: ctx.orgId, kind, name, config: c as Prisma.InputJsonValue },
    update: { config: c as Prisma.InputJsonValue },
  });
  await audit(ctx, "document_template.updated", "DocumentTemplate", null, { kind });
}

/** Render without saving (preview). */
export async function previewDocument(ctx: Ctx, kind: DocumentKind, ref: string) {
  const [model, config] = await Promise.all([buildModel(ctx, kind, ref), templateConfig(ctx.orgId, kind)]);
  return { buffer: await renderPdf(model, config), title: model.title };
}

async function linksFor(ctx: Ctx, kind: DocumentKind, ref: string): Promise<DocumentLinks> {
  switch (DOCUMENT_KINDS[kind].refType) {
    case "bid":
      return { bidId: ref };
    case "project":
      return { projectId: ref };
    case "changeOrder": {
      const co = await db.changeOrder.findFirst({
        where: { id: ref, orgId: ctx.orgId },
        select: { projectId: true },
      });
      return { changeOrderId: ref, projectId: co?.projectId };
    }
    case "estimateVersion": {
      const v = await db.estimateVersion.findFirst({
        where: { id: ref, estimate: { orgId: ctx.orgId } },
        select: { estimate: { select: { bidId: true } } },
      });
      return v?.estimate.bidId ? { bidId: v.estimate.bidId } : {};
    }
    case "checklist": {
      const c = await db.complianceChecklist.findFirst({
        where: { id: ref, orgId: ctx.orgId },
        select: { bidId: true },
      });
      return c?.bidId ? { bidId: c.bidId } : {};
    }
    default:
      return {};
  }
}

/** Generate and store a new version of the document for (kind, ref). */
export async function generateDocument(ctx: Ctx, kind: DocumentKind, ref: string) {
  assertCan(ctx, "document:generate");
  const [model, config] = await Promise.all([buildModel(ctx, kind, ref), templateConfig(ctx.orgId, kind)]);
  const buffer = await renderPdf(model, config);
  const stamp = new Date().toISOString().slice(0, 10);
  const stored = await storeDocumentVersion(ctx, {
    category:
      kind === "CHANGE_ORDER"
        ? "CHANGE_ORDER"
        : kind === "COMPLIANCE_CHECKLIST"
          ? "COMPLIANCE"
          : kind === "CLOSEOUT_REPORT"
            ? "CLOSEOUT"
            : "GENERATED",
    name: `${model.title} — ${model.subtitle ?? model.orgName}`.slice(0, 200),
    fileName: `${model.title.replace(/[^\w]+/g, "-")}-${stamp}.pdf`,
    contentType: "application/pdf",
    bytes: buffer,
    links: await linksFor(ctx, kind, ref),
    source: "GENERATED",
    generatorKind: kind,
    generatorRef: ref,
    skipValidation: true,
  });
  return { documentId: stored.document.id, version: stored.version.version, versionId: stored.version.id };
}
