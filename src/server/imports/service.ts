import type { ImportEntity, OpportunitySource, Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { parseCsv } from "@/lib/csv";
import { AppError, ConflictError, NotFoundError } from "@/lib/errors";
import { actorId, assertCan, type Ctx } from "../context";
import { audit } from "../audit";
import { upsertOpportunities } from "../opportunities/sync";
import { dispatchEvent } from "../automation/events";
import { notifySavedSearchMatches } from "../opportunities/saved-search";
import { applyMapping, autoMap, SPECS, type Lookups } from "./specs";
import type { NormalizedOpportunity } from "../opportunities/types";

export const MAX_IMPORT_BYTES = 5 * 1024 * 1024;
export const MAX_IMPORT_ROWS = 10_000;

export interface RowReport {
  row: number; // 1-based data row (header = row 1 in the file, so file line = row + 1)
  status: "valid" | "invalid" | "duplicate" | "existing";
  errors: string[];
  key?: string;
  data?: Record<string, string | undefined>;
}

async function lookups(orgId: string): Promise<Lookups> {
  const [companies, projects] = await Promise.all([
    db.company.findMany({ where: { orgId }, select: { id: true, name: true } }),
    db.project.findMany({ where: { orgId }, select: { id: true, number: true } }),
  ]);
  return {
    companiesByName: new Map(companies.map((c) => [c.name.toLowerCase(), c.id])),
    projectsByNumber: new Map(projects.map((p) => [p.number.toUpperCase(), p.id])),
  };
}

/** Validate every row against the mapping. Nothing is written. */
export async function analyze(
  orgId: string,
  entity: ImportEntity,
  text: string,
  mapping: Record<string, string>,
  options: Record<string, unknown>,
) {
  const spec = SPECS[entity];
  const parsed = parseCsv(text);
  if (parsed.rows.length > MAX_IMPORT_ROWS)
    throw new AppError(`Files are limited to ${MAX_IMPORT_ROWS} rows`, "VALIDATION", 422);
  const missingRequired = spec.fields.filter((f) => f.required && !mapping[f.key]).map((f) => f.label);
  const lk = await lookups(orgId);
  const existing = await spec.existingKeys(db, orgId, options);
  const seen = new Map<string, number>();
  const reports: RowReport[] = [];
  const values: unknown[] = [];
  parsed.rows.forEach((raw, i) => {
    const row = applyMapping(raw, mapping);
    const res = spec.validate(row, lk, options);
    if (!res.ok) {
      reports.push({ row: i + 1, status: "invalid", errors: res.errors, data: row });
      return;
    }
    const key = spec.dupKey(res.value);
    if (seen.has(key)) {
      reports.push({
        row: i + 1,
        status: "duplicate",
        errors: [`Duplicate of row ${seen.get(key)} in this file`],
        key,
        data: row,
      });
      return;
    }
    seen.set(key, i + 1);
    if (existing.has(key)) {
      reports.push({
        row: i + 1,
        status: "existing",
        errors: [
          entity === "OPPORTUNITIES"
            ? "Already exists — will be updated as an amendment"
            : "Already exists — will be skipped",
        ],
        key,
        data: row,
      });
      if (entity === "OPPORTUNITIES") values.push(res.value);
      return;
    }
    reports.push({ row: i + 1, status: "valid", errors: [], key });
    values.push(res.value);
  });
  const count = (s: RowReport["status"]) => reports.filter((r) => r.status === s).length;
  return {
    headers: parsed.headers,
    parseErrors: parsed.errors,
    missingRequired,
    reports,
    values,
    totals: {
      total: parsed.rows.length,
      valid: count("valid"),
      invalid: count("invalid"),
      duplicate: count("duplicate"),
      existing: count("existing"),
    },
  };
}

export async function createImportPreview(
  ctx: Ctx,
  input: { entity: ImportEntity; fileName: string; text: string; source?: OpportunitySource },
) {
  assertCan(ctx, "import:run");
  if (Buffer.byteLength(input.text) > MAX_IMPORT_BYTES)
    throw new AppError("CSV files are limited to 5 MB", "VALIDATION", 422);
  if (!input.text.trim()) throw new AppError("The file is empty", "VALIDATION", 422);
  const spec = SPECS[input.entity];
  const { headers } = parseCsv(input.text);
  if (!headers.length) throw new AppError("Could not read a header row", "VALIDATION", 422);
  const mapping = autoMap(headers, spec.fields);
  const options = input.entity === "OPPORTUNITIES" ? { source: input.source ?? "MANUAL" } : {};
  if (options.source === "SAM_GOV" || options.source === "SAMPLE")
    throw new AppError("CSV imports cannot be labeled as SAM.gov or sample data", "VALIDATION", 422);
  const a = await analyze(ctx.orgId, input.entity, input.text, mapping, options);
  return db.importJob.create({
    data: {
      orgId: ctx.orgId,
      entity: input.entity,
      fileName: input.fileName.slice(0, 200),
      sourceText: input.text,
      mapping,
      options,
      totalRows: a.totals.total,
      validRows: a.totals.valid,
      invalidRows: a.totals.invalid,
      duplicateRows: a.totals.duplicate + a.totals.existing,
      rowErrors: a.reports
        .filter((r) => r.status !== "valid")
        .slice(0, 2000) as unknown as Prisma.InputJsonValue,
      createdById: actorId(ctx),
    },
  });
}

async function getJob(ctx: Ctx, id: string) {
  const job = await db.importJob.findFirst({ where: { id, orgId: ctx.orgId } });
  if (!job) throw new NotFoundError("Import");
  return job;
}

export async function updateImportMapping(ctx: Ctx, id: string, mapping: Record<string, string>) {
  assertCan(ctx, "import:run");
  const job = await getJob(ctx, id);
  if (job.status !== "PREVIEW") throw new ConflictError("This import was already committed");
  const spec = SPECS[job.entity];
  const allowed = new Set(spec.fields.map((f) => f.key));
  const clean = Object.fromEntries(Object.entries(mapping).filter(([k, v]) => allowed.has(k) && v));
  const a = await analyze(
    ctx.orgId,
    job.entity,
    job.sourceText,
    clean,
    job.options as Record<string, unknown>,
  );
  return db.importJob.update({
    where: { id: job.id },
    data: {
      mapping: clean,
      totalRows: a.totals.total,
      validRows: a.totals.valid,
      invalidRows: a.totals.invalid,
      duplicateRows: a.totals.duplicate + a.totals.existing,
      rowErrors: a.reports
        .filter((r) => r.status !== "valid")
        .slice(0, 2000) as unknown as Prisma.InputJsonValue,
    },
  });
}

export async function getImportPreview(ctx: Ctx, id: string) {
  const job = await getJob(ctx, id);
  const a = await analyze(
    ctx.orgId,
    job.entity,
    job.sourceText,
    job.mapping as Record<string, string>,
    job.options as Record<string, unknown>,
  );
  return { job, spec: SPECS[job.entity], analysis: a };
}

/**
 * Commit valid rows in a single transaction. Invalid and duplicate rows are never silently
 * discarded: they remain listed on the import record, and committing with invalid rows requires
 * the user to explicitly acknowledge that those rows will not be imported.
 */
export async function commitImport(ctx: Ctx, id: string, acknowledgeInvalid: boolean) {
  assertCan(ctx, "import:run");
  const job = await getJob(ctx, id);
  if (job.status !== "PREVIEW") throw new ConflictError("This import was already committed");
  const options = job.options as Record<string, unknown>;
  const a = await analyze(
    ctx.orgId,
    job.entity,
    job.sourceText,
    job.mapping as Record<string, string>,
    options,
  );
  if (a.missingRequired.length)
    throw new AppError(`Map required columns first: ${a.missingRequired.join(", ")}`, "VALIDATION", 422);
  if (a.totals.invalid > 0 && !acknowledgeInvalid)
    throw new AppError(
      `${a.totals.invalid} row(s) are invalid. Fix the file or confirm that invalid rows will be excluded.`,
      "NEEDS_ACK",
      422,
    );
  if (!a.values.length) throw new AppError("There are no valid rows to import", "VALIDATION", 422);
  let created = 0;
  let eventIds: string[] = [];
  if (job.entity === "OPPORTUNITIES") {
    const stats = await upsertOpportunities(ctx.orgId, a.values as NormalizedOpportunity[]);
    if (stats.failed)
      throw new AppError(`Import failed: ${stats.errors.slice(0, 3).join("; ")}`, "IMPORT_FAILED", 422);
    created = stats.created + stats.updated;
    eventIds = stats.newMatchEventIds;
    await notifySavedSearchMatches(ctx.orgId, stats.createdIds);
    await db.opportunitySyncRun.create({
      data: {
        orgId: ctx.orgId,
        source: (options.source as OpportunitySource) ?? "MANUAL",
        trigger: "IMPORT",
        status: "SUCCEEDED",
        fetched: a.values.length,
        created: stats.created,
        updated: stats.updated,
        unchanged: stats.unchanged,
        triggeredById: actorId(ctx),
        details: { importJobId: job.id, fileName: job.fileName },
        finishedAt: new Date(),
      },
    });
  } else {
    created = await db.$transaction(
      (tx) => SPECS[job.entity].write(tx, ctx.orgId, a.values as never[], actorId(ctx), options),
      { timeout: 60_000 },
    );
  }
  const updated = await db.importJob.update({
    where: { id: job.id },
    data: {
      status: "COMMITTED",
      committedAt: new Date(),
      createdCount: created,
      validRows: a.totals.valid,
      invalidRows: a.totals.invalid,
      duplicateRows: a.totals.duplicate + a.totals.existing,
      rowErrors: a.reports
        .filter((r) => r.status !== "valid")
        .slice(0, 2000) as unknown as Prisma.InputJsonValue,
    },
  });
  await audit(ctx, "import.committed", "ImportJob", job.id, {
    entity: job.entity,
    created,
    invalid: a.totals.invalid,
  });
  for (const e of eventIds) await dispatchEvent(e);
  return updated;
}
