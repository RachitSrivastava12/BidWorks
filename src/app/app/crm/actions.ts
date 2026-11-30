"use server";
import { z } from "zod";
import { revalidatePath } from "next/cache";
import { runAction, type ActionResult } from "@/server/action";
import {
  addCertification,
  addInsurance,
  createCompany,
  createContact,
  deleteCertification,
  deleteContact,
  deleteInsurance,
  logInteraction,
  updateCompany,
} from "@/server/services/crm";
import { csvList, optDate, optId, optMoney, optStr, reqStr } from "@/lib/validation";

type R = Promise<ActionResult>;

const companyFields = {
  type: z.enum(["AGENCY", "COMMERCIAL_CLIENT", "SUBCONTRACTOR", "SUPPLIER"]),
  name: reqStr(200),
  governmentLevel: z.enum(["FEDERAL", "STATE", "LOCAL", "NONE"]).default("NONE"),
  website: optStr(300),
  phone: optStr(40),
  email: z.preprocess((v) => (v === "" ? undefined : v), z.string().email().max(254).optional()),
  addressLine1: optStr(300),
  city: optStr(100),
  state: optStr(2),
  postalCode: optStr(10),
  uei: optStr(12),
  trades: csvList,
  notes: optStr(5000),
};

function refresh(id?: string) {
  revalidatePath("/app/crm");
  revalidatePath("/app/subcontractors");
  if (id) revalidatePath(`/app/crm/${id}`);
}

export async function createCompanyAction(_p: unknown, fd: FormData): R {
  return runAction(z.object(companyFields), fd, async (ctx, d) => {
    const c = await createCompany(ctx, d);
    refresh();
    return { id: c.id };
  });
}

export async function updateCompanyAction(_p: unknown, fd: FormData): R {
  return runAction(z.object({ id: z.string(), ...companyFields }), fd, async (ctx, { id, ...d }) => {
    await updateCompany(ctx, id, d);
    refresh(id);
  });
}

export async function createContactAction(_p: unknown, fd: FormData): R {
  return runAction(
    z.object({
      companyId: optId,
      firstName: reqStr(100),
      lastName: reqStr(100),
      title: optStr(200),
      email: z.preprocess((v) => (v === "" ? undefined : v), z.string().email().optional()),
      phone: optStr(40),
      notes: optStr(2000),
    }),
    fd,
    async (ctx, d) => {
      await createContact(ctx, d);
      refresh(d.companyId);
      revalidatePath("/app/crm/contacts");
    },
  );
}

export async function deleteContactAction(_p: unknown, fd: FormData): R {
  return runAction(z.object({ id: z.string(), companyId: optId }), fd, async (ctx, d) => {
    await deleteContact(ctx, d.id);
    refresh(d.companyId);
    revalidatePath("/app/crm/contacts");
  });
}

export async function logInteractionAction(_p: unknown, fd: FormData): R {
  return runAction(
    z.object({
      companyId: z.string(),
      type: z.enum(["CALL", "EMAIL", "MEETING", "NOTE"]),
      message: reqStr(5000),
    }),
    fd,
    async (ctx, d) => {
      await logInteraction(ctx, d.companyId, d.type, d.message);
      refresh(d.companyId);
    },
  );
}

export async function addCertificationAction(_p: unknown, fd: FormData): R {
  return runAction(
    z.object({
      companyId: optId,
      kind: z.enum(["CERTIFICATION", "LICENSE", "REGISTRATION"]),
      name: reqStr(200),
      issuer: optStr(200),
      number: optStr(100),
      issuedAt: optDate,
      expiresAt: optDate,
      notes: optStr(2000),
    }),
    fd,
    async (ctx, d) => {
      await addCertification(ctx, d);
      refresh(d.companyId);
      revalidatePath("/app/compliance");
    },
  );
}

export async function deleteCertificationAction(_p: unknown, fd: FormData): R {
  return runAction(z.object({ id: z.string(), companyId: optId }), fd, async (ctx, d) => {
    await deleteCertification(ctx, d.id);
    refresh(d.companyId);
    revalidatePath("/app/compliance");
  });
}

export async function addInsuranceAction(_p: unknown, fd: FormData): R {
  return runAction(
    z.object({
      companyId: optId,
      policyType: reqStr(100),
      carrier: optStr(200),
      policyNumber: optStr(100),
      coverageAmount: optMoney,
      expiresAt: optDate,
    }),
    fd,
    async (ctx, d) => {
      await addInsurance(ctx, d);
      refresh(d.companyId);
      revalidatePath("/app/compliance");
    },
  );
}

export async function deleteInsuranceAction(_p: unknown, fd: FormData): R {
  return runAction(z.object({ id: z.string(), companyId: optId }), fd, async (ctx, d) => {
    await deleteInsurance(ctx, d.id);
    refresh(d.companyId);
    revalidatePath("/app/compliance");
  });
}
