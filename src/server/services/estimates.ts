import type { CostCategory, Prisma, ServiceLine } from "@prisma/client";
import { db, type Tx } from "@/lib/db";
import { AppError, ConflictError, NotFoundError } from "@/lib/errors";
import { dec } from "@/lib/money";
import { actorId, assertCan, type Ctx } from "../context";
import { audit, recordActivity } from "../audit";
import { calculateEstimate, compareVersions } from "../estimating/engine";

export interface LineItemInput {
  costCodeId?: string | null;
  category: CostCategory;
  description: string;
  quantity: string;
  unit: string;
  unitCost: string;
  taxable?: boolean;
  subcontractorQuoteId?: string | null;
}

export interface RatesInput {
  overheadPct: string;
  contingencyPct: string;
  bondInsurancePct: string;
  taxPct: string;
  profitPct: string;
}

async function loadVersion(ctx: Ctx, versionId: string, tx: Tx = db) {
  const v = await tx.estimateVersion.findFirst({
    where: { id: versionId, estimate: { orgId: ctx.orgId } },
    include: { lineItems: { orderBy: { sortOrder: "asc" } }, estimate: true },
  });
  if (!v) throw new NotFoundError("Estimate version");
  return v;
}

/** Recalculate and persist totals from the stored line items (never from client-supplied totals). */
export async function recalculateVersion(versionId: string, tx: Tx = db) {
  const v = await tx.estimateVersion.findUniqueOrThrow({
    where: { id: versionId },
    include: { lineItems: { orderBy: { sortOrder: "asc" } } },
  });
  const totals = calculateEstimate(
    v.lineItems.map((l) => ({
      category: l.category,
      quantity: l.quantity,
      unitCost: l.unitCost,
      taxable: l.taxable,
    })),
    v,
  );
  await Promise.all(
    v.lineItems.map((l, i) =>
      dec(l.extendedCost).equals(totals.lineExtended[i]!)
        ? null
        : tx.estimateLineItem.update({
            where: { id: l.id },
            data: { extendedCost: totals.lineExtended[i]!.toFixed(2) },
          }),
    ),
  );
  return tx.estimateVersion.update({
    where: { id: v.id },
    data: {
      directCost: totals.directCost.toFixed(2),
      taxAmount: totals.taxAmount.toFixed(2),
      overheadAmount: totals.overheadAmount.toFixed(2),
      contingencyAmount: totals.contingencyAmount.toFixed(2),
      bondInsuranceAmount: totals.bondInsuranceAmount.toFixed(2),
      profitAmount: totals.profitAmount.toFixed(2),
      totalCost: totals.totalCost.toFixed(2),
      totalPrice: totals.totalPrice.toFixed(2),
      grossMarginPct: totals.grossMarginPct.toFixed(4),
      markupPct: totals.markupPct.toFixed(4),
    },
  });
}

async function validateCostCodes(ctx: Ctx, lines: LineItemInput[], tx: Tx) {
  const ids = [...new Set(lines.map((l) => l.costCodeId).filter((x): x is string => !!x))];
  if (!ids.length) return;
  const found = await tx.costCode.count({ where: { id: { in: ids }, orgId: ctx.orgId } });
  if (found !== ids.length) throw new AppError("One or more cost codes are invalid", "VALIDATION", 422);
}

export async function createEstimate(
  ctx: Ctx,
  input: { name: string; bidId?: string; templateId?: string; serviceLine?: ServiceLine },
) {
  assertCan(ctx, "estimate:write");
  const org = await db.organization.findUniqueOrThrow({ where: { id: ctx.orgId } });
  const bid = input.bidId ? await db.bid.findFirst({ where: { id: input.bidId, orgId: ctx.orgId } }) : null;
  if (input.bidId && !bid) throw new NotFoundError("Bid");
  const template = input.templateId
    ? await db.estimateTemplate.findFirst({
        where: { id: input.templateId, orgId: ctx.orgId },
        include: { items: { orderBy: { sortOrder: "asc" } } },
      })
    : null;
  if (input.templateId && !template) throw new NotFoundError("Template");
  return db.$transaction(async (tx) => {
    const est = await tx.estimate.create({
      data: {
        orgId: ctx.orgId,
        bidId: bid?.id,
        name: input.name,
        serviceLine: input.serviceLine ?? template?.serviceLine ?? bid?.serviceLine ?? "OTHER",
        createdById: actorId(ctx),
        versions: {
          create: {
            versionNumber: 1,
            overheadPct: org.defaultOverheadPct,
            contingencyPct: org.defaultContingencyPct,
            bondInsurancePct: org.defaultBondPct,
            taxPct: org.defaultTaxPct,
            profitPct: org.defaultProfitPct,
            createdById: actorId(ctx),
            lineItems: {
              create: (template?.items ?? []).map((it, i) => ({
                costCodeId: it.costCodeId,
                category: it.category,
                description: it.description,
                quantity: it.quantity,
                unit: it.unit,
                unitCost: it.unitCost,
                extendedCost: 0,
                taxable: it.taxable,
                sortOrder: i,
              })),
            },
          },
        },
      },
      include: { versions: true },
    });
    await recalculateVersion(est.versions[0]!.id, tx);
    await audit(ctx, "estimate.created", "Estimate", est.id, { templateId: template?.id ?? null }, tx);
    if (bid)
      await recordActivity(ctx, "Bid", bid.id, "ESTIMATE", `Estimate "${input.name}" created`, undefined, tx);
    return est;
  });
}

function assertEditable(status: string) {
  if (status !== "DRAFT" && status !== "REJECTED")
    throw new ConflictError("Only draft or rejected versions can be edited. Create a new revision instead.");
}

/** Replace the line items of a draft version; totals are recomputed server-side. */
export async function saveLineItems(ctx: Ctx, versionId: string, lines: LineItemInput[]) {
  assertCan(ctx, "estimate:write");
  if (lines.length > 1000)
    throw new AppError("An estimate may have at most 1000 line items", "VALIDATION", 422);
  return db.$transaction(async (tx) => {
    const v = await loadVersion(ctx, versionId, tx);
    assertEditable(v.status);
    await validateCostCodes(ctx, lines, tx);
    await tx.estimateLineItem.deleteMany({ where: { versionId: v.id } });
    await tx.estimateLineItem.createMany({
      data: lines.map((l, i) => ({
        versionId: v.id,
        costCodeId: l.costCodeId || null,
        category: l.category,
        description: l.description,
        quantity: l.quantity,
        unit: l.unit,
        unitCost: l.unitCost,
        extendedCost: 0,
        taxable: Boolean(l.taxable),
        sortOrder: i,
        subcontractorQuoteId: l.subcontractorQuoteId || null,
      })),
    });
    if (v.status === "REJECTED")
      await tx.estimateVersion.update({
        where: { id: v.id },
        data: { status: "DRAFT", rejectionReason: null },
      });
    const out = await recalculateVersion(v.id, tx);
    await audit(
      ctx,
      "estimate.lines_saved",
      "EstimateVersion",
      v.id,
      { count: lines.length, totalPrice: out.totalPrice.toString() },
      tx,
    );
    return out;
  });
}

export async function updateRates(ctx: Ctx, versionId: string, rates: RatesInput & { notes?: string }) {
  assertCan(ctx, "estimate:write");
  return db.$transaction(async (tx) => {
    const v = await loadVersion(ctx, versionId, tx);
    assertEditable(v.status);
    await tx.estimateVersion.update({ where: { id: v.id }, data: { ...rates, notes: rates.notes } });
    const out = await recalculateVersion(v.id, tx);
    await audit(ctx, "estimate.rates_updated", "EstimateVersion", v.id, { ...rates }, tx);
    return out;
  });
}

/** Create a new revision copying lines and rates from an existing version. */
export async function createRevision(ctx: Ctx, fromVersionId: string) {
  assertCan(ctx, "estimate:write");
  return db.$transaction(async (tx) => {
    const src = await loadVersion(ctx, fromVersionId, tx);
    await tx.$executeRaw`SELECT id FROM "Estimate" WHERE id = ${src.estimateId} FOR UPDATE`;
    const max = await tx.estimateVersion.aggregate({
      where: { estimateId: src.estimateId },
      _max: { versionNumber: true },
    });
    const v = await tx.estimateVersion.create({
      data: {
        estimateId: src.estimateId,
        versionNumber: (max._max.versionNumber ?? 0) + 1,
        overheadPct: src.overheadPct,
        contingencyPct: src.contingencyPct,
        bondInsurancePct: src.bondInsurancePct,
        taxPct: src.taxPct,
        profitPct: src.profitPct,
        notes: `Revised from v${src.versionNumber}`,
        createdById: actorId(ctx),
        lineItems: {
          create: src.lineItems.map((l) => ({
            costCodeId: l.costCodeId,
            category: l.category,
            description: l.description,
            quantity: l.quantity,
            unit: l.unit,
            unitCost: l.unitCost,
            extendedCost: l.extendedCost,
            taxable: l.taxable,
            sortOrder: l.sortOrder,
            subcontractorQuoteId: l.subcontractorQuoteId,
          })),
        },
      },
    });
    await recalculateVersion(v.id, tx);
    await audit(ctx, "estimate.revision_created", "EstimateVersion", v.id, { from: src.versionNumber }, tx);
    return v;
  });
}

export async function submitForApproval(ctx: Ctx, versionId: string) {
  assertCan(ctx, "estimate:write");
  const v = await loadVersion(ctx, versionId);
  if (!v.lineItems.length)
    throw new AppError("Add at least one line item before submitting", "VALIDATION", 422);
  const r = await db.estimateVersion.updateMany({
    where: { id: v.id, status: { in: ["DRAFT", "REJECTED"] } },
    data: { status: "PENDING_APPROVAL", submittedById: actorId(ctx) },
  });
  if (!r.count) throw new ConflictError("Version is not a draft");
  await audit(ctx, "estimate.submitted", "EstimateVersion", v.id);
  if (v.estimate.bidId)
    await recordActivity(
      ctx,
      "Bid",
      v.estimate.bidId,
      "ESTIMATE",
      `Estimate v${v.versionNumber} submitted for approval`,
    );
}

export async function decideEstimate(
  ctx: Ctx,
  versionId: string,
  decision: "APPROVE" | "REJECT",
  reason?: string,
) {
  assertCan(ctx, "estimate:approve");
  return db.$transaction(async (tx) => {
    const v = await loadVersion(ctx, versionId, tx);
    if (decision === "REJECT") {
      if (!reason) throw new AppError("A rejection reason is required", "VALIDATION", 422);
      const r = await tx.estimateVersion.updateMany({
        where: { id: v.id, status: "PENDING_APPROVAL" },
        data: { status: "REJECTED", rejectionReason: reason },
      });
      if (!r.count) throw new ConflictError("Version is not awaiting approval");
    } else {
      // Recompute right before approval so approved figures always match line items.
      await recalculateVersion(v.id, tx);
      const r = await tx.estimateVersion.updateMany({
        where: { id: v.id, status: "PENDING_APPROVAL" },
        data: { status: "APPROVED", approvedById: actorId(ctx), approvedAt: new Date() },
      });
      if (!r.count) throw new ConflictError("Version is not awaiting approval");
      await tx.estimateVersion.updateMany({
        where: { estimateId: v.estimateId, id: { not: v.id }, status: "APPROVED" },
        data: { status: "SUPERSEDED" },
      });
    }
    await audit(
      ctx,
      decision === "APPROVE" ? "estimate.approved" : "estimate.rejected",
      "EstimateVersion",
      v.id,
      { reason: reason ?? null },
      tx,
    );
    if (v.estimate.bidId)
      await recordActivity(
        ctx,
        "Bid",
        v.estimate.bidId,
        "ESTIMATE",
        `Estimate v${v.versionNumber} ${decision === "APPROVE" ? "approved" : `rejected: ${reason}`}`,
        undefined,
        tx,
      );
    return tx.estimateVersion.findUniqueOrThrow({ where: { id: v.id } });
  });
}

export async function compareEstimateVersions(ctx: Ctx, aId: string, bId: string) {
  const [a, b] = await Promise.all([loadVersion(ctx, aId), loadVersion(ctx, bId)]);
  if (a.estimateId !== b.estimateId)
    throw new AppError("Versions belong to different estimates", "VALIDATION", 422);
  return { a, b, diff: compareVersions(a, b) };
}

export async function getEstimate(ctx: Ctx, estimateId: string) {
  const est = await db.estimate.findFirst({
    where: { id: estimateId, orgId: ctx.orgId },
    include: {
      bid: { select: { id: true, title: true, stage: true } },
      versions: {
        orderBy: { versionNumber: "desc" },
        include: { lineItems: { orderBy: { sortOrder: "asc" }, include: { costCode: true } } },
      },
    },
  });
  if (!est) throw new NotFoundError("Estimate");
  return est;
}

// ── Cost codes & templates ───────────────────────────────────────────────────
export async function upsertCostCode(
  ctx: Ctx,
  input: {
    id?: string;
    code: string;
    description: string;
    category: CostCategory;
    defaultUnit: string;
    defaultUnitCost: string;
  },
) {
  assertCan(ctx, "estimate:write");
  const { id, ...data } = input;
  if (id) {
    const existing = await db.costCode.findFirst({ where: { id, orgId: ctx.orgId } });
    if (!existing) throw new NotFoundError("Cost code");
    return db.costCode.update({ where: { id }, data });
  }
  try {
    return await db.costCode.create({ data: { orgId: ctx.orgId, ...data } });
  } catch (err) {
    if ((err as { code?: string }).code === "P2002")
      throw new ConflictError(`Cost code ${input.code} already exists`);
    throw err;
  }
}

export async function saveVersionAsTemplate(ctx: Ctx, versionId: string, name: string, description?: string) {
  assertCan(ctx, "estimate:write");
  const v = await loadVersion(ctx, versionId);
  try {
    const t = await db.estimateTemplate.create({
      data: {
        orgId: ctx.orgId,
        name,
        description,
        serviceLine: v.estimate.serviceLine,
        items: {
          create: v.lineItems.map((l, i) => ({
            costCodeId: l.costCodeId,
            category: l.category,
            description: l.description,
            quantity: l.quantity,
            unit: l.unit,
            unitCost: l.unitCost,
            taxable: l.taxable,
            sortOrder: i,
          })),
        },
      },
    });
    await audit(ctx, "estimate_template.created", "EstimateTemplate", t.id);
    return t;
  } catch (err) {
    if ((err as { code?: string }).code === "P2002")
      throw new ConflictError(`A template named "${name}" already exists`);
    throw err;
  }
}

export async function deleteTemplate(ctx: Ctx, templateId: string) {
  assertCan(ctx, "estimate:write");
  const r = await db.estimateTemplate.deleteMany({ where: { id: templateId, orgId: ctx.orgId } });
  if (!r.count) throw new NotFoundError("Template");
}

export type EstimateVersionWithLines = Prisma.EstimateVersionGetPayload<{ include: { lineItems: true } }>;
