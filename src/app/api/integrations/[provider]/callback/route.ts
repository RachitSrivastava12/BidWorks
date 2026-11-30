import { NextResponse, type NextRequest } from "next/server";
import { getSession } from "@/server/session";
import { can } from "@/server/auth/rbac";
import { consumeOAuthState } from "@/server/integrations/oauth";
import { exchangeGoogleCode } from "@/server/integrations/google";
import { exchangeQboCode } from "@/server/integrations/quickbooks";
import { logIntegration, recordIntegrationError, saveConnection } from "@/server/integrations/connections";
import { audit } from "@/server/audit";
import { env } from "@/lib/env";
import { logger } from "@/lib/logger";
import { toSafeError } from "@/lib/errors";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest, { params }: { params: Promise<{ provider: string }> }) {
  const { provider } = await params;
  const back = (q: string) => NextResponse.redirect(new URL(`/app/integrations?${q}`, env().APP_URL));
  const s = await getSession();
  if (!s) return NextResponse.redirect(new URL("/login", env().APP_URL));
  if (!can(s.ctx.role, "integration:manage")) return back("error=Forbidden");
  const sp = req.nextUrl.searchParams;
  const p = provider === "google" ? "GOOGLE" : provider === "quickbooks" ? "QUICKBOOKS" : null;
  if (!p) return NextResponse.json({ error: "Unknown provider" }, { status: 404 });
  if (sp.get("error"))
    return back(`error=${encodeURIComponent(`Authorization was declined: ${sp.get("error")}`)}`);
  try {
    const { mode, verifier } = await consumeOAuthState(sp.get("state"), {
      orgId: s.ctx.orgId,
      userId: s.ctx.userId,
      provider: p,
    });
    const code = sp.get("code");
    if (!code) throw new Error("Missing authorization code");
    if (p === "GOOGLE") {
      const r = await exchangeGoogleCode(code, verifier ?? "");
      await saveConnection(s.ctx.orgId, "GOOGLE", {
        mode: "LIVE",
        tokens: r.tokens,
        scopes: r.scopes,
        externalAccountId: r.sub,
        externalAccountLabel: r.email,
        connectedById: s.ctx.userId,
      });
    } else {
      const realmId = sp.get("realmId");
      if (!realmId || !/^\d{1,30}$/.test(realmId))
        throw new Error("Missing or invalid QuickBooks company (realmId)");
      const tokens = await exchangeQboCode(code);
      await saveConnection(s.ctx.orgId, "QUICKBOOKS", {
        mode,
        tokens,
        scopes: ["com.intuit.quickbooks.accounting"],
        externalAccountId: realmId,
        externalAccountLabel: `Company ${realmId} (${mode === "LIVE" ? "production" : "sandbox"})`,
        connectedById: s.ctx.userId,
        settings: { defaultItemId: "1" },
      });
    }
    await logIntegration(
      s.ctx.orgId,
      p,
      "connect",
      "SUCCESS",
      `Connected (${p === "GOOGLE" ? "live" : mode.toLowerCase()})`,
    );
    await audit(s.ctx, "integration.connected", "IntegrationConnection", null, { provider: p, mode });
    return back("connected=1");
  } catch (err) {
    logger.warn(
      { provider: p, err: err instanceof Error ? err.message : String(err) },
      "oauth callback failed",
    );
    await recordIntegrationError(s.ctx.orgId, p, "oauth.callback", err).catch(() => undefined);
    const safe = toSafeError(err);
    return back(
      `error=${encodeURIComponent(safe.status < 500 ? safe.message : "Connection failed; see the integration log")}`,
    );
  }
}
