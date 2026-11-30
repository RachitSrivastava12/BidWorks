import { NextResponse } from "next/server";
import { withCtx } from "@/server/route";
import { authorizeDownload } from "@/server/services/documents";

export const dynamic = "force-dynamic";

/** Authorize (org-scoped, audited) and redirect to a 5-minute signed URL. */
export async function GET(_req: Request, { params }: { params: Promise<{ versionId: string }> }) {
  const { versionId } = await params;
  return withCtx(async (ctx) => {
    const { url } = await authorizeDownload(ctx, versionId);
    return NextResponse.redirect(url, { status: 302, headers: { "Cache-Control": "no-store" } });
  });
}
