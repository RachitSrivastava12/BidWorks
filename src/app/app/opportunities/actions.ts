"use server";
import { z } from "zod";
import { revalidatePath } from "next/cache";
import { runAction, type ActionResult } from "@/server/action";
import { assertCan } from "@/server/context";
import {
  addOpportunityToPipeline,
  createManualOpportunity,
  deleteSavedSearch,
  removeSamApiKey,
  saveSamApiKey,
  saveSearch,
  searchSchema,
  toggleBookmark,
} from "@/server/services/opportunities";
import { enqueue, JOBS, queueDisabled } from "@/server/jobs/queue";
import { checkbox, optStr, reqStr } from "@/lib/validation";
import { AppError } from "@/lib/errors";

type R = Promise<ActionResult>;

export async function toggleBookmarkAction(_p: unknown, fd: FormData): R {
  return runAction(z.object({ id: z.string() }), fd, async (ctx, { id }) => {
    const on = await toggleBookmark(ctx, id);
    revalidatePath("/app/opportunities");
    return on;
  });
}

export async function addToPipelineAction(_p: unknown, fd: FormData): R {
  return runAction(z.object({ id: z.string() }), fd, async (ctx, { id }) => {
    const r = await addOpportunityToPipeline(ctx, id);
    revalidatePath("/app/bids");
    return { bidId: r.bid.id, created: r.created };
  });
}

export async function saveSearchAction(_p: unknown, fd: FormData): R {
  return runAction(
    z.object({ name: reqStr(100), query: z.string().max(2000), notify: checkbox }),
    fd,
    async (ctx, d) => {
      const q = searchSchema.parse(JSON.parse(d.query || "{}"));
      const s = await saveSearch(ctx, d.name, q, d.notify);
      revalidatePath("/app/opportunities");
      return s.id;
    },
  );
}

export async function deleteSavedSearchAction(_p: unknown, fd: FormData): R {
  return runAction(z.object({ id: z.string() }), fd, async (ctx, { id }) => {
    await deleteSavedSearch(ctx, id);
    revalidatePath("/app/opportunities");
  });
}

export async function createManualOpportunityAction(_p: unknown, fd: FormData): R {
  const schema = z.object({
    source: z.enum(["MANUAL", "BIDNET", "STATE_PORTAL", "LOCAL_PORTAL"]),
    title: reqStr(500),
    solicitationNumber: optStr(200),
    agency: optStr(200),
    office: optStr(200),
    noticeType: optStr(100),
    naicsCode: optStr(6),
    setAside: optStr(200),
    popCity: optStr(100),
    popState: optStr(2),
    responseDeadline: optStr(30),
    sourceUrl: optStr(1000),
    description: optStr(50000),
    contactName: optStr(200),
    contactEmail: optStr(254),
  });
  return runAction(schema, fd, async (ctx, d) => {
    const { source, ...row } = d;
    const o = await createManualOpportunity(ctx, row, source);
    revalidatePath("/app/opportunities");
    return { id: o.id };
  });
}

export async function runSyncAction(_p: unknown, fd: FormData): R {
  return runAction(z.object({}), fd, async (ctx) => {
    assertCan(ctx, "opportunity:sync");
    if (queueDisabled())
      throw new AppError("Background jobs are disabled in this environment", "UNAVAILABLE", 503);
    const id = await enqueue(
      JOBS.opportunitySync,
      { orgId: ctx.orgId, triggeredById: ctx.userId, manual: true },
      { singletonKey: `sync:${ctx.orgId}` },
    );
    if (!id)
      throw new AppError(
        "A sync for this organization is already queued or the job queue is unavailable",
        "CONFLICT",
        409,
      );
    return { jobId: id };
  });
}

export async function saveSamKeyAction(_p: unknown, fd: FormData): R {
  return runAction(z.object({ apiKey: optStr(200), enabled: checkbox }), fd, async (ctx, d) => {
    await saveSamApiKey(ctx, d.apiKey ?? null, d.enabled);
    revalidatePath("/app/opportunities/sync");
    revalidatePath("/app/integrations");
  });
}

export async function removeSamKeyAction(_p: unknown, fd: FormData): R {
  return runAction(z.object({}), fd, async (ctx) => {
    await removeSamApiKey(ctx);
    revalidatePath("/app/integrations");
  });
}
