import type { CertificationKind, CompanyType, GovernmentLevel } from "@prisma/client";
import { db } from "@/lib/db";
import { ConflictError, NotFoundError } from "@/lib/errors";
import { money } from "@/lib/money";
import { assertCan, type Ctx } from "../context";
import { audit, recordActivity } from "../audit";

export interface CompanyInput {
  type: CompanyType;
  name: string;
  governmentLevel?: GovernmentLevel;
  website?: string;
  phone?: string;
  email?: string;
  addressLine1?: string;
  city?: string;
  state?: string;
  postalCode?: string;
  uei?: string;
  trades?: string[];
  notes?: string;
}

export async function getCompanyOrThrow(ctx: Ctx, id: string) {
  const c = await db.company.findFirst({ where: { id, orgId: ctx.orgId } });
  if (!c) throw new NotFoundError("Company");
  return c;
}

export async function createCompany(ctx: Ctx, input: CompanyInput) {
  assertCan(ctx, "crm:write");
  try {
    const c = await db.company.create({ data: { orgId: ctx.orgId, ...input, trades: input.trades ?? [] } });
    await audit(ctx, "company.created", "Company", c.id, { type: c.type });
    return c;
  } catch (err) {
    if ((err as { code?: string }).code === "P2002")
      throw new ConflictError(
        `A ${input.type.toLowerCase().replace("_", " ")} named "${input.name}" already exists`,
      );
    throw err;
  }
}

export async function updateCompany(ctx: Ctx, id: string, input: Partial<CompanyInput>) {
  assertCan(ctx, "crm:write");
  const c = await getCompanyOrThrow(ctx, id);
  const updated = await db.company.update({ where: { id: c.id }, data: input });
  await audit(ctx, "company.updated", "Company", c.id, { fields: Object.keys(input) });
  return updated;
}

export async function createContact(
  ctx: Ctx,
  input: {
    companyId?: string;
    firstName: string;
    lastName: string;
    title?: string;
    email?: string;
    phone?: string;
    notes?: string;
  },
) {
  assertCan(ctx, "crm:write");
  if (input.companyId) await getCompanyOrThrow(ctx, input.companyId);
  const c = await db.contact.create({ data: { orgId: ctx.orgId, ...input } });
  if (input.companyId)
    await recordActivity(
      ctx,
      "Company",
      input.companyId,
      "SYSTEM",
      `Contact added: ${input.firstName} ${input.lastName}`,
    );
  return c;
}

export async function deleteContact(ctx: Ctx, id: string) {
  assertCan(ctx, "crm:write");
  const r = await db.contact.deleteMany({ where: { id, orgId: ctx.orgId } });
  if (!r.count) throw new NotFoundError("Contact");
}

export async function logInteraction(
  ctx: Ctx,
  companyId: string,
  type: "CALL" | "EMAIL" | "MEETING" | "NOTE",
  message: string,
) {
  assertCan(ctx, "crm:write");
  await getCompanyOrThrow(ctx, companyId);
  await recordActivity(ctx, "Company", companyId, type, message);
}

export async function addCertification(
  ctx: Ctx,
  input: {
    companyId?: string;
    kind: CertificationKind;
    name: string;
    issuer?: string;
    number?: string;
    issuedAt?: Date;
    expiresAt?: Date;
    notes?: string;
  },
) {
  assertCan(ctx, input.companyId ? "crm:write" : "org:manage");
  if (input.companyId) await getCompanyOrThrow(ctx, input.companyId);
  const c = await db.certification.create({ data: { orgId: ctx.orgId, ...input } });
  await audit(ctx, "certification.added", "Certification", c.id, { companyId: input.companyId ?? null });
  return c;
}

export async function deleteCertification(ctx: Ctx, id: string) {
  const cert = await db.certification.findFirst({ where: { id, orgId: ctx.orgId } });
  if (!cert) throw new NotFoundError("Certification");
  assertCan(ctx, cert.companyId ? "crm:write" : "org:manage");
  await db.certification.delete({ where: { id: cert.id } });
  await audit(ctx, "certification.deleted", "Certification", cert.id);
}

export async function addInsurance(
  ctx: Ctx,
  input: {
    companyId?: string;
    policyType: string;
    carrier?: string;
    policyNumber?: string;
    coverageAmount?: string;
    expiresAt?: Date;
  },
) {
  assertCan(ctx, input.companyId ? "crm:write" : "org:manage");
  if (input.companyId) await getCompanyOrThrow(ctx, input.companyId);
  return db.insurancePolicy.create({
    data: {
      orgId: ctx.orgId,
      ...input,
      coverageAmount: input.coverageAmount ? money(input.coverageAmount).toFixed(2) : null,
    },
  });
}

export async function deleteInsurance(ctx: Ctx, id: string) {
  const p = await db.insurancePolicy.findFirst({ where: { id, orgId: ctx.orgId } });
  if (!p) throw new NotFoundError("Insurance policy");
  assertCan(ctx, p.companyId ? "crm:write" : "org:manage");
  await db.insurancePolicy.delete({ where: { id: p.id } });
}

export async function getCompanyDetail(ctx: Ctx, id: string) {
  const company = await db.company.findFirst({
    where: { id, orgId: ctx.orgId },
    include: {
      contacts: { orderBy: { lastName: "asc" } },
      bids: { orderBy: { createdAt: "desc" }, take: 50 },
      projects: { orderBy: { createdAt: "desc" }, take: 50 },
      certifications: { orderBy: { expiresAt: "asc" } },
      insurance: { orderBy: { expiresAt: "asc" } },
      quotes: {
        include: { quoteRequest: { select: { id: true, title: true } } },
        orderBy: { submittedAt: "desc" },
      },
      documents: { include: { versions: { orderBy: { version: "desc" }, take: 1 } } },
    },
  });
  if (!company) throw new NotFoundError("Company");
  const activities = await db.activity.findMany({
    where: { orgId: ctx.orgId, entityType: "Company", entityId: id },
    orderBy: { createdAt: "desc" },
    take: 100,
  });
  return { company, activities };
}
