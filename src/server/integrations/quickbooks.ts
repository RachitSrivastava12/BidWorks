import type { IntegrationMode } from "@prisma/client";
import { db } from "@/lib/db";
import { env } from "@/lib/env";
import { AppError, ConflictError, NotFoundError } from "@/lib/errors";
import { dec, money } from "@/lib/money";
import { sha256 } from "@/lib/crypto";
import { assertCan, actorId, type Ctx } from "../context";
import { audit } from "../audit";
import { integrationFetch, jsonOrThrow } from "./http";
import {
  getConnection,
  logIntegration,
  readTokens,
  recordIntegrationError,
  updateTokens,
  type StoredTokens,
} from "./connections";

/**
 * QuickBooks Online (Intuit Accounting API v3).
 * Docs: https://developer.intuit.com/app/developer/qbo/docs/develop
 *  - OAuth 2.0 authorization code flow, scope com.intuit.quickbooks.accounting
 *  - Sandbox base https://sandbox-quickbooks.api.intuit.com, production https://quickbooks.api.intuit.com
 *  - `requestid` query parameter makes create requests idempotent
 *
 * BidWorks NEVER writes to QuickBooks without an explicit, recorded approval
 * (AccountingSyncRequest PENDING_APPROVAL → APPROVED by a finance/admin user).
 */
export const QBO_SCOPE = "com.intuit.quickbooks.accounting";
const AUTH_URL = "https://appcenter.intuit.com/connect/oauth2";
const TOKEN_URL = "https://oauth.platform.intuit.com/oauth2/v1/tokens/bearer";
const REVOKE_URL = "https://developer.api.intuit.com/v2/oauth2/tokens/revoke";
const MINOR_VERSION = "75";

export function qboConfigured() {
  const e = env();
  return Boolean(e.QBO_CLIENT_ID && e.QBO_CLIENT_SECRET);
}
export const qboRedirectUri = () => `${env().APP_URL}/api/integrations/quickbooks/callback`;
const basic = () => Buffer.from(`${env().QBO_CLIENT_ID}:${env().QBO_CLIENT_SECRET}`).toString("base64");
export const qboApiBase = (mode: IntegrationMode) =>
  mode === "LIVE" ? "https://quickbooks.api.intuit.com" : "https://sandbox-quickbooks.api.intuit.com";

export function qboAuthUrl(state: string) {
  const u = new URL(AUTH_URL);
  u.searchParams.set("client_id", env().QBO_CLIENT_ID!);
  u.searchParams.set("response_type", "code");
  u.searchParams.set("scope", QBO_SCOPE);
  u.searchParams.set("redirect_uri", qboRedirectUri());
  u.searchParams.set("state", state);
  return u.toString();
}

interface QboTokenResponse {
  access_token: string;
  refresh_token: string;
  expires_in: number;
  x_refresh_token_expires_in?: number;
  token_type?: string;
}

export async function exchangeQboCode(code: string): Promise<StoredTokens> {
  const res = await integrationFetch(TOKEN_URL, {
    method: "POST",
    headers: {
      Authorization: `Basic ${basic()}`,
      Accept: "application/json",
      "Content-Type": "application/x-www-form-urlencoded",
    },
    body: new URLSearchParams({ grant_type: "authorization_code", code, redirect_uri: qboRedirectUri() }),
  });
  const t = await jsonOrThrow<QboTokenResponse>(res, "QuickBooks token exchange");
  return {
    accessToken: t.access_token,
    refreshToken: t.refresh_token,
    expiresAt: Date.now() + (t.expires_in - 60) * 1000,
    tokenType: t.token_type,
  };
}

export async function revokeQbo(orgId: string) {
  const conn = await getConnection(orgId, "QUICKBOOKS");
  const tokens = conn ? readTokens(conn.encryptedCredentials) : null;
  if (conn && conn.mode !== "DEMO" && tokens?.refreshToken) {
    await integrationFetch(REVOKE_URL, {
      method: "POST",
      headers: {
        Authorization: `Basic ${basic()}`,
        Accept: "application/json",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ token: tokens.refreshToken }),
    }).catch(() => undefined);
  }
}

// ── Adapter interface ────────────────────────────────────────────────────────
export interface QboPurchaseLine {
  externalId: string;
  txnDate: string;
  vendor: string | null;
  description: string;
  amount: string;
}

export interface AccountingAdapter {
  readonly label: string;
  findOrCreateCustomer(displayName: string): Promise<{ id: string; name: string }>;
  createInvoice(input: {
    customerId: string;
    amount: string;
    description: string;
    itemId: string;
    requestId: string;
  }): Promise<{ id: string; docNumber?: string }>;
  listCustomerPurchases(customerId: string, since: string): Promise<QboPurchaseLine[]>;
}

/** Live/sandbox adapter calling the real Intuit API. */
export class QboApiAdapter implements AccountingAdapter {
  readonly label: string;
  constructor(
    private readonly orgId: string,
    private readonly connectionId: string,
    private readonly realmId: string,
    private readonly mode: IntegrationMode,
    private tokens: StoredTokens,
  ) {
    this.label = mode === "LIVE" ? "QuickBooks Online (production)" : "QuickBooks Online (sandbox)";
  }

  private async token() {
    if (this.tokens.expiresAt > Date.now()) return this.tokens.accessToken;
    const res = await integrationFetch(TOKEN_URL, {
      method: "POST",
      headers: {
        Authorization: `Basic ${basic()}`,
        Accept: "application/json",
        "Content-Type": "application/x-www-form-urlencoded",
      },
      body: new URLSearchParams({
        grant_type: "refresh_token",
        refresh_token: this.tokens.refreshToken ?? "",
      }),
    });
    const t = await jsonOrThrow<QboTokenResponse>(res, "QuickBooks token refresh");
    this.tokens = {
      accessToken: t.access_token,
      refreshToken: t.refresh_token,
      expiresAt: Date.now() + (t.expires_in - 60) * 1000,
    };
    await updateTokens(this.connectionId, this.tokens);
    return this.tokens.accessToken;
  }

  private async call<T>(
    method: "GET" | "POST",
    path: string,
    body?: unknown,
    query: Record<string, string> = {},
  ): Promise<T> {
    const u = new URL(`${qboApiBase(this.mode)}/v3/company/${encodeURIComponent(this.realmId)}${path}`);
    u.searchParams.set("minorversion", MINOR_VERSION);
    for (const [k, v] of Object.entries(query)) u.searchParams.set(k, v);
    const res = await integrationFetch(u.toString(), {
      method,
      headers: {
        Authorization: `Bearer ${await this.token()}`,
        Accept: "application/json",
        ...(body ? { "Content-Type": "application/json" } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
    });
    return jsonOrThrow<T>(res, `QuickBooks ${method} ${path}`);
  }

  private query<T>(q: string) {
    return this.call<{ QueryResponse: T }>("GET", "/query", undefined, { query: q });
  }

  async findOrCreateCustomer(displayName: string) {
    const escaped = displayName.replace(/\\/g, "\\\\").replace(/'/g, "\\'");
    const found = await this.query<{ Customer?: { Id: string; DisplayName: string }[] }>(
      `select Id, DisplayName from Customer where DisplayName = '${escaped}'`,
    );
    const c = found.QueryResponse.Customer?.[0];
    if (c) return { id: c.Id, name: c.DisplayName };
    const created = await this.call<{ Customer: { Id: string; DisplayName: string } }>("POST", "/customer", {
      DisplayName: displayName.slice(0, 100),
    });
    return { id: created.Customer.Id, name: created.Customer.DisplayName };
  }

  async createInvoice(input: {
    customerId: string;
    amount: string;
    description: string;
    itemId: string;
    requestId: string;
  }) {
    const r = await this.call<{ Invoice: { Id: string; DocNumber?: string } }>(
      "POST",
      "/invoice",
      {
        CustomerRef: { value: input.customerId },
        Line: [
          {
            Amount: Number(input.amount),
            DetailType: "SalesItemLineDetail",
            Description: input.description.slice(0, 4000),
            SalesItemLineDetail: { ItemRef: { value: input.itemId } },
          },
        ],
      },
      { requestid: input.requestId },
    );
    return { id: r.Invoice.Id, docNumber: r.Invoice.DocNumber };
  }

  async listCustomerPurchases(customerId: string, since: string) {
    type Line = {
      Id?: string;
      Amount?: number;
      Description?: string;
      AccountBasedExpenseLineDetail?: { CustomerRef?: { value: string } };
    };
    const r = await this.query<{
      Purchase?: { Id: string; TxnDate: string; EntityRef?: { name?: string }; Line?: Line[] }[];
    }>(`select * from Purchase where TxnDate >= '${since.replace(/[^0-9-]/g, "")}' maxresults 500`);
    const out: QboPurchaseLine[] = [];
    for (const p of r.QueryResponse.Purchase ?? []) {
      for (const l of p.Line ?? []) {
        if (l.AccountBasedExpenseLineDetail?.CustomerRef?.value !== customerId || l.Amount === undefined)
          continue;
        out.push({
          externalId: `${p.Id}:${l.Id ?? "0"}`,
          txnDate: p.TxnDate,
          vendor: p.EntityRef?.name ?? null,
          description: l.Description ?? `QuickBooks purchase ${p.Id}`,
          amount: money(l.Amount).toFixed(2),
        });
      }
    }
    return out;
  }
}

/**
 * DEMO adapter: runs entirely inside BidWorks and never contacts Intuit. All identifiers it
 * returns are prefixed "DEMO-" and the UI labels the connection "Demo adapter — not QuickBooks".
 */
export class DemoAccountingAdapter implements AccountingAdapter {
  readonly label = "Demo adapter (no QuickBooks connection)";
  async findOrCreateCustomer(displayName: string) {
    return { id: `DEMO-CUST-${sha256(displayName).slice(0, 8)}`, name: displayName };
  }
  async createInvoice(input: { requestId: string }) {
    return { id: `DEMO-INV-${sha256(input.requestId).slice(0, 10)}` };
  }
  async listCustomerPurchases() {
    return [];
  }
}

export async function getAccountingAdapter(
  orgId: string,
): Promise<{ adapter: AccountingAdapter; mode: IntegrationMode; settings: Record<string, unknown> }> {
  const conn = await getConnection(orgId, "QUICKBOOKS");
  if (!conn || conn.status !== "CONNECTED")
    throw new AppError("QuickBooks is not connected", "NOT_CONNECTED", 400);
  const settings = (conn.settings ?? {}) as Record<string, unknown>;
  if (conn.mode === "DEMO") return { adapter: new DemoAccountingAdapter(), mode: "DEMO", settings };
  const tokens = readTokens(conn.encryptedCredentials);
  if (!tokens || !conn.externalAccountId)
    throw new AppError("QuickBooks credentials missing; reconnect", "NOT_CONNECTED", 400);
  return {
    adapter: new QboApiAdapter(orgId, conn.id, conn.externalAccountId, conn.mode, tokens),
    mode: conn.mode,
    settings,
  };
}

// ── Services ─────────────────────────────────────────────────────────────────

/** Prepare (but do not send) an invoice draft. Requires a later explicit approval. */
export async function requestInvoiceDraft(
  ctx: Ctx,
  input: { projectId: string; amount: string; description: string },
) {
  assertCan(ctx, "accounting:request");
  const project = await db.project.findFirst({
    where: { id: input.projectId, orgId: ctx.orgId },
    include: { client: true },
  });
  if (!project) throw new NotFoundError("Project");
  if (!project.client) throw new AppError("Project has no client to invoice", "VALIDATION", 422);
  const amount = money(input.amount);
  if (amount.lessThanOrEqualTo(0)) throw new AppError("Invoice amount must be positive", "VALIDATION", 422);
  const idempotencyKey = `invoice:${project.id}:${amount.toFixed(2)}:${sha256(input.description).slice(0, 12)}`;
  const existing = await db.accountingSyncRequest.findUnique({
    where: { orgId_idempotencyKey: { orgId: ctx.orgId, idempotencyKey } },
  });
  if (existing) throw new ConflictError("An identical invoice draft already exists for this project");
  const req = await db.accountingSyncRequest.create({
    data: {
      orgId: ctx.orgId,
      kind: "INVOICE_DRAFT",
      projectId: project.id,
      summary: `Invoice ${project.client.name} — ${amount.toFixed(2)} (${project.number})`,
      payload: {
        amount: amount.toFixed(2),
        description: input.description,
        clientId: project.client.id,
        clientName: project.client.name,
        projectNumber: project.number,
      },
      idempotencyKey,
      requestedById: actorId(ctx),
    },
  });
  await audit(ctx, "accounting.invoice_draft.requested", "AccountingSyncRequest", req.id, {
    projectId: project.id,
    amount: amount.toFixed(2),
  });
  return req;
}

export async function rejectAccountingRequest(ctx: Ctx, id: string) {
  assertCan(ctx, "accounting:approve");
  const r = await db.accountingSyncRequest.updateMany({
    where: { id, orgId: ctx.orgId, status: "PENDING_APPROVAL" },
    data: { status: "REJECTED" },
  });
  if (!r.count) throw new ConflictError("Request is not awaiting approval");
  await audit(ctx, "accounting.request.rejected", "AccountingSyncRequest", id);
}

/** Explicit approval → create the invoice in QuickBooks (or the labeled demo adapter). */
export async function approveAndSyncAccountingRequest(ctx: Ctx, id: string, opts: { retry?: boolean } = {}) {
  assertCan(ctx, "accounting:approve");
  const from = opts.retry ? (["FAILED"] as const) : (["PENDING_APPROVAL"] as const);
  const claimed = await db.accountingSyncRequest.updateMany({
    where: { id, orgId: ctx.orgId, status: { in: [...from] } },
    data: {
      status: "APPROVED",
      approvedById: actorId(ctx),
      approvedAt: new Date(),
      attempts: { increment: 1 },
    },
  });
  if (!claimed.count)
    throw new ConflictError(
      opts.retry ? "Only failed requests can be retried" : "Request is not awaiting approval",
    );
  const req = await db.accountingSyncRequest.findUniqueOrThrow({ where: { id } });
  const payload = req.payload as {
    amount: string;
    description: string;
    clientId: string;
    clientName: string;
  };
  try {
    const { adapter, mode, settings } = await getAccountingAdapter(ctx.orgId);
    let mapping = await db.accountingMapping.findUnique({
      where: {
        orgId_entityType_localId: { orgId: ctx.orgId, entityType: "CUSTOMER", localId: payload.clientId },
      },
    });
    if (!mapping) {
      const c = await adapter.findOrCreateCustomer(payload.clientName);
      mapping = await db.accountingMapping.create({
        data: {
          orgId: ctx.orgId,
          entityType: "CUSTOMER",
          localId: payload.clientId,
          externalId: c.id,
          externalName: c.name,
        },
      });
    }
    const inv = await adapter.createInvoice({
      customerId: mapping.externalId,
      amount: payload.amount,
      description: payload.description,
      itemId: String(settings.defaultItemId ?? "1"),
      requestId: sha256(req.idempotencyKey).slice(0, 36),
    });
    await db.accountingSyncRequest.update({
      where: { id },
      data: { status: "SYNCED", externalId: inv.id, error: null },
    });
    await logIntegration(
      ctx.orgId,
      "QUICKBOOKS",
      "invoice.create",
      "SUCCESS",
      `${adapter.label}: invoice ${inv.id} created`,
      { mode, requestId: id },
    );
    await audit(ctx, "accounting.invoice.synced", "AccountingSyncRequest", id, { externalId: inv.id, mode });
    return { externalId: inv.id, mode };
  } catch (err) {
    const message = await recordIntegrationError(ctx.orgId, "QUICKBOOKS", "invoice.create", err);
    await db.accountingSyncRequest.update({ where: { id }, data: { status: "FAILED", error: message } });
    throw new AppError(`QuickBooks sync failed: ${message}`, "INTEGRATION_FAILED", 502);
  }
}

/** Pull expense lines tagged to the project's customer into project costs (read-only on QBO). */
export async function importQboExpenses(ctx: Ctx, projectId: string, since: string) {
  assertCan(ctx, "cost:write");
  const project = await db.project.findFirst({ where: { id: projectId, orgId: ctx.orgId } });
  if (!project?.clientId) throw new NotFoundError("Project with client");
  const mapping = await db.accountingMapping.findUnique({
    where: {
      orgId_entityType_localId: { orgId: ctx.orgId, entityType: "CUSTOMER", localId: project.clientId },
    },
  });
  if (!mapping) throw new AppError("Client is not mapped to a QuickBooks customer yet", "VALIDATION", 422);
  const { adapter } = await getAccountingAdapter(ctx.orgId);
  try {
    const lines = await adapter.listCustomerPurchases(mapping.externalId, since);
    const res = await db.projectCost.createMany({
      data: lines.map((l) => ({
        projectId,
        category: "MATERIALS" as const,
        description: l.description.slice(0, 500),
        vendor: l.vendor,
        amount: dec(l.amount).toFixed(2),
        incurredAt: new Date(`${l.txnDate}T12:00:00Z`),
        reference: `QBO ${l.externalId}`,
        source: "QUICKBOOKS",
        dedupeKey: `qbo:purchase:${l.externalId}`,
        createdById: actorId(ctx),
      })),
      skipDuplicates: true,
    });
    await logIntegration(
      ctx.orgId,
      "QUICKBOOKS",
      "purchase.import",
      "SUCCESS",
      `Imported ${res.count} of ${lines.length} expense lines`,
      { projectId },
    );
    return { fetched: lines.length, imported: res.count };
  } catch (err) {
    const message = await recordIntegrationError(ctx.orgId, "QUICKBOOKS", "purchase.import", err);
    throw new AppError(`QuickBooks import failed: ${message}`, "INTEGRATION_FAILED", 502);
  }
}
