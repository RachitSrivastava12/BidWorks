import { createHash } from "node:crypto";
import type { IntegrationMode, IntegrationProvider } from "@prisma/client";
import { db } from "@/lib/db";
import { decrypt, encrypt, randomToken, sha256 } from "@/lib/crypto";
import { AppError } from "@/lib/errors";

export function pkcePair() {
  const verifier = randomToken(48);
  const challenge = createHash("sha256").update(verifier).digest("base64url");
  return { verifier, challenge };
}

/** Create a single-use, expiring OAuth state bound to org + user + provider. */
export async function createOAuthState(
  orgId: string,
  userId: string,
  provider: IntegrationProvider,
  mode: IntegrationMode,
  verifier?: string,
) {
  const state = randomToken(32);
  await db.oAuthState.create({
    data: {
      orgId,
      userId,
      provider,
      mode,
      stateHash: sha256(state),
      codeVerifier: verifier ? encrypt(verifier) : null,
      expiresAt: new Date(Date.now() + 10 * 60_000),
    },
  });
  return state;
}

/** Validate and consume an OAuth state. Throws on unknown, expired, reused, or mismatched state. */
export async function consumeOAuthState(
  state: string | null,
  expected: { orgId: string; userId: string; provider: IntegrationProvider },
) {
  if (!state || state.length < 20 || state.length > 200)
    throw new AppError("Invalid OAuth state", "OAUTH_STATE", 400);
  const row = await db.oAuthState.findUnique({ where: { stateHash: sha256(state) } });
  if (!row) throw new AppError("Unknown OAuth state", "OAUTH_STATE", 400);
  if (row.provider !== expected.provider || row.orgId !== expected.orgId || row.userId !== expected.userId)
    throw new AppError("OAuth state does not match this session", "OAUTH_STATE", 400);
  if (row.expiresAt < new Date())
    throw new AppError("OAuth state expired; please try connecting again", "OAUTH_STATE", 400);
  const consumed = await db.oAuthState.updateMany({
    where: { id: row.id, usedAt: null },
    data: { usedAt: new Date() },
  });
  if (consumed.count !== 1) throw new AppError("OAuth state already used", "OAUTH_STATE", 400);
  return { mode: row.mode, verifier: row.codeVerifier ? decrypt(row.codeVerifier) : undefined };
}
