import { db } from "@/lib/db";
import { toCsv } from "@/lib/csv";
import { NotFoundError } from "@/lib/errors";
import { csvResponse, withCtx } from "@/server/route";
import { calculateEstimate } from "@/server/estimating/engine";

export const dynamic = "force-dynamic";

/** Estimate line items plus the server-calculated pricing build-up. */
export async function GET(_req: Request, { params }: { params: Promise<{ versionId: string }> }) {
  const { versionId } = await params;
  return withCtx(async (ctx) => {
    const v = await db.estimateVersion.findFirst({
      where: { id: versionId, estimate: { orgId: ctx.orgId } },
      include: { estimate: true, lineItems: { orderBy: { sortOrder: "asc" }, include: { costCode: true } } },
    });
    if (!v) throw new NotFoundError("Estimate version");
    const t = calculateEstimate(v.lineItems, v);
    const rows: Record<string, unknown>[] = v.lineItems.map((l, i) => ({
      section: "line",
      costCode: l.costCode?.code ?? "",
      category: l.category,
      description: l.description,
      quantity: l.quantity.toString(),
      unit: l.unit,
      unitCost: l.unitCost.toString(),
      taxable: l.taxable ? "yes" : "",
      amount: t.lineExtended[i]!.toFixed(2),
    }));
    const sum: [string, { toFixed(n: number): string }][] = [
      ["Direct cost", t.directCost],
      ["Sales tax", t.taxAmount],
      ["Overhead", t.overheadAmount],
      ["Contingency", t.contingencyAmount],
      ["Bonds & insurance", t.bondInsuranceAmount],
      ["Total cost", t.totalCost],
      ["Profit", t.profitAmount],
      ["Total price", t.totalPrice],
      ["Markup % (profit / total cost)", t.markupPct],
      ["Gross margin % (profit / total price)", t.grossMarginPct],
    ];
    for (const [k, val] of sum) rows.push({ section: "summary", description: k, amount: val.toFixed(2) });
    const csv = toCsv(rows, [
      "section",
      "costCode",
      "category",
      "description",
      "quantity",
      "unit",
      "unitCost",
      "taxable",
      "amount",
    ]);
    return csvResponse(csv, `estimate-${v.estimate.name.slice(0, 40)}-v${v.versionNumber}.csv`);
  });
}
