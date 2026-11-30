import type { Prisma } from "@prisma/client";
import { db, type Tx } from "@/lib/db";
import { actorId, type Ctx } from "./context";

export async function audit(
  ctx: Ctx,
  action: string,
  entityType: string,
  entityId: string | null,
  metadata?: Prisma.InputJsonValue,
  tx: Tx = db,
) {
  await tx.auditLog.create({
    data: {
      orgId: ctx.orgId,
      actorId: actorId(ctx),
      action,
      entityType,
      entityId,
      metadata,
      ipAddress: ctx.ip ?? null,
    },
  });
}

export async function recordActivity(
  ctx: Ctx,
  entityType: string,
  entityId: string,
  type: string,
  message: string,
  metadata?: Prisma.InputJsonValue,
  tx: Tx = db,
) {
  await tx.activity.create({
    data: { orgId: ctx.orgId, entityType, entityId, type, message, actorId: actorId(ctx), metadata },
  });
}
