import { lookup } from "node:dns/promises";
import { isIP } from "node:net";
import { hmacSha256, safeEqual } from "@/lib/crypto";

// ── Signatures ────────────────────────────────────────────────────────────────
// Header:  BidWorks-Signature: t=<unix seconds>,v1=<hex HMAC-SHA256(secret, `${t}.${rawBody}`)>
export const SIGNATURE_HEADER = "BidWorks-Signature";
export const DEFAULT_TOLERANCE_SECONDS = 300;

export function signPayload(
  secret: string,
  rawBody: string,
  timestamp = Math.floor(Date.now() / 1000),
): string {
  return `t=${timestamp},v1=${hmacSha256(secret, `${timestamp}.${rawBody}`)}`;
}

/** Verify a signature header (receiver side; also used in tests and docs). */
export function verifySignature(
  secret: string,
  rawBody: string,
  header: string | null | undefined,
  opts: { toleranceSeconds?: number; now?: number } = {},
): { ok: true } | { ok: false; reason: string } {
  if (!header) return { ok: false, reason: "missing signature header" };
  const parts = Object.fromEntries(
    header.split(",").map((p) => {
      const i = p.indexOf("=");
      return [p.slice(0, i).trim(), p.slice(i + 1).trim()];
    }),
  );
  const t = Number(parts.t);
  if (!Number.isInteger(t) || !parts.v1) return { ok: false, reason: "malformed signature header" };
  const now = opts.now ?? Math.floor(Date.now() / 1000);
  if (Math.abs(now - t) > (opts.toleranceSeconds ?? DEFAULT_TOLERANCE_SECONDS))
    return { ok: false, reason: "timestamp outside tolerance" };
  const expected = hmacSha256(secret, `${t}.${rawBody}`);
  return safeEqual(expected, parts.v1) ? { ok: true } : { ok: false, reason: "signature mismatch" };
}

// ── SSRF protection ──────────────────────────────────────────────────────────
function ipv4ToInt(ip: string): number {
  return ip.split(".").reduce((acc, o) => (acc << 8) + Number(o), 0) >>> 0;
}

const BLOCKED_V4: [string, number][] = [
  ["0.0.0.0", 8],
  ["10.0.0.0", 8],
  ["100.64.0.0", 10],
  ["127.0.0.0", 8],
  ["169.254.0.0", 16],
  ["172.16.0.0", 12],
  ["192.0.0.0", 24],
  ["192.0.2.0", 24],
  ["192.88.99.0", 24],
  ["192.168.0.0", 16],
  ["198.18.0.0", 15],
  ["198.51.100.0", 24],
  ["203.0.113.0", 24],
  ["224.0.0.0", 4],
  ["240.0.0.0", 4],
];

export function isPrivateAddress(ip: string): boolean {
  const v = isIP(ip);
  if (v === 4) {
    const n = ipv4ToInt(ip);
    return BLOCKED_V4.some(([base, bits]) => {
      const mask = bits === 0 ? 0 : (~0 << (32 - bits)) >>> 0;
      return (n & mask) === (ipv4ToInt(base) & mask);
    });
  }
  if (v === 6) {
    const lower = ip.toLowerCase().replace(/^\[|\]$/g, "");
    if (lower === "::" || lower === "::1") return true;
    const mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/.exec(lower);
    if (mapped) return isPrivateAddress(mapped[1]!);
    if (/^::ffff:[0-9a-f]{1,4}:[0-9a-f]{1,4}$/.test(lower)) return true; // hex-form mapped v4 — reject
    const first = parseInt(lower.split(":")[0] || "0", 16);
    if ((first & 0xfe00) === 0xfc00) return true; // fc00::/7 unique local
    if ((first & 0xffc0) === 0xfe80) return true; // fe80::/10 link-local
    if ((first & 0xff00) === 0xff00) return true; // multicast
    if (lower.startsWith("2001:db8")) return true; // documentation
    if (lower.startsWith("64:ff9b")) return true; // NAT64 can reach v4 private space
    return false;
  }
  return true; // not an IP → treat as unsafe
}

const ALLOWED_PORTS = new Set(["", "443", "80", "8443", "8080"]);

export interface UrlCheckOptions {
  allowPrivate?: boolean;
  resolver?: (host: string) => Promise<{ address: string }[]>;
}

/** Static validation of a webhook URL (scheme, credentials, port, literal IPs, hostnames). */
export function validateWebhookUrlShape(
  raw: string,
  opts: UrlCheckOptions = {},
): { ok: true; url: URL } | { ok: false; reason: string } {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return { ok: false, reason: "Not a valid URL" };
  }
  if (url.protocol !== "https:" && !(opts.allowPrivate && url.protocol === "http:"))
    return { ok: false, reason: "Webhook URLs must use https" };
  if (url.username || url.password) return { ok: false, reason: "Credentials in URLs are not allowed" };
  if (!ALLOWED_PORTS.has(url.port))
    return { ok: false, reason: "Port not allowed (use 443, 80, 8443 or 8080)" };
  const host = url.hostname.replace(/^\[|\]$/g, "").toLowerCase();
  if (!opts.allowPrivate) {
    if (
      host === "localhost" ||
      host.endsWith(".localhost") ||
      host.endsWith(".local") ||
      host.endsWith(".internal")
    )
      return { ok: false, reason: "Internal hostnames are not allowed" };
    if (isIP(host) && isPrivateAddress(host))
      return { ok: false, reason: "Private or reserved IP addresses are not allowed" };
    if (!isIP(host) && !host.includes(".")) return { ok: false, reason: "Hostname must be fully qualified" };
  }
  return { ok: true, url };
}

/** Full validation including DNS resolution (every resolved address must be public). */
export async function assertSafeWebhookUrl(
  raw: string,
  opts: UrlCheckOptions = {},
): Promise<{ url: URL; address: string; family: 4 | 6 }> {
  const shape = validateWebhookUrlShape(raw, opts);
  if (!shape.ok) throw new Error(shape.reason);
  const host = shape.url.hostname.replace(/^\[|\]$/g, "");
  const resolve = opts.resolver ?? ((h: string) => lookup(h, { all: true, verbatim: true }));
  const addrs = isIP(host) ? [{ address: host }] : await resolve(host);
  if (!addrs.length) throw new Error("Hostname did not resolve");
  if (!opts.allowPrivate) {
    for (const a of addrs)
      if (isPrivateAddress(a.address))
        throw new Error("Destination resolves to a private or reserved address");
  }
  const address = addrs[0]!.address;
  return { url: shape.url, address, family: isIP(address) === 6 ? 6 : 4 };
}
