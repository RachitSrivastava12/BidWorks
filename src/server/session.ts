import "server-only";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { cache } from "react";
import { auth } from "@/auth";
import { db } from "@/lib/db";
import { UnauthenticatedError } from "@/lib/errors";
import type { Ctx } from "./context";

export const ACTIVE_ORG_COOKIE = "bw_org";

export interface SessionInfo {
  ctx: Ctx;
  user: { id: string; name: string; email: string };
  org: { id: string; name: string; slug: string; isDemo: boolean };
  memberships: { orgId: string; orgName: string; role: Ctx["role"] }[];
}

/**
 * Resolve the signed-in user and their active organization. Membership and role are re-read
 * from the database on every request, so role changes and removals take effect immediately.
 */
export const getSession = cache(async (): Promise<SessionInfo | null> => {
  const session = await auth();
  const userId = session?.user?.id;
  if (!userId) return null;
  const user = await db.user.findUnique({
    where: { id: userId },
    include: { memberships: { include: { org: true }, orderBy: { createdAt: "asc" } } },
  });
  if (!user || !user.isActive || user.memberships.length === 0) return null;
  const preferred = (await cookies()).get(ACTIVE_ORG_COOKIE)?.value;
  const membership = user.memberships.find((m) => m.orgId === preferred) ?? user.memberships[0]!;
  const h = await headers();
  const ip = h.get("x-forwarded-for")?.split(",")[0]?.trim() ?? h.get("x-real-ip") ?? null;
  return {
    ctx: { orgId: membership.orgId, userId: user.id, role: membership.role, ip },
    user: { id: user.id, name: user.name, email: user.email },
    org: {
      id: membership.org.id,
      name: membership.org.name,
      slug: membership.org.slug,
      isDemo: membership.org.isDemo,
    },
    memberships: user.memberships.map((m) => ({ orgId: m.orgId, orgName: m.org.name, role: m.role })),
  };
});

/** For pages: redirect to login when unauthenticated. */
export async function requireSession(): Promise<SessionInfo> {
  const s = await getSession();
  if (!s) redirect("/login");
  return s;
}

/** For server actions and route handlers: throw when unauthenticated. */
export async function requireCtx(): Promise<Ctx> {
  const s = await getSession();
  if (!s) throw new UnauthenticatedError();
  return s.ctx;
}
