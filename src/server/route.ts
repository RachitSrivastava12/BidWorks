import "server-only";
import { NextResponse } from "next/server";
import { logger } from "@/lib/logger";
import { toSafeError } from "@/lib/errors";
import { getSession } from "./session";
import type { Ctx } from "./context";

/** Wrap a route handler with authentication and safe error responses. */
export async function withCtx(fn: (ctx: Ctx) => Promise<Response>): Promise<Response> {
  const s = await getSession();
  if (!s) return NextResponse.json({ error: "Authentication required" }, { status: 401 });
  try {
    return await fn(s.ctx);
  } catch (err) {
    const safe = toSafeError(err);
    if (safe.status >= 500) logger.error({ err }, "route failed");
    return NextResponse.json({ error: safe.message, code: safe.code }, { status: safe.status });
  }
}

export function csvResponse(csv: string, name: string) {
  return new NextResponse(`﻿${csv}`, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${name.replace(/[^\w.-]/g, "_")}"`,
      "Cache-Control": "no-store",
    },
  });
}
