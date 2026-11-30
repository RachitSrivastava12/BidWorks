"use client";
import { useMemo, useState } from "react";
import { Plus, Trash2 } from "lucide-react";
import Decimal from "decimal.js";
import { ActionForm, SubmitButton } from "@/components/ui/form";
import { Button } from "@/components/ui/button";
import { Input, Select } from "@/components/ui/input";
import { saveLinesAction } from "../actions";

export interface EditorLine {
  key: string;
  costCodeId: string | null;
  category: string;
  description: string;
  quantity: string;
  unit: string;
  unitCost: string;
  taxable: boolean;
}

export interface CostCodeOpt {
  id: string;
  code: string;
  description: string;
  category: string;
  defaultUnit: string;
  defaultUnitCost: string;
}

const CATS = [
  "LABOR",
  "MATERIALS",
  "EQUIPMENT",
  "SUBCONTRACTOR",
  "MOBILIZATION",
  "TRANSPORTATION",
  "PERMITS",
];
const fmt = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" });

function ext(q: string, u: string): Decimal | null {
  try {
    const qd = new Decimal(q || "0");
    const ud = new Decimal(u || "0");
    if (qd.isNeg() || ud.isNeg()) return null;
    return qd.times(ud).toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
  } catch {
    return null;
  }
}

/**
 * Line-item grid. Extended amounts shown here are a live preview only; the server re-validates
 * every line and recomputes all totals when the estimate is saved.
 */
export function LineItemEditor({
  versionId,
  estimateId,
  initial,
  costCodes,
}: {
  versionId: string;
  estimateId: string;
  initial: EditorLine[];
  costCodes: CostCodeOpt[];
}) {
  const [lines, setLines] = useState<EditorLine[]>(initial);
  const [dirty, setDirty] = useState(false);
  const byId = useMemo(() => new Map(costCodes.map((c) => [c.id, c])), [costCodes]);
  const update = (i: number, patch: Partial<EditorLine>) => {
    setLines((ls) => ls.map((l, j) => (j === i ? { ...l, ...patch } : l)));
    setDirty(true);
  };
  const preview = lines.reduce((s, l) => s.plus(ext(l.quantity, l.unitCost) ?? 0), new Decimal(0));
  const payload = JSON.stringify(
    lines.map(({ key: _key, ...l }) => ({ ...l, costCodeId: l.costCodeId || null })),
  );
  return (
    <ActionForm
      action={saveLinesAction}
      success="Estimate saved — totals recalculated on the server"
      onSuccess={() => setDirty(false)}
    >
      <input type="hidden" name="versionId" value={versionId} />
      <input type="hidden" name="estimateId" value={estimateId} />
      <input type="hidden" name="lines" value={payload} />
      <div className="overflow-x-auto">
        <table className="w-full min-w-[1010px] text-[13px]">
          <thead className="bg-muted/60 text-muted-foreground text-left text-[11px] tracking-wide uppercase">
            <tr>
              <th className="px-2 py-2 font-semibold">Cost code</th>
              <th className="px-2 py-2 font-semibold">Category</th>
              <th className="px-2 py-2 font-semibold">Description</th>
              <th className="px-2 py-2 text-right font-semibold">Qty</th>
              <th className="px-2 py-2 font-semibold">Unit</th>
              <th className="px-2 py-2 text-right font-semibold">Unit cost</th>
              <th className="px-2 py-2 text-center font-semibold" title="Subject to sales tax">
                Tax
              </th>
              <th className="px-2 py-2 text-right font-semibold">Extended</th>
              <th className="w-8" />
            </tr>
          </thead>
          <tbody className="divide-y">
            {lines.map((l, i) => {
              const e = ext(l.quantity, l.unitCost);
              return (
                <tr key={l.key}>
                  <td className="px-1 py-1">
                    <Select
                      aria-label={`Cost code, line ${i + 1}`}
                      value={l.costCodeId ?? ""}
                      className="w-32"
                      onChange={(ev) => {
                        const cc = byId.get(ev.target.value);
                        update(
                          i,
                          cc
                            ? {
                                costCodeId: cc.id,
                                category: cc.category,
                                unit: cc.defaultUnit,
                                unitCost: cc.defaultUnitCost,
                                description: l.description || cc.description,
                              }
                            : { costCodeId: null },
                        );
                      }}
                    >
                      <option value="">—</option>
                      {costCodes.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.code} {c.description.slice(0, 28)}
                        </option>
                      ))}
                    </Select>
                  </td>
                  <td className="px-1 py-1">
                    <Select
                      aria-label={`Category, line ${i + 1}`}
                      value={l.category}
                      onChange={(ev) => update(i, { category: ev.target.value })}
                      className="w-40"
                    >
                      {CATS.map((c) => (
                        <option key={c} value={c}>
                          {c.charAt(0) + c.slice(1).toLowerCase()}
                        </option>
                      ))}
                    </Select>
                  </td>
                  <td className="px-1 py-1">
                    <Input
                      aria-label={`Description, line ${i + 1}`}
                      value={l.description}
                      onChange={(ev) => update(i, { description: ev.target.value })}
                      required
                      maxLength={300}
                    />
                  </td>
                  <td className="px-1 py-1">
                    <Input
                      aria-label={`Quantity, line ${i + 1}`}
                      value={l.quantity}
                      onChange={(ev) => update(i, { quantity: ev.target.value })}
                      inputMode="decimal"
                      className="tabular w-24 text-right"
                      aria-invalid={ext(l.quantity, "1") === null}
                    />
                  </td>
                  <td className="px-1 py-1">
                    <Input
                      aria-label={`Unit, line ${i + 1}`}
                      value={l.unit}
                      onChange={(ev) => update(i, { unit: ev.target.value })}
                      className="w-16"
                      maxLength={20}
                    />
                  </td>
                  <td className="px-1 py-1">
                    <Input
                      aria-label={`Unit cost, line ${i + 1}`}
                      value={l.unitCost}
                      onChange={(ev) => update(i, { unitCost: ev.target.value })}
                      inputMode="decimal"
                      className="tabular w-28 text-right"
                      aria-invalid={ext("1", l.unitCost) === null}
                    />
                  </td>
                  <td className="px-1 py-1 text-center">
                    <input
                      type="checkbox"
                      aria-label={`Taxable, line ${i + 1}`}
                      checked={l.taxable}
                      onChange={(ev) => update(i, { taxable: ev.target.checked })}
                      className="accent-navy-700 size-4"
                    />
                  </td>
                  <td className="tabular px-2 py-1 text-right whitespace-nowrap">
                    {e ? fmt.format(e.toNumber()) : <span className="text-destructive">Invalid</span>}
                  </td>
                  <td className="px-1 py-1">
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      aria-label={`Remove line ${i + 1}`}
                      onClick={() => {
                        setLines((ls) => ls.filter((_, j) => j !== i));
                        setDirty(true);
                      }}
                    >
                      <Trash2 />
                    </Button>
                  </td>
                </tr>
              );
            })}
          </tbody>
          <tfoot>
            <tr className="bg-muted/40 border-t">
              <td colSpan={7} className="text-muted-foreground px-2 py-2 text-right text-xs">
                Direct cost (preview — saved totals are calculated by the server)
              </td>
              <td className="tabular px-2 py-2 text-right font-semibold">{fmt.format(preview.toNumber())}</td>
              <td />
            </tr>
          </tfoot>
        </table>
      </div>
      <div className="flex items-center justify-between gap-2 border-t px-4 py-2">
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => {
            setLines((ls) => [
              ...ls,
              {
                key: crypto.randomUUID(),
                costCodeId: null,
                category: "MATERIALS",
                description: "",
                quantity: "1",
                unit: "EA",
                unitCost: "0",
                taxable: false,
              },
            ]);
            setDirty(true);
          }}
        >
          <Plus /> Add line
        </Button>
        <div className="flex items-center gap-3">
          {dirty ? <span className="text-warning text-xs">Unsaved changes</span> : null}
          <SubmitButton pendingText="Saving…">Save estimate</SubmitButton>
        </div>
      </div>
    </ActionForm>
  );
}
