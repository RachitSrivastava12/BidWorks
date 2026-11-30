/**
 * Client IP for rate limiting and audit logs.
 *
 * Reverse proxies (Render, most load balancers, nginx `$proxy_add_x_forwarded_for`) APPEND the
 * address they received the connection from to X-Forwarded-For, so the left-most entries are
 * whatever the client chose to send. The right-most entry is the one written by the proxy in
 * front of the app, so that is the only value that cannot be spoofed with a single trusted hop.
 */
export function clientIpFromHeaders(h: { get(name: string): string | null }): string | null {
  const xff = h
    .get("x-forwarded-for")
    ?.split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  if (xff?.length) return xff[xff.length - 1]!;
  return h.get("x-real-ip")?.trim() || null;
}
