import { db, type Tx } from "@/lib/db";
import { AppError, NotFoundError } from "@/lib/errors";
import { actorId, assertCan, type Ctx } from "../context";
import { audit, recordActivity } from "../audit";
import { closeoutTemplateItems, DEFAULT_CLOSEOUT_ITEMS } from "../compliance/logic";

/** Create the project's closeout checklist from the org's default closeout template (idempotent). */
export async function ensureCloseoutChecklist(ctx: Ctx, projectId: string, tx: Tx = db, templateId?: string) {
  const existing = await tx.closeoutChecklist.findUnique({ where: { projectId } });
  if (existing) return existing;
  const template = templateId
    ? await tx.checklistTemplate.findFirst({ where: { id: templateId, orgId: ctx.orgId, kind: "CLOSEOUT" } })
    : await tx.checklistTemplate.findFirst({
        where: { orgId: ctx.orgId, kind: "CLOSEOUT" },
        orderBy: { createdAt: "asc" },
      });
  const parsed = template ? closeoutTemplateItems.safeParse(template.items) : null;
  const items = parsed?.success ? parsed.data : DEFAULT_CLOSEOUT_ITEMS;
  const now = Date.now();
  return tx.closeoutChecklist.create({
    data: {
      projectId,
      templateId: template?.id,
      items: {
        create: items.map((i, idx) => ({
          category: i.category,
          label: i.label,
          required: i.required,
          responsibleParty: i.responsibleParty,
          dueDate: i.offsetDays !== undefined ? new Date(now + i.offsetDays * 86_400_000) : null,
          sortOrder: idx,
        })),
      },
    },
  });
}

export async function startCloseout(ctx: Ctx, projectId: string, templateId?: string) {
  assertCan(ctx, "closeout:write");
  const p = await db.project.findFirst({ where: { id: projectId, orgId: ctx.orgId } });
  if (!p) throw new NotFoundError("Project");
  return ensureCloseoutChecklist(ctx, p.id, db, templateId);
}

export async function updateCloseoutItem(
  ctx: Ctx,
  itemId: string,
  input: {
    complete?: boolean;
    responsibleParty?: string;
    dueDate?: Date | null;
    notes?: string;
    evidenceDocumentId?: string | null;
  },
) {
  assertCan(ctx, "closeout:write");
  const item = await db.closeoutItem.findFirst({
    where: { id: itemId, checklist: { project: { orgId: ctx.orgId } } },
    include: { checklist: true },
  });
  if (!item) throw new NotFoundError("Closeout item");
  if (input.evidenceDocumentId) {
    const doc = await db.document.findFirst({ where: { id: input.evidenceDocumentId, orgId: ctx.orgId } });
    if (!doc) throw new NotFoundError("Evidence document");
  }
  if (
    input.complete &&
    item.required &&
    !(input.evidenceDocumentId ?? item.evidenceDocumentId) &&
    !(input.notes ?? item.notes)
  )
    throw new AppError(
      "Attach evidence or add a note before completing a required closeout item",
      "VALIDATION",
      422,
    );
  const updated = await db.closeoutItem.update({
    where: { id: item.id },
    data: {
      ...(input.complete !== undefined
        ? {
            completedAt: input.complete ? new Date() : null,
            completedById: input.complete ? actorId(ctx) : null,
          }
        : {}),
      ...(input.responsibleParty !== undefined ? { responsibleParty: input.responsibleParty } : {}),
      ...(input.dueDate !== undefined ? { dueDate: input.dueDate } : {}),
      ...(input.notes !== undefined ? { notes: input.notes } : {}),
      ...(input.evidenceDocumentId !== undefined ? { evidenceDocumentId: input.evidenceDocumentId } : {}),
    },
  });
  if (input.complete !== undefined) {
    await recordActivity(
      ctx,
      "Project",
      item.checklist.projectId,
      "CLOSEOUT",
      `Closeout: ${input.complete ? "completed" : "reopened"} "${item.label}"`,
    );
    await audit(ctx, "closeout.item_updated", "CloseoutItem", item.id, { complete: input.complete });
  }
  return updated;
}

export async function addCloseoutItem(
  ctx: Ctx,
  projectId: string,
  input: { category: string; label: string; required: boolean; responsibleParty?: string; dueDate?: Date },
) {
  assertCan(ctx, "closeout:write");
  const list = await db.closeoutChecklist.findFirst({ where: { projectId, project: { orgId: ctx.orgId } } });
  if (!list) throw new NotFoundError("Closeout checklist");
  const max = await db.closeoutItem.aggregate({ where: { checklistId: list.id }, _max: { sortOrder: true } });
  return db.closeoutItem.create({
    data: {
      checklistId: list.id,
      ...input,
      category: input.category as never,
      sortOrder: (max._max.sortOrder ?? 0) + 1,
    },
  });
}
