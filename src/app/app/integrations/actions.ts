"use server";
import { z } from "zod";
import { revalidatePath } from "next/cache";
import { runAction, type ActionResult } from "@/server/action";
import { assertCan } from "@/server/context";
import { audit } from "@/server/audit";
import { db } from "@/lib/db";
import { disconnect, logIntegration, saveConnection } from "@/server/integrations/connections";
import { revokeGoogle } from "@/server/integrations/google";
import {
  approveAndSyncAccountingRequest,
  importQboExpenses,
  rejectAccountingRequest,
  revokeQbo,
} from "@/server/integrations/quickbooks";
import { optStr } from "@/lib/validation";

type R = Promise<ActionResult>;
const refresh = () => revalidatePath("/app/integrations");

/** Demo adapters run inside BidWorks only; they are labeled DEMO everywhere and never call Google/Intuit. */
export async function connectDemoAction(_p: unknown, fd: FormData): R {
  return runAction(z.object({ provider: z.enum(["GOOGLE", "QUICKBOOKS"]) }), fd, async (ctx, d) => {
    assertCan(ctx, "integration:manage");
    await saveConnection(ctx.orgId, d.provider, {
      mode: "DEMO",
      externalAccountLabel: "Demo adapter (no external account)",
      connectedById: ctx.userId,
      scopes: [],
    });
    await logIntegration(
      ctx.orgId,
      d.provider,
      "connect",
      "INFO",
      "Demo adapter connected — no external service is contacted",
    );
    await audit(ctx, "integration.connected", "IntegrationConnection", null, {
      provider: d.provider,
      mode: "DEMO",
    });
    refresh();
  });
}

export async function disconnectAction(_p: unknown, fd: FormData): R {
  return runAction(z.object({ provider: z.enum(["GOOGLE", "QUICKBOOKS"]) }), fd, async (ctx, d) => {
    assertCan(ctx, "integration:manage");
    if (d.provider === "GOOGLE") {
      await revokeGoogle(ctx.orgId);
      const org = await db.organization.findUniqueOrThrow({ where: { id: ctx.orgId } });
      if (org.emailDeliveryMode === "GMAIL")
        await db.organization.update({ where: { id: ctx.orgId }, data: { emailDeliveryMode: "SINK" } });
    } else await revokeQbo(ctx.orgId);
    await disconnect(ctx.orgId, d.provider);
    await logIntegration(ctx.orgId, d.provider, "disconnect", "INFO", "Disconnected; stored tokens deleted");
    await audit(ctx, "integration.disconnected", "IntegrationConnection", null, { provider: d.provider });
    refresh();
  });
}

export async function saveIntegrationSettingsAction(_p: unknown, fd: FormData): R {
  return runAction(
    z.object({
      provider: z.enum(["GOOGLE", "QUICKBOOKS"]),
      driveFolderId: optStr(200),
      defaultItemId: optStr(50),
    }),
    fd,
    async (ctx, d) => {
      assertCan(ctx, "integration:manage");
      const settings =
        d.provider === "GOOGLE"
          ? { driveFolderId: d.driveFolderId ?? null }
          : { defaultItemId: d.defaultItemId ?? "1" };
      await db.integrationConnection.updateMany({
        where: { orgId: ctx.orgId, provider: d.provider },
        data: { settings },
      });
      await audit(ctx, "integration.settings_updated", "IntegrationConnection", null, {
        provider: d.provider,
      });
      refresh();
    },
  );
}

export async function accountingDecisionAction(_p: unknown, fd: FormData): R {
  return runAction(
    z.object({ id: z.string(), decision: z.enum(["approve", "reject", "retry"]) }),
    fd,
    async (ctx, d) => {
      let result: unknown = null;
      if (d.decision === "reject") await rejectAccountingRequest(ctx, d.id);
      else result = await approveAndSyncAccountingRequest(ctx, d.id, { retry: d.decision === "retry" });
      refresh();
      return result;
    },
  );
}

export async function importExpensesAction(_p: unknown, fd: FormData): R {
  return runAction(
    z.object({ projectId: z.string(), since: z.string().regex(/^\d{4}-\d{2}-\d{2}$/) }),
    fd,
    async (ctx, d) => {
      const r = await importQboExpenses(ctx, d.projectId, d.since);
      refresh();
      revalidatePath(`/app/projects/${d.projectId}`);
      return r;
    },
  );
}
