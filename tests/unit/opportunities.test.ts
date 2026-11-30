import { describe, expect, it } from "vitest";
import {
  classifySolicitation,
  contentHash,
  dedupeBatch,
  diffOpportunity,
  normalizeImportedOpportunity,
  normalizeNaics,
  normalizeSamOpportunity,
  normalizeState,
  parseDate,
} from "@/server/opportunities/normalize";
import { buildSamUrl, formatSamDate, SamGovProvider } from "@/server/opportunities/sam-provider";
import { backoffDelay, fetchWithRetry, parseRetryAfter } from "@/server/opportunities/http";
import { scoreOpportunity } from "@/server/opportunities/relevance";
import { matchesSavedSearch } from "@/server/opportunities/saved-search";

const samItem = {
  noticeId: "abc123",
  title: "Parking Lot Resurfacing",
  solicitationNumber: "140P5326Q0012",
  fullParentPathName: "INTERIOR, DEPARTMENT OF THE.NATIONAL PARK SERVICE.SER CONTRACTING",
  postedDate: "2026-11-01",
  type: "Combined Synopsis/Solicitation",
  typeOfSetAside: "SBA",
  typeOfSetAsideDescription: "Total Small Business Set-Aside (FAR 19.5)",
  responseDeadLine: "2026-12-15T14:00:00-05:00",
  naicsCode: "237310",
  classificationCode: "Z2LB",
  active: "Yes",
  description: "https://api.sam.gov/prod/opportunities/v1/noticedesc?noticeid=abc123",
  uiLink: "https://sam.gov/opp/abc123/view",
  placeOfPerformance: {
    city: { code: "1", name: "Homestead" },
    state: { code: "FL" },
    zip: "33030",
    country: { code: "USA" },
  },
  pointOfContact: [{ fullName: "Jane CO", email: "jane@example.gov", type: "primary" }],
  resourceLinks: [
    "https://sam.gov/api/prod/opps/v3/opportunities/resources/files/abc/download",
    "not a url",
    null,
  ],
};

describe("SAM.gov normalization", () => {
  it("maps documented fields", () => {
    const o = normalizeSamOpportunity(samItem);
    expect(o).toMatchObject({
      source: "SAM_GOV",
      externalId: "abc123",
      agency: "NATIONAL PARK SERVICE",
      department: "INTERIOR, DEPARTMENT OF THE",
      naicsCode: "237310",
      pscCode: "Z2LB",
      setAsideCode: "SBA",
      popState: "FL",
      popCity: "Homestead",
      active: true,
      solicitationType: "OTHER",
    });
    expect(o.description).toBeNull(); // description is a URL needing api_key
    expect(o.descriptionUrl).toContain("noticedesc");
    expect(o.attachments).toHaveLength(1);
    expect(o.contacts[0]).toMatchObject({ name: "Jane CO", email: "jane@example.gov" });
    expect(o.responseDeadline?.toISOString()).toBe("2026-12-15T19:00:00.000Z");
  });

  it("survives missing and inconsistent upstream data", () => {
    const o = normalizeSamOpportunity({
      noticeId: "x1",
      title: null,
      naicsCode: "null",
      placeOfPerformance: null,
      pointOfContact: null,
      resourceLinks: null,
      active: "No",
      responseDeadLine: "garbage",
      description: "null",
    });
    expect(o.title).toBe("SAM.gov notice x1");
    expect(o.naicsCode).toBeNull();
    expect(o.popState).toBeNull();
    expect(o.active).toBe(false);
    expect(o.responseDeadline).toBeNull();
    expect(o.description).toBeNull();
    expect(o.sourceUrl).toBe("https://sam.gov/opp/x1/view");
  });

  it("rejects records without a noticeId", () => {
    expect(() => normalizeSamOpportunity({ title: "no id" })).toThrow();
  });
});

describe("field normalizers", () => {
  it("parses many date formats safely", () => {
    expect(parseDate("12/05/2026")?.toISOString()).toBe("2026-12-05T12:00:00.000Z");
    expect(parseDate("2026-12-05")?.toISOString()).toBe("2026-12-05T12:00:00.000Z");
    expect(parseDate("2026-12-05 13:30:00")?.toISOString()).toBe("2026-12-05T13:30:00.000Z");
    expect(parseDate("not a date")).toBeNull();
    expect(parseDate("1850-01-01")).toBeNull();
    expect(parseDate("")).toBeNull();
    expect(parseDate("13/45/2026")).toBeNull();
  });
  it("normalizes states and NAICS", () => {
    expect(normalizeState("florida")).toBe("FL");
    expect(normalizeState("US-GA")).toBe("GA");
    expect(normalizeState("XX")).toBeNull();
    expect(normalizeNaics("237310 - Highway")).toBe("237310");
    expect(normalizeNaics("1234567")).toBeNull();
  });
  it("classifies RFP / RFQ / ITB", () => {
    expect(classifySolicitation("Solicitation", "Invitation to Bid for paving")).toBe("ITB");
    expect(classifySolicitation(null, "Repave lot", "RFQ-26-001")).toBe("RFQ");
    expect(classifySolicitation("Request for Proposals", "Design build")).toBe("RFP");
    expect(classifySolicitation("Sources Sought", "Market research")).toBe("SOURCES_SOUGHT");
    expect(classifySolicitation(null, "Something")).toBe("UNKNOWN");
  });
});

describe("dedupe and amendment detection", () => {
  const base = normalizeSamOpportunity(samItem);
  it("content hash is stable and changes on material edits", () => {
    expect(contentHash(base)).toBe(contentHash(normalizeSamOpportunity(samItem)));
    expect(contentHash({ ...base, responseDeadline: new Date("2026-12-22T19:00:00Z") })).not.toBe(
      contentHash(base),
    );
  });
  it("diffs tracked fields for revision history", () => {
    const diff = diffOpportunity(
      { title: base.title, responseDeadline: base.responseDeadline, active: true, naicsCode: "237310" },
      { ...base, responseDeadline: new Date("2026-12-22T19:00:00Z") },
    );
    expect(Object.keys(diff)).toContain("responseDeadline");
    expect(diff).not.toHaveProperty("title");
  });
  it("dedupes a batch by source + externalId, last record wins", () => {
    const out = dedupeBatch([base, { ...base, title: "Updated" }, { ...base, externalId: "other" }]);
    expect(out).toHaveLength(2);
    expect(out.find((o) => o.externalId === "abc123")?.title).toBe("Updated");
  });
});

describe("CSV opportunity import normalization", () => {
  it("reports every row-level problem", () => {
    const r = normalizeImportedOpportunity("BIDNET", {
      title: "",
      responseDeadline: "13/45/2026",
      naicsCode: "abc",
      popState: "Narnia",
      contactEmail: "bad",
      sourceUrl: "ftp://x",
    });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.errors.length).toBeGreaterThanOrEqual(6);
  });
  it("falls back to solicitation number for de-duplication", () => {
    const r = normalizeImportedOpportunity("LOCAL_PORTAL", {
      title: "Sidewalks",
      solicitationNumber: "ITB-26-11",
      popState: "fl",
    });
    expect(r.ok && r.value.externalId).toBe("ITB-26-11");
    expect(r.ok && r.value.solicitationType).toBe("ITB");
    expect(r.ok && r.value.popState).toBe("FL");
  });
});

describe("SAM.gov client", () => {
  const q = { postedFrom: new Date("2026-10-01T00:00:00Z"), postedTo: new Date("2026-11-01T00:00:00Z") };
  it("builds documented query parameters", () => {
    const u = new URL(
      buildSamUrl("https://api.sam.gov/opportunities/v2/search", "KEY", {
        ...q,
        ncode: "237310",
        ptype: ["o", "k"],
        limit: 5000,
      }),
    );
    expect(u.searchParams.get("postedFrom")).toBe("10/01/2026");
    expect(u.searchParams.get("postedTo")).toBe("11/01/2026");
    expect(u.searchParams.get("limit")).toBe("1000");
    expect(u.searchParams.getAll("ptype")).toEqual(["o", "k"]);
    expect(formatSamDate(new Date("2026-01-09T00:00:00Z"))).toBe("01/09/2026");
  });
  it("enforces the one-year window", () => {
    expect(() =>
      buildSamUrl("https://x.test", "K", {
        postedFrom: new Date("2025-01-01"),
        postedTo: new Date("2026-06-01"),
      }),
    ).toThrow(/1 year/);
  });
  it("paginates until all records are fetched", async () => {
    const calls: string[] = [];
    const fetcher = async (url: string) => {
      calls.push(url);
      const offset = Number(new URL(url).searchParams.get("offset"));
      const items = Array.from({ length: offset === 0 ? 2 : 1 }, (_, i) => ({ noticeId: `n${offset + i}` }));
      return new Response(JSON.stringify({ totalRecords: 3, opportunitiesData: items }), { status: 200 });
    };
    const p = new SamGovProvider({ apiKey: "K", baseUrl: "https://x.test/search", fetcher });
    const pages = [];
    for await (const page of p.paginate({ ...q, limit: 2 })) pages.push(page);
    expect(pages.map((x) => x.items.length)).toEqual([2, 1]);
    expect(calls).toHaveLength(2);
  });
  it("retries on 429 honouring Retry-After, and never leaks the api key in errors", async () => {
    let n = 0;
    const slept: number[] = [];
    const fetcher = async () =>
      ++n === 1
        ? new Response("slow down", { status: 429, headers: { "retry-after": "2" } })
        : new Response(JSON.stringify({ totalRecords: 0, opportunitiesData: [] }));
    const p = new SamGovProvider({
      apiKey: "SECRETKEY",
      baseUrl: "https://x.test/search",
      fetcher,
      retry: { sleep: async (ms) => void slept.push(ms) },
    });
    await p.fetchPage(q);
    expect(slept).toEqual([2000]);
    const bad = new SamGovProvider({
      apiKey: "SECRETKEY",
      baseUrl: "https://x.test/search",
      fetcher: async () => new Response("An invalid api_key was supplied", { status: 403 }),
    });
    await expect(bad.fetchPage(q)).rejects.toThrow(/HTTP 403/);
    await expect(bad.fetchPage(q)).rejects.not.toThrow(/SECRETKEY/);
  });
  it("treats 404 'No Data found' as an empty page", async () => {
    const p = new SamGovProvider({
      apiKey: "K",
      baseUrl: "https://x.test/search",
      fetcher: async () => new Response("No Data found", { status: 404 }),
    });
    expect(await p.fetchPage(q)).toEqual({ items: [], totalRecords: 0 });
  });
});

describe("retry helpers", () => {
  it("exponential backoff with jitter stays within bounds", () => {
    for (let a = 0; a < 6; a++) {
      const d = backoffDelay(a, 1000, 60_000, () => 0.5);
      expect(d).toBeLessThanOrEqual(60_000);
      expect(d).toBeGreaterThanOrEqual(Math.min(60_000, 1000 * 2 ** a) / 2);
    }
  });
  it("parses Retry-After seconds and dates", () => {
    expect(parseRetryAfter("5")).toBe(5000);
    expect(parseRetryAfter(new Date(Date.now() + 3000).toUTCString())).toBeGreaterThan(1000);
    expect(parseRetryAfter(null)).toBeNull();
  });
  it("gives up after the retry budget on persistent 5xx", async () => {
    let n = 0;
    await expect(
      fetchWithRetry(
        async () => (n++, new Response("down", { status: 503 })),
        "https://x.test",
        {},
        { retries: 2, sleep: async () => {} },
      ),
    ).rejects.toThrow(/503/);
    expect(n).toBe(3);
  });
  it("retries network errors", async () => {
    let n = 0;
    const res = await fetchWithRetry(
      async () => {
        if (n++ < 2) throw new Error("ECONNRESET");
        return new Response("ok");
      },
      "https://x.test",
      {},
      { retries: 3, sleep: async () => {} },
    );
    expect(await res.text()).toBe("ok");
  });
});

describe("relevance scoring", () => {
  const profile = {
    naicsCodes: ["237310"],
    pscCodes: ["Z2"],
    keywords: ["asphalt", "paving"],
    serviceStates: ["FL"],
    socioEconomicStatuses: ["SMALL_BUSINESS"],
  };
  const now = new Date("2026-11-01T00:00:00Z");
  it("explains every factor and sums to the score", () => {
    const r = scoreOpportunity(
      {
        title: "Asphalt paving of lot",
        naicsCode: "237310",
        pscCode: "Z2LB",
        popState: "FL",
        setAsideCode: "SBA",
        setAside: "Small business",
        responseDeadline: new Date("2026-12-01"),
      },
      profile,
      now,
    );
    expect(r.score).toBe(90); // 2 of 4 keywords → 10/20 keyword points
    expect(r.factors.find((f) => f.key === "keywords")?.points).toBe(10);
    expect(r.factors.reduce((s, f) => s + f.points, 0)).toBe(r.score);
    expect(r.factors.every((f) => f.detail.length > 0)).toBe(true);
  });
  it("scores poor fits low and never exceeds bounds", () => {
    const r = scoreOpportunity(
      {
        title: "Janitorial services",
        naicsCode: "561720",
        popState: "WA",
        setAsideCode: "8A",
        responseDeadline: new Date("2026-10-01"),
      },
      profile,
      now,
    );
    expect(r.score).toBeLessThan(20);
    expect(r.factors.find((f) => f.key === "time")?.detail).toMatch(/passed/);
  });
  it("gives partial NAICS credit for the same industry group", () => {
    const r = scoreOpportunity({ title: "x", naicsCode: "237390" }, profile, now);
    expect(r.factors.find((f) => f.key === "naics")?.points).toBe(20);
  });
});

describe("saved search matching", () => {
  const o = {
    title: "Asphalt resurfacing",
    description: null,
    solicitationNumber: "S1",
    agency: "National Park Service",
    department: null,
    popState: "FL",
    naicsCode: "237310",
    setAside: null,
    setAsideCode: null,
    responseDeadline: new Date("2026-11-20"),
    source: "SAM_GOV",
  };
  const now = new Date("2026-11-01");
  it("applies filters like the search page", () => {
    expect(matchesSavedSearch(o, { state: "fl", naics: "2373", deadline: "30" }, now)).toBe(true);
    expect(matchesSavedSearch(o, { deadline: "7" }, now)).toBe(false);
    expect(matchesSavedSearch(o, { q: "asphalt park" }, now)).toBe(true);
    expect(matchesSavedSearch(o, { setAside: "8a" }, now)).toBe(false);
    expect(matchesSavedSearch(o, { setAside: "none", agency: "park" }, now)).toBe(true);
  });
});
