import { z } from "zod";
import type { OpportunitySource, SolicitationType } from "@prisma/client";
import { sha256 } from "@/lib/crypto";
import type { NormalizedOpportunity, OpportunityAttachment, OpportunityContact } from "./types";

const US_STATES = new Set(
  "AL AK AZ AR CA CO CT DE FL GA HI ID IL IN IA KS KY LA ME MD MA MI MN MS MO MT NE NV NH NJ NM NY NC ND OH OK OR PA RI SC SD TN TX UT VT VA WA WV WI WY DC PR GU VI AS MP".split(
    " ",
  ),
);

const STATE_NAMES: Record<string, string> = {
  florida: "FL",
  georgia: "GA",
  alabama: "AL",
  "south carolina": "SC",
  "north carolina": "NC",
  texas: "TX",
  virginia: "VA",
  maryland: "MD",
  "district of columbia": "DC",
  california: "CA",
  "new york": "NY",
  louisiana: "LA",
  mississippi: "MS",
  tennessee: "TN",
  "puerto rico": "PR",
  colorado: "CO",
  arizona: "AZ",
  utah: "UT",
  washington: "WA",
};

export function clean(v: unknown, max = 10_000): string | null {
  if (v === null || v === undefined) return null;
  const s = String(v)
    .replace(/\u0000/g, "")
    .trim();
  if (!s || s.toLowerCase() === "null" || s.toLowerCase() === "n/a" || s === "-") return null;
  return s.slice(0, max);
}

export function normalizeState(v: unknown): string | null {
  const s = clean(v);
  if (!s) return null;
  const up = s.toUpperCase();
  if (US_STATES.has(up)) return up;
  const byName = STATE_NAMES[s.toLowerCase()];
  if (byName) return byName;
  // SAM sometimes sends "US-FL" style codes
  const m = /^US-([A-Z]{2})$/.exec(up);
  return m && US_STATES.has(m[1]!) ? m[1]! : null;
}

export function normalizeNaics(v: unknown): string | null {
  const s = clean(v);
  if (!s) return null;
  const digits = s.replace(/\D/g, "");
  return digits.length >= 2 && digits.length <= 6 ? digits : null;
}

/** Parse many upstream date formats safely; returns null for anything unparseable or implausible. */
export function parseDate(v: unknown): Date | null {
  const s = clean(v, 100);
  if (!s) return null;
  let d: Date;
  const us = /^(\d{1,2})\/(\d{1,2})\/(\d{4})(?:\s+(\d{1,2}):(\d{2}))?/.exec(s);
  if (us) {
    const [, mm, dd, yyyy, hh, mi] = us;
    if (Number(mm) < 1 || Number(mm) > 12 || Number(dd) < 1 || Number(dd) > 31) return null;
    d = new Date(
      Date.UTC(Number(yyyy), Number(mm) - 1, Number(dd), hh ? Number(hh) : 12, mi ? Number(mi) : 0),
    );
  } else if (/^\d{4}-\d{2}-\d{2}$/.test(s)) {
    d = new Date(`${s}T12:00:00Z`); // date-only → noon UTC to avoid timezone day shifts
  } else {
    d = new Date(/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}(:\d{2})?$/.test(s) ? s.replace(" ", "T") + "Z" : s);
  }
  if (Number.isNaN(d.getTime())) return null;
  const year = d.getUTCFullYear();
  return year < 1990 || year > 2100 ? null : d;
}

export function classifySolicitation(
  noticeType: string | null,
  title?: string | null,
  solNum?: string | null,
): SolicitationType {
  const hay = `${noticeType ?? ""} ${title ?? ""} ${solNum ?? ""}`.toLowerCase();
  if (/\b(itb|invitation (to|for) bid|ifb|invitation for bids?)\b/.test(hay)) return "ITB";
  if (/\b(rfq|request for quot)/.test(hay)) return "RFQ";
  if (/\b(rfp|request for proposal)/.test(hay)) return "RFP";
  const t = (noticeType ?? "").toLowerCase();
  if (t.includes("sources sought")) return "SOURCES_SOUGHT";
  if (t.includes("presolicitation") || t.includes("pre-solicitation")) return "PRESOLICITATION";
  if (t.includes("award")) return "AWARD_NOTICE";
  if (t.includes("solicitation")) return "OTHER";
  return "UNKNOWN";
}

function isHttpUrl(s: string | null): s is string {
  if (!s) return false;
  try {
    const u = new URL(s);
    return u.protocol === "https:" || u.protocol === "http:";
  } catch {
    return false;
  }
}

// ── SAM.gov (Get Opportunities Public API v2) ─────────────────────────────────
// Field names per https://open.gsa.gov/api/get-opportunities-public-api/ . The API is loosely
// typed (strings "Yes"/"No", null objects, "null" strings), so every field is optional here.
const looseObj = z.record(z.string(), z.unknown()).nullable().optional();
const samItem = z
  .object({
    noticeId: z.string().min(1),
    title: z.unknown().optional(),
    solicitationNumber: z.unknown().optional(),
    fullParentPathName: z.unknown().optional(),
    department: z.unknown().optional(),
    subTier: z.unknown().optional(),
    subtier: z.unknown().optional(),
    office: z.unknown().optional(),
    postedDate: z.unknown().optional(),
    type: z.unknown().optional(),
    baseType: z.unknown().optional(),
    archiveDate: z.unknown().optional(),
    typeOfSetAside: z.unknown().optional(),
    typeOfSetAsideDescription: z.unknown().optional(),
    responseDeadLine: z.unknown().optional(),
    reponseDeadLine: z.unknown().optional(),
    naicsCode: z.unknown().optional(),
    classificationCode: z.unknown().optional(),
    active: z.unknown().optional(),
    description: z.unknown().optional(),
    uiLink: z.unknown().optional(),
    additionalInfoLink: z.unknown().optional(),
    placeOfPerformance: looseObj,
    pointOfContact: z.array(z.record(z.string(), z.unknown())).nullable().optional(),
    resourceLinks: z.array(z.unknown()).nullable().optional(),
  })
  .passthrough();

function nestedName(o: unknown, key: string): string | null {
  if (!o || typeof o !== "object") return null;
  const v = (o as Record<string, unknown>)[key];
  if (v && typeof v === "object") {
    const r = v as Record<string, unknown>;
    return clean(r.name) ?? clean(r.code);
  }
  return clean(v);
}

export function normalizeSamOpportunity(raw: unknown): NormalizedOpportunity {
  const r = samItem.parse(raw);
  const pathParts = (clean(r.fullParentPathName) ?? "")
    .split(".")
    .map((p) => p.trim())
    .filter(Boolean);
  const department = clean(r.department) ?? pathParts[0] ?? null;
  const subTier = clean(r.subTier) ?? clean(r.subtier) ?? pathParts[1] ?? null;
  const office = clean(r.office) ?? pathParts[pathParts.length - 1] ?? null;
  const pop = r.placeOfPerformance ?? null;
  const popState = pop
    ? normalizeState(nestedName(pop, "state") ?? (pop as Record<string, unknown>)["state"])
    : null;
  const descRaw = clean(r.description);
  const noticeType = clean(r.type) ?? clean(r.baseType);
  const title = clean(r.title, 500) ?? `SAM.gov notice ${r.noticeId}`;
  const solicitationNumber = clean(r.solicitationNumber, 200);
  const contacts: OpportunityContact[] = (r.pointOfContact ?? []).map((c) => ({
    name: clean(c.fullName ?? c.fullname) ?? undefined,
    email: clean(c.email) ?? undefined,
    phone: clean(c.phone) ?? undefined,
    title: clean(c.title) ?? undefined,
    type: clean(c.type) ?? undefined,
  }));
  const attachments: OpportunityAttachment[] = (r.resourceLinks ?? [])
    .map((u) => clean(u))
    .filter(isHttpUrl)
    .map((url) => ({ url, name: decodeURIComponent(url.split("/").pop() ?? "attachment") }));
  const uiLink = clean(r.uiLink);
  return {
    source: "SAM_GOV",
    externalId: r.noticeId,
    solicitationNumber,
    title,
    agency: subTier ?? department,
    department,
    office,
    noticeType,
    solicitationType: classifySolicitation(noticeType, title, solicitationNumber),
    naicsCode: normalizeNaics(r.naicsCode),
    pscCode: clean(r.classificationCode, 20),
    setAside: clean(r.typeOfSetAsideDescription, 200),
    setAsideCode: clean(r.typeOfSetAside, 20),
    popCity: pop ? nestedName(pop, "city") : null,
    popState,
    popZip: pop ? clean((pop as Record<string, unknown>).zip, 10) : null,
    popCountry: pop ? nestedName(pop, "country") : null,
    postedDate: parseDate(r.postedDate),
    responseDeadline: parseDate(r.responseDeadLine ?? r.reponseDeadLine),
    archiveDate: parseDate(r.archiveDate),
    active: String(r.active ?? "Yes").toLowerCase() !== "no",
    // SAM's description field is a URL to the noticedesc endpoint (requires api_key); store as link.
    description: descRaw && !isHttpUrl(descRaw) ? descRaw : null,
    descriptionUrl: isHttpUrl(descRaw) ? descRaw : null,
    sourceUrl: isHttpUrl(uiLink) ? uiLink : `https://sam.gov/opp/${encodeURIComponent(r.noticeId)}/view`,
    attachments,
    contacts,
  };
}

// ── CSV / manual import (BidNet, state and local portals) ───────────────────────
export const OPPORTUNITY_IMPORT_FIELDS = [
  "externalId",
  "solicitationNumber",
  "title",
  "agency",
  "department",
  "office",
  "noticeType",
  "naicsCode",
  "pscCode",
  "setAside",
  "popCity",
  "popState",
  "popZip",
  "postedDate",
  "responseDeadline",
  "description",
  "sourceUrl",
  "contactName",
  "contactEmail",
  "contactPhone",
] as const;

export function normalizeImportedOpportunity(
  source: OpportunitySource,
  row: Record<string, string | undefined>,
): { ok: true; value: NormalizedOpportunity } | { ok: false; errors: string[] } {
  const errors: string[] = [];
  const title = clean(row.title, 500);
  if (!title) errors.push("title is required");
  const solicitationNumber = clean(row.solicitationNumber, 200);
  const externalId = clean(row.externalId, 200) ?? solicitationNumber;
  if (!externalId) errors.push("externalId or solicitationNumber is required for de-duplication");
  const responseDeadline = parseDate(row.responseDeadline);
  if (clean(row.responseDeadline) && !responseDeadline)
    errors.push(`responseDeadline "${row.responseDeadline}" is not a valid date`);
  const postedDate = parseDate(row.postedDate);
  if (clean(row.postedDate) && !postedDate) errors.push(`postedDate "${row.postedDate}" is not a valid date`);
  const naics = normalizeNaics(row.naicsCode);
  if (clean(row.naicsCode) && !naics) errors.push(`naicsCode "${row.naicsCode}" is not a valid NAICS code`);
  const popState = normalizeState(row.popState);
  if (clean(row.popState) && !popState)
    errors.push(`popState "${row.popState}" is not a recognized US state`);
  const sourceUrl = clean(row.sourceUrl);
  if (sourceUrl && !isHttpUrl(sourceUrl)) errors.push("sourceUrl must be an http(s) URL");
  const email = clean(row.contactEmail);
  if (email && !z.string().email().safeParse(email).success)
    errors.push(`contactEmail "${email}" is invalid`);
  if (errors.length) return { ok: false, errors };
  const noticeType = clean(row.noticeType);
  return {
    ok: true,
    value: {
      source,
      externalId: externalId!,
      solicitationNumber,
      title: title!,
      agency: clean(row.agency),
      department: clean(row.department),
      office: clean(row.office),
      noticeType,
      solicitationType: classifySolicitation(noticeType, title, solicitationNumber),
      naicsCode: naics,
      pscCode: clean(row.pscCode, 20),
      setAside: clean(row.setAside),
      setAsideCode: null,
      popCity: clean(row.popCity),
      popState,
      popZip: clean(row.popZip, 10),
      popCountry: popState ? "USA" : null,
      postedDate,
      responseDeadline,
      archiveDate: null,
      active: true,
      description: clean(row.description, 50_000),
      descriptionUrl: null,
      sourceUrl: sourceUrl ?? null,
      attachments: [],
      contacts:
        clean(row.contactName) || email
          ? [
              {
                name: clean(row.contactName) ?? undefined,
                email: email ?? undefined,
                phone: clean(row.contactPhone) ?? undefined,
              },
            ]
          : [],
    },
  };
}

/** Stable hash of the fields that matter for change detection (amendments). */
export function contentHash(o: NormalizedOpportunity): string {
  const material = {
    t: o.title,
    s: o.solicitationNumber,
    a: o.agency,
    o: o.office,
    n: o.noticeType,
    naics: o.naicsCode,
    psc: o.pscCode,
    sa: o.setAsideCode ?? o.setAside,
    pop: [o.popCity, o.popState, o.popZip],
    d: o.responseDeadline?.toISOString() ?? null,
    desc: o.description ?? o.descriptionUrl,
    att: o.attachments.map((x) => x.url).sort(),
    active: o.active,
  };
  return sha256(JSON.stringify(material));
}

export const TRACKED_FIELDS = [
  "title",
  "solicitationNumber",
  "agency",
  "office",
  "noticeType",
  "naicsCode",
  "pscCode",
  "setAside",
  "responseDeadline",
  "description",
  "active",
  "popState",
] as const;

/** Field-level diff for amendment history. */
export function diffOpportunity(
  prev: Partial<Record<(typeof TRACKED_FIELDS)[number], unknown>>,
  next: NormalizedOpportunity,
): Record<string, { from: unknown; to: unknown }> {
  const out: Record<string, { from: unknown; to: unknown }> = {};
  for (const f of TRACKED_FIELDS) {
    const a = prev[f] instanceof Date ? (prev[f] as Date).toISOString() : (prev[f] ?? null);
    const nv = next[f];
    const b = nv instanceof Date ? nv.toISOString() : (nv ?? null);
    if (a !== b) out[f] = { from: a, to: b };
  }
  return out;
}

/** Deduplicate a batch by (source, externalId); later records win. */
export function dedupeBatch(items: NormalizedOpportunity[]): NormalizedOpportunity[] {
  const map = new Map<string, NormalizedOpportunity>();
  for (const i of items) map.set(`${i.source}:${i.externalId}`, i);
  return [...map.values()];
}
