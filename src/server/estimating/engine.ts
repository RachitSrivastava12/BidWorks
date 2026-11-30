import { dec, money, pctOf, sum, type Dec, type Numeric } from "@/lib/money";
import type { CostCategory } from "@prisma/client";

/**
 * BidWorks estimate model (all values computed server-side with decimal arithmetic):
 *
 *   direct cost         = Σ (quantity × unit cost)  over line items   [labor, materials, equipment,
 *                                                                         subcontractors, mobilization,
 *                                                                         transportation, permits]
 *   sales tax           = taxPct × Σ taxable line items (typically materials)
 *   overhead            = overheadPct × direct cost
 *   contingency         = contingencyPct × direct cost
 *   subtotal (cost)     = direct + tax + overhead + contingency
 *   profit              = profitPct × subtotal                       (profitPct is a MARKUP on cost)
 *   bonds & insurance   = bondInsurancePct × (subtotal + profit)     (premium priced on contract value)
 *   total cost          = subtotal + bonds & insurance
 *   total price (bid)   = total cost + profit
 *
 *   markup %            = profit / total cost × 100      ← profit relative to COST
 *   gross margin %      = profit / total price × 100     ← profit relative to PRICE (always < markup)
 */
export interface LineInput {
  category: CostCategory;
  quantity: Numeric;
  unitCost: Numeric;
  taxable?: boolean;
}

export interface RateInput {
  overheadPct: Numeric;
  contingencyPct: Numeric;
  bondInsurancePct: Numeric;
  taxPct: Numeric;
  profitPct: Numeric;
}

export interface EstimateTotals {
  lineExtended: Dec[];
  byCategory: Record<CostCategory, Dec>;
  directCost: Dec;
  taxableBase: Dec;
  taxAmount: Dec;
  overheadAmount: Dec;
  contingencyAmount: Dec;
  subtotal: Dec;
  profitAmount: Dec;
  bondInsuranceAmount: Dec;
  totalCost: Dec;
  totalPrice: Dec;
  markupPct: Dec;
  grossMarginPct: Dec;
}

export const RATE_KEYS = [
  "overheadPct",
  "contingencyPct",
  "bondInsurancePct",
  "taxPct",
  "profitPct",
] as const;

const CATEGORIES: CostCategory[] = [
  "LABOR",
  "MATERIALS",
  "EQUIPMENT",
  "SUBCONTRACTOR",
  "MOBILIZATION",
  "TRANSPORTATION",
  "PERMITS",
];

function assertRate(name: string, v: Numeric) {
  const d = dec(v);
  if (d.isNaN() || d.isNegative() || d.greaterThan(100))
    throw new RangeError(`${name} must be between 0 and 100`);
}

export function extendLine(quantity: Numeric, unitCost: Numeric): Dec {
  const q = dec(quantity);
  const u = dec(unitCost);
  if (q.isNegative() || u.isNegative()) throw new RangeError("Quantity and unit cost must be non-negative");
  return money(q.times(u));
}

export function calculateEstimate(lines: LineInput[], rates: RateInput): EstimateTotals {
  for (const k of RATE_KEYS) assertRate(k, rates[k]);
  const lineExtended = lines.map((l) => extendLine(l.quantity, l.unitCost));
  const byCategory = Object.fromEntries(CATEGORIES.map((c) => [c, dec(0)])) as Record<CostCategory, Dec>;
  lines.forEach((l, i) => {
    byCategory[l.category] = byCategory[l.category].plus(lineExtended[i]!);
  });
  const directCost = money(sum(lineExtended));
  const taxableBase = money(sum(lines.map((l, i) => (l.taxable ? lineExtended[i]! : 0))));
  const taxAmount = money(pctOf(taxableBase, rates.taxPct));
  const overheadAmount = money(pctOf(directCost, rates.overheadPct));
  const contingencyAmount = money(pctOf(directCost, rates.contingencyPct));
  const subtotal = directCost.plus(taxAmount).plus(overheadAmount).plus(contingencyAmount);
  const profitAmount = money(pctOf(subtotal, rates.profitPct));
  const bondInsuranceAmount = money(pctOf(subtotal.plus(profitAmount), rates.bondInsurancePct));
  const totalCost = subtotal.plus(bondInsuranceAmount);
  const totalPrice = totalCost.plus(profitAmount);
  const markupPct = totalCost.isZero()
    ? dec(0)
    : profitAmount.dividedBy(totalCost).times(100).toDecimalPlaces(4);
  const grossMarginPct = totalPrice.isZero()
    ? dec(0)
    : profitAmount.dividedBy(totalPrice).times(100).toDecimalPlaces(4);
  return {
    lineExtended,
    byCategory,
    directCost,
    taxableBase,
    taxAmount,
    overheadAmount,
    contingencyAmount,
    subtotal,
    profitAmount,
    bondInsuranceAmount,
    totalCost,
    totalPrice,
    markupPct,
    grossMarginPct,
  };
}

/** Convert between markup and margin (both in percent). */
export function markupToMargin(markupPct: Numeric): Dec {
  const m = dec(markupPct);
  return m.dividedBy(m.plus(100)).times(100).toDecimalPlaces(4);
}

export function marginToMarkup(marginPct: Numeric): Dec {
  const m = dec(marginPct);
  if (m.greaterThanOrEqualTo(100)) throw new RangeError("Margin must be below 100%");
  return m.dividedBy(dec(100).minus(m)).times(100).toDecimalPlaces(4);
}

export interface VersionLike {
  versionNumber: number;
  totalPrice: Numeric;
  totalCost: Numeric;
  directCost: Numeric;
  grossMarginPct: Numeric;
  lineItems: {
    description: string;
    category: CostCategory;
    costCodeId: string | null;
    quantity: Numeric;
    unitCost: Numeric;
    extendedCost: Numeric;
  }[];
}

export type LineDiff =
  | { kind: "added" | "removed"; description: string; category: CostCategory; amount: Dec }
  | { kind: "changed"; description: string; category: CostCategory; from: Dec; to: Dec; delta: Dec };

/** Compare two estimate revisions line by line (matched by cost code or description). */
export function compareVersions(a: VersionLike, b: VersionLike) {
  const keyOf = (l: VersionLike["lineItems"][number]) =>
    `${l.category}|${l.costCodeId ?? ""}|${l.description.trim().toLowerCase()}`;
  // Lines sharing the same key (e.g. two "Paver" rows) are summed, so no amount is dropped from the diff.
  const group = (items: VersionLike["lineItems"]) => {
    const m = new Map<string, { description: string; category: CostCategory; amount: Dec }>();
    for (const l of items) {
      const k = keyOf(l);
      const cur = m.get(k);
      if (cur) cur.amount = cur.amount.plus(dec(l.extendedCost));
      else m.set(k, { description: l.description, category: l.category, amount: dec(l.extendedCost) });
    }
    return m;
  };
  const am = group(a.lineItems);
  const bm = group(b.lineItems);
  const lines: LineDiff[] = [];
  for (const [k, l] of am) {
    const other = bm.get(k);
    if (!other)
      lines.push({ kind: "removed", description: l.description, category: l.category, amount: l.amount });
    else if (!other.amount.equals(l.amount))
      lines.push({
        kind: "changed",
        description: l.description,
        category: l.category,
        from: l.amount,
        to: other.amount,
        delta: other.amount.minus(l.amount),
      });
  }
  for (const [k, l] of bm) {
    if (!am.has(k))
      lines.push({ kind: "added", description: l.description, category: l.category, amount: l.amount });
  }
  return {
    priceDelta: dec(b.totalPrice).minus(dec(a.totalPrice)),
    costDelta: dec(b.totalCost).minus(dec(a.totalCost)),
    directDelta: dec(b.directCost).minus(dec(a.directCost)),
    marginDelta: dec(b.grossMarginPct).minus(dec(a.grossMarginPct)),
    lines,
  };
}

/** Rank subcontractor quotes for the same scope: lowest amount first, with spread from low bid. */
export function compareQuotes<T extends { id: string; amount: Numeric }>(quotes: T[]) {
  const sorted = [...quotes].sort((x, y) => dec(x.amount).comparedTo(dec(y.amount)));
  const low = sorted[0] ? dec(sorted[0].amount) : dec(0);
  const amounts = sorted.map((q) => dec(q.amount));
  const average = amounts.length ? money(sum(amounts).dividedBy(amounts.length)) : dec(0);
  return {
    low,
    average,
    ranked: sorted.map((q, i) => ({
      ...q,
      rank: i + 1,
      deltaFromLow: dec(q.amount).minus(low),
      pctAboveLow: low.isZero()
        ? dec(0)
        : dec(q.amount).minus(low).dividedBy(low).times(100).toDecimalPlaces(2),
    })),
  };
}
