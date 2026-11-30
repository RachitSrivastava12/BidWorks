"use server";
import { headers } from "next/headers";
import { contactSchema, hashIp, submitContact } from "@/server/public";
import { portalSubmissionSchema, submitPortalQuote, withdrawQuoteByToken } from "@/server/services/quotes";
import { rateLimit } from "@/server/rate-limit";
import { toSafeError } from "@/lib/errors";
import { logger } from "@/lib/logger";

export type PublicResult =
  { ok: true; token?: string } | { ok: false; error: string; fieldErrors?: Record<string, string[]> };

async function clientIp() {
  const h = await headers();
  return h.get("x-forwarded-for")?.split(",")[0]?.trim() ?? h.get("x-real-ip") ?? null;
}

function fieldErrors(issues: { path: PropertyKey[]; message: string }[]) {
  const out: Record<string, string[]> = {};
  for (const i of issues) (out[String(i.path[0] ?? "_")] ??= []).push(i.message);
  return out;
}

export async function contactAction(_p: PublicResult | null, fd: FormData): Promise<PublicResult> {
  const parsed = contactSchema.safeParse(
    Object.fromEntries([...fd.entries()].filter(([k]) => !k.startsWith("$"))),
  );
  if (!parsed.success)
    return {
      ok: false,
      error: "Please correct the highlighted fields.",
      fieldErrors: fieldErrors(parsed.error.issues),
    };
  try {
    await submitContact(parsed.data, await clientIp());
    return { ok: true };
  } catch (err) {
    const s = toSafeError(err);
    if (s.status >= 500) logger.error({ err }, "contact form failed");
    return { ok: false, error: s.message };
  }
}

export async function portalQuoteAction(_p: PublicResult | null, fd: FormData): Promise<PublicResult> {
  const slug = String(fd.get("slug") ?? "");
  if (String(fd.get("website") ?? "") !== "") return { ok: false, error: "Submission rejected." };
  const files = fd.getAll("files").filter((f): f is File => f instanceof File && f.size > 0);
  const raw = Object.fromEntries(
    [
      "companyName",
      "contactName",
      "email",
      "phone",
      "amount",
      "inclusions",
      "exclusions",
      "notes",
      "validUntil",
    ].map((k) => [k, (fd.get(k) as string | null) || undefined]),
  );
  const parsed = portalSubmissionSchema.safeParse(raw);
  if (!parsed.success)
    return {
      ok: false,
      error: "Please correct the highlighted fields.",
      fieldErrors: fieldErrors(parsed.error.issues),
    };
  try {
    if (!(await rateLimit(`portal:${hashIp(await clientIp())}`, 10, 3600)))
      return { ok: false, error: "Too many submissions from your network. Please try again later." };
    const r = await submitPortalQuote(
      slug,
      parsed.data,
      await Promise.all(
        files.map(async (f) => ({ name: f.name, bytes: Buffer.from(await f.arrayBuffer()) })),
      ),
    );
    return { ok: true, token: r.token };
  } catch (err) {
    const s = toSafeError(err);
    if (s.status >= 500) logger.error({ err }, "portal quote failed");
    return { ok: false, error: s.message };
  }
}

export async function withdrawQuoteAction(_p: PublicResult | null, fd: FormData): Promise<PublicResult> {
  try {
    await withdrawQuoteByToken(String(fd.get("token") ?? ""));
    return { ok: true };
  } catch (err) {
    return { ok: false, error: toSafeError(err).message };
  }
}
