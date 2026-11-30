import type { Role } from "@prisma/client";
import { ForbiddenError } from "@/lib/errors";
import { can, type Permission } from "./auth/rbac";

/** Authenticated, organization-scoped request context passed to every service. */
export interface Ctx {
  orgId: string;
  userId: string;
  role: Role;
  ip?: string | null;
}

export function assertCan(ctx: Ctx, permission: Permission): void {
  if (!can(ctx.role, permission)) throw new ForbiddenError();
}

/** System context used by background jobs acting on behalf of an organization. */
export function systemCtx(orgId: string): Ctx {
  return { orgId, userId: "system", role: "ADMIN" };
}

export function actorId(ctx: Ctx): string | null {
  return ctx.userId === "system" ? null : ctx.userId;
}
