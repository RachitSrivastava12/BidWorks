import { z } from "zod";

const emptyToUndef = (v: unknown) => (typeof v === "string" && v.trim() === "" ? undefined : v);

export const optStr = (max = 5000) => z.preprocess(emptyToUndef, z.string().trim().max(max).optional());
export const reqStr = (max = 500) => z.string().trim().min(1, "Required").max(max);
export const id = z.string().min(1).max(64);
export const optId = z.preprocess(emptyToUndef, id.optional());

/** Money as a decimal string with up to 2 dp (accepts "$1,234.50"). */
export const moneyStr = z.preprocess(
  (v) => (typeof v === "string" ? v.replace(/[$,\s]/g, "") : typeof v === "number" ? String(v) : v),
  z.string().regex(/^-?\d{1,16}(\.\d{1,2})?$/, "Enter a valid amount"),
);
export const optMoney = z.preprocess(emptyToUndef, moneyStr.optional());
export const qtyStr = z.preprocess(
  (v) => (typeof v === "string" ? v.replace(/[,\s]/g, "") : typeof v === "number" ? String(v) : v),
  z.string().regex(/^\d{1,14}(\.\d{1,4})?$/, "Enter a valid non-negative quantity"),
);
export const unitCostStr = z.preprocess(
  (v) => (typeof v === "string" ? v.replace(/[$,\s]/g, "") : typeof v === "number" ? String(v) : v),
  z.string().regex(/^\d{1,14}(\.\d{1,4})?$/, "Enter a valid non-negative unit cost"),
);
export const pctStr = z.preprocess(
  (v) => (typeof v === "string" ? v.replace(/[%\s]/g, "") : typeof v === "number" ? String(v) : v),
  z
    .string()
    .regex(/^\d{1,3}(\.\d{1,4})?$/, "Enter a percentage between 0 and 100")
    .refine((s) => Number(s) <= 100, "Must be 100% or less"),
);
export const optPct = z.preprocess(emptyToUndef, pctStr.optional());

export const dateStr = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}(T.*)?$/, "Enter a valid date")
  .transform((s) => new Date(s.length === 10 ? `${s}T12:00:00Z` : s))
  .refine((d) => !Number.isNaN(d.getTime()), "Enter a valid date");
export const optDate = z.preprocess(emptyToUndef, dateStr.optional());
export const checkbox = z.preprocess((v) => v === "on" || v === "true" || v === true, z.boolean());
export const intStr = z.coerce.number().int();
export const csvList = z.preprocess(
  (v) =>
    typeof v === "string"
      ? v
          .split(/[,\n]/)
          .map((s) => s.trim())
          .filter(Boolean)
      : Array.isArray(v)
        ? v
        : [],
  z.array(z.string().max(200)).max(100),
);
