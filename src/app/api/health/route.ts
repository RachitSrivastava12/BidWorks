import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { storageHealthy } from "@/server/storage/s3";

export const dynamic = "force-dynamic";

/** Liveness + dependency health. Returns 503 if the database is unreachable. */
export async function GET() {
  const started = Date.now();
  let database = false;
  try {
    await db.$queryRaw`SELECT 1`;
    database = true;
  } catch {
    database = false;
  }
  const storage = await Promise.race([
    storageHealthy(),
    new Promise<boolean>((r) => setTimeout(() => r(false), 2000)),
  ]);
  const body = {
    status: database ? "ok" : "degraded",
    checks: { database, storage },
    version: process.env.npm_package_version ?? "1.0.0",
    latencyMs: Date.now() - started,
  };
  return NextResponse.json(body, { status: database ? 200 : 503, headers: { "Cache-Control": "no-store" } });
}
