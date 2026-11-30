import { z } from "zod";
import type { OpportunitySource, Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { encrypt } from "@/lib/crypto";
import { AppError, NotFoundError } from "@/lib/errors";
import { actorId, assertCan, type Ctx } from "../context";
import { audit, recordActivity } from "../audit";
import { capabilityProfile, upsertOpportunities } from "../opportunities/sync";
import { scoreOpportunity } from "../opportunities/relevance";
import { normalizeImportedOpportunity } from "../opportunities/normalize";
import { enqueue, JOBS } from "../jobs/queue";
import { defaultChecklist } from "./bids";
import { notifySavedSearchMatches } from "../opportunities/saved-search";

export const searchSchema = z.object({
  q: z.string().max(200).optional(),
  agency: z.string().max(200).optional(),
  state: z.string().max(2).optional(),
  naics: z.string().max(6).optional(),
  setAside: z.enum(["any", "none", "small", "8a", "hubzone", "sdvosb", "wosb"]).optional(),
  deadline: z.enum(["any", "7", "14", "30", "60", "open"]).optional(),
  source: z.string().max(30).optional(),
  bookmarked: z.enum(["1"]).optional(),
  sort: z.enum(["relevance", "deadline", "posted"]).optional(),
  page: z.coerce.number().int().min(1).max(500).optional(),
});
export type SearchParams = z.infer<typeof searchSchema>;

const SET_ASIDE_CODES: Record<string, string[]> = {
  small: ["SBA", "SBP"],
  "8a": ["8A", "8AN"],
  hubzone: ["HZC", "HZS"],
  sdvosb: ["SDVOSBC", "SDVOSBS"],
  wosb: ["WOSB", "WOSBSS", "EDWOSB", "EDWOSBSS"],
};

export const PAGE_SIZE = 25;

export async function searchOpportunities(ctx: Ctx, params: SearchParams, now = new Date()) {
  const where: Prisma.OpportunityWhereInput = { orgId: ctx.orgId };
  const and: Prisma.OpportunityWhereInput[] = [];
  if (params.q?.trim()) {
    const ids = await db.$queryRaw<{ id: string }[]>`
      SELECT id FROM "Opportunity"
      WHERE "orgId" = ${ctx.orgId}
        AND (to_tsvector('english', coalesce(title,'') || ' ' || coalesce("solicitationNumber",'') || ' ' || coalesce(agency,'') || ' ' || coalesce(office,'') || ' ' || coalesce(description,''))
             @@ websearch_to_tsquery('english', ${params.q})
             OR "solicitationNumber" ILIKE ${"%" + params.q.trim() + "%"})
      LIMIT 2000`;
    and.push({ id: { in: ids.map((r) => r.id) } });
  }
  if (params.agency)
    and.push({
      OR: [
        { agency: { contains: params.agency, mode: "insensitive" } },
        { department: { contains: params.agency, mode: "insensitive" } },
      ],
    });
  if (params.state) and.push({ popState: params.state.toUpperCase() });
  if (params.naics) and.push({ naicsCode: { startsWith: params.naics } });
  if (params.source) and.push({ source: params.source as OpportunitySource });
  if (params.setAside === "none") and.push({ setAsideCode: null, setAside: null });
  else if (params.setAside && params.setAside !== "any")
    and.push({ setAsideCode: { in: SET_ASIDE_CODES[params.setAside] ?? [] } });
  if (params.deadline && params.deadline !== "any") {
    if (params.deadline === "open")
      and.push({ OR: [{ responseDeadline: { gte: now } }, { responseDeadline: null }] });
    else
      and.push({
        responseDeadline: { gte: now, lte: new Date(now.getTime() + Number(params.deadline) * 86_400_000) },
      });
  }
  if (params.bookmarked) and.push({ bookmarks: { some: { userId: ctx.userId } } });
  if (and.length) where.AND = and;
  const page = params.page ?? 1;
  const sort = params.sort ?? "relevance";
  const profile = await capabilityProfile(ctx.orgId);
  const include = {
    bookmarks: { where: { userId: ctx.userId }, select: { id: true } },
    bids: { select: { id: true, stage: true } },
  } as const;
  if (sort === "relevance") {
    // Relevance is computed in application code (explainable factors), so rank the filtered set here.
    const all = await db.opportunity.findMany({
      where,
      include,
      take: 2000,
      orderBy: { postedDate: "desc" },
    });
    const scored = all
      .map((o) => ({ ...o, relevance: scoreOpportunity(o, profile, now) }))
      .sort(
        (a, b) =>
          b.relevance.score - a.relevance.score ||
          (a.responseDeadline?.getTime() ?? Infinity) - (b.responseDeadline?.getTime() ?? Infinity),
      );
    return { total: scored.length, page, items: scored.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE) };
  }
  const [total, rows] = await Promise.all([
    db.opportunity.count({ where }),
    db.opportunity.findMany({
      where,
      include,
      orderBy:
        sort === "deadline"
          ? [{ responseDeadline: { sort: "asc", nulls: "last" } }]
          : [{ postedDate: { sort: "desc", nulls: "last" } }],
      skip: (page - 1) * PAGE_SIZE,
      take: PAGE_SIZE,
    }),
  ]);
  return { total, page, items: rows.map((o) => ({ ...o, relevance: scoreOpportunity(o, profile, now) })) };
}

export async function getOpportunity(ctx: Ctx, id: string) {
  const o = await db.opportunity.findFirst({
    where: { id, orgId: ctx.orgId },
    include: {
      revisions: { orderBy: { version: "desc" } },
      bookmarks: { where: { userId: ctx.userId } },
      bids: { select: { id: true, title: true, stage: true } },
    },
  });
  if (!o) throw new NotFoundError("Opportunity");
  return { ...o, relevance: scoreOpportunity(o, await capabilityProfile(ctx.orgId)) };
}

export async function toggleBookmark(ctx: Ctx, opportunityId: string) {
  const o = await db.opportunity.findFirst({
    where: { id: opportunityId, orgId: ctx.orgId },
    select: { id: true },
  });
  if (!o) throw new NotFoundError("Opportunity");
  const existing = await db.bookmark.findUnique({
    where: { orgId_userId_opportunityId: { orgId: ctx.orgId, userId: ctx.userId, opportunityId } },
  });
  if (existing) {
    await db.bookmark.delete({ where: { id: existing.id } });
    return false;
  }
  await db.bookmark.create({ data: { orgId: ctx.orgId, userId: ctx.userId, opportunityId } });
  return true;
}

export async function saveSearch(ctx: Ctx, name: string, query: SearchParams, notifyOnMatch: boolean) {
  const clean = Object.fromEntries(
    Object.entries(searchSchema.parse(query)).filter(([k, v]) => v !== undefined && v !== "" && k !== "page"),
  );
  return db.savedSearch.create({
    data: { orgId: ctx.orgId, userId: ctx.userId, name, query: clean, notify: notifyOnMatch },
  });
}

export async function deleteSavedSearch(ctx: Ctx, id: string) {
  const r = await db.savedSearch.deleteMany({ where: { id, orgId: ctx.orgId, userId: ctx.userId } });
  if (!r.count) throw new NotFoundError("Saved search");
}

/** Manually enter an opportunity (e.g. from a county portal or a phone call). */
export async function createManualOpportunity(
  ctx: Ctx,
  row: Record<string, string | undefined>,
  source: OpportunitySource = "MANUAL",
) {
  assertCan(ctx, "opportunity:write");
  if (source === "SAM_GOV" || source === "SAMPLE")
    throw new AppError("Manual entries cannot use this source", "VALIDATION", 422);
  const n = normalizeImportedOpportunity(source, {
    ...row,
    externalId: row.externalId || row.solicitationNumber || `manual-${Date.now()}`,
  });
  if (!n.ok) throw new AppError(n.errors.join("; "), "VALIDATION", 422);
  const stats = await upsertOpportunities(ctx.orgId, [n.value]);
  if (stats.failed) throw new AppError(stats.errors.join("; "), "VALIDATION", 422);
  const o = await db.opportunity.findUniqueOrThrow({
    where: { orgId_source_externalId: { orgId: ctx.orgId, source, externalId: n.value.externalId } },
  });
  await audit(ctx, "opportunity.created_manual", "Opportunity", o.id);
  for (const id of stats.newMatchEventIds) await enqueue(JOBS.automationProcess, { eventId: id });
  await notifySavedSearchMatches(ctx.orgId, stats.createdIds);
  return o;
}

/** Add an opportunity to the bid pipeline. Idempotent: returns the existing open bid if present. */
export async function addOpportunityToPipeline(ctx: Ctx, opportunityId: string) {
  assertCan(ctx, "bid:write");
  const o = await db.opportunity.findFirst({ where: { id: opportunityId, orgId: ctx.orgId } });
  if (!o) throw new NotFoundError("Opportunity");
  const existing = await db.bid.findFirst({
    where: { orgId: ctx.orgId, opportunityId: o.id, stage: { notIn: ["CANCELLED"] } },
  });
  if (existing) return { bid: existing, created: false };
  const agency = o.agency
    ? await db.company.upsert({
        where: { orgId_type_name: { orgId: ctx.orgId, type: "AGENCY", name: o.agency } },
        create: {
          orgId: ctx.orgId,
          type: "AGENCY",
          name: o.agency,
          governmentLevel: o.source === "SAM_GOV" || o.source === "SAMPLE" ? "FEDERAL" : "NONE",
        },
        update: {},
      })
    : null;
  const bid = await db.$transaction(async (tx) => {
    const b = await tx.bid.create({
      data: {
        orgId: ctx.orgId,
        opportunityId: o.id,
        clientId: agency?.id,
        ownerId: actorId(ctx),
        title: o.title,
        solicitationNumber: o.solicitationNumber,
        agencyName: o.agency,
        dueAt: o.responseDeadline,
        serviceLine: inferServiceLine(o.title, o.naicsCode),
        stageHistory: {
          create: {
            toStage: "DISCOVERED",
            actorId: actorId(ctx),
            reason: "Added from opportunity discovery",
          },
        },
        checklist: { create: defaultChecklist() },
      },
    });
    await recordActivity(
      ctx,
      "Bid",
      b.id,
      "SYSTEM",
      `Bid created from ${o.source === "SAMPLE" ? "sample" : o.source} opportunity ${o.solicitationNumber ?? o.externalId}`,
      undefined,
      tx,
    );
    await audit(ctx, "bid.created", "Bid", b.id, { opportunityId: o.id }, tx);
    return b;
  });
  return { bid, created: true };
}

export function inferServiceLine(title: string, naics?: string | null) {
  const t = title.toLowerCase();
  if (/asphalt|paving|resurfac|mill(ing)?\b|overlay|pavement/.test(t)) return "ASPHALT_PAVING" as const;
  if (/stripin|marking|signage|sign\b/.test(t)) return "STRIPING_SIGNAGE" as const;
  if (/drain|storm|culvert|sewer|water main|utilit/.test(t)) return "DRAINAGE_UTILITIES" as const;
  if (/maint|repair|facility|building|roof|hvac/.test(t)) return "FACILITY_MAINTENANCE" as const;
  if (/site|grading|earthwork|civil|excavat|road|bridge/.test(t) || naics?.startsWith("2373"))
    return "CIVIL_SITEWORK" as const;
  return "OTHER" as const;
}

export async function saveSamApiKey(ctx: Ctx, apiKey: string | null, enabled: boolean) {
  assertCan(ctx, "integration:manage");
  const data = { enabled, ...(apiKey ? { encryptedApiKey: encrypt(apiKey.trim()) } : {}) };
  await db.providerConfig.upsert({
    where: { orgId_source: { orgId: ctx.orgId, source: "SAM_GOV" } },
    create: { orgId: ctx.orgId, source: "SAM_GOV", ...data },
    update: data,
  });
  await audit(ctx, "integration.sam.configured", "ProviderConfig", null, {
    enabled,
    keyUpdated: Boolean(apiKey),
  });
}

export async function removeSamApiKey(ctx: Ctx) {
  assertCan(ctx, "integration:manage");
  await db.providerConfig.updateMany({
    where: { orgId: ctx.orgId, source: "SAM_GOV" },
    data: { encryptedApiKey: null, enabled: false },
  });
  await audit(ctx, "integration.sam.key_removed", "ProviderConfig", null);
}
