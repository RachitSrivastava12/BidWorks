import Link from "next/link";
import type { Metadata } from "next";
import { FlaskConical, RotateCcw, Trash2 } from "lucide-react";
import { db } from "@/lib/db";
import { requireSession } from "@/server/session";
import { can } from "@/server/auth/rbac";
import { TRIGGER_INFO, type AutomationAction } from "@/server/automation/schema";
import { SIGNATURE_HEADER } from "@/server/automation/webhook-security";
import { formatDateTime, requestNow, titleCase } from "@/lib/utils";
import { EmptyState, EXEC_TONES, PageHeader, Stat, StatusBadge, TabNav } from "@/components/app/primitives";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { ActionButton } from "@/components/ui/form";
import { Table, TBody, TD, TH, THead, TR } from "@/components/ui/table";
import {
  deleteRuleAction,
  deleteWebhookAction,
  retryDeliveryAction,
  retryEmailAction,
  retryExecutionAction,
  testRuleAction,
  toggleRuleAction,
  toggleWebhookAction,
} from "./actions";
import { NewRuleDialog, NewWebhookDialog, RotateSecretButton } from "./client";

export const metadata: Metadata = { title: "Automations" };

const ACTION_LABEL: Record<string, string> = {
  notify: "Notify",
  email: "Email",
  task: "Task",
  webhook: "Webhook",
  document: "Document",
};

export default async function AutomationsPage({
  searchParams,
}: {
  searchParams: Promise<{ tab?: string; status?: string }>;
}) {
  const { ctx } = await requireSession();
  const sp = await searchParams;
  const tab = ["history", "webhooks", "email"].includes(sp.tab ?? "") ? sp.tab! : "rules";
  const manage = can(ctx.role, "automation:manage");
  const [rules, webhooks] = await Promise.all([
    db.automationRule.findMany({
      where: { orgId: ctx.orgId },
      include: {
        executions: { orderBy: { createdAt: "desc" }, take: 1 },
        _count: { select: { executions: { where: { status: "FAILED" } } } },
      },
      orderBy: { createdAt: "asc" },
    }),
    db.webhookEndpoint.findMany({ where: { orgId: ctx.orgId }, orderBy: { createdAt: "asc" } }),
  ]);
  const triggers = Object.entries(TRIGGER_INFO).map(([key, v]) => ({
    key,
    label: v.label,
    description: v.description,
  }));
  const failed = await db.automationExecution.count({ where: { orgId: ctx.orgId, status: "FAILED" } });
  return (
    <>
      <PageHeader
        title="Automations"
        description="Event-driven rules with idempotent execution, retries and full history. Webhooks are signed and work with Zapier or Make via their generic webhook steps (no marketplace app)."
        actions={
          manage && tab === "rules" ? (
            <NewRuleDialog triggers={triggers} webhooks={webhooks.map((w) => ({ id: w.id, name: w.name }))} />
          ) : manage && tab === "webhooks" ? (
            <NewWebhookDialog />
          ) : null
        }
      />
      <TabNav
        active={tab}
        tabs={[
          { key: "rules", label: "Rules", href: "/app/automations", count: rules.length },
          {
            key: "history",
            label: "Execution history",
            href: "/app/automations?tab=history",
            count: failed || undefined,
          },
          {
            key: "webhooks",
            label: "Webhooks",
            href: "/app/automations?tab=webhooks",
            count: webhooks.length,
          },
          { key: "email", label: "Email outbox", href: "/app/automations?tab=email" },
        ]}
      />
      {tab === "rules" ? (
        <Card>
          {rules.length === 0 ? (
            <EmptyState
              title="No automations yet"
              description="Create a rule to notify people, create tasks, send email, deliver webhooks or generate documents when things happen."
            />
          ) : (
            <Table>
              <THead>
                <TR>
                  <TH>Rule</TH>
                  <TH>Trigger</TH>
                  <TH>Actions</TH>
                  <TH>Last run</TH>
                  <TH numeric>Failures</TH>
                  <TH>Status</TH>
                  <TH />
                </TR>
              </THead>
              <TBody>
                {rules.map((r) => {
                  const actions = (r.actions as AutomationAction[]) ?? [];
                  const last = r.executions[0];
                  return (
                    <TR key={r.id}>
                      <TD>
                        <Link href={`/app/automations/${r.id}`} className="font-medium hover:underline">
                          {r.name}
                        </Link>
                        {r.description ? (
                          <div className="text-muted-foreground text-xs">{r.description}</div>
                        ) : null}
                      </TD>
                      <TD className="text-xs">{TRIGGER_INFO[r.trigger].label}</TD>
                      <TD>
                        <div className="flex flex-wrap gap-1">
                          {actions.map((a, i) => (
                            <Badge key={i}>{ACTION_LABEL[a.type]}</Badge>
                          ))}
                        </div>
                      </TD>
                      <TD className="text-xs">
                        {last ? (
                          <span className="flex items-center gap-1.5">
                            {formatDateTime(last.createdAt)}{" "}
                            <StatusBadge value={last.status} map={EXEC_TONES} />
                          </span>
                        ) : (
                          "Never"
                        )}
                      </TD>
                      <TD numeric className={r._count.executions ? "text-destructive" : ""}>
                        {r._count.executions}
                      </TD>
                      <TD>{r.enabled ? <Badge tone="green">Enabled</Badge> : <Badge>Disabled</Badge>}</TD>
                      <TD className="text-right whitespace-nowrap">
                        {manage ? (
                          <>
                            <ActionButton
                              action={testRuleAction}
                              fields={{ id: r.id }}
                              variant="outline"
                              size="sm"
                              success="Test run finished — see execution history"
                            >
                              <FlaskConical /> Test
                            </ActionButton>{" "}
                            <ActionButton
                              action={toggleRuleAction}
                              fields={{ id: r.id, enabled: r.enabled ? "0" : "1" }}
                              variant="ghost"
                              size="sm"
                            >
                              {r.enabled ? "Disable" : "Enable"}
                            </ActionButton>
                            <ActionButton
                              action={deleteRuleAction}
                              fields={{ id: r.id }}
                              variant="ghost"
                              size="icon"
                              confirm={`Delete "${r.name}" and its history?`}
                              title="Delete"
                            >
                              <Trash2 />
                              <span className="sr-only">Delete</span>
                            </ActionButton>
                          </>
                        ) : null}
                      </TD>
                    </TR>
                  );
                })}
              </TBody>
            </Table>
          )}
        </Card>
      ) : null}
      {tab === "history" ? <History orgId={ctx.orgId} manage={manage} status={sp.status} /> : null}
      {tab === "webhooks" ? (
        <div className="space-y-4">
          <Card>
            {webhooks.length === 0 ? (
              <EmptyState
                title="No webhook endpoints"
                description="Add an HTTPS endpoint, then use it in a rule's “Deliver webhook” action."
              />
            ) : (
              <Table>
                <THead>
                  <TR>
                    <TH>Endpoint</TH>
                    <TH>URL</TH>
                    <TH>Status</TH>
                    <TH />
                  </TR>
                </THead>
                <TBody>
                  {webhooks.map((w) => (
                    <TR key={w.id}>
                      <TD className="font-medium">{w.name}</TD>
                      <TD className="max-w-md truncate font-mono text-xs">{w.url}</TD>
                      <TD>{w.enabled ? <Badge tone="green">Enabled</Badge> : <Badge>Disabled</Badge>}</TD>
                      <TD className="text-right whitespace-nowrap">
                        {manage ? (
                          <>
                            <RotateSecretButton id={w.id} />
                            <ActionButton
                              action={toggleWebhookAction}
                              fields={{ id: w.id, enabled: w.enabled ? "0" : "1" }}
                              variant="ghost"
                              size="sm"
                            >
                              {w.enabled ? "Disable" : "Enable"}
                            </ActionButton>
                            <ActionButton
                              action={deleteWebhookAction}
                              fields={{ id: w.id }}
                              variant="ghost"
                              size="icon"
                              confirm="Delete this endpoint and its delivery history?"
                              title="Delete"
                            >
                              <Trash2 />
                              <span className="sr-only">Delete</span>
                            </ActionButton>
                          </>
                        ) : null}
                      </TD>
                    </TR>
                  ))}
                </TBody>
              </Table>
            )}
          </Card>
          <Card>
            <CardHeader title="Verifying signatures" />
            <CardBody className="text-muted-foreground space-y-2 text-xs">
              <p>
                Each delivery is a JSON <code>POST</code> with headers{" "}
                <code>{SIGNATURE_HEADER}: t=&lt;unix&gt;,v1=&lt;hex&gt;</code>, <code>BidWorks-Event</code>,{" "}
                <code>BidWorks-Delivery</code> and <code>Idempotency-Key</code>. Compute{" "}
                <code>HMAC-SHA256(secret, t + &quot;.&quot; + rawBody)</code>, compare in constant time, and
                reject timestamps older than 5 minutes. Use the idempotency key to ignore redeliveries.
              </p>
              <p>
                Retries: 1m, 5m, 30m, 2h, 6h after network errors, timeouts, HTTP 408/425/429 and 5xx. Other
                4xx responses fail immediately. Redirects are not followed.
              </p>
            </CardBody>
          </Card>
          <Deliveries orgId={ctx.orgId} manage={manage} />
        </div>
      ) : null}
      {tab === "email" ? <Outbox orgId={ctx.orgId} manage={manage} /> : null}
    </>
  );
}

const EXEC_STATUSES = ["SUCCEEDED", "FAILED", "SKIPPED", "RUNNING", "PENDING"] as const;

async function History({ orgId, manage, status }: { orgId: string; manage: boolean; status?: string }) {
  const filter = (EXEC_STATUSES as readonly string[]).includes(status ?? "")
    ? (status as (typeof EXEC_STATUSES)[number])
    : undefined;
  const since = new Date(requestNow() - 30 * 86_400_000);
  const counts = await db.automationExecution.groupBy({
    by: ["status"],
    where: { orgId, createdAt: { gte: since } },
    _count: true,
  });
  const countOf = (s: string) => counts.find((c) => c.status === s)?._count ?? 0;
  const total = counts.reduce((a, c) => a + c._count, 0);
  const execs = await db.automationExecution.findMany({
    where: { orgId, ...(filter ? { status: filter } : {}) },
    include: {
      rule: { select: { id: true, name: true } },
      event: { select: { trigger: true, payload: true } },
    },
    orderBy: { createdAt: "desc" },
    take: 150,
  });
  return (
    <>
      <div className="mb-4 grid grid-cols-2 gap-3 md:grid-cols-4">
        <Stat label="Executions (30 days)" value={total} />
        <Stat
          label="Succeeded"
          value={countOf("SUCCEEDED")}
          tone="good"
          sub={total ? `${Math.round((countOf("SUCCEEDED") / total) * 100)}% of runs` : undefined}
        />
        <Stat
          label="Failed"
          value={countOf("FAILED")}
          tone={countOf("FAILED") ? "bad" : "default"}
          sub="Retry from the table below"
        />
        <Stat label="Skipped" value={countOf("SKIPPED")} sub="Conditions not met" />
      </div>
      <div className="mb-3 flex flex-wrap gap-2 text-xs" role="group" aria-label="Filter by status">
        {[["", "All"], ...EXEC_STATUSES.map((x) => [x, x.charAt(0) + x.slice(1).toLowerCase()])].map(
          ([v, l]) => (
            <Link
              key={v || "all"}
              href={v ? `/app/automations?tab=history&status=${v}` : "/app/automations?tab=history"}
              aria-current={(filter ?? "") === v ? "page" : undefined}
              className={`rounded-full border px-3 py-1 ${(filter ?? "") === v ? "border-navy-600 bg-navy-50 text-navy-700 font-medium" : "bg-surface hover:text-foreground text-slate-600"}`}
            >
              {l}
            </Link>
          ),
        )}
      </div>
      <Card>
        {execs.length === 0 ? (
          <EmptyState title="No executions yet" />
        ) : (
          <Table>
            <THead>
              <TR>
                <TH>When</TH>
                <TH>Rule</TH>
                <TH>Event</TH>
                <TH>Status</TH>
                <TH numeric>Attempts</TH>
                <TH>Result</TH>
                <TH />
              </TR>
            </THead>
            <TBody>
              {execs.map((e) => {
                const results =
                  (e.results as
                    | { type?: string; ok?: boolean; detail?: string; reason?: string }[]
                    | { reason?: string }
                    | null) ?? null;
                return (
                  <TR key={e.id}>
                    <TD className="text-xs whitespace-nowrap">{formatDateTime(e.createdAt)}</TD>
                    <TD className="text-xs">
                      <Link href={`/app/automations/${e.rule.id}`} className="hover:underline">
                        {e.rule.name}
                      </Link>
                      {e.isTest ? (
                        <Badge tone="purple" className="ml-1">
                          Test
                        </Badge>
                      ) : null}
                    </TD>
                    <TD className="max-w-xs text-xs">
                      <div className="font-medium">{TRIGGER_INFO[e.event.trigger].label}</div>
                      <div className="text-muted-foreground truncate">
                        {String((e.event.payload as { title?: string }).title ?? "")}
                      </div>
                    </TD>
                    <TD>
                      <StatusBadge value={e.status} map={EXEC_TONES} />
                    </TD>
                    <TD numeric>{e.attempts}</TD>
                    <TD className="max-w-sm text-xs">
                      {e.error ? <span className="text-destructive">{e.error}</span> : null}
                      {Array.isArray(results) ? (
                        <ul>
                          {results.map((r, i) => (
                            <li key={i} className={r.ok ? "" : "text-destructive"}>
                              {titleCase(r.type ?? "")}: {r.detail}
                            </li>
                          ))}
                        </ul>
                      ) : results?.reason ? (
                        <span className="text-muted-foreground">Skipped: {results.reason}</span>
                      ) : null}
                    </TD>
                    <TD>
                      {manage && e.status === "FAILED" ? (
                        <ActionButton
                          action={retryExecutionAction}
                          fields={{ id: e.id, ruleId: e.rule.id }}
                          size="sm"
                          variant="outline"
                          success="Retried"
                        >
                          <RotateCcw /> Retry
                        </ActionButton>
                      ) : null}
                    </TD>
                  </TR>
                );
              })}
            </TBody>
          </Table>
        )}
      </Card>
    </>
  );
}

async function Deliveries({ orgId, manage }: { orgId: string; manage: boolean }) {
  const ds = await db.webhookDelivery.findMany({
    where: { orgId },
    include: { endpoint: { select: { name: true } } },
    orderBy: { createdAt: "desc" },
    take: 100,
  });
  return (
    <Card>
      <CardHeader title="Delivery log" />
      {ds.length === 0 ? (
        <p className="text-muted-foreground px-4 py-6 text-center text-xs">No deliveries yet.</p>
      ) : (
        <Table>
          <THead>
            <TR>
              <TH>Created</TH>
              <TH>Endpoint</TH>
              <TH>Event</TH>
              <TH>Status</TH>
              <TH numeric>Attempts</TH>
              <TH>Response / error</TH>
              <TH>Next attempt</TH>
              <TH />
            </TR>
          </THead>
          <TBody>
            {ds.map((d) => (
              <TR key={d.id}>
                <TD className="text-xs whitespace-nowrap">{formatDateTime(d.createdAt)}</TD>
                <TD className="text-xs">{d.endpoint.name}</TD>
                <TD className="font-mono text-xs">{d.eventType}</TD>
                <TD>
                  <StatusBadge value={d.status} map={EXEC_TONES} />
                </TD>
                <TD numeric>{d.attempts}</TD>
                <TD className="max-w-xs text-xs">
                  {d.responseStatus ? `HTTP ${d.responseStatus}` : ""}{" "}
                  {d.lastError ? <span className="text-destructive">{d.lastError}</span> : null}
                </TD>
                <TD className="text-xs">{formatDateTime(d.nextAttemptAt)}</TD>
                <TD>
                  {manage && d.status !== "DELIVERED" ? (
                    <ActionButton
                      action={retryDeliveryAction}
                      fields={{ id: d.id }}
                      size="sm"
                      variant="outline"
                      success="Delivery attempted"
                    >
                      Retry
                    </ActionButton>
                  ) : null}
                </TD>
              </TR>
            ))}
          </TBody>
        </Table>
      )}
    </Card>
  );
}

async function Outbox({ orgId, manage }: { orgId: string; manage: boolean }) {
  const emails = await db.emailOutbox.findMany({
    where: { orgId },
    orderBy: { createdAt: "desc" },
    take: 100,
  });
  return (
    <Card>
      <CardHeader
        title="Email outbox"
        description="CAPTURED = delivered to the local email sink only (Mailpit at http://localhost:8025 in development); nothing was sent externally."
      />
      {emails.length === 0 ? (
        <p className="text-muted-foreground px-4 py-6 text-center text-xs">No emails yet.</p>
      ) : (
        <Table>
          <THead>
            <TR>
              <TH>Created</TH>
              <TH>To</TH>
              <TH>Subject</TH>
              <TH>Transport</TH>
              <TH>Status</TH>
              <TH>Error</TH>
              <TH />
            </TR>
          </THead>
          <TBody>
            {emails.map((e) => (
              <TR key={e.id}>
                <TD className="text-xs whitespace-nowrap">{formatDateTime(e.createdAt)}</TD>
                <TD className="text-xs">{e.toAddress}</TD>
                <TD className="max-w-sm text-xs">{e.subject}</TD>
                <TD className="text-xs">{titleCase(e.transport)}</TD>
                <TD>
                  <StatusBadge value={e.status} map={EXEC_TONES} />
                </TD>
                <TD className="text-destructive max-w-xs text-xs">{e.lastError}</TD>
                <TD>
                  {manage && e.status === "FAILED" ? (
                    <ActionButton action={retryEmailAction} fields={{ id: e.id }} size="sm" variant="outline">
                      Retry
                    </ActionButton>
                  ) : null}
                </TD>
              </TR>
            ))}
          </TBody>
        </Table>
      )}
    </Card>
  );
}
