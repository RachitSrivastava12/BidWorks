import type { IntegrationMode, IntegrationProvider, Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { decryptJson, encryptJson } from "@/lib/crypto";

export interface StoredTokens {
  accessToken: string;
  refreshToken?: string;
  expiresAt: number; // epoch ms
  tokenType?: string;
}

export async function getConnection(orgId: string, provider: IntegrationProvider) {
  return db.integrationConnection.findUnique({ where: { orgId_provider: { orgId, provider } } });
}

export async function saveConnection(
  orgId: string,
  provider: IntegrationProvider,
  data: {
    mode: IntegrationMode;
    tokens?: StoredTokens | null;
    scopes?: string[];
    externalAccountId?: string | null;
    externalAccountLabel?: string | null;
    connectedById?: string | null;
    settings?: Prisma.InputJsonValue;
  },
) {
  const payload = {
    mode: data.mode,
    status: "CONNECTED" as const,
    encryptedCredentials: data.tokens ? encryptJson(data.tokens) : null,
    scopes: data.scopes ?? [],
    externalAccountId: data.externalAccountId ?? null,
    externalAccountLabel: data.externalAccountLabel ?? null,
    connectedById: data.connectedById ?? null,
    connectedAt: new Date(),
    lastError: null,
    lastErrorAt: null,
    ...(data.settings !== undefined ? { settings: data.settings } : {}),
  };
  return db.integrationConnection.upsert({
    where: { orgId_provider: { orgId, provider } },
    create: { orgId, provider, ...payload },
    update: payload,
  });
}

export function readTokens(encrypted: string | null): StoredTokens | null {
  return encrypted ? decryptJson<StoredTokens>(encrypted) : null;
}

export async function updateTokens(connectionId: string, tokens: StoredTokens) {
  await db.integrationConnection.update({
    where: { id: connectionId },
    data: { encryptedCredentials: encryptJson(tokens) },
  });
}

export async function recordIntegrationError(
  orgId: string,
  provider: IntegrationProvider,
  operation: string,
  err: unknown,
) {
  const message = (err instanceof Error ? err.message : String(err)).slice(0, 1000);
  await db.$transaction([
    db.integrationConnection.updateMany({
      where: { orgId, provider },
      data: {
        lastError: message,
        lastErrorAt: new Date(),
        ...(/invalid_grant|401|revoked/i.test(message) ? { status: "ERROR" as const } : {}),
      },
    }),
    db.integrationSyncLog.create({ data: { orgId, provider, operation, status: "FAILURE", message } }),
  ]);
  return message;
}

export async function logIntegration(
  orgId: string,
  provider: string,
  operation: string,
  status: "SUCCESS" | "INFO" | "FAILURE",
  message: string,
  details?: Prisma.InputJsonValue,
) {
  await db.integrationSyncLog.create({ data: { orgId, provider, operation, status, message, details } });
}

export async function disconnect(orgId: string, provider: IntegrationProvider) {
  await db.integrationConnection.updateMany({
    where: { orgId, provider },
    data: {
      status: "DISCONNECTED",
      encryptedCredentials: null,
      externalAccountId: null,
      externalAccountLabel: null,
      scopes: [],
    },
  });
}
