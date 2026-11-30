import Link from "next/link";
import type { Metadata } from "next";
import { Database } from "lucide-react";
import { db } from "@/lib/db";
import { env } from "@/lib/env";
import { requireSession } from "@/server/session";
import { can, ROLE_LABELS } from "@/server/auth/rbac";
import { NOTIFICATION_TYPES } from "@/server/notifications/service";
import { formatDateTime } from "@/lib/utils";
import { PageHeader, TabNav } from "@/components/app/primitives";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { ActionButton } from "@/components/ui/form";
import { Table, TBody, TD, TH, THead, TR } from "@/components/ui/table";
import { changeRoleAction, notificationPrefAction, removeMemberAction } from "./actions";
import { switchOrgAction } from "../shell-actions";
import { EmailSettingsForm, InviteDialog, OrgForm, PasswordForm } from "./forms";

export const metadata: Metadata = { title: "Settings" };

export default async function SettingsPage({ searchParams }: { searchParams: Promise<{ tab?: string }> }) {
  const s = await requireSession();
  const { ctx } = s;
  const sp = await searchParams;
  const tab = ["team", "notifications", "email", "account", "audit"].includes(sp.tab ?? "")
    ? sp.tab!
    : "organization";
  const admin = can(ctx.role, "org:manage");
  const org = await db.organization.findUniqueOrThrow({ where: { id: ctx.orgId } });
  const tabs = [
    { key: "organization", label: "Organization", href: "/app/settings" },
    { key: "team", label: "Team", href: "/app/settings?tab=team" },
    { key: "notifications", label: "Notifications", href: "/app/settings?tab=notifications" },
    { key: "email", label: "Email", href: "/app/settings?tab=email" },
    { key: "account", label: "My account", href: "/app/settings?tab=account" },
    ...(can(ctx.role, "audit:read")
      ? [{ key: "audit", label: "Audit log", href: "/app/settings?tab=audit" }]
      : []),
  ];
  return (
    <>
      <PageHeader
        title="Settings"
        actions={
          <Button asChild variant="outline">
            <Link href="/app/settings/data">
              <Database /> Data import & export
            </Link>
          </Button>
        }
      />
      <TabNav tabs={tabs} active={tab} />
      {tab === "organization" ? (
        <Card>
          <CardBody>
            <OrgForm
              editable={admin}
              v={{
                name: org.name,
                legalName: org.legalName ?? "",
                uei: org.uei ?? "",
                cageCode: org.cageCode ?? "",
                naicsCodes: org.naicsCodes.join(", "),
                pscCodes: org.pscCodes.join(", "),
                keywords: org.keywords.join(", "),
                serviceStates: org.serviceStates.join(", "),
                socioEconomicStatuses: org.socioEconomicStatuses,
                overview: org.overview ?? "",
                coreCompetencies: org.coreCompetencies.join("\n"),
                differentiators: org.differentiators.join("\n"),
                phone: org.phone ?? "",
                email: org.email ?? "",
                website: org.website ?? "",
                addressLine1: org.addressLine1 ?? "",
                city: org.city ?? "",
                state: org.state ?? "",
                postalCode: org.postalCode ?? "",
                budgetAlertThresholdPct: org.budgetAlertThresholdPct.toString(),
                defaultOverheadPct: org.defaultOverheadPct.toString(),
                defaultContingencyPct: org.defaultContingencyPct.toString(),
                defaultProfitPct: org.defaultProfitPct.toString(),
                defaultBondPct: org.defaultBondPct.toString(),
                defaultTaxPct: org.defaultTaxPct.toString(),
              }}
            />
          </CardBody>
        </Card>
      ) : null}
      {tab === "team" ? (
        <Team orgId={ctx.orgId} me={ctx.userId} canManage={can(ctx.role, "team:manage")} />
      ) : null}
      {tab === "notifications" ? <Prefs orgId={ctx.orgId} userId={ctx.userId} /> : null}
      {tab === "email" ? (
        <Card>
          <CardHeader
            title="Email delivery"
            description="All email is captured by the local sink unless an admin explicitly enables external delivery."
          />
          <CardBody>
            <EmailSettingsForm
              editable={admin}
              mailbox={org.bidNotificationEmail ?? ""}
              mode={org.emailDeliveryMode}
              smtpReady={Boolean(env().SMTP_URL)}
              gmailReady={Boolean(
                await db.integrationConnection.findFirst({
                  where: { orgId: ctx.orgId, provider: "GOOGLE", status: "CONNECTED", mode: { not: "DEMO" } },
                }),
              )}
            />
          </CardBody>
        </Card>
      ) : null}
      {tab === "account" ? (
        <div className="grid gap-4 lg:grid-cols-2">
          <Card>
            <CardHeader title="Change password" description={s.user.email} />
            <CardBody>
              <PasswordForm />
            </CardBody>
          </Card>
          {s.memberships.length > 1 ? (
            <Card>
              <CardHeader title="Organizations" description="Switch the organization you are working in" />
              <ul className="divide-y">
                {s.memberships.map((m) => (
                  <li key={m.orgId} className="flex items-center justify-between px-4 py-2 text-[13px]">
                    <span>
                      {m.orgName}{" "}
                      <span className="text-muted-foreground text-xs">· {ROLE_LABELS[m.role]}</span>
                    </span>
                    {m.orgId === ctx.orgId ? (
                      <span className="text-muted-foreground text-xs">Current</span>
                    ) : (
                      <ActionButton
                        action={switchOrgAction}
                        fields={{ orgId: m.orgId }}
                        size="sm"
                        variant="outline"
                        redirectTo="/app"
                      >
                        Switch
                      </ActionButton>
                    )}
                  </li>
                ))}
              </ul>
            </Card>
          ) : null}
        </div>
      ) : null}
      {tab === "audit" && can(ctx.role, "audit:read") ? <Audit orgId={ctx.orgId} /> : null}
    </>
  );
}

async function Team({ orgId, me, canManage }: { orgId: string; me: string; canManage: boolean }) {
  const members = await db.membership.findMany({
    where: { orgId },
    include: { user: true },
    orderBy: { createdAt: "asc" },
  });
  return (
    <Card>
      <CardHeader
        title="Team members"
        description="Roles are enforced on the server for every action."
        actions={canManage ? <InviteDialog /> : null}
      />
      <Table>
        <THead>
          <TR>
            <TH>Name</TH>
            <TH>Email</TH>
            <TH>Title</TH>
            <TH>Role</TH>
            <TH>Last sign-in</TH>
            <TH />
          </TR>
        </THead>
        <TBody>
          {members.map((m) => (
            <TR key={m.id}>
              <TD className="font-medium">
                {m.user.name}{" "}
                {m.userId === me ? <span className="text-muted-foreground text-xs">(you)</span> : null}
              </TD>
              <TD className="text-xs">{m.user.email}</TD>
              <TD className="text-xs">{m.title ?? "—"}</TD>
              <TD className="text-xs">
                {canManage && m.userId !== me ? (
                  <span className="flex flex-wrap gap-1">
                    {(["ADMIN", "ESTIMATOR", "PROJECT_MANAGER", "FINANCE", "VIEWER"] as const).map((r) =>
                      r === m.role ? (
                        <span key={r} className="bg-navy-50 text-navy-700 rounded px-1.5 py-0.5 font-medium">
                          {ROLE_LABELS[r]}
                        </span>
                      ) : (
                        <ActionButton
                          key={r}
                          action={changeRoleAction}
                          fields={{ userId: m.userId, role: r }}
                          variant="ghost"
                          size="sm"
                          className="!h-6 px-1.5 text-[11px]"
                          success="Role updated"
                        >
                          {ROLE_LABELS[r]}
                        </ActionButton>
                      ),
                    )}
                  </span>
                ) : (
                  ROLE_LABELS[m.role]
                )}
              </TD>
              <TD className="text-xs">{formatDateTime(m.user.lastLoginAt)}</TD>
              <TD className="text-right">
                {canManage && m.userId !== me ? (
                  <ActionButton
                    action={removeMemberAction}
                    fields={{ userId: m.userId }}
                    variant="ghost"
                    size="sm"
                    confirm={`Remove ${m.user.name} from this organization?`}
                    success="Member removed"
                  >
                    Remove
                  </ActionButton>
                ) : null}
              </TD>
            </TR>
          ))}
        </TBody>
      </Table>
    </Card>
  );
}

async function Prefs({ orgId, userId }: { orgId: string; userId: string }) {
  const prefs = await db.notificationPreference.findMany({ where: { orgId, userId } });
  return (
    <Card>
      <CardHeader
        title="My notification preferences"
        description="In-app notifications are on by default. Email copies follow the organization's email delivery setting."
      />
      <Table>
        <THead>
          <TR>
            <TH>Event</TH>
            <TH>In-app</TH>
            <TH>Email</TH>
          </TR>
        </THead>
        <TBody>
          {NOTIFICATION_TYPES.map((t) => {
            const p = prefs.find((x) => x.eventType === t.type);
            const inApp = p?.inApp ?? true;
            const email = p?.email ?? false;
            return (
              <TR key={t.type}>
                <TD>{t.label}</TD>
                <TD>
                  <ActionButton
                    action={notificationPrefAction}
                    fields={{ eventType: t.type, channel: "inApp", enabled: inApp ? "0" : "1" }}
                    size="sm"
                    variant={inApp ? "default" : "outline"}
                  >
                    {inApp ? "On" : "Off"}
                  </ActionButton>
                </TD>
                <TD>
                  <ActionButton
                    action={notificationPrefAction}
                    fields={{ eventType: t.type, channel: "email", enabled: email ? "0" : "1" }}
                    size="sm"
                    variant={email ? "default" : "outline"}
                  >
                    {email ? "On" : "Off"}
                  </ActionButton>
                </TD>
              </TR>
            );
          })}
        </TBody>
      </Table>
    </Card>
  );
}

async function Audit({ orgId }: { orgId: string }) {
  const logs = await db.auditLog.findMany({ where: { orgId }, orderBy: { createdAt: "desc" }, take: 200 });
  const users = await db.user.findMany({
    where: { id: { in: [...new Set(logs.map((l) => l.actorId).filter((x): x is string => !!x))] } },
    select: { id: true, name: true },
  });
  const names = new Map(users.map((u) => [u.id, u.name]));
  return (
    <Card>
      <CardHeader
        title="Audit log"
        description="Most recent 200 security-relevant and data-changing events"
      />
      <Table>
        <THead>
          <TR>
            <TH>When</TH>
            <TH>Actor</TH>
            <TH>Action</TH>
            <TH>Entity</TH>
            <TH>Details</TH>
            <TH>IP</TH>
          </TR>
        </THead>
        <TBody>
          {logs.map((l) => (
            <TR key={l.id}>
              <TD className="text-xs whitespace-nowrap">{formatDateTime(l.createdAt)}</TD>
              <TD className="text-xs">{l.actorId ? (names.get(l.actorId) ?? l.actorId) : "System"}</TD>
              <TD className="font-mono text-xs">{l.action}</TD>
              <TD className="text-xs">
                {l.entityType}
                {l.entityId ? (
                  <span className="text-muted-foreground font-mono"> {l.entityId.slice(0, 10)}</span>
                ) : null}
              </TD>
              <TD className="text-muted-foreground max-w-md truncate font-mono text-[11px]">
                {l.metadata ? JSON.stringify(l.metadata) : ""}
              </TD>
              <TD className="font-mono text-[11px]">{l.ipAddress ?? ""}</TD>
            </TR>
          ))}
        </TBody>
      </Table>
    </Card>
  );
}
