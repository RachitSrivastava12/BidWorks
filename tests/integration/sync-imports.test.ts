import { beforeAll, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { encrypt } from "@/lib/crypto";
import { runSamSync, computeSyncWindow } from "@/server/opportunities/sync";
import { commitImport, createImportPreview, updateImportMapping } from "@/server/imports/service";
import { makeOrg, type Org } from "../support/fixtures";

let A: Org;
const window = { from: new Date("2026-10-01T00:00:00Z"), to: new Date("2026-11-01T00:00:00Z") };
const item = (id: string, over: Record<string, unknown> = {}) => ({
  noticeId: id,
  title: `Asphalt paving ${id}`,
  solicitationNumber: `SOL-${id}`,
  naicsCode: "237310",
  responseDeadLine: "2099-01-15",
  active: "Yes",
  placeOfPerformance: { state: { code: "FL" } },
  ...over,
});

function samFetcher(pages: unknown[][]) {
  const calls: string[] = [];
  const fetcher = async (url: string) => {
    calls.push(url);
    const offset = Number(new URL(url).searchParams.get("offset"));
    const all = pages.flat();
    return new Response(
      JSON.stringify({ totalRecords: all.length, opportunitiesData: all.slice(offset, offset + 1000) }),
      { status: 200 },
    );
  };
  return { fetcher, calls };
}

beforeAll(async () => {
  A = await makeOrg("Sync");
  await db.providerConfig.create({
    data: { orgId: A.orgId, source: "SAM_GOV", enabled: true, encryptedApiKey: encrypt("TEST-KEY") },
  });
});

describe("SAM.gov synchronization", () => {
  it("creates, dedupes, records amendments and history", async () => {
    const f1 = samFetcher([[item("n1"), item("n2"), item("n2"), { title: "bad record with no id" }]]);
    const run1 = await runSamSync(A.orgId, { trigger: "MANUAL", fetcher: f1.fetcher, window });
    expect(run1).toMatchObject({ status: "PARTIAL", fetched: 4, created: 2, failed: 1 });
    expect(new URL(f1.calls[0]!).searchParams.get("api_key")).toBe("TEST-KEY");
    expect(await db.opportunity.count({ where: { orgId: A.orgId, source: "SAM_GOV" } })).toBe(2);

    const f2 = samFetcher([[item("n1"), item("n2", { responseDeadLine: "2099-02-01" }), item("n3")]]);
    const run2 = await runSamSync(A.orgId, { trigger: "SCHEDULED", fetcher: f2.fetcher, window });
    expect(run2).toMatchObject({ status: "SUCCEEDED", created: 1, updated: 1, unchanged: 1 });
    const n2 = await db.opportunity.findFirstOrThrow({
      where: { orgId: A.orgId, externalId: "n2" },
      include: { revisions: true },
    });
    expect(n2.version).toBe(2);
    expect(n2.revisions[0]!.changes).toHaveProperty("responseDeadline");
    const runs = await db.opportunitySyncRun.findMany({ where: { orgId: A.orgId } });
    expect(runs).toHaveLength(2);
    // matching new opportunities produce exactly one automation event each
    expect(
      await db.automationEvent.count({ where: { orgId: A.orgId, trigger: "NEW_MATCHING_OPPORTUNITY" } }),
    ).toBe(3);
  });

  it("computes incremental windows from the last successful run", async () => {
    const w = await computeSyncWindow(A.orgId, "SAM_GOV", new Date("2026-11-05T00:00:00Z"));
    expect(w.from.toISOString()).toBe("2026-10-31T00:00:00.000Z"); // last windowTo minus 1-day overlap
  });

  it("retries rate limits and records failures without advancing the cursor", async () => {
    let n = 0;
    const flaky = async () =>
      ++n === 1
        ? new Response("rate", { status: 429, headers: { "retry-after": "0" } })
        : new Response(JSON.stringify({ totalRecords: 0, opportunitiesData: [] }));
    const ok = await runSamSync(A.orgId, {
      trigger: "MANUAL",
      fetcher: flaky,
      window,
      retry: { sleep: async () => {} },
    });
    expect(ok.status).toBe("SUCCEEDED");
    expect(n).toBe(2);

    const failing = await runSamSync(A.orgId, {
      trigger: "SCHEDULED",
      fetcher: async () => new Response("boom", { status: 500 }),
      window,
      retry: { retries: 1, sleep: async () => {} },
    });
    expect(failing.status).toBe("FAILED");
    expect(failing.error).toMatch(/HTTP 500/);
    expect(failing.error).not.toContain("TEST-KEY");
    expect(failing.windowTo).toBeNull();
    expect(await db.notification.count({ where: { orgId: A.orgId, type: "SYNC_FAILED" } })).toBeGreaterThan(
      0,
    );
  });

  it("refuses to run without an API key and prevents concurrent runs", async () => {
    const B = await makeOrg("NoKey");
    await expect(runSamSync(B.orgId, { trigger: "MANUAL", window })).rejects.toThrow(/API key/);
    await db.opportunitySyncRun.create({
      data: { orgId: A.orgId, source: "SAM_GOV", trigger: "MANUAL", status: "RUNNING" },
    });
    await expect(
      runSamSync(A.orgId, { trigger: "MANUAL", window, fetcher: samFetcher([[]]).fetcher }),
    ).rejects.toThrow(/already running/);
    await db.opportunitySyncRun.updateMany({
      where: { orgId: A.orgId, status: "RUNNING" },
      data: { status: "FAILED" },
    });
  });
});

describe("CSV import", () => {
  const csv = [
    "Company Name,E-mail,Phone,State,Trade",
    "Acme Striping,acme@test.example,9545550101,fl,Striping;Signage",
    "Bad Email Co,not-an-email,,FL,",
    ",missing@test.example,,,",
    "acme striping,dupe@test.example,,FL,",
    "Gulf Pipe,,,Narnia,Drainage",
  ].join("\n");

  it("previews with auto-mapping, row-level errors and duplicate detection without writing", async () => {
    const job = await createImportPreview(A.ESTIMATOR, {
      entity: "SUBCONTRACTORS",
      fileName: "subs.csv",
      text: csv,
    });
    expect(job.mapping).toMatchObject({ name: "Company Name", email: "E-mail", trades: "Trade" });
    expect(job).toMatchObject({
      totalRows: 5,
      validRows: 1,
      invalidRows: 3,
      duplicateRows: 1,
      status: "PREVIEW",
    });
    expect(await db.company.count({ where: { orgId: A.orgId, type: "SUBCONTRACTOR" } })).toBe(0);
    const errors = job.rowErrors as { row: number; status: string; errors: string[] }[];
    expect(errors.find((e) => e.row === 2)?.errors.join()).toMatch(/email/);
    expect(errors.find((e) => e.row === 5)?.errors.join()).toMatch(/state/);
    expect(errors.find((e) => e.status === "duplicate")?.errors.join()).toMatch(/row 1/);
  });

  it("requires acknowledgement of invalid rows, then writes valid rows transactionally with normalization", async () => {
    const job = await createImportPreview(A.ESTIMATOR, {
      entity: "SUBCONTRACTORS",
      fileName: "subs.csv",
      text: csv,
    });
    await expect(commitImport(A.ESTIMATOR, job.id, false)).rejects.toThrow(/invalid/);
    const done = await commitImport(A.ESTIMATOR, job.id, true);
    expect(done).toMatchObject({ status: "COMMITTED", createdCount: 1 });
    const c = await db.company.findFirstOrThrow({ where: { orgId: A.orgId, name: "Acme Striping" } });
    expect(c).toMatchObject({ phone: "(954) 555-0101", state: "FL", trades: ["Striping", "Signage"] });
    await expect(commitImport(A.ESTIMATOR, job.id, true)).rejects.toThrow(/already committed/);
    // re-importing the same file now reports the record as existing
    const again = await createImportPreview(A.ESTIMATOR, {
      entity: "SUBCONTRACTORS",
      fileName: "subs.csv",
      text: csv,
    });
    expect((again.rowErrors as { status: string }[]).some((e) => e.status === "existing")).toBe(true);
  });

  it("supports remapping and blocks commits with unmapped required columns", async () => {
    const job = await createImportPreview(A.FINANCE, {
      entity: "COST_CODES",
      fileName: "codes.csv",
      text: "Item,Desc,Cat,UOM,Price\n99-1,Thing,materials,EA,$12.50\n",
    });
    await expect(commitImport(A.FINANCE, job.id, false)).rejects.toThrow(/Map required columns/);
    await updateImportMapping(A.FINANCE, job.id, {
      code: "Item",
      description: "Desc",
      category: "Cat",
      unit: "UOM",
      unitCost: "Price",
    });
    const done = await commitImport(A.FINANCE, job.id, false);
    expect(done.createdCount).toBe(1);
    expect(
      (
        await db.costCode.findFirstOrThrow({ where: { orgId: A.orgId, code: "99-1" } })
      ).defaultUnitCost.toString(),
    ).toBe("12.5");
  });

  it("imports opportunities as import-only sources and updates existing ones as amendments", async () => {
    const text =
      "Solicitation #,Title,Agency,Due Date,State,NAICS\nITB-1,County paving,Example County,12/31/2099,FL,237310\nITB-2,,Example County,12/31/2099,FL,237310\n";
    const job = await createImportPreview(A.ESTIMATOR, {
      entity: "OPPORTUNITIES",
      fileName: "bidnet.csv",
      text,
      source: "BIDNET",
    });
    expect(job).toMatchObject({ validRows: 1, invalidRows: 1 });
    await commitImport(A.ESTIMATOR, job.id, true);
    const o = await db.opportunity.findFirstOrThrow({
      where: { orgId: A.orgId, source: "BIDNET", externalId: "ITB-1" },
    });
    expect(o.solicitationType).toBe("ITB");
    const amend = await createImportPreview(A.ESTIMATOR, {
      entity: "OPPORTUNITIES",
      fileName: "bidnet2.csv",
      text: text.replace("12/31/2099", "01/15/2100").split("\n").slice(0, 2).join("\n"),
      source: "BIDNET",
    });
    await commitImport(A.ESTIMATOR, amend.id, false);
    expect((await db.opportunity.findUniqueOrThrow({ where: { id: o.id } })).version).toBe(2);
    await expect(
      createImportPreview(A.ESTIMATOR, {
        entity: "OPPORTUNITIES",
        fileName: "x.csv",
        text,
        source: "SAM_GOV",
      }),
    ).rejects.toThrow(/SAM.gov/);
  });

  it("viewers cannot import", async () => {
    await expect(
      createImportPreview(A.VIEWER, { entity: "CONTACTS", fileName: "c.csv", text: "a\n1" }),
    ).rejects.toThrow(/permission/);
  });
});
