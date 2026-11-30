import Link from "next/link";
import type { Metadata } from "next";
import { Trash2 } from "lucide-react";
import { db } from "@/lib/db";
import { requireSession } from "@/server/session";
import { can } from "@/server/auth/rbac";
import { getCompanyDetail } from "@/server/services/crm";
import { formatUSD } from "@/lib/money";
import { daysUntil, formatDate, formatDateTime, titleCase } from "@/lib/utils";
import { BID_STAGE_TONES, KV, PageHeader, PROJECT_TONES, StatusBadge } from "@/components/app/primitives";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { ActionButton } from "@/components/ui/form";
import { DocumentsList } from "@/components/app/documents-panel";
import {
  CertificationDialog,
  CompanyDialog,
  ContactDialog,
  InsuranceDialog,
  InteractionForm,
} from "../dialogs";
import { deleteCertificationAction, deleteContactAction, deleteInsuranceAction } from "../actions";

export const metadata: Metadata = { title: "Company" };

function Expiry({ d }: { d: Date | null }) {
  if (!d) return <span className="text-muted-foreground">No expiration</span>;
  const n = daysUntil(d)!;
  return (
    <span className={n < 0 ? "text-destructive font-medium" : n <= 30 ? "text-warning font-medium" : ""}>
      {formatDate(d)}
      {n < 0 ? " (expired)" : n <= 60 ? ` (${n} days)` : ""}
    </span>
  );
}

export default async function CompanyPage({ params }: { params: Promise<{ id: string }> }) {
  const { ctx } = await requireSession();
  const { id } = await params;
  const { company: c, activities } = await getCompanyDetail(ctx, id);
  const people = await db.user.findMany({
    where: { id: { in: activities.map((a) => a.actorId).filter((x): x is string => !!x) } },
    select: { id: true, name: true },
  });
  const names = new Map(people.map((p) => [p.id, p.name]));
  const w = can(ctx.role, "crm:write");
  const path = `/app/crm/${c.id}`;
  const isVendor = c.type === "SUBCONTRACTOR" || c.type === "SUPPLIER";
  return (
    <>
      <PageHeader
        breadcrumbs={
          isVendor
            ? [{ label: "Subcontractors", href: "/app/subcontractors" }, { label: c.name }]
            : [{ label: "CRM", href: "/app/crm" }, { label: c.name }]
        }
        title={c.name}
        description={
          <span className="flex flex-wrap items-center gap-2">
            <Badge tone="navy">{titleCase(c.type)}</Badge>
            {c.governmentLevel !== "NONE" ? <Badge>{titleCase(c.governmentLevel)}</Badge> : null}
            {c.trades.map((t) => (
              <Badge key={t}>{t}</Badge>
            ))}
          </span>
        }
        actions={
          w ? (
            <CompanyDialog
              values={{
                id: c.id,
                type: c.type,
                name: c.name,
                governmentLevel: c.governmentLevel,
                website: c.website,
                phone: c.phone,
                email: c.email,
                addressLine1: c.addressLine1,
                city: c.city,
                state: c.state,
                postalCode: c.postalCode,
                uei: c.uei,
                trades: c.trades,
                notes: c.notes,
              }}
            />
          ) : null
        }
      />
      <div className="grid gap-4 xl:grid-cols-3">
        <div className="space-y-4 xl:col-span-2">
          <Card>
            <CardHeader title="Profile" />
            <CardBody>
              <KV
                cols={3}
                items={[
                  [
                    "Email",
                    c.email ? (
                      <a key="e" className="text-navy-600 hover:underline" href={`mailto:${c.email}`}>
                        {c.email}
                      </a>
                    ) : (
                      "—"
                    ),
                  ],
                  ["Phone", c.phone ?? "—"],
                  ["Website", c.website ?? "—"],
                  [
                    "Address",
                    [c.addressLine1, c.city, c.state, c.postalCode].filter(Boolean).join(", ") || "—",
                  ],
                  ["UEI", c.uei ?? "—"],
                  ["Created", formatDate(c.createdAt)],
                ]}
              />
              {c.notes ? <p className="text-muted-foreground mt-4 text-[13px]">{c.notes}</p> : null}
            </CardBody>
          </Card>
          <Card>
            <CardHeader title="Contacts" actions={w ? <ContactDialog companyId={c.id} /> : null} />
            {c.contacts.length === 0 ? (
              <p className="text-muted-foreground px-4 py-6 text-center text-xs">No contacts.</p>
            ) : (
              <ul className="divide-y">
                {c.contacts.map((p) => (
                  <li key={p.id} className="flex items-center justify-between gap-3 px-4 py-2 text-[13px]">
                    <span>
                      <span className="font-medium">
                        {p.firstName} {p.lastName}
                      </span>
                      {p.title ? <span className="text-muted-foreground"> · {p.title}</span> : null}
                      <span className="text-muted-foreground block text-xs">
                        {[p.email, p.phone].filter(Boolean).join(" · ")}
                      </span>
                    </span>
                    {w ? (
                      <ActionButton
                        action={deleteContactAction}
                        fields={{ id: p.id, companyId: c.id }}
                        variant="ghost"
                        size="icon"
                        confirm="Delete contact?"
                        title="Delete"
                      >
                        <Trash2 />
                        <span className="sr-only">Delete</span>
                      </ActionButton>
                    ) : null}
                  </li>
                ))}
              </ul>
            )}
          </Card>
          <div className="grid gap-4 lg:grid-cols-2">
            <Card>
              <CardHeader
                title="Certifications & licenses"
                actions={w ? <CertificationDialog companyId={c.id} /> : null}
              />
              <ul className="divide-y">
                {c.certifications.map((x) => (
                  <li key={x.id} className="flex items-start justify-between gap-2 px-4 py-2 text-[13px]">
                    <span>
                      <span className="font-medium">{x.name}</span>
                      <span className="text-muted-foreground block text-xs">
                        {titleCase(x.kind)} · {x.issuer ?? "—"} · {x.number ?? "—"} ·{" "}
                        <Expiry d={x.expiresAt} />
                      </span>
                    </span>
                    {w ? (
                      <ActionButton
                        action={deleteCertificationAction}
                        fields={{ id: x.id, companyId: c.id }}
                        variant="ghost"
                        size="icon"
                        confirm="Delete?"
                        title="Delete"
                      >
                        <Trash2 />
                        <span className="sr-only">Delete</span>
                      </ActionButton>
                    ) : null}
                  </li>
                ))}
                {c.certifications.length === 0 ? (
                  <li className="text-muted-foreground px-4 py-4 text-xs">None recorded.</li>
                ) : null}
              </ul>
            </Card>
            <Card>
              <CardHeader title="Insurance" actions={w ? <InsuranceDialog companyId={c.id} /> : null} />
              <ul className="divide-y">
                {c.insurance.map((x) => (
                  <li key={x.id} className="flex items-start justify-between gap-2 px-4 py-2 text-[13px]">
                    <span>
                      <span className="font-medium">{x.policyType}</span>{" "}
                      {x.coverageAmount ? (
                        <span className="tabular">· {formatUSD(x.coverageAmount)}</span>
                      ) : null}
                      <span className="text-muted-foreground block text-xs">
                        {x.carrier ?? "—"} · {x.policyNumber ?? "—"} · <Expiry d={x.expiresAt} />
                      </span>
                    </span>
                    {w ? (
                      <ActionButton
                        action={deleteInsuranceAction}
                        fields={{ id: x.id, companyId: c.id }}
                        variant="ghost"
                        size="icon"
                        confirm="Delete?"
                        title="Delete"
                      >
                        <Trash2 />
                        <span className="sr-only">Delete</span>
                      </ActionButton>
                    ) : null}
                  </li>
                ))}
                {c.insurance.length === 0 ? (
                  <li className="text-muted-foreground px-4 py-4 text-xs">None recorded.</li>
                ) : null}
              </ul>
            </Card>
          </div>
          <div className="grid gap-4 lg:grid-cols-2">
            <Card>
              <CardHeader title={isVendor ? "Quotations" : "Related bids"} />
              <ul className="divide-y">
                {isVendor
                  ? c.quotes.map((q) => (
                      <li key={q.id} className="flex justify-between px-4 py-2 text-[13px]">
                        <Link
                          href={`/app/subcontractors/quotes/${q.quoteRequest.id}`}
                          className="hover:underline"
                        >
                          {q.quoteRequest.title}
                        </Link>
                        <span className="tabular">{formatUSD(q.amount)}</span>
                      </li>
                    ))
                  : c.bids.map((b) => (
                      <li
                        key={b.id}
                        className="flex items-center justify-between gap-2 px-4 py-2 text-[13px]"
                      >
                        <Link href={`/app/bids/${b.id}`} className="truncate hover:underline">
                          {b.title}
                        </Link>
                        <StatusBadge value={b.stage} map={BID_STAGE_TONES} />
                      </li>
                    ))}
                {(isVendor ? c.quotes : c.bids).length === 0 ? (
                  <li className="text-muted-foreground px-4 py-4 text-xs">None.</li>
                ) : null}
              </ul>
            </Card>
            <Card>
              <CardHeader title="Related projects" />
              <ul className="divide-y">
                {c.projects.map((p) => (
                  <li key={p.id} className="flex items-center justify-between gap-2 px-4 py-2 text-[13px]">
                    <Link href={`/app/projects/${p.id}`} className="truncate hover:underline">
                      {p.number} {p.name}
                    </Link>
                    <StatusBadge value={p.status} map={PROJECT_TONES} />
                  </li>
                ))}
                {c.projects.length === 0 ? (
                  <li className="text-muted-foreground px-4 py-4 text-xs">None.</li>
                ) : null}
              </ul>
            </Card>
          </div>
          <Card>
            <CardHeader title="Documents" />
            <DocumentsList
              docs={c.documents}
              links={{ companyId: c.id }}
              path={path}
              canWrite={can(ctx.role, "document:write")}
              defaultCategory={isVendor ? "INSURANCE" : "OTHER"}
            />
          </Card>
        </div>
        <Card>
          <CardHeader title="Contact history" />
          {w ? <InteractionForm companyId={c.id} /> : null}
          <ol className="max-h-[720px] divide-y overflow-y-auto">
            {activities.map((a) => (
              <li key={a.id} className="px-4 py-2.5">
                <div className="text-muted-foreground flex justify-between text-[11px]">
                  <span>
                    {titleCase(a.type)} · {a.actorId ? names.get(a.actorId) : "System"}
                  </span>
                  <span>{formatDateTime(a.createdAt)}</span>
                </div>
                <p className="text-[13px]">{a.message}</p>
              </li>
            ))}
            {activities.length === 0 ? (
              <li className="text-muted-foreground px-4 py-4 text-xs">No interactions logged.</li>
            ) : null}
          </ol>
        </Card>
      </div>
    </>
  );
}
