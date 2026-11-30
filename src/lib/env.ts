import { z } from "zod";

const boolish = z
  .string()
  .optional()
  .transform((v) => v === "true" || v === "1");

const schema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  DATABASE_URL: z.string().min(1),
  APP_URL: z.string().url().default("http://localhost:3000"),
  AUTH_SECRET: z.string().min(16).optional(),
  ENCRYPTION_KEY: z.string().min(1).optional(),
  LOG_LEVEL: z.string().default("info"),
  PUBLIC_ORG_SLUG: z.string().default("summit-ridge"),
  S3_ENDPOINT: z.string().optional(),
  S3_PUBLIC_ENDPOINT: z.string().optional(),
  S3_REGION: z.string().default("us-east-1"),
  S3_BUCKET: z.string().default("bidworks"),
  S3_ACCESS_KEY_ID: z.string().optional(),
  S3_SECRET_ACCESS_KEY: z.string().optional(),
  S3_FORCE_PATH_STYLE: boolish,
  MAX_UPLOAD_MB: z.coerce.number().int().positive().default(25),
  EMAIL_SINK_SMTP_URL: z.string().optional(),
  EMAIL_FROM: z.string().default("BidWorks <no-reply@bidworks.local>"),
  SMTP_URL: z.string().optional(),
  SAM_API_KEY: z.string().optional(),
  SAM_API_BASE_URL: z.string().url().default("https://api.sam.gov/opportunities/v2/search"),
  GOOGLE_CLIENT_ID: z.string().optional(),
  GOOGLE_CLIENT_SECRET: z.string().optional(),
  QBO_CLIENT_ID: z.string().optional(),
  QBO_CLIENT_SECRET: z.string().optional(),
  QBO_ENVIRONMENT: z.enum(["sandbox", "production"]).default("sandbox"),
  SYNC_CRON: z.string().default("0 */6 * * *"),
  WEBHOOK_ALLOW_PRIVATE: boolish,
});

export type Env = z.infer<typeof schema>;

/** Placeholder secrets committed in .env.example / .env.docker. They are public and must never protect real data. */
export const PUBLIC_PLACEHOLDER_SECRETS = new Set([
  "change-me-dev-only-auth-secret-0123456789",
  "docker-demo-only-auth-secret-change-me-0123456789",
  "ZGV2LW9ubHktZW5jcnlwdGlvbi1rZXktMzJieXRlcyE=",
]);

function isLocalUrl(u: string) {
  const host = new URL(u).hostname;
  return host === "localhost" || host === "127.0.0.1" || host === "[::1]" || host.endsWith(".localhost");
}

/**
 * In production on a non-local APP_URL, refuse the placeholder secrets from the repository
 * (local `docker compose` runs NODE_ENV=production on localhost and may keep them).
 */
export function assertProductionSecrets(e: Env): void {
  if (e.NODE_ENV !== "production" || isLocalUrl(e.APP_URL)) return;
  const bad = (["AUTH_SECRET", "ENCRYPTION_KEY"] as const).filter((k) => {
    const v = e[k];
    return !v || PUBLIC_PLACEHOLDER_SECRETS.has(v);
  });
  if (bad.length)
    throw new Error(
      `Invalid environment configuration: ${bad.join(", ")} must be set to private random values in production (openssl rand -base64 32)`,
    );
}

let cached: Env | undefined;

/** Parsed, validated environment. Empty strings are treated as unset. */
export function env(): Env {
  if (cached) return cached;
  const raw = Object.fromEntries(Object.entries(process.env).filter(([, v]) => v !== undefined && v !== ""));
  const parsed = schema.safeParse(raw);
  if (!parsed.success) {
    const keys = parsed.error.issues.map((i) => i.path.join(".")).join(", ");
    throw new Error(`Invalid environment configuration: ${keys}`);
  }
  assertProductionSecrets(parsed.data);
  cached = parsed.data;
  return cached;
}

/** Test helper: forget cached env after mutating process.env. */
export function resetEnvCache() {
  cached = undefined;
}
