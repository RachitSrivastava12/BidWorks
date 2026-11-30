import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { withCtx } from "@/server/route";
import { previewDocument } from "@/server/documents/generate";
import { DOCUMENT_KINDS } from "@/server/documents/model";
import { ValidationError } from "@/lib/errors";

export const dynamic = "force-dynamic";

/** Render a document inline for preview. Nothing is stored. Data access is org-scoped in the generators. */
export async function GET(req: NextRequest) {
  return withCtx(async (ctx) => {
    const parsed = z
      .object({
        kind: z.enum(
          Object.keys(DOCUMENT_KINDS) as [keyof typeof DOCUMENT_KINDS, ...(keyof typeof DOCUMENT_KINDS)[]],
        ),
        ref: z.string().min(1).max(64),
      })
      .safeParse(Object.fromEntries(req.nextUrl.searchParams));
    if (!parsed.success) throw new ValidationError("Invalid preview request");
    const { buffer, title } = await previewDocument(ctx, parsed.data.kind, parsed.data.ref);
    return new NextResponse(new Uint8Array(buffer), {
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `inline; filename="${title.replace(/[^\w]+/g, "-")}-preview.pdf"`,
        "Cache-Control": "no-store",
        "X-Content-Type-Options": "nosniff",
      },
    });
  });
}
