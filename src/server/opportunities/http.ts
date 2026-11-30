export type FetchLike = (input: string, init?: RequestInit) => Promise<Response>;

export class HttpError extends Error {
  constructor(
    message: string,
    public readonly status: number,
    public readonly retryable: boolean,
  ) {
    super(message);
    this.name = "HttpError";
  }
}

export interface RetryOptions {
  retries?: number;
  baseDelayMs?: number;
  maxDelayMs?: number;
  sleep?: (ms: number) => Promise<void>;
  onRetry?: (info: { attempt: number; delayMs: number; error: unknown }) => void;
}

export const defaultSleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

/** Exponential backoff with full jitter; honours Retry-After on 429/503. */
export function backoffDelay(attempt: number, base: number, max: number, random = Math.random): number {
  const exp = Math.min(max, base * 2 ** attempt);
  return Math.round(exp / 2 + random() * (exp / 2));
}

export function parseRetryAfter(header: string | null, now = Date.now()): number | null {
  if (!header) return null;
  const secs = Number(header);
  if (Number.isFinite(secs)) return Math.max(0, secs * 1000);
  const date = Date.parse(header);
  return Number.isNaN(date) ? null : Math.max(0, date - now);
}

export async function fetchWithRetry(
  fetcher: FetchLike,
  url: string,
  init: RequestInit & { timeoutMs?: number },
  opts: RetryOptions = {},
): Promise<Response> {
  const { retries = 4, baseDelayMs = 1000, maxDelayMs = 60_000, sleep = defaultSleep } = opts;
  const { timeoutMs = 30_000, ...requestInit } = init;
  for (let attempt = 0; ; attempt++) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    let res: Response;
    try {
      res = await fetcher(url, { ...requestInit, signal: controller.signal });
    } catch (err) {
      // network error or timeout → retryable
      if (attempt >= retries) throw err instanceof Error ? err : new Error("Request failed");
      const delayMs = backoffDelay(attempt, baseDelayMs, maxDelayMs);
      opts.onRetry?.({ attempt: attempt + 1, delayMs, error: err });
      await sleep(delayMs);
      continue;
    } finally {
      clearTimeout(timer);
    }
    if (res.ok) return res;
    const retryable = res.status === 429 || res.status >= 500;
    const body = (await res.text().catch(() => "")).slice(0, 300);
    const err = new HttpError(`HTTP ${res.status}${body ? `: ${body}` : ""}`, res.status, retryable);
    if (!retryable || attempt >= retries) throw err;
    const retryAfter = parseRetryAfter(res.headers.get("retry-after"));
    const delayMs = Math.min(maxDelayMs, retryAfter ?? backoffDelay(attempt, baseDelayMs, maxDelayMs));
    opts.onRetry?.({ attempt: attempt + 1, delayMs, error: err });
    await sleep(delayMs);
  }
}
