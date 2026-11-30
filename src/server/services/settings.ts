import bcrypt from "bcryptjs";
import type { EmailDeliveryMode, Role } from "@prisma/client";
import { db } from "@/lib/db";
import { AppError, ConflictError, NotFoundError } from "@/lib/errors";
import { randomToken } from "@/lib/crypto";
import { assertCan, type Ctx } from "../context";
import { assertNotSharedDemo } from "../demo";
import { audit } from "../audit";

export interface OrgSettingsInput {
  name: string;
  legalName?: string;
  uei?: string;
  cageCode?: string;
  naicsCodes: string[];
  pscCodes: string[];
  keywords: string[];
  serviceStates: string[];
  socioEconomicStatuses: string[];
  overview?: string;
  coreCompetencies: string[];
  differentiators: string[];
  phone?: string;
  email?: string;
  website?: string;
  addressLine1?: string;
  city?: string;
  state?: string;
  postalCode?: string;
  budgetAlertThresholdPct: string;
  defaultOverheadPct: string;
  defaultContingencyPct: string;
  defaultProfitPct: string;
  defaultBondPct: string;
  defaultTaxPct: string;
}

export async function updateOrgSettings(ctx: Ctx, input: OrgSettingsInput) {
  assertCan(ctx, "org:manage");
  if (input.uei && !/^[A-Z0-9]{12}$/.test(input.uei.toUpperCase()))
    throw new AppError("UEI must be 12 letters/digits", "VALIDATION", 422, {
      uei: ["UEI must be 12 alphanumeric characters"],
    });
  if (input.cageCode && !/^[A-Z0-9]{5}$/.test(input.cageCode.toUpperCase()))
    throw new AppError("CAGE code must be 5 characters", "VALIDATION", 422, {
      cageCode: ["CAGE code must be 5 alphanumeric characters"],
    });
  const bad = input.naicsCodes.find((c) => !/^\d{2,6}$/.test(c));
  if (bad)
    throw new AppError(`Invalid NAICS code: ${bad}`, "VALIDATION", 422, {
      naicsCodes: [`Invalid NAICS code: ${bad}`],
    });
  const org = await db.organization.update({
    where: { id: ctx.orgId },
    data: {
      ...input,
      uei: input.uei?.toUpperCase(),
      cageCode: input.cageCode?.toUpperCase(),
      serviceStates: input.serviceStates.map((s) => s.toUpperCase()),
    },
  });
  await audit(ctx, "org.settings_updated", "Organization", ctx.orgId);
  return org;
}

export async function updateEmailSettings(
  ctx: Ctx,
  input: { bidNotificationEmail?: string; emailDeliveryMode: EmailDeliveryMode; confirmExternal: boolean },
) {
  assertCan(ctx, "org:manage");
  if (input.emailDeliveryMode !== "SINK") await assertNotSharedDemo(ctx, "enable external email delivery");
  if (input.emailDeliveryMode !== "SINK" && !input.confirmExternal)
    throw new AppError(
      "Confirm that you are authorized to send real email from this organization",
      "NEEDS_ACK",
      422,
      { confirmExternal: ["Required to enable external delivery"] },
    );
  if (input.emailDeliveryMode === "GMAIL") {
    const g = await db.integrationConnection.findUnique({
      where: { orgId_provider: { orgId: ctx.orgId, provider: "GOOGLE" } },
    });
    if (!g || g.status !== "CONNECTED" || g.mode === "DEMO")
      throw new AppError(
        "Connect a real Google Workspace account before selecting Gmail delivery",
        "VALIDATION",
        422,
      );
  }
  await db.organization.update({
    where: { id: ctx.orgId },
    data: {
      bidNotificationEmail: input.bidNotificationEmail ?? null,
      emailDeliveryMode: input.emailDeliveryMode,
    },
  });
  await audit(ctx, "org.email_settings_updated", "Organization", ctx.orgId, {
    mode: input.emailDeliveryMode,
  });
}

/** Add a team member. New users receive a generated temporary password (shown once to the admin). */
export async function inviteMember(
  ctx: Ctx,
  input: { email: string; name: string; role: Role; title?: string },
) {
  assertCan(ctx, "team:manage");
  await assertNotSharedDemo(ctx, "manage team members");
  const email = input.email.toLowerCase().trim();
  let user = await db.user.findUnique({ where: { email } });
  let tempPassword: string | null = null;
  if (!user) {
    tempPassword = randomToken(12);
    user = await db.user.create({
      data: { email, name: input.name, passwordHash: await bcrypt.hash(tempPassword, 12) },
    });
  }
  const existing = await db.membership.findUnique({
    where: { orgId_userId: { orgId: ctx.orgId, userId: user.id } },
  });
  if (existing) throw new ConflictError("This person is already a member");
  await db.membership.create({
    data: { orgId: ctx.orgId, userId: user.id, role: input.role, title: input.title },
  });
  await audit(ctx, "team.member_added", "Membership", user.id, { role: input.role });
  return { userId: user.id, tempPassword };
}

export async function changeRole(ctx: Ctx, userId: string, role: Role) {
  assertCan(ctx, "team:manage");
  await assertNotSharedDemo(ctx, "manage team members");
  const m = await db.membership.findUnique({ where: { orgId_userId: { orgId: ctx.orgId, userId } } });
  if (!m) throw new NotFoundError("Member");
  if (m.role === "ADMIN" && role !== "ADMIN") {
    const admins = await db.membership.count({ where: { orgId: ctx.orgId, role: "ADMIN" } });
    if (admins <= 1) throw new AppError("An organization must keep at least one admin", "VALIDATION", 422);
  }
  await db.membership.update({ where: { id: m.id }, data: { role } });
  await audit(ctx, "team.role_changed", "Membership", userId, { from: m.role, to: role });
}

export async function removeMember(ctx: Ctx, userId: string) {
  assertCan(ctx, "team:manage");
  await assertNotSharedDemo(ctx, "manage team members");
  if (userId === ctx.userId) throw new AppError("You cannot remove yourself", "VALIDATION", 422);
  const m = await db.membership.findUnique({ where: { orgId_userId: { orgId: ctx.orgId, userId } } });
  if (!m) throw new NotFoundError("Member");
  if (m.role === "ADMIN" && (await db.membership.count({ where: { orgId: ctx.orgId, role: "ADMIN" } })) <= 1)
    throw new AppError("Cannot remove the last admin", "VALIDATION", 422);
  await db.membership.delete({ where: { id: m.id } });
  await audit(ctx, "team.member_removed", "Membership", userId);
}

export async function setNotificationPreference(
  ctx: Ctx,
  eventType: string,
  channel: "inApp" | "email",
  enabled: boolean,
) {
  await db.notificationPreference.upsert({
    where: { orgId_userId_eventType: { orgId: ctx.orgId, userId: ctx.userId, eventType } },
    create: {
      orgId: ctx.orgId,
      userId: ctx.userId,
      eventType,
      inApp: channel === "inApp" ? enabled : true,
      email: channel === "email" ? enabled : false,
    },
    update: { [channel]: enabled },
  });
}

export async function changePassword(ctx: Ctx, current: string, next: string) {
  await assertNotSharedDemo(ctx, "change the password");
  if (next.length < 10) throw new AppError("New password must be at least 10 characters", "VALIDATION", 422);
  const user = await db.user.findUniqueOrThrow({ where: { id: ctx.userId } });
  if (!(await bcrypt.compare(current, user.passwordHash)))
    throw new AppError("Current password is incorrect", "VALIDATION", 422);
  await db.user.update({ where: { id: user.id }, data: { passwordHash: await bcrypt.hash(next, 12) } });
  await audit(ctx, "user.password_changed", "User", user.id);
}
