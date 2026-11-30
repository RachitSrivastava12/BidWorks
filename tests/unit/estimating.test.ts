import { describe, expect, it } from "vitest";
import {
  calculateEstimate,
  compareQuotes,
  compareVersions,
  extendLine,
  marginToMarkup,
  markupToMargin,
} from "@/server/estimating/engine";

const rates = { overheadPct: "10", contingencyPct: "5", bondInsurancePct: "2", taxPct: "7", profitPct: "10" };

describe("estimate engine", () => {
  it("computes every pricing component with exact decimal arithmetic", () => {
    const t = calculateEstimate(
      [
        { category: "MATERIALS", quantity: "100", unitCost: "50", taxable: true }, // 5,000 taxable
        { category: "LABOR", quantity: "40", unitCost: "62.50" }, // 2,500
        { category: "EQUIPMENT", quantity: "1", unitCost: "2500" }, // 2,500
      ],
      rates,
    );
    expect(t.directCost.toFixed(2)).toBe("10000.00");
    expect(t.taxAmount.toFixed(2)).toBe("350.00"); // 7% of 5,000 taxable only
    expect(t.overheadAmount.toFixed(2)).toBe("1000.00");
    expect(t.contingencyAmount.toFixed(2)).toBe("500.00");
    expect(t.subtotal.toFixed(2)).toBe("11850.00");
    expect(t.profitAmount.toFixed(2)).toBe("1185.00"); // markup on subtotal
    expect(t.bondInsuranceAmount.toFixed(2)).toBe("260.70"); // 2% of (11,850 + 1,185)
    expect(t.totalCost.toFixed(2)).toBe("12110.70");
    expect(t.totalPrice.toFixed(2)).toBe("13295.70");
    expect(t.byCategory.MATERIALS.toFixed(2)).toBe("5000.00");
  });

  it("distinguishes markup (profit / cost) from gross margin (profit / price)", () => {
    const t = calculateEstimate([{ category: "LABOR", quantity: 1, unitCost: 1000 }], {
      overheadPct: 0,
      contingencyPct: 0,
      bondInsurancePct: 0,
      taxPct: 0,
      profitPct: 25,
    });
    expect(t.totalPrice.toFixed(2)).toBe("1250.00");
    expect(t.markupPct.toFixed(2)).toBe("25.00");
    expect(t.grossMarginPct.toFixed(2)).toBe("20.00");
    expect(t.grossMarginPct.lessThan(t.markupPct)).toBe(true);
  });

  it("avoids floating point drift (0.1 + 0.2 style errors)", () => {
    const t = calculateEstimate(
      Array.from({ length: 10 }, () => ({
        category: "MATERIALS" as const,
        quantity: "0.1",
        unitCost: "0.3",
      })),
      { overheadPct: 0, contingencyPct: 0, bondInsurancePct: 0, taxPct: 0, profitPct: 0 },
    );
    expect(t.directCost.toFixed(2)).toBe("0.30");
    expect(extendLine("3.3333", "3").toFixed(2)).toBe("10.00");
    expect(extendLine("1.005", "1").toFixed(2)).toBe("1.01"); // half-up rounding
  });

  it("handles an empty estimate without dividing by zero", () => {
    const t = calculateEstimate([], rates);
    expect(t.totalPrice.toNumber()).toBe(0);
    expect(t.markupPct.toNumber()).toBe(0);
    expect(t.grossMarginPct.toNumber()).toBe(0);
  });

  it("rejects negative quantities/costs and out-of-range rates", () => {
    expect(() => calculateEstimate([{ category: "LABOR", quantity: -1, unitCost: 10 }], rates)).toThrow(
      RangeError,
    );
    expect(() => calculateEstimate([], { ...rates, profitPct: "101" })).toThrow(/profitPct/);
    expect(() => calculateEstimate([], { ...rates, taxPct: "-1" })).toThrow(RangeError);
  });

  it("converts between markup and margin", () => {
    expect(markupToMargin(25).toFixed(2)).toBe("20.00");
    expect(marginToMarkup(20).toFixed(2)).toBe("25.00");
    expect(() => marginToMarkup(100)).toThrow();
  });

  it("compares revisions line by line", () => {
    const base = { versionNumber: 1, totalPrice: 100, totalCost: 90, directCost: 80, grossMarginPct: 10 };
    const a = {
      ...base,
      lineItems: [
        {
          description: "Asphalt",
          category: "MATERIALS" as const,
          costCodeId: "c1",
          quantity: 1,
          unitCost: 50,
          extendedCost: 50,
        },
        {
          description: "Old",
          category: "LABOR" as const,
          costCodeId: null,
          quantity: 1,
          unitCost: 30,
          extendedCost: 30,
        },
      ],
    };
    const b = {
      ...base,
      versionNumber: 2,
      totalPrice: 130,
      lineItems: [
        {
          description: "asphalt ",
          category: "MATERIALS" as const,
          costCodeId: "c1",
          quantity: 1,
          unitCost: 60,
          extendedCost: 60,
        },
        {
          description: "New",
          category: "PERMITS" as const,
          costCodeId: null,
          quantity: 1,
          unitCost: 5,
          extendedCost: 5,
        },
      ],
    };
    const d = compareVersions(a, b);
    expect(d.priceDelta.toNumber()).toBe(30);
    expect(d.lines.map((l) => l.kind).sort()).toEqual(["added", "changed", "removed"]);
    const changed = d.lines.find((l) => l.kind === "changed");
    expect(changed && changed.kind === "changed" && changed.delta.toNumber()).toBe(10);
  });

  it("ranks subcontractor quotes and computes spread from low", () => {
    const r = compareQuotes([
      { id: "a", amount: "24300" },
      { id: "b", amount: "19950" },
      { id: "c", amount: "21480" },
    ]);
    expect(r.ranked.map((q) => q.id)).toEqual(["b", "c", "a"]);
    expect(r.low.toFixed(2)).toBe("19950.00");
    expect(r.ranked[2]!.pctAboveLow.toFixed(2)).toBe("21.80");
    expect(r.average.toFixed(2)).toBe("21910.00");
  });
});
