import "server-only";
import { z } from "zod";
import { logger } from "@/lib/logger";
import { toSafeError, ValidationError } from "@/lib/errors";
import { requireCtx } from "./session";
import type { Ctx } from "./context";

export type ActionResult<T = unknown> =
  | { ok: true; data: T; message?: string }
  | { ok: false; error: string; code: string; fieldErrors?: Record<string, string[]> };

/** Convert FormData into a plain object (repeated keys become arrays). */
export function formToObject(fd: FormData): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of fd.entries()) {
    if (k.startsWith("$ACTION")) continue;
    if (k in out) {
      const cur = out[k];
      out[k] = Array.isArray(cur) ? [...cur, v] : [cur, v];
    } else out[k] = v;
  }
  return out;
}

export function parseInput<S extends z.ZodType>(schema: S, input: unknown): z.infer<S> {
  const parsed = schema.safeParse(input);
  if (!parsed.success) {
    const fieldErrors: Record<string, string[]> = {};
    for (const issue of parsed.error.issues) {
      const key = issue.path.join(".") || "_";
      (fieldErrors[key] ??= []).push(issue.message);
    }
    throw new ValidationError("Please correct the highlighted fields", fieldErrors);
  }
  return parsed.data;
}

/**
 * Wrap a server action: resolves the authenticated org context, validates input with Zod,
 * runs the handler and converts errors into safe, serializable results.
 */
export async function runAction<S extends z.ZodType, T>(
  schema: S,
  input: unknown,
  handler: (ctx: Ctx, data: z.infer<S>) => Promise<T>,
): Promise<ActionResult<T>> {
  try {
    const ctx = await requireCtx();
    const data = parseInput(schema, input instanceof FormData ? formToObject(input) : input);
    const result = await handler(ctx, data);
    return { ok: true, data: result };
  } catch (err) {
    // Next.js redirect()/notFound() use thrown errors; let them propagate.
    if (
      err &&
      typeof err === "object" &&
      "digest" in err &&
      String((err as { digest: unknown }).digest).startsWith("NEXT_")
    )
      throw err;
    const safe = toSafeError(err);
    if (safe.status >= 500) logger.error({ err }, "server action failed");
    return { ok: false, error: safe.message, code: safe.code, fieldErrors: safe.fieldErrors };
  }
}
