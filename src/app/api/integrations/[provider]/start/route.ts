import { NextResponse, type NextRequest } from "next/server";
import { getSession } from "@/server/session";
import { can } from "@/server/auth/rbac";
import { createOAuthState, pkcePair } from "@/server/integrations/oauth";
import { googleAuthUrl, googleConfigured } from "@/server/integrations/google";
import { qboAuthUrl, qboConfigured } from "@/server/integrations/quickbooks";
import { env } from "@/lib/env";
import { isSharedDemoOrg } from "@/server/demo";

export const dynamic = "force-dynamic";

/** Begin an OAuth connection (admin only). State is single-use, expires in 10 minutes, and is bound to org + user. */
export async function GET(req: NextRequest, { params }: { params: Promise<{ provider: string }> }) {
  const { provider } = await params;
  const s = await getSession();
  if (!s) return NextResponse.redirect(new URL("/login", env().APP_URL));
  const back = (msg: string) =>
    NextResponse.redirect(new URL(`/app/integrations?error=${encodeURIComponent(msg)}`, env().APP_URL));
  if (!can(s.ctx.role, "integration:manage")) return back("Only admins can connect integrations");
  if (await isSharedDemoOrg(s.ctx.orgId))
    return back(
      "Live and sandbox connections are disabled in the shared demo organization. Use the demo adapter.",
    );
  if (provider === "google") {
    if (!googleConfigured())
      return back("Google OAuth client is not configured (GOOGLE_CLIENT_ID / GOOGLE_CLIENT_SECRET)");
    const { verifier, challenge } = pkcePair();
    const state = await createOAuthState(s.ctx.orgId, s.ctx.userId, "GOOGLE", "LIVE", verifier);
    return NextResponse.redirect(googleAuthUrl(state, challenge));
  }
  if (provider === "quickbooks") {
    if (!qboConfigured()) return back("QuickBooks app is not configured (QBO_CLIENT_ID / QBO_CLIENT_SECRET)");
    const mode =
      req.nextUrl.searchParams.get("mode") === "production" && env().QBO_ENVIRONMENT === "production"
        ? "LIVE"
        : "SANDBOX";
    const state = await createOAuthState(s.ctx.orgId, s.ctx.userId, "QUICKBOOKS", mode);
    return NextResponse.redirect(qboAuthUrl(state));
  }
  return NextResponse.json({ error: "Unknown provider" }, { status: 404 });
}
