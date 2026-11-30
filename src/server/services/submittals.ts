import type { SubmittalStatus } from "@prisma/client";
import { db } from "@/lib/db";
import { AppError, ConflictError, NotFoundError } from "@/lib/errors";
import { actorId, assertCan, type Ctx } from "../context";
import { audit, recordActivity } from "../audit";
import { canMoveSubmittal, REVIEW_OUTCOMES } from "../submittals/workflow";
import { getProjectOrThrow } from "./projects";
import { storeDocumentVersion } from "./documents";

export async function createSubmittal(
  ctx: Ctx,
  projectId: string,
  input: {
    number: string;
    specSection: string;
    description: string;
    responsibleParty: string;
    dueDate?: Date;
  },
) {
  assertCan(ctx, "submittal:write");
  await getProjectOrThrow(ctx, projectId);
  try {
    const s = await db.submittal.create({
      data: {
        orgId: ctx.orgId,
        projectId,
        ...input,
        events: { create: { toStatus: "DRAFT", actorId: actorId(ctx) } },
      },
    });
    await recordActivity(
      ctx,
      "Project",
      projectId,
      "SUBMITTAL",
      `Submittal ${input.number} created (${input.specSection})`,
    );
    return s;
  } catch (err) {
    if ((err as { code?: string }).code === "P2002")
      throw new ConflictError(`Submittal number ${input.number} already exists on this project`);
    throw err;
  }
}

async function getSubmittal(ctx: Ctx, id: string) {
  const s = await db.submittal.findFirst({ where: { id, orgId: ctx.orgId } });
  if (!s) throw new NotFoundError("Submittal");
  return s;
}

/** Submit (or resubmit) a submittal; each submission creates a new numbered revision, optionally with a file. */
export async function submitSubmittal(ctx: Ctx, id: string, file?: { name: string; bytes: Buffer }) {
  assertCan(ctx, "submittal:write");
  const s = await getSubmittal(ctx, id);
  if (!canMoveSubmittal(s.status, "SUBMITTED"))
    throw new AppError(
      `A ${s.status.toLowerCase().replaceAll("_", " ")} submittal cannot be submitted`,
      "INVALID_TRANSITION",
      422,
    );
  let documentVersionId: string | undefined;
  if (file) {
    const existingDoc = await db.document.findFirst({ where: { orgId: ctx.orgId, submittalId: s.id } });
    const stored = await storeDocumentVersion(ctx, {
      documentId: existingDoc?.id,
      category: "SUBMITTAL",
      name: `Submittal ${s.number} — ${s.description}`.slice(0, 200),
      fileName: file.name,
      contentType: "application/octet-stream",
      bytes: file.bytes,
      links: { submittalId: s.id, projectId: s.projectId },
    });
    documentVersionId = stored.version.id;
  }
  return db.$transaction(async (tx) => {
    const revision = s.currentRevision + 1;
    const r = await tx.submittal.updateMany({
      where: { id: s.id, status: s.status, currentRevision: s.currentRevision },
      data: {
        status: "SUBMITTED",
        submittedDate: new Date(),
        currentRevision: revision,
        reviewerComments: null,
      },
    });
    if (!r.count) throw new ConflictError("Submittal changed concurrently; reload and retry");
    await tx.submittalRevision.create({
      data: { submittalId: s.id, revision, submittedAt: new Date(), documentVersionId },
    });
    await tx.submittalEvent.create({
      data: {
        submittalId: s.id,
        fromStatus: s.status,
        toStatus: "SUBMITTED",
        actorId: actorId(ctx),
        comment: `Revision ${revision} submitted`,
      },
    });
    await recordActivity(
      ctx,
      "Project",
      s.projectId,
      "SUBMITTAL",
      `Submittal ${s.number} rev ${revision} submitted`,
      undefined,
      tx,
    );
    return revision;
  });
}

export async function startSubmittalReview(ctx: Ctx, id: string) {
  assertCan(ctx, "submittal:write");
  const s = await getSubmittal(ctx, id);
  if (!canMoveSubmittal(s.status, "UNDER_REVIEW"))
    throw new AppError("Submittal is not awaiting review", "INVALID_TRANSITION", 422);
  await db.$transaction([
    db.submittal.update({ where: { id: s.id }, data: { status: "UNDER_REVIEW" } }),
    db.submittalEvent.create({
      data: { submittalId: s.id, fromStatus: s.status, toStatus: "UNDER_REVIEW", actorId: actorId(ctx) },
    }),
  ]);
}

export async function reviewSubmittal(ctx: Ctx, id: string, outcome: SubmittalStatus, comments: string) {
  assertCan(ctx, "submittal:write");
  if (!REVIEW_OUTCOMES.includes(outcome)) throw new AppError("Invalid review outcome", "VALIDATION", 422);
  const s = await getSubmittal(ctx, id);
  if (!canMoveSubmittal(s.status, outcome))
    throw new AppError("Submittal is not awaiting review", "INVALID_TRANSITION", 422);
  if (
    (outcome === "REVISE_AND_RESUBMIT" || outcome === "REJECTED" || outcome === "APPROVED_AS_NOTED") &&
    !comments.trim()
  )
    throw new AppError("Reviewer comments are required for this outcome", "VALIDATION", 422);
  await db.$transaction(async (tx) => {
    const r = await tx.submittal.updateMany({
      where: { id: s.id, status: s.status },
      data: { status: outcome, reviewerComments: comments || null },
    });
    if (!r.count) throw new ConflictError("Submittal changed concurrently");
    await tx.submittalRevision.updateMany({
      where: { submittalId: s.id, revision: s.currentRevision },
      data: { outcome, reviewerComments: comments || null, reviewedAt: new Date(), reviewerId: actorId(ctx) },
    });
    await tx.submittalEvent.create({
      data: {
        submittalId: s.id,
        fromStatus: s.status,
        toStatus: outcome,
        comment: comments || null,
        actorId: actorId(ctx),
      },
    });
    await recordActivity(
      ctx,
      "Project",
      s.projectId,
      "SUBMITTAL",
      `Submittal ${s.number} rev ${s.currentRevision}: ${outcome.replaceAll("_", " ").toLowerCase()}`,
      undefined,
      tx,
    );
    await audit(ctx, "submittal.reviewed", "Submittal", s.id, { outcome, revision: s.currentRevision }, tx);
  });
}

export async function getSubmittalDetail(ctx: Ctx, id: string) {
  const s = await db.submittal.findFirst({
    where: { id, orgId: ctx.orgId },
    include: {
      project: { select: { id: true, number: true, name: true } },
      revisions: { orderBy: { revision: "desc" } },
      events: { orderBy: { createdAt: "desc" } },
      documents: { include: { versions: { orderBy: { version: "desc" } } } },
    },
  });
  if (!s) throw new NotFoundError("Submittal");
  return s;
}
