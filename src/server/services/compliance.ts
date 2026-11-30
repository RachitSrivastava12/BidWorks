import type { ComplianceStatus, Jurisdiction, Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { AppError, NotFoundError } from "@/lib/errors";
import { actorId, assertCan, type Ctx } from "../context";
import { audit, recordActivity } from "../audit";
import {
  closeoutTemplateItems,
  complianceProgress,
  complianceTemplateItems,
  dueFromOffset,
} from "../compliance/logic";

export async function createChecklistFromTemplate(
  ctx: Ctx,
  input: { templateId: string; bidId?: string; name?: string },
) {
  assertCan(ctx, "compliance:write");
  const t = await db.checklistTemplate.findFirst({
    where: { id: input.templateId, orgId: ctx.orgId, kind: "COMPLIANCE" },
  });
  if (!t) throw new NotFoundError("Template");
  const items = complianceTemplateItems.parse(t.items);
  const bid = input.bidId ? await db.bid.findFirst({ where: { id: input.bidId, orgId: ctx.orgId } }) : null;
  if (input.bidId && !bid) throw new NotFoundError("Bid");
  const list = await db.complianceChecklist.create({
    data: {
      orgId: ctx.orgId,
      bidId: bid?.id,
      opportunityId: bid?.opportunityId,
      templateId: t.id,
      jurisdiction: t.jurisdiction,
      name: input.name ?? `${t.name}${bid ? ` — ${bid.solicitationNumber ?? bid.title}` : ""}`.slice(0, 200),
      items: {
        create: items.map((i, idx) => ({
          type: i.type,
          label: i.label,
          description: i.description,
          required: i.required,
          dueDate: dueFromOffset(bid?.dueAt, i.offsetDays),
          sortOrder: idx,
        })),
      },
    },
  });
  await audit(ctx, "compliance.checklist_created", "ComplianceChecklist", list.id, {
    templateId: t.id,
    bidId: bid?.id ?? null,
  });
  if (bid)
    await recordActivity(ctx, "Bid", bid.id, "COMPLIANCE", `Compliance checklist created from "${t.name}"`);
  return list;
}

export async function updateComplianceItem(
  ctx: Ctx,
  itemId: string,
  input: {
    status?: ComplianceStatus;
    responsibleId?: string | null;
    dueDate?: Date | null;
    notes?: string;
    evidenceDocumentId?: string | null;
  },
) {
  assertCan(ctx, "compliance:write");
  const item = await db.complianceItem.findFirst({ where: { id: itemId, checklist: { orgId: ctx.orgId } } });
  if (!item) throw new NotFoundError("Compliance item");
  if (
    input.responsibleId &&
    !(await db.membership.findUnique({
      where: { orgId_userId: { orgId: ctx.orgId, userId: input.responsibleId } },
    }))
  )
    throw new AppError("Responsible person must be a team member", "VALIDATION", 422);
  if (
    input.evidenceDocumentId &&
    !(await db.document.findFirst({ where: { id: input.evidenceDocumentId, orgId: ctx.orgId } }))
  )
    throw new NotFoundError("Evidence document");
  const updated = await db.complianceItem.update({
    where: { id: item.id },
    data: {
      ...input,
      ...(input.status ? { completedAt: input.status === "COMPLETE" ? new Date() : null } : {}),
    },
  });
  // Any change invalidates a prior human verification.
  await db.complianceChecklist.update({
    where: { id: item.checklistId },
    data: { verifiedAt: null, verifiedById: null },
  });
  await audit(ctx, "compliance.item_updated", "ComplianceItem", item.id, { status: input.status ?? null });
  return updated;
}

export async function addComplianceItem(
  ctx: Ctx,
  checklistId: string,
  input: { type: Prisma.ComplianceItemCreateInput["type"]; label: string; required: boolean; dueDate?: Date },
) {
  assertCan(ctx, "compliance:write");
  const list = await db.complianceChecklist.findFirst({ where: { id: checklistId, orgId: ctx.orgId } });
  if (!list) throw new NotFoundError("Checklist");
  const max = await db.complianceItem.aggregate({ where: { checklistId }, _max: { sortOrder: true } });
  return db.complianceItem.create({
    data: { checklistId, ...input, sortOrder: (max._max.sortOrder ?? 0) + 1 },
  });
}

/** An authorized person attests the checklist was verified against the actual solicitation. */
export async function verifyChecklist(ctx: Ctx, checklistId: string) {
  assertCan(ctx, "compliance:verify");
  const list = await db.complianceChecklist.findFirst({
    where: { id: checklistId, orgId: ctx.orgId },
    include: { items: true },
  });
  if (!list) throw new NotFoundError("Checklist");
  const p = complianceProgress(list.items);
  if (!p.ready) throw new AppError(`${p.requiredOpen} required item(s) are still open`, "NOT_READY", 422);
  await db.complianceChecklist.update({
    where: { id: list.id },
    data: { verifiedAt: new Date(), verifiedById: actorId(ctx) },
  });
  await audit(ctx, "compliance.checklist_verified", "ComplianceChecklist", list.id);
}

export async function saveChecklistTemplate(
  ctx: Ctx,
  input: {
    id?: string;
    kind: "COMPLIANCE" | "CLOSEOUT";
    name: string;
    jurisdiction: Jurisdiction;
    description?: string;
    itemsJson: string;
  },
) {
  assertCan(ctx, "compliance:write");
  let items: unknown;
  try {
    items = JSON.parse(input.itemsJson);
  } catch {
    throw new AppError("Items must be valid JSON", "VALIDATION", 422, { itemsJson: ["Invalid JSON"] });
  }
  const parsed = (input.kind === "COMPLIANCE" ? complianceTemplateItems : closeoutTemplateItems).safeParse(
    items,
  );
  if (!parsed.success)
    throw new AppError(
      `Invalid template items: ${parsed.error.issues[0]?.path.join(".")} ${parsed.error.issues[0]?.message}`,
      "VALIDATION",
      422,
    );
  const data = {
    kind: input.kind,
    name: input.name,
    jurisdiction: input.jurisdiction,
    description: input.description,
    items: parsed.data as Prisma.InputJsonValue,
  };
  if (input.id) {
    const t = await db.checklistTemplate.findFirst({ where: { id: input.id, orgId: ctx.orgId } });
    if (!t) throw new NotFoundError("Template");
    return db.checklistTemplate.update({ where: { id: t.id }, data });
  }
  return db.checklistTemplate.create({ data: { orgId: ctx.orgId, ...data } });
}

export async function getChecklist(ctx: Ctx, id: string) {
  const list = await db.complianceChecklist.findFirst({
    where: { id, orgId: ctx.orgId },
    include: {
      items: { orderBy: { sortOrder: "asc" } },
      bid: { select: { id: true, title: true, dueAt: true, solicitationNumber: true } },
    },
  });
  if (!list) throw new NotFoundError("Checklist");
  return { list, progress: complianceProgress(list.items) };
}
