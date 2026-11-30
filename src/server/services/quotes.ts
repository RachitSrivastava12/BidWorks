import { z } from "zod";
import type { QuoteStatus } from "@prisma/client";
import { db } from "@/lib/db";
import { randomToken, sha256 } from "@/lib/crypto";
import { env } from "@/lib/env";
import { AppError, ConflictError, NotFoundError } from "@/lib/errors";
import { money } from "@/lib/money";
import { slugify } from "@/lib/utils";
import { actorId, assertCan, systemCtx, type Ctx } from "../context";
import { audit, recordActivity } from "../audit";
import { compareQuotes } from "../estimating/engine";
import { notify } from "../notifications/service";
import { storeDocumentVersion } from "./documents";
import { validateUpload } from "../storage/validate";

export async function createQuoteRequest(
  ctx: Ctx,
  input: { bidId?: string; title: string; trade: string; scope: string; location?: string; dueAt: Date },
) {
  assertCan(ctx, "quote:write");
  if (input.bidId && !(await db.bid.findFirst({ where: { id: input.bidId, orgId: ctx.orgId } })))
    throw new NotFoundError("Bid");
  const qr = await db.quoteRequest.create({
    data: {
      orgId: ctx.orgId,
      ...input,
      publicSlug: `${slugify(input.title)}-${randomToken(4)
        .toLowerCase()
        .replace(/[^a-z0-9]/g, "")}`,
      createdById: actorId(ctx),
    },
  });
  await audit(ctx, "quote_request.created", "QuoteRequest", qr.id);
  if (input.bidId)
    await recordActivity(
      ctx,
      "Bid",
      input.bidId,
      "QUOTE",
      `Subcontractor quote request created: ${input.title}`,
    );
  return qr;
}

/**
 * Publishing exposes ONLY the staff-written title/trade/scope/location/due date on the public portal.
 * Solicitation documents attached to the bid are never published by this action.
 */
export async function setQuoteRequestPublished(ctx: Ctx, id: string, published: boolean) {
  assertCan(ctx, "quote:write");
  const qr = await db.quoteRequest.findFirst({ where: { id, orgId: ctx.orgId } });
  if (!qr) throw new NotFoundError("Quote request");
  if (published && qr.dueAt < new Date())
    throw new AppError("Cannot publish a request whose due date has passed", "VALIDATION", 422);
  const updated = await db.quoteRequest.update({
    where: { id },
    data: { isPublished: published, status: published ? "OPEN" : qr.status === "OPEN" ? "DRAFT" : qr.status },
  });
  await audit(ctx, published ? "quote_request.published" : "quote_request.unpublished", "QuoteRequest", id);
  return updated;
}

export async function closeQuoteRequest(ctx: Ctx, id: string) {
  assertCan(ctx, "quote:write");
  const r = await db.quoteRequest.updateMany({
    where: { id, orgId: ctx.orgId },
    data: { status: "CLOSED", isPublished: false },
  });
  if (!r.count) throw new NotFoundError("Quote request");
}

export async function setQuoteStatus(ctx: Ctx, quoteId: string, status: QuoteStatus) {
  assertCan(ctx, "quote:write");
  const q = await db.subcontractorQuote.findFirst({ where: { id: quoteId, orgId: ctx.orgId } });
  if (!q) throw new NotFoundError("Quote");
  const updated = await db.subcontractorQuote.update({ where: { id: q.id }, data: { status } });
  await audit(ctx, "quote.status_changed", "SubcontractorQuote", q.id, { status });
  return updated;
}

/** Internal entry of a quote received by phone/email. */
export async function recordInternalQuote(
  ctx: Ctx,
  input: {
    quoteRequestId: string;
    companyId: string;
    amount: string;
    contactName: string;
    email: string;
    notes?: string;
    inclusions?: string;
    exclusions?: string;
  },
) {
  assertCan(ctx, "quote:write");
  const [qr, company] = await Promise.all([
    db.quoteRequest.findFirst({ where: { id: input.quoteRequestId, orgId: ctx.orgId } }),
    db.company.findFirst({ where: { id: input.companyId, orgId: ctx.orgId } }),
  ]);
  if (!qr) throw new NotFoundError("Quote request");
  if (!company) throw new NotFoundError("Subcontractor");
  return db.subcontractorQuote.create({
    data: {
      orgId: ctx.orgId,
      quoteRequestId: qr.id,
      companyId: company.id,
      companyName: company.name,
      contactName: input.contactName,
      email: input.email,
      amount: money(input.amount).toFixed(2),
      notes: input.notes,
      inclusions: input.inclusions,
      exclusions: input.exclusions,
      source: "INTERNAL",
    },
  });
}

export async function getQuoteComparison(ctx: Ctx, quoteRequestId: string) {
  const qr = await db.quoteRequest.findFirst({
    where: { id: quoteRequestId, orgId: ctx.orgId },
    include: {
      bid: { select: { id: true, title: true } },
      quotes: {
        include: { documents: { include: { versions: { orderBy: { version: "desc" }, take: 1 } } } },
      },
    },
  });
  if (!qr) throw new NotFoundError("Quote request");
  const active = qr.quotes.filter((q) => q.status !== "WITHDRAWN" && q.status !== "DECLINED");
  return { request: qr, comparison: compareQuotes(active), all: qr.quotes };
}

// ── Public portal ─────────────────────────────────────────────────────────────
export async function publicOrg() {
  return db.organization.findUnique({ where: { slug: env().PUBLIC_ORG_SLUG } });
}

/** Only published, open, not-past-due requests, selecting public fields only. */
export async function listPublishedQuoteRequests() {
  const org = await publicOrg();
  if (!org) return [];
  return db.quoteRequest.findMany({
    where: { orgId: org.id, isPublished: true, status: "OPEN", dueAt: { gte: new Date() } },
    select: { publicSlug: true, title: true, trade: true, scope: true, location: true, dueAt: true },
    orderBy: { dueAt: "asc" },
  });
}

export async function getPublishedQuoteRequest(slug: string) {
  const org = await publicOrg();
  if (!org) return null;
  return db.quoteRequest.findFirst({
    where: { orgId: org.id, publicSlug: slug, isPublished: true, status: "OPEN" },
    select: {
      id: true,
      publicSlug: true,
      title: true,
      trade: true,
      scope: true,
      location: true,
      dueAt: true,
      orgId: true,
    },
  });
}

export const portalSubmissionSchema = z.object({
  companyName: z.string().trim().min(2).max(200),
  contactName: z.string().trim().min(2).max(200),
  email: z.string().trim().email().max(254),
  phone: z.string().trim().max(40).optional(),
  amount: z.string().regex(/^\$?\d{1,3}(,?\d{3})*(\.\d{1,2})?$/, "Enter a valid amount"),
  inclusions: z.string().trim().max(5000).optional(),
  exclusions: z.string().trim().max(5000).optional(),
  notes: z.string().trim().max(5000).optional(),
  validUntil: z.string().optional(),
});

/** Public quotation submission. Returns a one-time access token for the submitter's receipt page. */
export async function submitPortalQuote(
  slug: string,
  input: z.infer<typeof portalSubmissionSchema>,
  files: { name: string; bytes: Buffer }[],
) {
  const qr = await getPublishedQuoteRequest(slug);
  if (!qr) throw new NotFoundError("Quotation opportunity");
  if (qr.dueAt < new Date()) throw new AppError("This quotation request is closed", "CLOSED", 410);
  if (files.length > 5) throw new AppError("Attach at most 5 files", "VALIDATION", 422);
  for (const f of files) {
    const v = validateUpload(f.name, f.bytes, Math.min(env().MAX_UPLOAD_MB, 15));
    if (!v.ok) throw new AppError(`${f.name}: ${v.error}`, "VALIDATION", 422);
  }
  const amount = money(input.amount.replace(/[$,]/g, ""));
  if (amount.lessThanOrEqualTo(0)) throw new AppError("Quotation amount must be positive", "VALIDATION", 422);
  const dup = await db.subcontractorQuote.findFirst({
    where: {
      quoteRequestId: qr.id,
      email: input.email.toLowerCase(),
      amount: amount.toFixed(2),
      submittedAt: { gte: new Date(Date.now() - 10 * 60_000) },
    },
  });
  if (dup) throw new ConflictError("This quotation was already received");
  const token = randomToken(24);
  const company = await db.company.findFirst({
    where: {
      orgId: qr.orgId,
      type: "SUBCONTRACTOR",
      name: { equals: input.companyName, mode: "insensitive" },
    },
  });
  const validUntil = input.validUntil ? new Date(`${input.validUntil}T12:00:00Z`) : null;
  const quote = await db.subcontractorQuote.create({
    data: {
      orgId: qr.orgId,
      quoteRequestId: qr.id,
      companyId: company?.id,
      companyName: input.companyName,
      contactName: input.contactName,
      email: input.email.toLowerCase(),
      phone: input.phone,
      amount: amount.toFixed(2),
      inclusions: input.inclusions,
      exclusions: input.exclusions,
      notes: input.notes,
      validUntil: validUntil && !Number.isNaN(validUntil.getTime()) ? validUntil : null,
      accessTokenHash: sha256(token),
      source: "PORTAL",
    },
  });
  const ctx = systemCtx(qr.orgId);
  for (const f of files) {
    await storeDocumentVersion(ctx, {
      category: "QUOTE",
      name: f.name,
      fileName: f.name,
      contentType: "application/octet-stream",
      bytes: f.bytes,
      links: { quoteId: quote.id, ...(company ? { companyId: company.id } : {}) },
    });
  }
  await audit(ctx, "quote.submitted_portal", "SubcontractorQuote", quote.id, { quoteRequestId: qr.id });
  await notify({
    orgId: qr.orgId,
    roles: ["ESTIMATOR", "ADMIN"],
    type: "QUOTE_RECEIVED",
    title: `New quote from ${input.companyName}: ${qr.title}`,
    link: `/app/subcontractors/quotes/${qr.id}`,
    dedupeKey: `quote:${quote.id}`,
  });
  return { quoteId: quote.id, token };
}

/** Submitter access via their private receipt token only (no enumeration of other submissions). */
export async function getQuoteByToken(token: string) {
  if (!token || token.length < 20 || token.length > 100) return null;
  return db.subcontractorQuote.findUnique({
    where: { accessTokenHash: sha256(token) },
    select: {
      id: true,
      companyName: true,
      contactName: true,
      email: true,
      amount: true,
      status: true,
      submittedAt: true,
      inclusions: true,
      exclusions: true,
      quoteRequest: { select: { title: true, trade: true, dueAt: true } },
      documents: { select: { name: true } },
    },
  });
}

export async function withdrawQuoteByToken(token: string) {
  const q = await getQuoteByToken(token);
  if (!q) throw new NotFoundError("Quotation");
  if (q.status !== "SUBMITTED" && q.status !== "UNDER_REVIEW")
    throw new ConflictError("This quotation can no longer be withdrawn");
  await db.subcontractorQuote.update({ where: { id: q.id }, data: { status: "WITHDRAWN" } });
}
