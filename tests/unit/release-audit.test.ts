import { describe, expect, it } from "vitest";
import { assertProductionSecrets, PUBLIC_PLACEHOLDER_SECRETS, type Env } from "@/lib/env";
import { clientIpFromHeaders } from "@/lib/client-ip";
import { pgBossConnectionString } from "@/server/jobs/queue";
import { compareVersions } from "@/server/estimating/engine";

// Regression tests for defects found in the pre-release audit (2026-11-30).

const DEV_KEY = "ZGV2LW9ubHktZW5jcnlwdGlvbi1rZXktMzJieXRlcyE=";
const base = (over: Partial<Env>): Env =>
  ({
    NODE_ENV: "production",
    APP_URL: "https://bidworks.example.com",
    AUTH_SECRET: "a-private-random-secret-value-xyz",
    ENCRYPTION_KEY: "q8e4y1sZ2m6yQm0l3H2a8l9f1c0b7d6e5a4b3c2d1e0=",
    ...over,
  }) as Env;

describe("production secrets", () => {
  it("refuses the placeholder secrets committed in .env.example / .env.docker", () => {
    expect(PUBLIC_PLACEHOLDER_SECRETS.has(DEV_KEY)).toBe(true);
    expect(() => assertProductionSecrets(base({ ENCRYPTION_KEY: DEV_KEY }))).toThrow(/ENCRYPTION_KEY/);
    expect(() =>
      assertProductionSecrets(base({ AUTH_SECRET: "docker-demo-only-auth-secret-change-me-0123456789" })),
    ).toThrow(/AUTH_SECRET/);
    expect(() => assertProductionSecrets(base({ AUTH_SECRET: undefined }))).toThrow(/AUTH_SECRET/);
  });
  it("accepts private values, and placeholders for local production builds and development", () => {
    expect(() => assertProductionSecrets(base({}))).not.toThrow();
    expect(() =>
      assertProductionSecrets(base({ APP_URL: "http://localhost:3000", ENCRYPTION_KEY: DEV_KEY })),
    ).not.toThrow();
    expect(() =>
      assertProductionSecrets(base({ NODE_ENV: "development", ENCRYPTION_KEY: DEV_KEY })),
    ).not.toThrow();
  });
});

describe("client IP for rate limiting", () => {
  const h = (v: Record<string, string>) => new Headers(v);
  it("uses the proxy-appended (right-most) X-Forwarded-For entry, not the client-supplied one", () => {
    expect(clientIpFromHeaders(h({ "x-forwarded-for": "1.2.3.4, 203.0.113.9" }))).toBe("203.0.113.9");
    expect(clientIpFromHeaders(h({ "x-forwarded-for": "198.51.100.7" }))).toBe("198.51.100.7");
  });
  it("falls back to X-Real-IP, then null", () => {
    expect(clientIpFromHeaders(h({ "x-real-ip": "198.51.100.8" }))).toBe("198.51.100.8");
    expect(clientIpFromHeaders(h({}))).toBeNull();
  });
});

describe("pg-boss connection string", () => {
  it("removes only Prisma's schema parameter and keeps the others", () => {
    expect(pgBossConnectionString("postgresql://u:p@db:5432/app?schema=public&sslmode=require")).toBe(
      "postgresql://u:p@db:5432/app?sslmode=require",
    );
    expect(pgBossConnectionString("postgresql://u:p@db:5432/app?sslmode=require&schema=public")).toBe(
      "postgresql://u:p@db:5432/app?sslmode=require",
    );
    expect(pgBossConnectionString("postgresql://u:p@db:5432/app?schema=public")).toBe(
      "postgresql://u:p@db:5432/app",
    );
  });
});

describe("estimate version comparison", () => {
  const line = (description: string, extendedCost: string) => ({
    description,
    category: "EQUIPMENT" as const,
    costCodeId: null,
    quantity: "1",
    unitCost: extendedCost,
    extendedCost,
  });
  const v = (n: number, lines: ReturnType<typeof line>[]) => ({
    versionNumber: n,
    totalPrice: "0",
    totalCost: "0",
    directCost: "0",
    grossMarginPct: "0",
    lineItems: lines,
  });
  it("does not lose duplicate lines that share category, cost code and description", () => {
    const a = v(1, [line("Paver", "100.00"), line("Paver", "200.00")]);
    const b = v(2, [line("Paver", "100.00")]);
    const diff = compareVersions(a, b);
    expect(diff.lines).toHaveLength(1);
    expect(diff.lines[0]).toMatchObject({ kind: "changed" });
    const changed = diff.lines[0] as {
      from: { toFixed(n: number): string };
      delta: { toFixed(n: number): string };
    };
    expect(changed.from.toFixed(2)).toBe("300.00");
    expect(changed.delta.toFixed(2)).toBe("-200.00");
  });
});
