import Link from "next/link";
import type { Metadata } from "next";
import { Upload } from "lucide-react";
import { db } from "@/lib/db";
import { env } from "@/lib/env";
import { requireSession } from "@/server/session";
import { can } from "@/server/auth/rbac";
import { PROVIDERS } from "@/server/opportunities/types";
import { formatDateTime, titleCase } from "@/lib/utils";
import { EmptyState, EXEC_TONES, PageHeader, StatusBadge } from "@/components/app/primitives";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Table, TBody, TD, TH, THead, TR } from "@/components/ui/table";
import { ActionButton } from "@/components/ui/form";
import { runSyncAction } from "../actions";

export const metadata: Metadata = { title: "Sources & sync" };

export default async function SyncPage() {
  const { ctx } = await requireSession();
  const [cfg, runs] = await Promise.all([
    db.providerConfig.findUnique({ where: { orgId_source: { orgId: ctx.orgId, source: "SAM_GOV" } } }),
    db.opportunitySyncRun.findMany({ where: { orgId: ctx.orgId }, orderBy: { startedAt: "desc" }, take: 50 }),
  ]);
  const hasKey = Boolean(cfg?.encryptedApiKey || env().SAM_API_KEY);
  return (
    <>
      <PageHeader
        breadcrumbs={[{ label: "Opportunities", href: "/app/opportunities" }, { label: "Sources & sync" }]}
        title="Sources & synchronization"
        description="SAM.gov is synchronized through its official public API. Other portals are import-only — BidWorks never scrapes authenticated portals."
        actions={
          <>
            <Button asChild variant="outline">
              <Link href="/app/settings/data?entity=OPPORTUNITIES">
                <Upload /> Import CSV
              </Link>
            </Button>
            {can(ctx.role, "opportunity:sync") ? (
              hasKey ? (
                <ActionButton
                  action={runSyncAction}
                  success="SAM.gov sync queued — results appear below when the worker finishes"
                >
                  Sync SAM.gov now
                </ActionButton>
              ) : (
                <Button asChild>
                  <Link href="/app/integrations#sam">Configure SAM.gov API key</Link>
                </Button>
              )
            ) : null}
          </>
        }
      />
      <div className="mb-4 grid gap-3 md:grid-cols-2 xl:grid-cols-5">
        {PROVIDERS.map((p) => (
          <Card key={p.source} className="p-4">
            <div className="flex items-start justify-between gap-2">
              <p className="text-[13px] font-semibold">{p.name}</p>
              {p.mode === "api" ? (
                <Badge tone={hasKey ? "green" : "amber"}>
                  {hasKey ? "API configured" : "API key needed"}
                </Badge>
              ) : (
                <Badge>Import-only</Badge>
              )}
            </div>
            <p className="text-muted-foreground mt-1 text-xs">{p.description}</p>
            {p.source === "SAM_GOV" ? (
              <p className="text-muted-foreground mt-2 text-xs">
                Schedule: <span className="font-mono">{env().SYNC_CRON}</span> (worker) · Last success:{" "}
                {cfg?.lastSuccessAt ? formatDateTime(cfg.lastSuccessAt) : "never"}
              </p>
            ) : null}
          </Card>
        ))}
      </div>
      <Card>
        <CardHeader
          title="Synchronization history"
          description="Every API sync and CSV import, with counts and failures"
        />
        {runs.length === 0 ? (
          <CardBody>
            <EmptyState title="No synchronizations yet" />
          </CardBody>
        ) : (
          <Table>
            <THead>
              <TR>
                <TH>Started</TH>
                <TH>Source</TH>
                <TH>Trigger</TH>
                <TH>Status</TH>
                <TH>Window</TH>
                <TH numeric>Fetched</TH>
                <TH numeric>New</TH>
                <TH numeric>Updated</TH>
                <TH numeric>Unchanged</TH>
                <TH numeric>Failed</TH>
                <TH>Details</TH>
              </TR>
            </THead>
            <TBody>
              {runs.map((r) => {
                const details = (r.details ?? {}) as { errors?: string[]; note?: string; fileName?: string };
                return (
                  <TR key={r.id}>
                    <TD className="text-xs whitespace-nowrap">{formatDateTime(r.startedAt)}</TD>
                    <TD className="text-xs">
                      {r.source === "SAMPLE" ? "Sample dataset" : titleCase(r.source)}
                    </TD>
                    <TD className="text-xs">{titleCase(r.trigger)}</TD>
                    <TD>
                      <StatusBadge value={r.status} map={EXEC_TONES} />
                    </TD>
                    <TD className="text-xs whitespace-nowrap">
                      {r.windowFrom
                        ? `${r.windowFrom.toISOString().slice(0, 10)} → ${r.windowTo?.toISOString().slice(0, 10) ?? "—"}`
                        : "—"}
                    </TD>
                    <TD numeric>{r.fetched}</TD>
                    <TD numeric>{r.created}</TD>
                    <TD numeric>{r.updated}</TD>
                    <TD numeric>{r.unchanged}</TD>
                    <TD numeric className={r.failed ? "text-destructive" : ""}>
                      {r.failed}
                    </TD>
                    <TD className="max-w-xs text-xs">
                      {r.error ? (
                        <span className="text-destructive">{r.error}</span>
                      ) : (
                        (details.note ?? details.fileName ?? null)
                      )}
                      {details.errors?.length ? (
                        <details className="mt-1">
                          <summary className="text-muted-foreground cursor-pointer">
                            {details.errors.length} record error(s)
                          </summary>
                          <ul className="mt-1 list-disc pl-4">
                            {details.errors.map((e, i) => (
                              <li key={i}>{e}</li>
                            ))}
                          </ul>
                        </details>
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
