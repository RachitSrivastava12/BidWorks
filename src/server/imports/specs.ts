import { z } from "zod";
import type {
  BidStage,
  CompanyType,
  ImportEntity,
  OpportunitySource,
  Prisma,
  ServiceLine,
} from "@prisma/client";
import type { Tx } from "@/lib/db";
import { sha256 } from "@/lib/crypto";
import { money } from "@/lib/money";
import {
  clean,
  normalizeImportedOpportunity,
  normalizeState,
  OPPORTUNITY_IMPORT_FIELDS,
  parseDate,
} from "../opportunities/normalize";
import { BUDGET_CATEGORIES } from "../projects/categories";

export interface FieldDef {
  key: string;
  label: string;
  required?: boolean;
  aliases?: string[];
}

export interface Lookups {
  companiesByName: Map<string, string>; // lowercased name → id (any type)
  projectsByNumber: Map<string, string>;
}

export interface ImportSpec<T = unknown> {
  entity: ImportEntity;
  label: string;
  fields: FieldDef[];
  validate(
    row: Record<string, string | undefined>,
    lookups: Lookups,
    options: Record<string, unknown>,
  ): { ok: true; value: T } | { ok: false; errors: string[] };
  dupKey(v: T): string;
  existingKeys(tx: Tx, orgId: string, options: Record<string, unknown>): Promise<Set<string>>;
  write(
    tx: Tx,
    orgId: string,
    values: T[],
    userId: string | null,
    options: Record<string, unknown>,
  ): Promise<number>;
}

const money2 = (v: string | undefined, field: string, errors: string[], required = false) => {
  const s = clean(v)?.replace(/[$,\s]/g, "");
  if (!s) {
    if (required) errors.push(`${field} is required`);
    return null;
  }
  if (!/^-?\d+(\.\d+)?$/.test(s)) {
    errors.push(`${field} "${v}" is not a valid amount`);
    return null;
  }
  return money(s).toFixed(2);
};

const email = (v: string | undefined, errors: string[]) => {
  const e = clean(v)?.toLowerCase();
  if (e && !z.string().email().safeParse(e).success) {
    errors.push(`email "${v}" is invalid`);
    return null;
  }
  return e ?? null;
};

const phone = (v: string | undefined) => {
  const p = clean(v);
  if (!p) return null;
  const d = p.replace(/\D/g, "");
  return d.length === 10
    ? `(${d.slice(0, 3)}) ${d.slice(3, 6)}-${d.slice(6)}`
    : d.length === 11 && d[0] === "1"
      ? `(${d.slice(1, 4)}) ${d.slice(4, 7)}-${d.slice(7)}`
      : p;
};

const companyFields: FieldDef[] = [
  {
    key: "name",
    label: "Company name",
    required: true,
    aliases: ["company", "company name", "vendor", "agency"],
  },
  { key: "email", label: "Email" },
  { key: "phone", label: "Phone", aliases: ["telephone"] },
  { key: "website", label: "Website", aliases: ["url"] },
  { key: "addressLine1", label: "Address", aliases: ["address", "street"] },
  { key: "city", label: "City" },
  { key: "state", label: "State" },
  { key: "postalCode", label: "ZIP", aliases: ["zip", "zip code", "postal code"] },
  { key: "uei", label: "UEI" },
  { key: "trades", label: "Trades (separate with ;)", aliases: ["trade", "services"] },
  { key: "notes", label: "Notes" },
];

type CompanyValue = Prisma.CompanyCreateManyInput;

function companySpec(
  entity: ImportEntity,
  label: string,
  typeOf: (row: Record<string, string | undefined>) => CompanyType | null,
  extraFields: FieldDef[] = [],
): ImportSpec<CompanyValue> {
  return {
    entity,
    label,
    fields: [...companyFields, ...extraFields],
    validate(row) {
      const errors: string[] = [];
      const name = clean(row.name, 200);
      if (!name) errors.push("name is required");
      const type = typeOf(row);
      if (!type) errors.push(`type "${row.type}" must be "agency" or "commercial"`);
      const st = clean(row.state);
      const state = st ? normalizeState(st) : null;
      if (st && !state) errors.push(`state "${st}" is not a US state`);
      const e = email(row.email, errors);
      const level = clean(row.governmentLevel)?.toUpperCase();
      if (level && !["FEDERAL", "STATE", "LOCAL", "NONE"].includes(level))
        errors.push(`governmentLevel "${row.governmentLevel}" is invalid`);
      if (errors.length) return { ok: false, errors };
      return {
        ok: true,
        value: {
          orgId: "",
          type: type!,
          name: name!,
          email: e,
          phone: phone(row.phone),
          website: clean(row.website),
          addressLine1: clean(row.addressLine1),
          city: clean(row.city),
          state,
          postalCode: clean(row.postalCode, 10),
          uei: clean(row.uei, 12)?.toUpperCase() ?? null,
          trades: (clean(row.trades) ?? "")
            .split(/[;|]/)
            .map((s) => s.trim())
            .filter(Boolean),
          notes: clean(row.notes),
          governmentLevel:
            (level as CompanyValue["governmentLevel"]) ?? (type === "AGENCY" ? "LOCAL" : "NONE"),
        },
      };
    },
    dupKey: (v) => `${v.type}|${v.name.toLowerCase()}`,
    async existingKeys(tx, orgId) {
      const rows = await tx.company.findMany({ where: { orgId }, select: { type: true, name: true } });
      return new Set(rows.map((r) => `${r.type}|${r.name.toLowerCase()}`));
    },
    async write(tx, orgId, values) {
      const r = await tx.company.createMany({
        data: values.map((v) => ({ ...v, orgId })),
        skipDuplicates: true,
      });
      return r.count;
    },
  };
}

const SERVICE_LINES: ServiceLine[] = [
  "ASPHALT_PAVING",
  "CIVIL_SITEWORK",
  "FACILITY_MAINTENANCE",
  "DRAINAGE_UTILITIES",
  "STRIPING_SIGNAGE",
  "OTHER",
];
const enumish = (v: string | undefined) =>
  clean(v)
    ?.toUpperCase()
    .replace(/[\s-/]+/g, "_") ?? null;

export const SPECS: Record<ImportEntity, ImportSpec<never>> = {
  OPPORTUNITIES: {
    entity: "OPPORTUNITIES",
    label: "Opportunities (BidNet / state / local portal exports)",
    fields: OPPORTUNITY_IMPORT_FIELDS.map((k) => ({
      key: k,
      label: k,
      required: k === "title",
      aliases: (
        {
          solicitationNumber: ["solicitation", "solicitation #", "bid number", "bid #", "reference"],
          responseDeadline: ["due date", "closing date", "deadline", "bid due"],
          postedDate: ["posted", "publish date", "issue date"],
          agency: ["buyer", "organization", "agency name"],
          popState: ["state"],
          popCity: ["city"],
          naicsCode: ["naics"],
          sourceUrl: ["url", "link"],
        } as Record<string, string[]>
      )[k],
    })),
    validate(row, _l, options) {
      const r = normalizeImportedOpportunity((options.source as OpportunitySource) ?? "MANUAL", row);
      return r.ok ? { ok: true, value: r.value as never } : r;
    },
    dupKey: (v: never) => `${(v as { source: string }).source}|${(v as { externalId: string }).externalId}`,
    async existingKeys(tx, orgId, options) {
      const rows = await tx.opportunity.findMany({
        where: { orgId, source: (options.source as OpportunitySource) ?? "MANUAL" },
        select: { source: true, externalId: true },
      });
      return new Set(rows.map((r) => `${r.source}|${r.externalId}`));
    },
    async write() {
      throw new Error("handled by opportunity upsert");
    },
  },
  CLIENTS: companySpec(
    "CLIENTS",
    "Clients (agencies & commercial)",
    (row) => {
      const t = (clean(row.type) ?? "agency").toLowerCase();
      return t.startsWith("agen") || t === "government"
        ? "AGENCY"
        : t.startsWith("comm") || t === "client"
          ? "COMMERCIAL_CLIENT"
          : null;
    },
    [
      { key: "type", label: "Type (agency / commercial)" },
      { key: "governmentLevel", label: "Government level (federal/state/local)" },
    ],
  ) as ImportSpec<never>,
  SUBCONTRACTORS: companySpec("SUBCONTRACTORS", "Subcontractors", () => "SUBCONTRACTOR") as ImportSpec<never>,
  SUPPLIERS: companySpec("SUPPLIERS", "Suppliers", () => "SUPPLIER") as ImportSpec<never>,
  CONTACTS: {
    entity: "CONTACTS",
    label: "Contacts",
    fields: [
      {
        key: "firstName",
        label: "First name",
        required: true,
        aliases: ["first", "first name", "given name"],
      },
      { key: "lastName", label: "Last name", required: true, aliases: ["last", "last name", "surname"] },
      { key: "email", label: "Email", aliases: ["e-mail", "email address"] },
      { key: "phone", label: "Phone" },
      { key: "title", label: "Title", aliases: ["job title", "position"] },
      { key: "company", label: "Company (must exist)", aliases: ["company name", "organization"] },
    ],
    validate(row, lookups) {
      const errors: string[] = [];
      const firstName = clean(row.firstName, 100);
      const lastName = clean(row.lastName, 100);
      if (!firstName) errors.push("firstName is required");
      if (!lastName) errors.push("lastName is required");
      const e = email(row.email, errors);
      const companyName = clean(row.company);
      const companyId = companyName ? lookups.companiesByName.get(companyName.toLowerCase()) : undefined;
      if (companyName && !companyId)
        errors.push(`company "${companyName}" not found — import companies first`);
      if (errors.length) return { ok: false, errors };
      return {
        ok: true,
        value: {
          firstName,
          lastName,
          email: e,
          phone: phone(row.phone),
          title: clean(row.title),
          companyId: companyId ?? null,
        } as never,
      };
    },
    dupKey: (v: never) => {
      const c = v as { email: string | null; firstName: string; lastName: string; companyId: string | null };
      return c.email
        ? `email|${c.email}`
        : `name|${c.firstName.toLowerCase()} ${c.lastName.toLowerCase()}|${c.companyId ?? ""}`;
    },
    async existingKeys(tx, orgId) {
      const rows = await tx.contact.findMany({
        where: { orgId },
        select: { email: true, firstName: true, lastName: true, companyId: true },
      });
      return new Set(
        rows.flatMap((c) => [
          c.email
            ? `email|${c.email.toLowerCase()}`
            : `name|${c.firstName.toLowerCase()} ${c.lastName.toLowerCase()}|${c.companyId ?? ""}`,
        ]),
      );
    },
    async write(tx, orgId, values) {
      const r = await tx.contact.createMany({
        data: (values as Prisma.ContactCreateManyInput[]).map((v) => ({ ...v, orgId })),
      });
      return r.count;
    },
  },
  COST_CODES: {
    entity: "COST_CODES",
    label: "Cost codes",
    fields: [
      { key: "code", label: "Code", required: true, aliases: ["cost code"] },
      { key: "description", label: "Description", required: true },
      { key: "category", label: "Category", required: true },
      { key: "unit", label: "Unit", required: true, aliases: ["uom", "default unit"] },
      { key: "unitCost", label: "Unit cost", required: true, aliases: ["rate", "default unit cost", "cost"] },
    ],
    validate(row) {
      const errors: string[] = [];
      const code = clean(row.code, 30);
      const description = clean(row.description, 300);
      const category = enumish(row.category);
      const unit = clean(row.unit, 20);
      if (!code) errors.push("code is required");
      if (!description) errors.push("description is required");
      if (!unit) errors.push("unit is required");
      const valid = [
        "LABOR",
        "MATERIALS",
        "EQUIPMENT",
        "SUBCONTRACTOR",
        "MOBILIZATION",
        "TRANSPORTATION",
        "PERMITS",
      ];
      const cat =
        category === "MATERIAL"
          ? "MATERIALS"
          : category === "SUB" || category === "SUBCONTRACTORS"
            ? "SUBCONTRACTOR"
            : category;
      if (!cat || !valid.includes(cat))
        errors.push(`category "${row.category}" must be one of ${valid.join(", ")}`);
      const uc = clean(row.unitCost)?.replace(/[$,]/g, "");
      if (!uc || !/^\d+(\.\d{1,4})?$/.test(uc))
        errors.push(`unitCost "${row.unitCost ?? ""}" must be a non-negative number`);
      if (errors.length) return { ok: false, errors };
      return {
        ok: true,
        value: { code, description, category: cat, defaultUnit: unit, defaultUnitCost: uc } as never,
      };
    },
    dupKey: (v: never) => `code|${(v as { code: string }).code.toUpperCase()}`,
    async existingKeys(tx, orgId) {
      const rows = await tx.costCode.findMany({ where: { orgId }, select: { code: true } });
      return new Set(rows.map((r) => `code|${r.code.toUpperCase()}`));
    },
    async write(tx, orgId, values) {
      const r = await tx.costCode.createMany({
        data: (values as Prisma.CostCodeCreateManyInput[]).map((v) => ({ ...v, orgId })),
        skipDuplicates: true,
      });
      return r.count;
    },
  },
  HISTORICAL_BIDS: {
    entity: "HISTORICAL_BIDS",
    label: "Historical bids",
    fields: [
      { key: "title", label: "Project / bid title", required: true, aliases: ["project", "bid"] },
      { key: "solicitationNumber", label: "Solicitation #", aliases: ["solicitation", "bid number"] },
      { key: "agency", label: "Agency / client", aliases: ["client", "owner"] },
      { key: "serviceLine", label: "Service line" },
      {
        key: "outcome",
        label: "Outcome (awarded/lost/no-bid/submitted)",
        required: true,
        aliases: ["result", "status"],
      },
      { key: "bidValue", label: "Bid value", aliases: ["bid amount", "our bid"] },
      { key: "awardAmount", label: "Award amount" },
      { key: "expectedMarginPct", label: "Expected margin %", aliases: ["margin", "margin %"] },
      { key: "submittedDate", label: "Submitted date", aliases: ["bid date"] },
      { key: "decisionDate", label: "Decision date", aliases: ["award date"] },
      { key: "reason", label: "Win/loss reason", aliases: ["notes"] },
    ],
    validate(row) {
      const errors: string[] = [];
      const title = clean(row.title, 300);
      if (!title) errors.push("title is required");
      const o = (clean(row.outcome) ?? "").toLowerCase().replace(/[\s_-]/g, "");
      const stage: BidStage | null =
        o === "awarded" || o === "won"
          ? "AWARDED"
          : o === "lost"
            ? "LOST"
            : o === "nobid"
              ? "NO_BID"
              : o === "submitted" || o === "pending"
                ? "SUBMITTED"
                : null;
      if (!stage) errors.push(`outcome "${row.outcome ?? ""}" must be awarded, lost, no-bid or submitted`);
      const bidValue = money2(row.bidValue, "bidValue", errors);
      const awardAmount = money2(row.awardAmount, "awardAmount", errors, false);
      if (stage === "AWARDED" && !awardAmount && !bidValue)
        errors.push("awarded bids need awardAmount or bidValue");
      const m = clean(row.expectedMarginPct)?.replace("%", "");
      if (m && (!/^-?\d+(\.\d+)?$/.test(m) || Math.abs(Number(m)) > 100))
        errors.push(`expectedMarginPct "${row.expectedMarginPct}" is invalid`);
      const submittedAt = parseDate(row.submittedDate);
      if (clean(row.submittedDate) && !submittedAt)
        errors.push(`submittedDate "${row.submittedDate}" is invalid`);
      const decidedAt = parseDate(row.decisionDate);
      if (clean(row.decisionDate) && !decidedAt) errors.push(`decisionDate "${row.decisionDate}" is invalid`);
      const sl = enumish(row.serviceLine);
      if (sl && !SERVICE_LINES.includes(sl as ServiceLine))
        errors.push(`serviceLine "${row.serviceLine}" is invalid`);
      if (errors.length) return { ok: false, errors };
      return {
        ok: true,
        value: {
          title,
          solicitationNumber: clean(row.solicitationNumber),
          agencyName: clean(row.agency),
          serviceLine: (sl as ServiceLine) ?? "OTHER",
          stage,
          bidValue,
          awardAmount: stage === "AWARDED" ? (awardAmount ?? bidValue) : null,
          expectedMarginPct: m ?? null,
          submittedAt: stage === "NO_BID" ? null : (submittedAt ?? decidedAt),
          awardedAt: stage === "AWARDED" ? (decidedAt ?? submittedAt) : null,
          closedAt: stage === "SUBMITTED" ? null : (decidedAt ?? submittedAt),
          winLossReason: clean(row.reason),
        } as never,
      };
    },
    dupKey: (v: never) => {
      const b = v as { title: string; solicitationNumber: string | null };
      return `bid|${(b.solicitationNumber ?? "").toLowerCase()}|${b.title.toLowerCase()}`;
    },
    async existingKeys(tx, orgId) {
      const rows = await tx.bid.findMany({
        where: { orgId },
        select: { title: true, solicitationNumber: true },
      });
      return new Set(
        rows.map((b) => `bid|${(b.solicitationNumber ?? "").toLowerCase()}|${b.title.toLowerCase()}`),
      );
    },
    async write(tx, orgId, values, userId) {
      let n = 0;
      for (const v of values as (Prisma.BidUncheckedCreateInput & { stage: BidStage })[]) {
        await tx.bid.create({
          data: {
            ...v,
            orgId,
            isHistorical: true,
            decision: v.stage === "NO_BID" ? "NO_BID" : "BID",
            decisionReason: v.stage === "NO_BID" ? v.winLossReason : null,
            stageChangedAt: (v.closedAt as Date | null) ?? (v.submittedAt as Date | null) ?? new Date(),
            stageHistory: {
              create: [
                { toStage: "DISCOVERED", actorId: userId, reason: "Imported historical bid" },
                ...(v.stage !== "NO_BID"
                  ? [{ fromStage: "DISCOVERED" as const, toStage: "SUBMITTED" as const, actorId: userId }]
                  : []),
                ...(v.stage !== "SUBMITTED"
                  ? [
                      {
                        fromStage: v.stage === "NO_BID" ? ("DISCOVERED" as const) : ("SUBMITTED" as const),
                        toStage: v.stage,
                        actorId: userId,
                        reason: v.winLossReason,
                      },
                    ]
                  : []),
              ],
            },
          },
        });
        n++;
      }
      return n;
    },
  },
  PROJECT_COSTS: {
    entity: "PROJECT_COSTS",
    label: "Project costs",
    fields: [
      {
        key: "projectNumber",
        label: "Project number",
        required: true,
        aliases: ["project", "job", "job number"],
      },
      { key: "date", label: "Date", required: true, aliases: ["txn date", "incurred", "invoice date"] },
      { key: "category", label: "Category", required: true },
      { key: "description", label: "Description", required: true, aliases: ["memo"] },
      { key: "amount", label: "Amount", required: true },
      { key: "vendor", label: "Vendor", aliases: ["payee", "supplier"] },
      { key: "reference", label: "Reference", aliases: ["invoice", "invoice #", "ref"] },
    ],
    validate(row, lookups) {
      const errors: string[] = [];
      const pn = clean(row.projectNumber);
      const projectId = pn ? lookups.projectsByNumber.get(pn.toUpperCase()) : undefined;
      if (!pn) errors.push("projectNumber is required");
      else if (!projectId) errors.push(`project "${pn}" not found`);
      const incurredAt = parseDate(row.date);
      if (!incurredAt) errors.push(`date "${row.date ?? ""}" is invalid`);
      const cat = enumish(row.category);
      const category = cat === "MATERIAL" ? "MATERIALS" : cat;
      if (!category || !(BUDGET_CATEGORIES as readonly string[]).includes(category))
        errors.push(`category "${row.category ?? ""}" must be one of ${BUDGET_CATEGORIES.join(", ")}`);
      const description = clean(row.description, 500);
      if (!description) errors.push("description is required");
      const amount = money2(row.amount, "amount", errors, true);
      if (errors.length) return { ok: false, errors };
      const reference = clean(row.reference, 100);
      return {
        ok: true,
        value: {
          projectId,
          incurredAt,
          category,
          description,
          amount,
          vendor: clean(row.vendor, 200),
          reference,
          source: "IMPORT",
          dedupeKey: `import:${sha256(`${projectId}|${incurredAt!.toISOString().slice(0, 10)}|${amount}|${description!.toLowerCase()}|${reference ?? ""}`).slice(0, 32)}`,
        } as never,
      };
    },
    dupKey: (v: never) => (v as { dedupeKey: string }).dedupeKey,
    async existingKeys(tx, orgId) {
      const rows = await tx.projectCost.findMany({
        where: { project: { orgId }, dedupeKey: { not: null } },
        select: { dedupeKey: true },
      });
      return new Set(rows.map((r) => r.dedupeKey!));
    },
    async write(tx, _orgId, values, userId) {
      const r = await tx.projectCost.createMany({
        data: (values as Prisma.ProjectCostCreateManyInput[]).map((v) => ({ ...v, createdById: userId })),
        skipDuplicates: true,
      });
      return r.count;
    },
  },
};

/** Suggest a column mapping from CSV headers using field keys, labels and aliases. */
export function autoMap(headers: string[], fields: FieldDef[]): Record<string, string> {
  const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "");
  const mapping: Record<string, string> = {};
  for (const f of fields) {
    const candidates = [f.key, f.label, ...(f.aliases ?? [])].map(norm);
    const h = headers.find((hd) => candidates.includes(norm(hd)));
    if (h) mapping[f.key] = h;
  }
  return mapping;
}

export function applyMapping(
  row: Record<string, string>,
  mapping: Record<string, string>,
): Record<string, string | undefined> {
  const out: Record<string, string | undefined> = {};
  for (const [field, header] of Object.entries(mapping)) if (header) out[field] = row[header];
  return out;
}
