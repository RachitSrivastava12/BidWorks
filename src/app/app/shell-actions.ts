"use server";
import { cookies } from "next/headers";
import { z } from "zod";
import { signOut } from "@/auth";
import { db } from "@/lib/db";
import { ACTIVE_ORG_COOKIE, requireCtx, getSession } from "@/server/session";
import { runAction } from "@/server/action";
import { ForbiddenError } from "@/lib/errors";

export async function signOutAction() {
  await signOut({ redirectTo: "/login" });
}

export async function switchOrgAction(_p: unknown, fd: FormData) {
  return runAction(z.object({ orgId: z.string() }), fd, async (ctx, { orgId }) => {
    const s = await getSession();
    if (!s?.memberships.some((m) => m.orgId === orgId))
      throw new ForbiddenError("You are not a member of that organization");
    (await cookies()).set(ACTIVE_ORG_COOKIE, orgId, {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      path: "/",
    });
    return { orgId, from: ctx.orgId };
  });
}

export async function markNotificationsReadAction(_p: unknown, fd: FormData) {
  return runAction(z.object({ id: z.string().optional() }), fd, async (ctx, { id }) => {
    const r = await db.notification.updateMany({
      where: { orgId: ctx.orgId, userId: ctx.userId, readAt: null, ...(id ? { id } : {}) },
      data: { readAt: new Date() },
    });
    return r.count;
  });
}

export async function unreadCount() {
  const ctx = await requireCtx();
  return db.notification.count({ where: { orgId: ctx.orgId, userId: ctx.userId, readAt: null } });
}
