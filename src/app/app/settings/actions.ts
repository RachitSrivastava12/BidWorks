"use server";
import { z } from "zod";
import { revalidatePath } from "next/cache";
import { runAction, type ActionResult } from "@/server/action";
import {
  changePassword,
  changeRole,
  inviteMember,
  removeMember,
  setNotificationPreference,
  updateEmailSettings,
  updateOrgSettings,
} from "@/server/services/settings";
import { commitImport, createImportPreview, updateImportMapping } from "@/server/imports/service";
import { checkbox, csvList, optStr, pctStr, reqStr } from "@/lib/validation";
import { AppError } from "@/lib/errors";

type R = Promise<ActionResult>;
const ROLES = ["ADMIN", "ESTIMATOR", "PROJECT_MANAGER", "FINANCE", "VIEWER"] as const;

export async function updateOrgAction(_p: unknown, fd: FormData): R {
  return runAction(
    z.object({
      name: reqStr(200),
      legalName: optStr(300),
      uei: optStr(12),
      cageCode: optStr(5),
      naicsCodes: csvList,
      pscCodes: csvList,
      keywords: csvList,
      serviceStates: csvList,
      socioEconomicStatuses: z
        .union([z.string(), z.array(z.string())])
        .optional()
        .transform((v) => (v ? (Array.isArray(v) ? v : [v]) : [])),
      overview: optStr(5000),
      coreCompetencies: z.preprocess(
        (v) =>
          typeof v === "string"
            ? v
                .split("\n")
                .map((s) => s.trim())
                .filter(Boolean)
            : [],
        z.array(z.string().max(300)).max(20),
      ),
      differentiators: z.preprocess(
        (v) =>
          typeof v === "string"
            ? v
                .split("\n")
                .map((s) => s.trim())
                .filter(Boolean)
            : [],
        z.array(z.string().max(300)).max(20),
      ),
      phone: optStr(40),
      email: optStr(254),
      website: optStr(300),
      addressLine1: optStr(300),
      city: optStr(100),
      state: optStr(2),
      postalCode: optStr(10),
      budgetAlertThresholdPct: pctStr,
      defaultOverheadPct: pctStr,
      defaultContingencyPct: pctStr,
      defaultProfitPct: pctStr,
      defaultBondPct: pctStr,
      defaultTaxPct: pctStr,
    }),
    fd,
    async (ctx, d) => {
      await updateOrgSettings(ctx, d);
      revalidatePath("/app", "layout");
    },
  );
}

export async function updateEmailSettingsAction(_p: unknown, fd: FormData): R {
  return runAction(
    z.object({
      bidNotificationEmail: z.preprocess((v) => (v === "" ? undefined : v), z.string().email().optional()),
      emailDeliveryMode: z.enum(["SINK", "SMTP", "GMAIL"]),
      confirmExternal: checkbox,
    }),
    fd,
    async (ctx, d) => {
      await updateEmailSettings(ctx, d);
      revalidatePath("/app/settings");
    },
  );
}

export async function inviteMemberAction(_p: unknown, fd: FormData): R {
  return runAction(
    z.object({ email: z.string().email(), name: reqStr(200), role: z.enum(ROLES), title: optStr(200) }),
    fd,
    async (ctx, d) => {
      const r = await inviteMember(ctx, d);
      revalidatePath("/app/settings");
      return r;
    },
  );
}

export async function changeRoleAction(_p: unknown, fd: FormData): R {
  return runAction(z.object({ userId: z.string(), role: z.enum(ROLES) }), fd, async (ctx, d) => {
    await changeRole(ctx, d.userId, d.role);
    revalidatePath("/app/settings");
  });
}

export async function removeMemberAction(_p: unknown, fd: FormData): R {
  return runAction(z.object({ userId: z.string() }), fd, async (ctx, d) => {
    await removeMember(ctx, d.userId);
    revalidatePath("/app/settings");
  });
}

export async function notificationPrefAction(_p: unknown, fd: FormData): R {
  return runAction(
    z.object({
      eventType: z.string().max(60),
      channel: z.enum(["inApp", "email"]),
      enabled: z.enum(["1", "0"]),
    }),
    fd,
    async (ctx, d) => {
      await setNotificationPreference(ctx, d.eventType, d.channel, d.enabled === "1");
      revalidatePath("/app/settings");
    },
  );
}

export async function changePasswordAction(_p: unknown, fd: FormData): R {
  return runAction(
    z.object({
      current: z.string().min(1).max(200),
      next: z.string().min(10, "At least 10 characters").max(200),
      confirm: z.string(),
    }),
    fd,
    async (ctx, d) => {
      if (d.next !== d.confirm)
        throw new AppError("Passwords do not match", "VALIDATION", 422, {
          confirm: ["Passwords do not match"],
        });
      await changePassword(ctx, d.current, d.next);
    },
  );
}

const ENTITIES = [
  "OPPORTUNITIES",
  "CLIENTS",
  "CONTACTS",
  "SUBCONTRACTORS",
  "SUPPLIERS",
  "COST_CODES",
  "HISTORICAL_BIDS",
  "PROJECT_COSTS",
] as const;

export async function uploadImportAction(_p: unknown, fd: FormData): R {
  const file = fd.get("file");
  fd.delete("file");
  return runAction(
    z.object({
      entity: z.enum(ENTITIES),
      source: z.enum(["MANUAL", "BIDNET", "STATE_PORTAL", "LOCAL_PORTAL"]).optional(),
    }),
    fd,
    async (ctx, d) => {
      if (!(file instanceof File) || file.size === 0)
        throw new AppError("Choose a CSV file", "VALIDATION", 422, { file: ["Choose a CSV file"] });
      if (!/\.(csv|txt)$/i.test(file.name))
        throw new AppError("Only .csv files are accepted", "VALIDATION", 422, {
          file: ["Only .csv files are accepted"],
        });
      const text = Buffer.from(await file.arrayBuffer()).toString("utf8");
      const job = await createImportPreview(ctx, {
        entity: d.entity,
        fileName: file.name,
        text,
        source: d.source,
      });
      revalidatePath("/app/settings/data");
      return { id: job.id };
    },
  );
}

export async function updateMappingAction(_p: unknown, fd: FormData): R {
  return runAction(z.object({ id: z.string(), mapping: z.string().max(10000) }), fd, async (ctx, d) => {
    let mapping: Record<string, string>;
    try {
      mapping = z.record(z.string(), z.string()).parse(JSON.parse(d.mapping));
    } catch {
      throw new AppError("Invalid mapping", "VALIDATION", 422);
    }
    await updateImportMapping(ctx, d.id, mapping);
    revalidatePath(`/app/settings/data/${d.id}`);
  });
}

export async function commitImportAction(_p: unknown, fd: FormData): R {
  return runAction(z.object({ id: z.string(), acknowledgeInvalid: checkbox }), fd, async (ctx, d) => {
    const job = await commitImport(ctx, d.id, d.acknowledgeInvalid);
    revalidatePath(`/app/settings/data/${d.id}`);
    revalidatePath("/app/settings/data");
    return { created: job.createdCount };
  });
}
