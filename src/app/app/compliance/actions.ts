"use server";
import { z } from "zod";
import { revalidatePath } from "next/cache";
import { runAction, type ActionResult } from "@/server/action";
import {
  addComplianceItem,
  createChecklistFromTemplate,
  saveChecklistTemplate,
  updateComplianceItem,
  verifyChecklist,
} from "@/server/services/compliance";
import { ValidationError } from "@/lib/errors";
import { checkbox, optDate, optId, optStr, reqStr } from "@/lib/validation";

type R = Promise<ActionResult>;
const TYPES = [
  "DOCUMENT",
  "CERTIFICATION",
  "INSURANCE",
  "BONDING",
  "REGISTRATION",
  "SUBMISSION",
  "OTHER",
] as const;

export async function createChecklistAction(_p: unknown, fd: FormData): R {
  return runAction(
    z.object({ templateId: z.string(), bidId: optId, name: optStr(200) }),
    fd,
    async (ctx, d) => {
      const l = await createChecklistFromTemplate(ctx, d);
      revalidatePath("/app/compliance");
      if (d.bidId) revalidatePath(`/app/bids/${d.bidId}`);
      return { id: l.id };
    },
  );
}

export async function updateComplianceItemAction(_p: unknown, fd: FormData): R {
  return runAction(
    z.object({
      id: z.string(),
      checklistId: z.string(),
      status: z.enum(["NOT_STARTED", "IN_PROGRESS", "COMPLETE", "NOT_APPLICABLE"]).optional(),
      responsibleId: optId,
      dueDate: optDate,
      notes: optStr(2000),
      evidenceDocumentId: optId,
    }),
    fd,
    async (ctx, { id, checklistId, ...d }) => {
      await updateComplianceItem(ctx, id, {
        ...d,
        responsibleId: d.responsibleId ?? null,
        evidenceDocumentId: d.evidenceDocumentId ?? null,
        dueDate: d.dueDate ?? null,
      });
      revalidatePath(`/app/compliance/${checklistId}`);
    },
  );
}

export async function addComplianceItemAction(_p: unknown, fd: FormData): R {
  return runAction(
    z.object({
      checklistId: z.string(),
      type: z.enum(TYPES),
      label: reqStr(300),
      required: checkbox,
      dueDate: optDate,
    }),
    fd,
    async (ctx, { checklistId, ...d }) => {
      await addComplianceItem(ctx, checklistId, d);
      revalidatePath(`/app/compliance/${checklistId}`);
    },
  );
}

export async function verifyChecklistAction(_p: unknown, fd: FormData): R {
  return runAction(z.object({ id: z.string(), attest: checkbox }), fd, async (ctx, d) => {
    if (!d.attest)
      throw new ValidationError("Confirm that you verified the checklist against the actual solicitation", {
        attest: ["Required"],
      });
    await verifyChecklist(ctx, d.id);
    revalidatePath(`/app/compliance/${d.id}`);
  });
}

export async function saveChecklistTemplateAction(_p: unknown, fd: FormData): R {
  return runAction(
    z.object({
      id: optId,
      kind: z.enum(["COMPLIANCE", "CLOSEOUT"]),
      name: reqStr(200),
      jurisdiction: z.enum(["FEDERAL", "STATE", "LOCAL", "ANY"]),
      description: optStr(2000),
      itemsJson: reqStr(100000),
    }),
    fd,
    async (ctx, d) => {
      await saveChecklistTemplate(ctx, d);
      revalidatePath("/app/compliance");
    },
  );
}
