import Link from "next/link";
import type { Metadata } from "next";
import type { IntegrationConnection } from "@prisma/client";
import { db } from "@/lib/db";
import { env } from "@/lib/env";
import { decrypt, maskSecret } from "@/lib/crypto";
import { requireSession } from "@/server/session";
import { can } from "@/server/auth/rbac";
import { GOOGLE_SCOPES, googleConfigured } from "@/server/integrations/google";
import { qboConfigured } from "@/server/integrations/quickbooks";
import { formatUSD } from "@/lib/money";
import { formatDateTime, requestNow, titleCase } from "@/lib/utils";
import { EXEC_TONES, PageHeader, StatusBadge } from "@/components/app/primitives";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ActionButton } from "@/components/ui/form";
import { Table, TBody, TD, TH, THead, TR } from "@/components/ui/table";
import { accountingDecisionAction, connectDemoAction, disconnectAction } from "./actions";
import { removeSamKeyAction } from "../opportunities/actions";
import { ImportExpensesForm, IntegrationSettingsForm, SamKeyForm } from "./client";

export const metadata: Metadata = { title: "Integrations" };

function connState(c: IntegrationConnection | null) {
  if (!c || c.status === "DISCONNECTED")
    return {
      tone: "neutral" as const,
      label: "Not connected",
      detail: "No credentials stored. Nothing is sent to this service.",
      bar: "border-l-slate-300",
    };
  if (c.status === "ERROR")
    return {
      tone: "red" as const,
      label: "Needs attention",
      detail: "The last request failed or access was revoked. Reconnect to restore.",
      bar: "border-l-red-500",
    };
  if (c.mode === "DEMO")
    return {
      tone: "purple" as const,
      label: "Demo adapter — not live",
      detail:
        "Runs entirely inside BidWorks. No external account is contacted and no real records are created.",
      bar: "border-l-violet-500",
    };
  if (c.mode === "SANDBOX")
    return {
      tone: "amber" as const,
      label: "Sandbox connected",
      detail: "Connected to a provider sandbox through OAuth. Records created there are test data.",
      bar: "border-l-amber-500",
    };
  return {
    tone: "green" as const,
    label: "Live account connected",
    detail: "Connected through OAuth to a real account. Writes still require explicit approval.",
    bar: "border-l-emerald-500",
  };
}

function ConnBadge({ c }: { c: IntegrationConnection | null }) {
  const st = connState(c);
  return (
    <Badge tone={st.tone} dot>
      {st.label}
    </Badge>
  );
}

function ConnPanel({ c }: { c: IntegrationConnection | null }) {
  const st = connState(c);
  return (
    <div className={`rounded-md border border-l-4 bg-slate-50/70 px-3 py-2.5 ${st.bar}`}>
      <p className="text-foreground text-[12.5px] font-semibold">{st.label}</p>
      <p className="text-muted-foreground mt-0.5 text-[12px] leading-relaxed">{st.detail}</p>
    </div>
  );
}

export default async function IntegrationsPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string; connected?: string }>;
}) {
  const { ctx } = await requireSession();
  const sp = await searchParams;
  const admin = can(ctx.role, "integration:manage");
  const [conns, samCfg, requests, logs, projects] = await Promise.all([
    db.integrationConnection.findMany({ where: { orgId: ctx.orgId } }),
    db.providerConfig.findUnique({ where: { orgId_source: { orgId: ctx.orgId, source: "SAM_GOV" } } }),
    db.accountingSyncRequest.findMany({
      where: { orgId: ctx.orgId },
      orderBy: { createdAt: "desc" },
      take: 50,
    }),
    db.integrationSyncLog.findMany({ where: { orgId: ctx.orgId }, orderBy: { createdAt: "desc" }, take: 40 }),
    db.project.findMany({
      where: { orgId: ctx.orgId, status: { not: "COMPLETED" } },
      select: { id: true, number: true, name: true },
    }),
  ]);
  const google = conns.find((c) => c.provider === "GOOGLE") ?? null;
  const qbo = conns.find((c) => c.provider === "QUICKBOOKS") ?? null;
  const samKeyMask = samCfg?.encryptedApiKey ? maskSecret(decrypt(samCfg.encryptedApiKey)) : null;
  const envSam = Boolean(env().SAM_API_KEY);
  const canApprove = can(ctx.role, "accounting:approve");
  return (
    <>
      <PageHeader
        title="Integrations"
        description="Credentials are encrypted at rest (AES-256-GCM) and never shown again after saving. Demo adapters are clearly labeled and never contact external services."
      />
      {sp.error ? (
        <p
          role="alert"
          className="mb-4 rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-800"
        >
          {sp.error}
        </p>
      ) : null}
      {sp.connected ? (
        <p className="mb-4 rounded-md border border-green-200 bg-green-50 px-3 py-2 text-xs text-green-800">
          Connected successfully.
        </p>
      ) : null}
      <div className="grid gap-4 xl:grid-cols-3">
        <Card id="sam">
          <CardHeader
            title="SAM.gov opportunities"
            description="GSA Get Opportunities Public API v2"
            actions={
              samKeyMask || envSam ? (
                <Badge tone="green">Key configured</Badge>
              ) : (
                <Badge tone="amber">No API key</Badge>
              )
            }
          />
          <CardBody className="space-y-3 text-[13px]">
            <p className="text-muted-foreground text-xs">
              Request a public API key from your SAM.gov account (Account Details → API Key). Daily request
              limits depend on your SAM.gov role. Docs:{" "}
              <a
                className="text-navy-600 hover:underline"
                href="https://open.gsa.gov/api/get-opportunities-public-api/"
                target="_blank"
                rel="noopener noreferrer"
              >
                open.gsa.gov
              </a>
            </p>
            <p className="text-xs">
              Organization key: <span className="font-mono">{samKeyMask ?? "not set"}</span>
              {envSam ? (
                <span className="text-muted-foreground"> · server default key present (SAM_API_KEY)</span>
              ) : null}
              <br />
              Scheduled sync: {samCfg?.enabled ? "enabled" : "disabled"} · last success{" "}
              {formatDateTime(samCfg?.lastSuccessAt)}
            </p>
            {admin ? <SamKeyForm enabled={samCfg?.enabled ?? false} /> : null}
            {admin && samKeyMask ? (
              <ActionButton
                action={removeSamKeyAction}
                variant="ghost"
                size="sm"
                confirm="Remove the stored SAM.gov API key?"
                success="Key removed"
              >
                Remove stored key
              </ActionButton>
            ) : null}
            <Link href="/app/opportunities/sync" className="text-navy-600 block text-xs hover:underline">
              Sync history & manual sync →
            </Link>
          </CardBody>
        </Card>

        <Card>
          <CardHeader
            title="Google Workspace"
            description="Gmail send + Drive file storage"
            actions={<ConnBadge c={google} />}
          />
          <CardBody className="space-y-3 text-[13px]">
            <ConnPanel c={google} />
            <p className="text-muted-foreground text-xs">
              Least-privilege scopes:{" "}
              {GOOGLE_SCOPES.filter((s) => s.startsWith("https"))
                .map((s) => s.split("/").pop())
                .join(", ")}
              . BidWorks can send mail and manage only files it creates — it cannot read your mailbox or other
              Drive files.
            </p>
            {google && google.status !== "DISCONNECTED" ? (
              <>
                <p className="text-xs">
                  Account: {google.externalAccountLabel ?? "—"} · connected{" "}
                  {formatDateTime(google.connectedAt)}
                  {google.lastError ? (
                    <span className="text-destructive block">
                      Last error ({formatDateTime(google.lastErrorAt)}): {google.lastError}
                    </span>
                  ) : null}
                </p>
                {admin && google.mode !== "DEMO" ? (
                  <IntegrationSettingsForm
                    provider="GOOGLE"
                    value={(google.settings as { driveFolderId?: string })?.driveFolderId ?? ""}
                  />
                ) : null}
                {admin ? (
                  <ActionButton
                    action={disconnectAction}
                    fields={{ provider: "GOOGLE" }}
                    variant="outline"
                    size="sm"
                    confirm="Disconnect Google and revoke BidWorks' access?"
                    success="Disconnected"
                  >
                    Disconnect
                  </ActionButton>
                ) : null}
              </>
            ) : admin ? (
              <div className="flex flex-wrap gap-2">
                {googleConfigured() ? (
                  <Button asChild size="sm">
                    <a href="/api/integrations/google/start">Connect Google account</a>
                  </Button>
                ) : (
                  <p className="text-warning w-full text-xs">
                    Live connection requires GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET (see INTEGRATIONS.md).
                  </p>
                )}
                <ActionButton
                  action={connectDemoAction}
                  fields={{ provider: "GOOGLE" }}
                  variant="outline"
                  size="sm"
                  success="Demo adapter connected"
                >
                  Use demo adapter
                </ActionButton>
              </div>
            ) : null}
            <p className="text-muted-foreground text-xs">
              To send notification email through Gmail, connect a live account and select Gmail under{" "}
              <Link className="text-navy-600 hover:underline" href="/app/settings?tab=email">
                Settings → Email
              </Link>
              . The default is the local email sink.
            </p>
          </CardBody>
        </Card>

        <Card>
          <CardHeader
            title="QuickBooks Online"
            description="Customers, invoice drafts, expense import"
            actions={<ConnBadge c={qbo} />}
          />
          <CardBody className="space-y-3 text-[13px]">
            <ConnPanel c={qbo} />
            <p className="text-muted-foreground text-xs">
              Writes to QuickBooks happen only when a Finance or Admin user approves a specific request below.
              Expense import is read-only.
            </p>
            {qbo && qbo.status !== "DISCONNECTED" ? (
              <>
                <p className="text-xs">
                  {qbo.externalAccountLabel} · connected {formatDateTime(qbo.connectedAt)}
                  {qbo.lastError ? (
                    <span className="text-destructive block">Last error: {qbo.lastError}</span>
                  ) : null}
                </p>
                {admin ? (
                  <IntegrationSettingsForm
                    provider="QUICKBOOKS"
                    value={(qbo.settings as { defaultItemId?: string })?.defaultItemId ?? "1"}
                  />
                ) : null}
                {can(ctx.role, "cost:write") && qbo.mode !== "DEMO" ? (
                  <ImportExpensesForm
                    projects={projects}
                    since={new Date(requestNow() - 90 * 86_400_000).toISOString().slice(0, 10)}
                  />
                ) : null}
                {admin ? (
                  <ActionButton
                    action={disconnectAction}
                    fields={{ provider: "QUICKBOOKS" }}
                    variant="outline"
                    size="sm"
                    confirm="Disconnect QuickBooks and revoke tokens?"
                    success="Disconnected"
                  >
                    Disconnect
                  </ActionButton>
                ) : null}
              </>
            ) : admin ? (
              <div className="flex flex-wrap gap-2">
                {qboConfigured() ? (
                  <Button asChild size="sm">
                    <a href="/api/integrations/quickbooks/start">
                      Connect {env().QBO_ENVIRONMENT === "production" ? "QuickBooks" : "QuickBooks sandbox"}
                    </a>
                  </Button>
                ) : (
                  <p className="text-warning w-full text-xs">
                    Live/sandbox connection requires QBO_CLIENT_ID and QBO_CLIENT_SECRET from the Intuit
                    developer portal.
                  </p>
                )}
                <ActionButton
                  action={connectDemoAction}
                  fields={{ provider: "QUICKBOOKS" }}
                  variant="outline"
                  size="sm"
                  success="Demo adapter connected"
                >
                  Use demo adapter
                </ActionButton>
              </div>
            ) : null}
          </CardBody>
        </Card>
      </div>

      <Card className="mt-4">
        <CardHeader
          title="Accounting requests"
          description="Invoice drafts prepared in BidWorks. Nothing is created in QuickBooks until approved here."
        />
        {requests.length === 0 ? (
          <p className="text-muted-foreground px-4 py-6 text-center text-xs">
            No requests. Create an invoice draft from a project&apos;s Budget &amp; costs tab.
          </p>
        ) : (
          <Table>
            <THead>
              <TR>
                <TH>Created</TH>
                <TH>Request</TH>
                <TH numeric>Amount</TH>
                <TH>Status</TH>
                <TH>External ID</TH>
                <TH />
              </TR>
            </THead>
            <TBody>
              {requests.map((r) => {
                const payload = r.payload as { amount?: string; description?: string };
                return (
                  <TR key={r.id}>
                    <TD className="text-xs whitespace-nowrap">{formatDateTime(r.createdAt)}</TD>
                    <TD className="max-w-md text-xs">
                      <div className="font-medium">{r.summary}</div>
                      <div className="text-muted-foreground">{payload.description}</div>
                      {r.error ? <div className="text-destructive">{r.error}</div> : null}
                    </TD>
                    <TD numeric>{formatUSD(payload.amount)}</TD>
                    <TD>
                      <StatusBadge value={r.status} map={EXEC_TONES} />
                    </TD>
                    <TD className="font-mono text-xs">{r.externalId ?? "—"}</TD>
                    <TD className="text-right whitespace-nowrap">
                      {canApprove && r.status === "PENDING_APPROVAL" ? (
                        <>
                          <ActionButton
                            action={accountingDecisionAction}
                            fields={{ id: r.id, decision: "approve" }}
                            size="sm"
                            confirm={`Create this invoice in ${qbo?.mode === "DEMO" ? "the DEMO adapter (nothing leaves BidWorks)" : qbo?.mode === "LIVE" ? "your PRODUCTION QuickBooks company" : "the QuickBooks sandbox"}?`}
                            success="Approved and synced"
                          >
                            Approve & sync
                          </ActionButton>{" "}
                          <ActionButton
                            action={accountingDecisionAction}
                            fields={{ id: r.id, decision: "reject" }}
                            size="sm"
                            variant="ghost"
                          >
                            Reject
                          </ActionButton>
                        </>
                      ) : null}
                      {canApprove && r.status === "FAILED" ? (
                        <ActionButton
                          action={accountingDecisionAction}
                          fields={{ id: r.id, decision: "retry" }}
                          size="sm"
                          variant="outline"
                        >
                          Retry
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

      <div className="mt-4 grid gap-4 xl:grid-cols-2">
        <Card>
          <CardHeader title="Zapier & Make" />
          <CardBody className="text-muted-foreground text-xs">
            BidWorks does not have a Zapier or Make marketplace app. Connect them by adding a signed{" "}
            <Link href="/app/automations?tab=webhooks" className="text-navy-600 hover:underline">
              webhook endpoint
            </Link>{" "}
            (Zapier “Webhooks by Zapier → Catch Hook”, Make “Custom webhook”) and using it in an automation.
          </CardBody>
        </Card>
        <Card>
          <CardHeader title="Integration log" />
          <ul className="max-h-72 divide-y overflow-y-auto">
            {logs.map((l) => (
              <li key={l.id} className="px-4 py-2 text-xs">
                <span className="font-medium">{titleCase(l.provider)}</span> · {l.operation} ·{" "}
                <StatusBadge
                  value={l.status === "SUCCESS" ? "SUCCEEDED" : l.status === "FAILURE" ? "FAILED" : "PENDING"}
                  map={EXEC_TONES}
                />
                <div className="text-muted-foreground">
                  {formatDateTime(l.createdAt)} — {l.message}
                </div>
              </li>
            ))}
            {logs.length === 0 ? (
              <li className="text-muted-foreground px-4 py-4 text-xs">No integration activity yet.</li>
            ) : null}
          </ul>
        </Card>
      </div>
    </>
  );
}
