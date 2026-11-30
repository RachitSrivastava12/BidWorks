import Decimal from "decimal.js";

// Monetary arithmetic uses decimal.js (never JS floats). Values persist as NUMERIC(18,2).
export const D = Decimal.clone({ precision: 40, rounding: Decimal.ROUND_HALF_UP });
export type Dec = Decimal;

type DecimalLike = { toString(): string };
export type Numeric = string | number | Decimal | DecimalLike | null | undefined;

export function dec(v: Numeric): Decimal {
  if (v === null || v === undefined || v === "") return new D(0);
  if (v instanceof D) return v;
  return new D(typeof v === "number" ? v : v.toString());
}

/** Round to cents. */
export function money(v: Numeric): Decimal {
  return dec(v).toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
}

export function sum(values: Numeric[]): Decimal {
  return values.reduce<Decimal>((acc, v) => acc.plus(dec(v)), new D(0));
}

/** pct expressed as a percent, e.g. 10 → 10% */
export function pctOf(amount: Numeric, pct: Numeric): Decimal {
  return dec(amount).times(dec(pct)).dividedBy(100);
}

/** Safe ratio as percent; returns null when denominator is zero. */
export function ratioPct(numerator: Numeric, denominator: Numeric, dp = 2): Decimal | null {
  const d = dec(denominator);
  if (d.isZero()) return null;
  return dec(numerator).dividedBy(d).times(100).toDecimalPlaces(dp, Decimal.ROUND_HALF_UP);
}

export function toNumber(v: Numeric): number {
  return dec(v).toNumber();
}

const usd = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" });
const usdCompact = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
  notation: "compact",
  maximumFractionDigits: 1,
});

export function formatUSD(v: Numeric, opts?: { compact?: boolean }): string {
  if (v === null || v === undefined) return "—";
  const n = dec(v).toNumber();
  return opts?.compact ? usdCompact.format(n) : usd.format(n);
}

export function formatPct(v: Numeric, dp = 1): string {
  if (v === null || v === undefined) return "—";
  return `${dec(v).toFixed(dp)}%`;
}

/** Parse user-entered money like "$1,234.50" into a Decimal string. Throws on invalid input. */
export function parseMoneyInput(input: string): string {
  const cleaned = input.replace(/[$,\s]/g, "");
  if (!/^-?\d+(\.\d+)?$/.test(cleaned)) throw new Error(`Invalid amount: ${input}`);
  return money(cleaned).toFixed(2);
}
