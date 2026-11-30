import { z } from "zod";
import { redactUrl } from "@/lib/logger";
import { fetchWithRetry, HttpError, type FetchLike, type RetryOptions } from "./http";
import type { FetchPage } from "./types";

/**
 * SAM.gov Get Opportunities Public API v2 client.
 * Docs: https://open.gsa.gov/api/get-opportunities-public-api/
 *  - postedFrom / postedTo are required, MM/dd/yyyy, at most 1 year apart
 *  - limit 1..1000, offset paginates
 *  - api_key query parameter (never logged; URLs are redacted)
 */
export const SAM_MAX_LIMIT = 1000;
export const SAM_MAX_WINDOW_DAYS = 364;

export function formatSamDate(d: Date): string {
  const mm = String(d.getUTCMonth() + 1).padStart(2, "0");
  const dd = String(d.getUTCDate()).padStart(2, "0");
  return `${mm}/${dd}/${d.getUTCFullYear()}`;
}

export interface SamQuery {
  postedFrom: Date;
  postedTo: Date;
  limit?: number;
  offset?: number;
  ncode?: string;
  ptype?: string[];
  state?: string;
  typeOfSetAside?: string;
  title?: string;
}

const responseSchema = z
  .object({
    totalRecords: z.coerce.number().int().nonnegative().default(0),
    opportunitiesData: z.array(z.unknown()).nullable().optional(),
  })
  .passthrough();

export function buildSamUrl(baseUrl: string, apiKey: string, q: SamQuery): string {
  const days = (q.postedTo.getTime() - q.postedFrom.getTime()) / 86_400_000;
  if (days < 0) throw new RangeError("postedFrom must be before postedTo");
  if (days > SAM_MAX_WINDOW_DAYS + 1) throw new RangeError("SAM.gov date range must be within 1 year");
  const u = new URL(baseUrl);
  u.searchParams.set("api_key", apiKey);
  u.searchParams.set("postedFrom", formatSamDate(q.postedFrom));
  u.searchParams.set("postedTo", formatSamDate(q.postedTo));
  u.searchParams.set("limit", String(Math.min(SAM_MAX_LIMIT, Math.max(1, q.limit ?? SAM_MAX_LIMIT))));
  u.searchParams.set("offset", String(Math.max(0, q.offset ?? 0)));
  if (q.ncode) u.searchParams.set("ncode", q.ncode);
  if (q.state) u.searchParams.set("state", q.state);
  if (q.typeOfSetAside) u.searchParams.set("typeOfSetAside", q.typeOfSetAside);
  if (q.title) u.searchParams.set("title", q.title);
  for (const p of q.ptype ?? []) u.searchParams.append("ptype", p);
  return u.toString();
}

export class SamGovProvider {
  constructor(
    private readonly opts: { apiKey: string; baseUrl: string; fetcher?: FetchLike; retry?: RetryOptions },
  ) {
    if (!opts.apiKey) throw new Error("SAM.gov API key is not configured");
  }

  async fetchPage(q: SamQuery): Promise<FetchPage> {
    const url = buildSamUrl(this.opts.baseUrl, this.opts.apiKey, q);
    let res: Response;
    try {
      res = await fetchWithRetry(
        this.opts.fetcher ?? fetch,
        url,
        { headers: { Accept: "application/json" }, timeoutMs: 45_000 },
        this.opts.retry,
      );
    } catch (err) {
      if (err instanceof HttpError && err.status === 404) return { items: [], totalRecords: 0 }; // "No Data found"
      const msg =
        err instanceof Error ? err.message.replaceAll(this.opts.apiKey, "REDACTED") : "request failed";
      throw new Error(`SAM.gov request failed (${redactUrl(url)}): ${msg}`);
    }
    const json: unknown = await res.json().catch(() => {
      throw new Error("SAM.gov returned a non-JSON response");
    });
    const parsed = responseSchema.safeParse(json);
    if (!parsed.success) throw new Error("SAM.gov response did not match the expected shape");
    return { items: parsed.data.opportunitiesData ?? [], totalRecords: parsed.data.totalRecords };
  }

  /** Iterate all pages within the window. */
  async *paginate(
    q: Omit<SamQuery, "offset">,
    maxPages = 20,
  ): AsyncGenerator<{ page: number; items: unknown[]; totalRecords: number }> {
    const limit = q.limit ?? SAM_MAX_LIMIT;
    let offset = 0;
    for (let page = 0; page < maxPages; page++) {
      const r = await this.fetchPage({ ...q, limit, offset });
      yield { page, items: r.items, totalRecords: r.totalRecords };
      offset += r.items.length;
      if (r.items.length < limit || offset >= r.totalRecords) return;
    }
  }
}
