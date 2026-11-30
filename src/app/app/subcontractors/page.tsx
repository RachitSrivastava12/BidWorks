import Link from "next/link";
import type { Metadata } from "next";
import { Download, ExternalLink, Upload } from "lucide-react";
import { db } from "@/lib/db";
import { requireSession } from "@/server/session";
import { can } from "@/server/auth/rbac";
import { formatDate, titleCase } from "@/lib/utils";
import { EmptyState, PageHeader, TabNav } from "@/components/app/primitives";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Table, TBody, TD, TH, THead, TR } from "@/components/ui/table";
import { CompanyTable } from "@/components/app/company-table";
import { CompanyDialog } from "../crm/dialogs";

export const metadata: Metadata = { title: "Subcontractors" };

export default async function SubcontractorsPage({
  searchParams,
}: {
  searchParams: Promise<{ tab?: string; q?: string }>;
}) {
  const { ctx } = await requireSession();
  const sp = await searchParams;
  const tab = sp.tab === "suppliers" ? "suppliers" : sp.tab === "quotes" ? "quotes" : "subs";
  const requests =
    tab === "quotes"
      ? await db.quoteRequest.findMany({
          where: { orgId: ctx.orgId },
          include: {
            bid: { select: { id: true, title: true } },
            quotes: { select: { amount: true, status: true } },
          },
          orderBy: { dueAt: "desc" },
        })
      : [];
  return (
    <>
      <PageHeader
        title="Subcontractors & suppliers"
        description="Vendor profiles with trades, certifications and insurance tracking; quotation requests and the public bid portal."
        actions={
          <>
            <Button asChild variant="outline">
              <a href="/subcontractors" target="_blank" rel="noopener">
                <ExternalLink /> Public portal
              </a>
            </Button>
            <Button asChild variant="outline">
              <a href={`/api/export/${tab === "suppliers" ? "suppliers" : "subcontractors"}`}>
                <Download /> Export
              </a>
            </Button>
            {can(ctx.role, "import:run") ? (
              <Button asChild variant="outline">
                <Link
                  href={`/app/settings/data?entity=${tab === "suppliers" ? "SUPPLIERS" : "SUBCONTRACTORS"}`}
                >
                  <Upload /> Import
                </Link>
              </Button>
            ) : null}
            {can(ctx.role, "crm:write") && tab !== "quotes" ? (
              <CompanyDialog values={{ type: tab === "suppliers" ? "SUPPLIER" : "SUBCONTRACTOR" }} />
            ) : null}
          </>
        }
      />
      <TabNav
        active={tab}
        tabs={[
          { key: "subs", label: "Subcontractors", href: "/app/subcontractors" },
          { key: "suppliers", label: "Suppliers", href: "/app/subcontractors?tab=suppliers" },
          { key: "quotes", label: "Quote requests", href: "/app/subcontractors?tab=quotes" },
        ]}
      />
      {tab !== "quotes" ? (
        <>
          <form method="get" className="mb-3 flex gap-2">
            {sp.tab ? <input type="hidden" name="tab" value={sp.tab} /> : null}
            <Input
              name="q"
              defaultValue={sp.q}
              placeholder="Name, city or exact trade"
              className="w-64"
              aria-label="Search"
            />
            <Button type="submit" variant="outline">
              Search
            </Button>
          </form>
          <Card>
            <CompanyTable
              orgId={ctx.orgId}
              types={[tab === "suppliers" ? "SUPPLIER" : "SUBCONTRACTOR"]}
              q={sp.q}
            />
          </Card>
        </>
      ) : (
        <Card>
          {requests.length === 0 ? (
            <EmptyState
              title="No quote requests"
              description="Create quote requests from a bid page, then publish them to the subcontractor portal."
            />
          ) : (
            <Table>
              <THead>
                <TR>
                  <TH>Request</TH>
                  <TH>Trade</TH>
                  <TH>Bid</TH>
                  <TH>Due</TH>
                  <TH>Status</TH>
                  <TH numeric>Quotes</TH>
                  <TH numeric>Low quote</TH>
                </TR>
              </THead>
              <TBody>
                {requests.map((r) => {
                  const active = r.quotes.filter((q) => q.status !== "WITHDRAWN" && q.status !== "DECLINED");
                  const low = active.length ? Math.min(...active.map((q) => Number(q.amount))) : null;
                  return (
                    <TR key={r.id}>
                      <TD>
                        <Link
                          href={`/app/subcontractors/quotes/${r.id}`}
                          className="font-medium hover:underline"
                        >
                          {r.title}
                        </Link>
                      </TD>
                      <TD className="text-xs">{r.trade}</TD>
                      <TD className="text-xs">
                        {r.bid ? (
                          <Link className="hover:underline" href={`/app/bids/${r.bid.id}`}>
                            {r.bid.title}
                          </Link>
                        ) : (
                          "—"
                        )}
                      </TD>
                      <TD className="text-xs">{formatDate(r.dueAt)}</TD>
                      <TD>
                        {r.isPublished ? (
                          <Badge tone="green">Published</Badge>
                        ) : (
                          <Badge>{titleCase(r.status)}</Badge>
                        )}
                      </TD>
                      <TD numeric>{r.quotes.length}</TD>
                      <TD numeric>
                        {low !== null ? `$${low.toLocaleString("en-US", { minimumFractionDigits: 2 })}` : "—"}
                      </TD>
                    </TR>
                  );
                })}
              </TBody>
            </Table>
          )}
        </Card>
      )}
    </>
  );
}
