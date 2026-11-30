import type { FetchLike } from "../opportunities/http";

/** Injectable fetch for integration adapters (tests replace it; production uses global fetch). */
let impl: FetchLike = (input, init) => fetch(input, init);

export function integrationFetch(input: string, init?: RequestInit) {
  return impl(input, init);
}

export function setIntegrationFetch(f: FetchLike | null) {
  impl = f ?? ((input, init) => fetch(input, init));
}

export async function jsonOrThrow<T>(res: Response, label: string): Promise<T> {
  const text = await res.text();
  if (!res.ok) {
    let detail = text.slice(0, 300);
    try {
      const j = JSON.parse(text) as Record<string, unknown>;
      detail = String(
        j.error_description ?? j.error ?? (j.Fault ? JSON.stringify(j.Fault).slice(0, 300) : detail),
      );
    } catch {
      /* not json */
    }
    throw new Error(`${label} failed (HTTP ${res.status}): ${detail}`);
  }
  return (text ? JSON.parse(text) : {}) as T;
}
