"use server";
import { z } from "zod";
import { revalidatePath } from "next/cache";
import { runAction, type ActionResult } from "@/server/action";
import {
  addBudgetLine,
  addMilestone,
  addProjectCost,
  addRisk,
  changeProjectStatus,
  deleteProjectCost,
  publishProject,
  setMilestoneStatus,
  setRiskStatus,
  updateProject,
} from "@/server/services/projects";
import {
  approveChangeOrder,
  createChangeOrder,
  rejectChangeOrder,
  reviseChangeOrder,
  startChangeOrderReview,
  submitChangeOrder,
  voidChangeOrder,
} from "@/server/services/change-orders";
import {
  createSubmittal,
  reviewSubmittal,
  startSubmittalReview,
  submitSubmittal,
} from "@/server/services/submittals";
import { addCloseoutItem, startCloseout, updateCloseoutItem } from "@/server/services/closeout";
import { requestInvoiceDraft } from "@/server/integrations/quickbooks";
import { checkbox, dateStr, intStr, moneyStr, optDate, optId, optStr, reqStr } from "@/lib/validation";
import { BUDGET_CATEGORIES, PROJECT_STATUSES } from "@/server/projects/categories";

type R = Promise<ActionResult>;
const p = (id: string) => {
  revalidatePath(`/app/projects/${id}`);
  revalidatePath("/app/projects");
};

export async function changeStatusAction(_p: unknown, fd: FormData): R {
  return runAction(z.object({ projectId: z.string(), to: z.enum(PROJECT_STATUSES) }), fd, async (ctx, d) => {
    await changeProjectStatus(ctx, d.projectId, d.to);
    p(d.projectId);
  });
}

export async function updateProjectAction(_p: unknown, fd: FormData): R {
  return runAction(
    z.object({
      projectId: z.string(),
      name: reqStr(300),
      description: optStr(5000),
      location: optStr(300),
      percentComplete: z.coerce.number().int().min(0).max(100),
      plannedEndDate: optDate,
      pmId: optId,
    }),
    fd,
    async (ctx, { projectId, ...d }) => {
      await updateProject(ctx, projectId, d);
      p(projectId);
    },
  );
}

export async function addMilestoneAction(_p: unknown, fd: FormData): R {
  return runAction(
    z.object({ projectId: z.string(), name: reqStr(200), dueDate: dateStr, startDate: optDate }),
    fd,
    async (ctx, { projectId, ...d }) => {
      await addMilestone(ctx, projectId, d);
      p(projectId);
    },
  );
}

export async function milestoneStatusAction(_p: unknown, fd: FormData): R {
  return runAction(
    z.object({
      id: z.string(),
      projectId: z.string(),
      status: z.enum(["PLANNED", "IN_PROGRESS", "COMPLETE"]),
    }),
    fd,
    async (ctx, d) => {
      await setMilestoneStatus(ctx, d.id, d.status);
      p(d.projectId);
    },
  );
}

export async function addRiskAction(_p: unknown, fd: FormData): R {
  return runAction(
    z.object({
      projectId: z.string(),
      kind: z.enum(["RISK", "ISSUE"]),
      title: reqStr(200),
      description: optStr(2000),
      severity: z.enum(["LOW", "MEDIUM", "HIGH"]),
      mitigation: optStr(2000),
      ownerId: optId,
    }),
    fd,
    async (ctx, { projectId, ...d }) => {
      await addRisk(ctx, projectId, d);
      p(projectId);
    },
  );
}

export async function riskStatusAction(_p: unknown, fd: FormData): R {
  return runAction(
    z.object({ id: z.string(), projectId: z.string(), status: z.enum(["OPEN", "MITIGATING", "CLOSED"]) }),
    fd,
    async (ctx, d) => {
      await setRiskStatus(ctx, d.id, d.status);
      p(d.projectId);
    },
  );
}

export async function addBudgetLineAction(_p: unknown, fd: FormData): R {
  return runAction(
    z.object({
      projectId: z.string(),
      category: z.enum(BUDGET_CATEGORIES),
      description: reqStr(200),
      amount: moneyStr,
    }),
    fd,
    async (ctx, { projectId, ...d }) => {
      await addBudgetLine(ctx, projectId, d);
      p(projectId);
    },
  );
}

export async function addCostAction(_p: unknown, fd: FormData): R {
  return runAction(
    z.object({
      projectId: z.string(),
      category: z.enum(BUDGET_CATEGORIES),
      description: reqStr(500),
      vendor: optStr(200),
      amount: moneyStr,
      incurredAt: dateStr,
      reference: optStr(100),
      budgetLineId: optId,
    }),
    fd,
    async (ctx, { projectId, ...d }) => {
      await addProjectCost(ctx, projectId, d);
      p(projectId);
    },
  );
}

export async function deleteCostAction(_p: unknown, fd: FormData): R {
  return runAction(z.object({ id: z.string(), projectId: z.string() }), fd, async (ctx, d) => {
    await deleteProjectCost(ctx, d.id);
    p(d.projectId);
  });
}

export async function publishAction(_p: unknown, fd: FormData): R {
  return runAction(
    z.object({
      projectId: z.string(),
      publish: checkbox,
      publicTitle: optStr(200),
      publicSummary: optStr(2000),
      publicClientLabel: optStr(200),
      publicLocation: optStr(200),
      publicYear: z.preprocess(
        (v) => (v === "" ? undefined : v),
        z.coerce.number().int().min(1990).max(2100).optional(),
      ),
    }),
    fd,
    async (ctx, { projectId, ...d }) => {
      await publishProject(ctx, projectId, d);
      p(projectId);
      revalidatePath("/projects");
      revalidatePath("/");
    },
  );
}

const coFields = {
  title: reqStr(200),
  scopeDescription: reqStr(10000),
  reason: optStr(500),
  costImpact: moneyStr,
  budgetImpact: z.preprocess((v) => (v === "" ? undefined : v), moneyStr.optional()),
  scheduleImpactDays: intStr.pipe(z.number().int().min(-365).max(3650)),
};

export async function createChangeOrderAction(_p: unknown, fd: FormData): R {
  return runAction(
    z.object({ projectId: z.string(), idempotencyKey: z.string().uuid(), ...coFields }),
    fd,
    async (ctx, { projectId, ...d }) => {
      const r = await createChangeOrder(ctx, projectId, d);
      p(projectId);
      return { id: r.changeOrder.id, created: r.created };
    },
  );
}

export async function reviseChangeOrderAction(_p: unknown, fd: FormData): R {
  return runAction(
    z.object({ id: z.string(), projectId: z.string(), ...coFields }),
    fd,
    async (ctx, { id, projectId, ...d }) => {
      await reviseChangeOrder(ctx, id, d);
      p(projectId);
      revalidatePath(`/app/projects/${projectId}/change-orders/${id}`);
    },
  );
}

export async function changeOrderStepAction(_p: unknown, fd: FormData): R {
  return runAction(
    z.object({
      id: z.string(),
      projectId: z.string(),
      step: z.enum(["submit", "review", "approve", "reject", "void"]),
      notes: optStr(2000),
    }),
    fd,
    async (ctx, d) => {
      if (d.step === "submit") await submitChangeOrder(ctx, d.id);
      else if (d.step === "review") await startChangeOrderReview(ctx, d.id);
      else if (d.step === "approve") await approveChangeOrder(ctx, d.id, d.notes);
      else if (d.step === "reject") await rejectChangeOrder(ctx, d.id, d.notes ?? "");
      else await voidChangeOrder(ctx, d.id);
      p(d.projectId);
      revalidatePath(`/app/projects/${d.projectId}/change-orders/${d.id}`);
    },
  );
}

export async function createSubmittalAction(_p: unknown, fd: FormData): R {
  return runAction(
    z.object({
      projectId: z.string(),
      number: reqStr(20),
      specSection: reqStr(30),
      description: reqStr(300),
      responsibleParty: reqStr(200),
      dueDate: optDate,
    }),
    fd,
    async (ctx, { projectId, ...d }) => {
      const s = await createSubmittal(ctx, projectId, d);
      p(projectId);
      return { id: s.id };
    },
  );
}

export async function submittalStepAction(_p: unknown, fd: FormData): R {
  const file = fd.get("file");
  fd.delete("file");
  return runAction(
    z.object({
      id: z.string(),
      projectId: z.string(),
      step: z.enum(["submit", "review", "decide"]),
      outcome: z.enum(["APPROVED", "APPROVED_AS_NOTED", "REVISE_AND_RESUBMIT", "REJECTED"]).optional(),
      comments: optStr(5000),
    }),
    fd,
    async (ctx, d) => {
      if (d.step === "submit") {
        const f =
          file instanceof File && file.size > 0
            ? { name: file.name, bytes: Buffer.from(await file.arrayBuffer()) }
            : undefined;
        await submitSubmittal(ctx, d.id, f);
      } else if (d.step === "review") await startSubmittalReview(ctx, d.id);
      else await reviewSubmittal(ctx, d.id, d.outcome ?? "APPROVED", d.comments ?? "");
      p(d.projectId);
      revalidatePath(`/app/projects/${d.projectId}/submittals/${d.id}`);
    },
  );
}

export async function startCloseoutAction(_p: unknown, fd: FormData): R {
  return runAction(z.object({ projectId: z.string(), templateId: optId }), fd, async (ctx, d) => {
    await startCloseout(ctx, d.projectId, d.templateId);
    p(d.projectId);
  });
}

export async function closeoutItemAction(_p: unknown, fd: FormData): R {
  return runAction(
    z.object({
      id: z.string(),
      projectId: z.string(),
      complete: z.enum(["1", "0"]).optional(),
      responsibleParty: optStr(200),
      dueDate: optDate,
      notes: optStr(2000),
      evidenceDocumentId: optId,
    }),
    fd,
    async (ctx, d) => {
      await updateCloseoutItem(ctx, d.id, {
        complete: d.complete === undefined ? undefined : d.complete === "1",
        responsibleParty: d.responsibleParty,
        dueDate: d.dueDate,
        notes: d.notes,
        evidenceDocumentId: d.evidenceDocumentId,
      });
      p(d.projectId);
    },
  );
}

export async function addCloseoutItemAction(_p: unknown, fd: FormData): R {
  return runAction(
    z.object({
      projectId: z.string(),
      category: z.enum([
        "PUNCH_LIST",
        "FINAL_INSPECTION",
        "AS_BUILTS",
        "WARRANTY",
        "FINAL_INVOICE",
        "RELEASES",
        "ACCEPTANCE",
        "FINAL_REPORT",
        "OTHER",
      ]),
      label: reqStr(300),
      required: checkbox,
      responsibleParty: optStr(200),
      dueDate: optDate,
    }),
    fd,
    async (ctx, { projectId, ...d }) => {
      await addCloseoutItem(ctx, projectId, d);
      p(projectId);
    },
  );
}

export async function requestInvoiceAction(_p: unknown, fd: FormData): R {
  return runAction(
    z.object({ projectId: z.string(), amount: moneyStr, description: reqStr(4000) }),
    fd,
    async (ctx, d) => {
      await requestInvoiceDraft(ctx, d);
      revalidatePath("/app/integrations");
      p(d.projectId);
    },
  );
}
