import Link from "next/link";
import type { Metadata } from "next";
import { Trash2 } from "lucide-react";
import { db } from "@/lib/db";
import { requireSession } from "@/server/session";
import { can } from "@/server/auth/rbac";
import { complianceProgress, COMPLIANCE_DISCLAIMER } from "@/server/compliance/logic";
import { formatUSD } from "@/lib/money";
import { daysUntil, formatDate, titleCase } from "@/lib/utils";
import { EmptyState, PageHeader, Progress, TabNav } from "@/components/app/primitives";
import { Card, CardHeader } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { ActionButton } from "@/components/ui/form";
import { Table, TBody, TD, TH, THead, TR } from "@/components/ui/table";
import { CertificationDialog, InsuranceDialog } from "../crm/dialogs";
import { deleteCertificationAction, deleteInsuranceAction } from "../crm/actions";
import { TemplateDialog } from "./template-dialog";

export const metadata: Metadata = { title: "Compliance" };

function Expires({ d }: { d: Date | null }) {
  const n = daysUntil(d);
  if (n === null) return <span className="text-muted-foreground">—</span>;
  return (
    <span className="whitespace-nowrap">
      {formatDate(d)}{" "}
      {n < 0 ? (
        <Badge tone="red">Expired</Badge>
      ) : n <= 30 ? (
        <Badge tone="red">{n}d</Badge>
      ) : n <= 60 ? (
        <Badge tone="amber">{n}d</Badge>
      ) : null}
    </span>
  );
}

export default async function CompliancePage({ searchParams }: { searchParams: Promise<{ tab?: string }> }) {
  const { ctx } = await requireSession();
  const sp = await searchParams;
  const tab = sp.tab === "credentials" ? "credentials" : sp.tab === "templates" ? "templates" : "checklists";
  const [lists, certs, policies, templates] = await Promise.all([
    db.complianceChecklist.findMany({
      where: { orgId: ctx.orgId },
      include: { items: true, bid: { select: { id: true, title: true, dueAt: true, stage: true } } },
      orderBy: { updatedAt: "desc" },
    }),
    db.certification.findMany({
      where: { orgId: ctx.orgId, companyId: null },
      orderBy: [{ expiresAt: { sort: "asc", nulls: "last" } }],
    }),
    db.insurancePolicy.findMany({
      where: { orgId: ctx.orgId, companyId: null },
      orderBy: { expiresAt: "asc" },
    }),
    db.checklistTemplate.findMany({
      where: { orgId: ctx.orgId },
      orderBy: [{ kind: "asc" }, { name: "asc" }],
    }),
  ]);
  const admin = can(ctx.role, "org:manage");
  const expiringSoon = [...certs, ...policies].filter(
    (x) => x.expiresAt && (daysUntil(x.expiresAt) ?? 999) <= 60,
  ).length;
  return (
    <>
      <PageHeader
        title="Compliance"
        description="Solicitation-specific checklists, company registrations, certifications, insurance and bonding."
      />
      <p className="mb-4 rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
        {COMPLIANCE_DISCLAIMER}
      </p>
      <TabNav
        active={tab}
        tabs={[
          { key: "checklists", label: "Bid checklists", href: "/app/compliance", count: lists.length },
          {
            key: "credentials",
            label: "Company credentials",
            href: "/app/compliance?tab=credentials",
            count: expiringSoon || undefined,
          },
          {
            key: "templates",
            label: "Templates",
            href: "/app/compliance?tab=templates",
            count: templates.length,
          },
        ]}
      />
      {tab === "checklists" ? (
        <Card>
          {lists.length === 0 ? (
            <EmptyState
              title="No compliance checklists"
              description="Create a checklist from a bid's page using one of the templates."
            />
          ) : (
            <Table>
              <THead>
                <TR>
                  <TH>Checklist</TH>
                  <TH>Bid</TH>
                  <TH>Jurisdiction</TH>
                  <TH className="w-48">Progress</TH>
                  <TH numeric>Required open</TH>
                  <TH numeric>Overdue</TH>
                  <TH>Verified</TH>
                </TR>
              </THead>
              <TBody>
                {lists.map((l) => {
                  const p = complianceProgress(l.items);
                  return (
                    <TR key={l.id}>
                      <TD>
                        <Link href={`/app/compliance/${l.id}`} className="font-medium hover:underline">
                          {l.name}
                        </Link>
                      </TD>
                      <TD className="text-xs">
                        {l.bid ? (
                          <Link className="hover:underline" href={`/app/bids/${l.bid.id}`}>
                            {l.bid.title}
                          </Link>
                        ) : (
                          "—"
                        )}
                      </TD>
                      <TD className="text-xs">{titleCase(l.jurisdiction)}</TD>
                      <TD>
                        <div className="flex items-center gap-2">
                          <Progress value={p.percent} tone={p.ready ? "green" : p.overdue ? "red" : "navy"} />
                          <span className="tabular text-xs">{p.percent}%</span>
                        </div>
                      </TD>
                      <TD numeric>{p.requiredOpen}</TD>
                      <TD numeric className={p.overdue ? "text-destructive font-semibold" : ""}>
                        {p.overdue}
                      </TD>
                      <TD className="text-xs">
                        {l.verifiedAt ? (
                          <Badge tone="green">{formatDate(l.verifiedAt)}</Badge>
                        ) : (
                          <Badge>Not verified</Badge>
                        )}
                      </TD>
                    </TR>
                  );
                })}
              </TBody>
            </Table>
          )}
        </Card>
      ) : null}
      {tab === "credentials" ? (
        <div className="grid gap-4 xl:grid-cols-2">
          <Card>
            <CardHeader
              title="Registrations, licenses & certifications"
              description="As recorded by your company. Expiration reminders are sent automatically."
              actions={admin ? <CertificationDialog /> : null}
            />
            <Table>
              <THead>
                <TR>
                  <TH>Credential</TH>
                  <TH>Number</TH>
                  <TH>Expires</TH>
                  <TH />
                </TR>
              </THead>
              <TBody>
                {certs.map((c) => (
                  <TR key={c.id}>
                    <TD>
                      <div className="font-medium">{c.name}</div>
                      <div className="text-muted-foreground text-xs">
                        {titleCase(c.kind)} · {c.issuer ?? "—"}
                        {c.notes ? ` · ${c.notes}` : ""}
                      </div>
                    </TD>
                    <TD className="font-mono text-xs">{c.number ?? "—"}</TD>
                    <TD className="text-xs">
                      <Expires d={c.expiresAt} />
                    </TD>
                    <TD>
                      {admin ? (
                        <ActionButton
                          action={deleteCertificationAction}
                          fields={{ id: c.id }}
                          variant="ghost"
                          size="icon"
                          confirm="Delete this credential?"
                          title="Delete"
                        >
                          <Trash2 />
                          <span className="sr-only">Delete</span>
                        </ActionButton>
                      ) : null}
                    </TD>
                  </TR>
                ))}
              </TBody>
            </Table>
          </Card>
          <Card>
            <CardHeader title="Insurance & bonding" actions={admin ? <InsuranceDialog /> : null} />
            <Table>
              <THead>
                <TR>
                  <TH>Policy</TH>
                  <TH numeric>Coverage</TH>
                  <TH>Expires</TH>
                  <TH />
                </TR>
              </THead>
              <TBody>
                {policies.map((p) => (
                  <TR key={p.id}>
                    <TD>
                      <div className="font-medium">{p.policyType}</div>
                      <div className="text-muted-foreground text-xs">
                        {p.carrier ?? "—"} · {p.policyNumber ?? "—"}
                      </div>
                    </TD>
                    <TD numeric>{formatUSD(p.coverageAmount)}</TD>
                    <TD className="text-xs">
                      <Expires d={p.expiresAt} />
                    </TD>
                    <TD>
                      {admin ? (
                        <ActionButton
                          action={deleteInsuranceAction}
                          fields={{ id: p.id }}
                          variant="ghost"
                          size="icon"
                          confirm="Delete this policy?"
                          title="Delete"
                        >
                          <Trash2 />
                          <span className="sr-only">Delete</span>
                        </ActionButton>
                      ) : null}
                    </TD>
                  </TR>
                ))}
              </TBody>
            </Table>
          </Card>
        </div>
      ) : null}
      {tab === "templates" ? (
        <Card>
          <CardHeader
            title="Checklist templates"
            description="Editable examples for federal, state and local workflows plus closeout. Items are JSON so they can be versioned and reviewed."
            actions={can(ctx.role, "compliance:write") ? <TemplateDialog /> : null}
          />
          <ul className="divide-y">
            {templates.map((t) => (
              <li key={t.id} className="flex items-start justify-between gap-3 px-4 py-3">
                <div>
                  <div className="text-[13px] font-medium">
                    {t.name} <Badge className="ml-1">{titleCase(t.kind)}</Badge>{" "}
                    <Badge tone="navy">{titleCase(t.jurisdiction)}</Badge>
                  </div>
                  <p className="text-muted-foreground mt-0.5 text-xs">{t.description}</p>
                  <p className="text-muted-foreground mt-0.5 text-xs">
                    {(t.items as unknown[]).length} items
                  </p>
                </div>
                {can(ctx.role, "compliance:write") ? (
                  <TemplateDialog
                    values={{
                      id: t.id,
                      kind: t.kind,
                      name: t.name,
                      jurisdiction: t.jurisdiction,
                      description: t.description ?? "",
                      itemsJson: JSON.stringify(t.items, null, 2),
                    }}
                  />
                ) : null}
              </li>
            ))}
          </ul>
        </Card>
      ) : null}
    </>
  );
}
