import type { Metadata } from "next";
import { FlaskConical, RotateCcw } from "lucide-react";
import { db } from "@/lib/db";
import { requireSession } from "@/server/session";
import { can } from "@/server/auth/rbac";
import { NotFoundError } from "@/lib/errors";
import { TRIGGER_INFO, type AutomationAction } from "@/server/automation/schema";
import { formatDateTime, titleCase } from "@/lib/utils";
import { EXEC_TONES, KV, PageHeader, StatusBadge } from "@/components/app/primitives";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { ActionButton } from "@/components/ui/form";
import { Table, TBody, TD, TH, THead, TR } from "@/components/ui/table";
import { retryExecutionAction, testRuleAction, toggleRuleAction } from "../actions";
import { NewRuleDialog } from "../client";

export const metadata: Metadata = { title: "Automation" };

export default async function RulePage({ params }: { params: Promise<{ id: string }> }) {
  const { ctx } = await requireSession();
  const { id } = await params;
  const rule = await db.automationRule.findFirst({
    where: { id, orgId: ctx.orgId },
    include: { executions: { include: { event: true }, orderBy: { createdAt: "desc" }, take: 100 } },
  });
  if (!rule) throw new NotFoundError("Automation");
  const webhooks = await db.webhookEndpoint.findMany({
    where: { orgId: ctx.orgId },
    select: { id: true, name: true },
  });
  const manage = can(ctx.role, "automation:manage");
  const actions = rule.actions as AutomationAction[];
  const triggers = Object.entries(TRIGGER_INFO).map(([key, v]) => ({
    key,
    label: v.label,
    description: v.description,
  }));
  return (
    <>
      <PageHeader
        breadcrumbs={[{ label: "Automations", href: "/app/automations" }, { label: rule.name }]}
        title={rule.name}
        description={
          <span className="flex items-center gap-2">
            {rule.enabled ? <Badge tone="green">Enabled</Badge> : <Badge>Disabled</Badge>}{" "}
            {TRIGGER_INFO[rule.trigger].label}
          </span>
        }
        actions={
          manage ? (
            <>
              <ActionButton action={testRuleAction} fields={{ id: rule.id }} success="Test run complete">
                <FlaskConical /> Run test
              </ActionButton>
              <ActionButton
                action={toggleRuleAction}
                fields={{ id: rule.id, enabled: rule.enabled ? "0" : "1" }}
                variant="outline"
              >
                {rule.enabled ? "Disable" : "Enable"}
              </ActionButton>
              <NewRuleDialog
                triggers={triggers}
                webhooks={webhooks}
                values={{
                  id: rule.id,
                  name: rule.name,
                  description: rule.description ?? "",
                  trigger: rule.trigger,
                  conditions: rule.conditions as Record<string, number | string>,
                  actions: actions as never,
                }}
              />
            </>
          ) : null
        }
      />
      <div className="mb-4 grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader title="Definition" />
          <CardBody>
            <KV
              items={[
                ["Trigger", TRIGGER_INFO[rule.trigger].description],
                [
                  "Conditions",
                  Object.keys(rule.conditions as object).length ? (
                    <code key="c" className="text-xs">
                      {JSON.stringify(rule.conditions)}
                    </code>
                  ) : (
                    "None"
                  ),
                ],
                ["Last run", formatDateTime(rule.lastRunAt)],
                ["Created", formatDateTime(rule.createdAt)],
              ]}
            />
          </CardBody>
        </Card>
        <Card>
          <CardHeader
            title="Actions"
            description="Run in order; each action has its own idempotency key so retries never duplicate side effects"
          />
          <ol className="divide-y">
            {actions.map((a, i) => (
              <li key={i} className="px-4 py-2 text-[13px]">
                <span className="text-muted-foreground mr-2 text-xs">{i + 1}.</span>
                <Badge className="mr-2">{titleCase(a.type)}</Badge>
                {a.type === "notify"
                  ? `Roles: ${a.roles.map(titleCase).join(", ") || "none"}${a.includeOwner ? " + record owner" : ""}`
                  : a.type === "email"
                    ? `To ${a.to === "org_mailbox" ? "bid notification mailbox" : a.to}: “${a.subject}”`
                    : a.type === "task"
                      ? `“${a.title}” due in ${a.dueInDays} day(s)`
                      : a.type === "webhook"
                        ? (webhooks.find((w) => w.id === a.endpointId)?.name ?? "Unknown endpoint")
                        : titleCase(a.kind)}
              </li>
            ))}
          </ol>
        </Card>
      </div>
      <Card>
        <CardHeader title="Execution history" />
        <Table>
          <THead>
            <TR>
              <TH>When</TH>
              <TH>Event</TH>
              <TH>Status</TH>
              <TH numeric>Attempts</TH>
              <TH>Details</TH>
              <TH />
            </TR>
          </THead>
          <TBody>
            {rule.executions.map((e) => {
              const results = e.results as
                { type?: string; ok?: boolean; detail?: string }[] | { reason?: string } | null;
              return (
                <TR key={e.id}>
                  <TD className="text-xs whitespace-nowrap">
                    {formatDateTime(e.createdAt)} {e.isTest ? <Badge tone="purple">Test</Badge> : null}
                  </TD>
                  <TD className="max-w-sm text-xs">
                    {String((e.event.payload as { title?: string }).title ?? e.event.entityId)}
                  </TD>
                  <TD>
                    <StatusBadge value={e.status} map={EXEC_TONES} />
                  </TD>
                  <TD numeric>{e.attempts}</TD>
                  <TD className="max-w-md text-xs">
                    {Array.isArray(results) ? (
                      results.map((r, i) => (
                        <div key={i} className={r.ok ? "" : "text-destructive"}>
                          {titleCase(r.type ?? "")}: {r.detail}
                        </div>
                      ))
                    ) : results && "reason" in results ? (
                      <span className="text-muted-foreground">Skipped: {results.reason}</span>
                    ) : null}
                  </TD>
                  <TD>
                    {manage && e.status === "FAILED" ? (
                      <ActionButton
                        action={retryExecutionAction}
                        fields={{ id: e.id, ruleId: rule.id }}
                        size="sm"
                        variant="outline"
                      >
                        <RotateCcw /> Retry
                      </ActionButton>
                    ) : null}
                  </TD>
                </TR>
              );
            })}
            {rule.executions.length === 0 ? (
              <TR>
                <TD colSpan={6} className="text-muted-foreground py-6 text-center text-xs">
                  No executions yet. Use “Run test” to try it safely.
                </TD>
              </TR>
            ) : null}
          </TBody>
        </Table>
      </Card>
    </>
  );
}
