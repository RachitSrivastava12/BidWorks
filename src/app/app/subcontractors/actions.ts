"use server";
import { z } from "zod";
import { revalidatePath } from "next/cache";
import { runAction, type ActionResult } from "@/server/action";
import {
  closeQuoteRequest,
  createQuoteRequest,
  recordInternalQuote,
  setQuoteRequestPublished,
  setQuoteStatus,
} from "@/server/services/quotes";
import { dateStr, moneyStr, optId, optStr, reqStr } from "@/lib/validation";

type R = Promise<ActionResult>;

export async function createQuoteRequestAction(_p: unknown, fd: FormData): R {
  return runAction(
    z.object({
      bidId: optId,
      title: reqStr(200),
      trade: reqStr(100),
      scope: reqStr(5000),
      location: optStr(200),
      dueAt: dateStr,
    }),
    fd,
    async (ctx, d) => {
      const q = await createQuoteRequest(ctx, d);
      revalidatePath("/app/subcontractors");
      if (d.bidId) revalidatePath(`/app/bids/${d.bidId}`);
      return { id: q.id };
    },
  );
}

export async function publishQuoteRequestAction(_p: unknown, fd: FormData): R {
  return runAction(z.object({ id: z.string(), publish: z.enum(["1", "0"]) }), fd, async (ctx, d) => {
    await setQuoteRequestPublished(ctx, d.id, d.publish === "1");
    revalidatePath(`/app/subcontractors/quotes/${d.id}`);
    revalidatePath("/subcontractors");
  });
}

export async function closeQuoteRequestAction(_p: unknown, fd: FormData): R {
  return runAction(z.object({ id: z.string() }), fd, async (ctx, d) => {
    await closeQuoteRequest(ctx, d.id);
    revalidatePath(`/app/subcontractors/quotes/${d.id}`);
    revalidatePath("/subcontractors");
  });
}

export async function quoteStatusAction(_p: unknown, fd: FormData): R {
  return runAction(
    z.object({
      id: z.string(),
      requestId: z.string(),
      status: z.enum(["UNDER_REVIEW", "SELECTED", "DECLINED"]),
    }),
    fd,
    async (ctx, d) => {
      await setQuoteStatus(ctx, d.id, d.status);
      revalidatePath(`/app/subcontractors/quotes/${d.requestId}`);
    },
  );
}

export async function recordQuoteAction(_p: unknown, fd: FormData): R {
  return runAction(
    z.object({
      quoteRequestId: z.string(),
      companyId: z.string(),
      amount: moneyStr,
      contactName: reqStr(200),
      email: z.string().email(),
      notes: optStr(2000),
      inclusions: optStr(2000),
      exclusions: optStr(2000),
    }),
    fd,
    async (ctx, d) => {
      await recordInternalQuote(ctx, d);
      revalidatePath(`/app/subcontractors/quotes/${d.quoteRequestId}`);
    },
  );
}
