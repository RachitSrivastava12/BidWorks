import { env } from "@/lib/env";
import { db } from "@/lib/db";
import { AppError } from "@/lib/errors";
import { integrationFetch, jsonOrThrow } from "./http";
import {
  getConnection,
  readTokens,
  recordIntegrationError,
  updateTokens,
  type StoredTokens,
} from "./connections";

/**
 * Google Workspace integration (least privilege):
 *  - gmail.send  → send notification emails only; BidWorks cannot read any mailbox content
 *  - drive.file  → access only files BidWorks itself creates in the user's Drive
 */
export const GOOGLE_SCOPES = [
  "openid",
  "email",
  "https://www.googleapis.com/auth/gmail.send",
  "https://www.googleapis.com/auth/drive.file",
];
const AUTH_URL = "https://accounts.google.com/o/oauth2/v2/auth";
const TOKEN_URL = "https://oauth2.googleapis.com/token";
const REVOKE_URL = "https://oauth2.googleapis.com/revoke";
const USERINFO_URL = "https://openidconnect.googleapis.com/v1/userinfo";

export function googleConfigured() {
  const e = env();
  return Boolean(e.GOOGLE_CLIENT_ID && e.GOOGLE_CLIENT_SECRET);
}

export function googleRedirectUri() {
  return `${env().APP_URL}/api/integrations/google/callback`;
}

export function googleAuthUrl(state: string, codeChallenge: string) {
  const u = new URL(AUTH_URL);
  u.searchParams.set("client_id", env().GOOGLE_CLIENT_ID!);
  u.searchParams.set("redirect_uri", googleRedirectUri());
  u.searchParams.set("response_type", "code");
  u.searchParams.set("scope", GOOGLE_SCOPES.join(" "));
  u.searchParams.set("access_type", "offline");
  u.searchParams.set("prompt", "consent");
  u.searchParams.set("state", state);
  u.searchParams.set("code_challenge", codeChallenge);
  u.searchParams.set("code_challenge_method", "S256");
  return u.toString();
}

interface TokenResponse {
  access_token: string;
  refresh_token?: string;
  expires_in: number;
  scope?: string;
  token_type?: string;
}

export async function exchangeGoogleCode(code: string, verifier: string) {
  const e = env();
  const res = await integrationFetch(TOKEN_URL, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      code,
      client_id: e.GOOGLE_CLIENT_ID!,
      client_secret: e.GOOGLE_CLIENT_SECRET!,
      redirect_uri: googleRedirectUri(),
      grant_type: "authorization_code",
      code_verifier: verifier,
    }),
  });
  const t = await jsonOrThrow<TokenResponse>(res, "Google token exchange");
  const info = await jsonOrThrow<{ email?: string; sub?: string }>(
    await integrationFetch(USERINFO_URL, { headers: { Authorization: `Bearer ${t.access_token}` } }),
    "Google userinfo",
  );
  const tokens: StoredTokens = {
    accessToken: t.access_token,
    refreshToken: t.refresh_token,
    expiresAt: Date.now() + (t.expires_in - 60) * 1000,
    tokenType: t.token_type,
  };
  return {
    tokens,
    scopes: (t.scope ?? GOOGLE_SCOPES.join(" ")).split(" "),
    email: info.email ?? null,
    sub: info.sub ?? null,
  };
}

async function accessToken(orgId: string): Promise<{ token: string; mode: "LIVE" | "SANDBOX" | "DEMO" }> {
  const conn = await getConnection(orgId, "GOOGLE");
  if (!conn || conn.status !== "CONNECTED")
    throw new AppError("Google Workspace is not connected", "NOT_CONNECTED", 400);
  if (conn.mode === "DEMO") return { token: "", mode: "DEMO" };
  const tokens = readTokens(conn.encryptedCredentials);
  if (!tokens) throw new AppError("Google credentials missing; reconnect", "NOT_CONNECTED", 400);
  if (tokens.expiresAt > Date.now()) return { token: tokens.accessToken, mode: conn.mode };
  if (!tokens.refreshToken) throw new AppError("Google access expired; reconnect", "NOT_CONNECTED", 400);
  const e = env();
  const res = await integrationFetch(TOKEN_URL, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: e.GOOGLE_CLIENT_ID!,
      client_secret: e.GOOGLE_CLIENT_SECRET!,
      refresh_token: tokens.refreshToken,
      grant_type: "refresh_token",
    }),
  });
  const t = await jsonOrThrow<TokenResponse>(res, "Google token refresh");
  const next: StoredTokens = {
    ...tokens,
    accessToken: t.access_token,
    expiresAt: Date.now() + (t.expires_in - 60) * 1000,
  };
  await updateTokens(conn.id, next);
  return { token: next.accessToken, mode: conn.mode };
}

function encodeHeader(v: string) {
  // RFC 2047 for non-ASCII subjects; strip CR/LF to prevent header injection
  const s = v.replace(/[\r\n]+/g, " ");
  return /^[\x20-\x7e]*$/.test(s) ? s : `=?UTF-8?B?${Buffer.from(s).toString("base64")}?=`;
}

export function buildRfc822(to: string, subject: string, text: string, from?: string) {
  if (/[\r\n,;]/.test(to)) throw new AppError("Invalid recipient", "VALIDATION", 422);
  const lines = [
    ...(from ? [`From: ${encodeHeader(from)}`] : []),
    `To: ${to}`,
    `Subject: ${encodeHeader(subject)}`,
    "MIME-Version: 1.0",
    'Content-Type: text/plain; charset="UTF-8"',
    "Content-Transfer-Encoding: base64",
    "",
    Buffer.from(text).toString("base64"),
  ];
  return Buffer.from(lines.join("\r\n")).toString("base64url");
}

/** Send a message via Gmail API users.messages.send (gmail.send scope). */
export async function sendViaGmail(orgId: string, msg: { to: string; subject: string; text: string }) {
  const { token, mode } = await accessToken(orgId);
  if (mode === "DEMO")
    throw new AppError(
      "Gmail demo adapter cannot send real email; use the local email sink",
      "DEMO_MODE",
      400,
    );
  try {
    const res = await integrationFetch("https://gmail.googleapis.com/gmail/v1/users/me/messages/send", {
      method: "POST",
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      body: JSON.stringify({ raw: buildRfc822(msg.to, msg.subject, msg.text) }),
    });
    return await jsonOrThrow<{ id: string }>(res, "Gmail send");
  } catch (err) {
    await recordIntegrationError(orgId, "GOOGLE", "gmail.send", err);
    throw err;
  }
}

/** Upload a file to the connected user's Drive (drive.file scope). Returns id + webViewLink. */
export async function uploadToDrive(
  orgId: string,
  file: { name: string; contentType: string; body: Buffer; folderId?: string },
) {
  const { token, mode } = await accessToken(orgId);
  if (mode === "DEMO")
    throw new AppError(
      "Google Drive is in demo mode; connect a real Google account to upload",
      "DEMO_MODE",
      400,
    );
  const boundary = `bidworks-${Date.now().toString(36)}`;
  const meta = JSON.stringify({ name: file.name, ...(file.folderId ? { parents: [file.folderId] } : {}) });
  const body = Buffer.concat([
    Buffer.from(
      `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${meta}\r\n--${boundary}\r\nContent-Type: ${file.contentType}\r\n\r\n`,
    ),
    file.body,
    Buffer.from(`\r\n--${boundary}--`),
  ]);
  try {
    const res = await integrationFetch(
      "https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,name,webViewLink",
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": `multipart/related; boundary=${boundary}`,
        },
        body,
      },
    );
    return await jsonOrThrow<{ id: string; name: string; webViewLink?: string }>(res, "Drive upload");
  } catch (err) {
    await recordIntegrationError(orgId, "GOOGLE", "drive.upload", err);
    throw err;
  }
}

export async function revokeGoogle(orgId: string) {
  const conn = await getConnection(orgId, "GOOGLE");
  const tokens = conn ? readTokens(conn.encryptedCredentials) : null;
  if (conn?.mode !== "DEMO" && tokens) {
    await integrationFetch(
      `${REVOKE_URL}?token=${encodeURIComponent(tokens.refreshToken ?? tokens.accessToken)}`,
      { method: "POST" },
    ).catch(() => undefined);
  }
}

export async function googleStatus(orgId: string) {
  const conn = await db.integrationConnection.findUnique({
    where: { orgId_provider: { orgId, provider: "GOOGLE" } },
  });
  return conn;
}
