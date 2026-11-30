"use server";
import { z } from "zod";
import { revalidatePath } from "next/cache";
import { parseInput, runAction, type ActionResult } from "@/server/action";
import { ValidationError } from "@/lib/errors";
import {
  createEstimate,
  createRevision,
  decideEstimate,
  deleteTemplate,
  saveLineItems,
  saveVersionAsTemplate,
  submitForApproval,
  updateRates,
  upsertCostCode,
} from "@/server/services/estimates";
import { optId, optStr, pctStr, qtyStr, reqStr, unitCostStr } from "@/lib/validation";

type R = Promise<ActionResult>;
const CATS = [
  "LABOR",
  "MATERIALS",
  "EQUIPMENT",
  "SUBCONTRACTOR",
  "MOBILIZATION",
  "TRANSPORTATION",
  "PERMITS",
] as const;

export async function createEstimateAction(_p: unknown, fd: FormData): R {
  return runAction(z.object({ name: reqStr(200), bidId: optId, templateId: optId }), fd, async (ctx, d) => {
    const e = await createEstimate(ctx, d);
    revalidatePath("/app/estimates");
    if (d.bidId) revalidatePath(`/app/bids/${d.bidId}`);
    return { id: e.id };
  });
}

const lineSchema = z.object({
  costCodeId: z.string().nullable().optional(),
  category: z.enum(CATS),
  description: z.string().trim().min(1, "Description required").max(300),
  quantity: qtyStr,
  unit: z.string().trim().min(1).max(20),
  unitCost: unitCostStr,
  taxable: z.boolean().optional(),
  subcontractorQuoteId: z.string().nullable().optional(),
});

/** Lines arrive as JSON; every value is re-validated and totals are recomputed server-side. */
export async function saveLinesAction(_p: unknown, fd: FormData): R {
  return runAction(
    z.object({ versionId: z.string(), estimateId: z.string(), lines: z.string().max(2_000_000) }),
    fd,
    async (ctx, d) => {
      let raw: unknown;
      try {
        raw = JSON.parse(d.lines);
      } catch {
        throw new ValidationError("Invalid line item payload");
      }
      const lines = parseInput(z.array(lineSchema).max(1000), raw);
      const v = await saveLineItems(ctx, d.versionId, lines);
      revalidatePath(`/app/estimates/${d.estimateId}`);
      return { totalPrice: v.totalPrice.toString() };
    },
  );
}

export async function updateRatesAction(_p: unknown, fd: FormData): R {
  return runAction(
    z.object({
      versionId: z.string(),
      estimateId: z.string(),
      overheadPct: pctStr,
      contingencyPct: pctStr,
      bondInsurancePct: pctStr,
      taxPct: pctStr,
      profitPct: pctStr,
      notes: optStr(5000),
    }),
    fd,
    async (ctx, { versionId, estimateId, ...rates }) => {
      await updateRates(ctx, versionId, rates);
      revalidatePath(`/app/estimates/${estimateId}`);
    },
  );
}

export async function createRevisionAction(_p: unknown, fd: FormData): R {
  return runAction(z.object({ versionId: z.string(), estimateId: z.string() }), fd, async (ctx, d) => {
    const v = await createRevision(ctx, d.versionId);
    revalidatePath(`/app/estimates/${d.estimateId}`);
    return { versionId: v.id, estimateId: d.estimateId };
  });
}

export async function submitEstimateAction(_p: unknown, fd: FormData): R {
  return runAction(z.object({ versionId: z.string(), estimateId: z.string() }), fd, async (ctx, d) => {
    await submitForApproval(ctx, d.versionId);
    revalidatePath(`/app/estimates/${d.estimateId}`);
  });
}

export async function decideEstimateAction(_p: unknown, fd: FormData): R {
  return runAction(
    z.object({
      versionId: z.string(),
      estimateId: z.string(),
      decision: z.enum(["APPROVE", "REJECT"]),
      reason: optStr(1000),
    }),
    fd,
    async (ctx, d) => {
      await decideEstimate(ctx, d.versionId, d.decision, d.reason);
      revalidatePath(`/app/estimates/${d.estimateId}`);
      revalidatePath("/app/bids");
    },
  );
}

export async function saveTemplateAction(_p: unknown, fd: FormData): R {
  return runAction(
    z.object({ versionId: z.string(), name: reqStr(200), description: optStr(1000) }),
    fd,
    async (ctx, d) => {
      await saveVersionAsTemplate(ctx, d.versionId, d.name, d.description);
      revalidatePath("/app/estimates/templates");
    },
  );
}

export async function deleteTemplateAction(_p: unknown, fd: FormData): R {
  return runAction(z.object({ id: z.string() }), fd, async (ctx, d) => {
    await deleteTemplate(ctx, d.id);
    revalidatePath("/app/estimates/templates");
  });
}

export async function upsertCostCodeAction(_p: unknown, fd: FormData): R {
  return runAction(
    z.object({
      id: optId,
      code: reqStr(30),
      description: reqStr(300),
      category: z.enum(CATS),
      defaultUnit: reqStr(20),
      defaultUnitCost: unitCostStr,
    }),
    fd,
    async (ctx, d) => {
      await upsertCostCode(ctx, d);
      revalidatePath("/app/estimates/cost-codes");
    },
  );
}
