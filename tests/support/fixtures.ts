import { randomUUID } from "node:crypto";
import type { Role } from "@prisma/client";
import { db } from "@/lib/db";
import type { Ctx } from "@/server/context";
import {
  createEstimate,
  decideEstimate,
  saveLineItems,
  submitForApproval,
} from "@/server/services/estimates";
import { createBid, transitionBid } from "@/server/services/bids";

export type Org = { orgId: string } & Record<Role, Ctx>;

/** Create an isolated organization with one user per role. */
export async function makeOrg(label = "Test"): Promise<Org> {
  const suffix = randomUUID().slice(0, 8);
  const org = await db.organization.create({
    data: {
      name: `${label} ${suffix}`,
      slug: `t-${suffix}`,
      naicsCodes: ["237310"],
      keywords: ["asphalt"],
      serviceStates: ["FL"],
      bidNotificationEmail: "bids@test.example",
    },
  });
  const out = { orgId: org.id } as Org;
  for (const role of ["ADMIN", "ESTIMATOR", "PROJECT_MANAGER", "FINANCE", "VIEWER"] as Role[]) {
    const u = await db.user.create({
      data: {
        email: `${role.toLowerCase()}-${suffix}@test.example`,
        name: `${role} ${suffix}`,
        passwordHash: "x",
      },
    });
    await db.membership.create({ data: { orgId: org.id, userId: u.id, role } });
    out[role] = { orgId: org.id, userId: u.id, role };
  }
  return out;
}

/** Bid with an approved estimate, moved through to SUBMITTED. */
export async function submittedBid(o: Org, opts: { award?: boolean } = {}) {
  const bid = await createBid(o.ESTIMATOR, {
    title: `Paving ${randomUUID().slice(0, 6)}`,
    serviceLine: "ASPHALT_PAVING",
    agencyName: "Test Agency",
  });
  const est = await createEstimate(o.ESTIMATOR, { name: "Est", bidId: bid.id });
  const v = est.versions[0]!;
  await saveLineItems(o.ESTIMATOR, v.id, [
    {
      category: "MATERIALS",
      description: "HMA",
      quantity: "100",
      unit: "TN",
      unitCost: "110",
      taxable: true,
    },
    { category: "LABOR", description: "Crew", quantity: "80", unit: "HR", unitCost: "65" },
  ]);
  await submitForApproval(o.ESTIMATOR, v.id);
  await decideEstimate(o.FINANCE, v.id, "APPROVE");
  for (const s of ["UNDER_REVIEW", "QUALIFIED", "ESTIMATING", "READY_TO_SUBMIT"] as const)
    await transitionBid(o.ESTIMATOR, bid.id, s);
  await db.bidChecklistItem.updateMany({ where: { bidId: bid.id }, data: { completedAt: new Date() } });
  await transitionBid(o.ESTIMATOR, bid.id, "SUBMITTED");
  if (opts.award)
    await transitionBid(o.ADMIN, bid.id, "AWARDED", { awardAmount: "25000.00", reason: "Low bid" });
  return { bidId: bid.id, versionId: v.id };
}

export const PDF_BYTES = Buffer.from("%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF");
