"use server";
import { z } from "zod";
import { revalidatePath } from "next/cache";
import { runAction, type ActionResult } from "@/server/action";
import {
  addBidNote,
  addChecklistItem,
  addCompetitor,
  createBid,
  createTask,
  recordBidDecision,
  removeCompetitor,
  setTaskStatus,
  toggleChecklistItem,
  transitionBid,
  updateBid,
} from "@/server/services/bids";
import { convertBidToProject } from "@/server/services/projects";
import { BID_STAGES } from "@/server/bids/state-machine";
import { checkbox, optDate, optId, optMoney, optPct, optStr, reqStr } from "@/lib/validation";

type R = Promise<ActionResult>;
const SERVICE_LINES = [
  "ASPHALT_PAVING",
  "CIVIL_SITEWORK",
  "FACILITY_MAINTENANCE",
  "DRAINAGE_UTILITIES",
  "STRIPING_SIGNAGE",
  "OTHER",
] as const;

const bidFields = {
  title: reqStr(300),
  solicitationNumber: optStr(200),
  agencyName: optStr(200),
  clientId: optId,
  ownerId: optId,
  serviceLine: z.enum(SERVICE_LINES),
  dueAt: optDate,
  bidValue: optMoney,
  expectedMarginPct: optPct,
};

function refresh(bidId?: string) {
  revalidatePath("/app/bids");
  if (bidId) revalidatePath(`/app/bids/${bidId}`);
}

export async function createBidAction(_p: unknown, fd: FormData): R {
  return runAction(z.object(bidFields), fd, async (ctx, d) => {
    const b = await createBid(ctx, d);
    refresh();
    return { id: b.id };
  });
}

export async function updateBidAction(_p: unknown, fd: FormData): R {
  return runAction(z.object({ id: z.string(), ...bidFields }), fd, async (ctx, { id, ...d }) => {
    await updateBid(ctx, id, {
      ...d,
      bidValue: d.bidValue ?? "",
      expectedMarginPct: d.expectedMarginPct ?? "",
    });
    refresh(id);
  });
}

export async function transitionBidAction(_p: unknown, fd: FormData): R {
  return runAction(
    z.object({
      id: z.string(),
      to: z.enum(BID_STAGES as [string, ...string[]]),
      reason: optStr(1000),
      awardAmount: optMoney,
    }),
    fd,
    async (ctx, d) => {
      const b = await transitionBid(ctx, d.id, d.to as never, {
        reason: d.reason,
        awardAmount: d.awardAmount,
      });
      refresh(d.id);
      return { stage: b.stage };
    },
  );
}

export async function decisionAction(_p: unknown, fd: FormData): R {
  return runAction(
    z.object({ id: z.string(), decision: z.enum(["BID", "NO_BID"]), reason: reqStr(1000) }),
    fd,
    async (ctx, d) => {
      await recordBidDecision(ctx, d.id, d.decision, d.reason);
      refresh(d.id);
    },
  );
}

export async function addNoteAction(_p: unknown, fd: FormData): R {
  return runAction(z.object({ id: z.string(), body: reqStr(5000) }), fd, async (ctx, d) => {
    await addBidNote(ctx, d.id, d.body);
    refresh(d.id);
  });
}

export async function toggleChecklistAction(_p: unknown, fd: FormData): R {
  return runAction(
    z.object({ itemId: z.string(), done: z.enum(["1", "0"]), bidId: z.string() }),
    fd,
    async (ctx, d) => {
      await toggleChecklistItem(ctx, d.itemId, d.done === "1");
      refresh(d.bidId);
    },
  );
}

export async function addChecklistItemAction(_p: unknown, fd: FormData): R {
  return runAction(
    z.object({ bidId: z.string(), label: reqStr(300), required: checkbox }),
    fd,
    async (ctx, d) => {
      await addChecklistItem(ctx, d.bidId, d.label, d.required);
      refresh(d.bidId);
    },
  );
}

export async function addCompetitorAction(_p: unknown, fd: FormData): R {
  return runAction(
    z.object({
      bidId: z.string(),
      name: reqStr(200),
      bidAmount: optMoney,
      isWinner: checkbox,
      notes: optStr(1000),
    }),
    fd,
    async (ctx, d) => {
      await addCompetitor(ctx, d.bidId, d);
      refresh(d.bidId);
    },
  );
}

export async function removeCompetitorAction(_p: unknown, fd: FormData): R {
  return runAction(z.object({ id: z.string(), bidId: z.string() }), fd, async (ctx, d) => {
    await removeCompetitor(ctx, d.id);
    refresh(d.bidId);
  });
}

export async function createTaskAction(_p: unknown, fd: FormData): R {
  return runAction(
    z.object({
      title: reqStr(200),
      description: optStr(2000),
      assigneeId: optId,
      dueAt: optDate,
      bidId: optId,
      projectId: optId,
    }),
    fd,
    async (ctx, d) => {
      await createTask(ctx, d);
      if (d.bidId) refresh(d.bidId);
      if (d.projectId) revalidatePath(`/app/projects/${d.projectId}`);
      revalidatePath("/app/calendar");
      revalidatePath("/app");
    },
  );
}

export async function setTaskStatusAction(_p: unknown, fd: FormData): R {
  return runAction(
    z.object({ id: z.string(), status: z.enum(["OPEN", "IN_PROGRESS", "DONE"]), path: optStr(300) }),
    fd,
    async (ctx, d) => {
      await setTaskStatus(ctx, d.id, d.status);
      if (d.path?.startsWith("/app")) revalidatePath(d.path);
      revalidatePath("/app");
    },
  );
}

export async function convertToProjectAction(_p: unknown, fd: FormData): R {
  return runAction(z.object({ id: z.string() }), fd, async (ctx, d) => {
    const r = await convertBidToProject(ctx, d.id);
    refresh(d.id);
    revalidatePath("/app/projects");
    return { projectId: r.project.id, created: r.created };
  });
}
