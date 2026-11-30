import Link from "next/link";
import type { Metadata } from "next";
import { Download, Upload, Users } from "lucide-react";
import { requireSession } from "@/server/session";
import { db } from "@/lib/db";
import { formatDateTime } from "@/lib/utils";
import { can } from "@/server/auth/rbac";
import { PageHeader, TabNav } from "@/components/app/primitives";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { CompanyTable } from "@/components/app/company-table";
import { CompanyDialog } from "./dialogs";

export const metadata: Metadata = { title: "CRM" };

export default async function CrmPage({
  searchParams,
}: {
  searchParams: Promise<{ type?: string; q?: string }>;
}) {
  const { ctx } = await requireSession();
  const sp = await searchParams;
  const type = sp.type === "commercial" ? "COMMERCIAL_CLIENT" : "AGENCY";
  const inquiries =
    sp.type === "inquiries"
      ? await db.contactSubmission.findMany({
          where: { orgId: ctx.orgId },
          orderBy: { createdAt: "desc" },
          take: 200,
        })
      : null;
  return (
    <>
      <PageHeader
        title="CRM"
        description="Government agencies, commercial clients and their contacts, with interaction history and related bids and projects."
        actions={
          <>
            <Button asChild variant="outline">
              <Link href="/app/crm/contacts">
                <Users /> All contacts
              </Link>
            </Button>
            <Button asChild variant="outline">
              <a href="/api/export/clients">
                <Download /> Export
              </a>
            </Button>
            {can(ctx.role, "import:run") ? (
              <Button asChild variant="outline">
                <Link href="/app/settings/data?entity=CLIENTS">
                  <Upload /> Import
                </Link>
              </Button>
            ) : null}
            {can(ctx.role, "crm:write") ? (
              <CompanyDialog values={{ type, governmentLevel: type === "AGENCY" ? "FEDERAL" : "NONE" }} />
            ) : null}
          </>
        }
      />
      <TabNav
        active={inquiries ? "inquiries" : type === "AGENCY" ? "agencies" : "commercial"}
        tabs={[
          { key: "agencies", label: "Government agencies", href: "/app/crm" },
          { key: "commercial", label: "Commercial clients", href: "/app/crm?type=commercial" },
          { key: "inquiries", label: "Website inquiries", href: "/app/crm?type=inquiries" },
        ]}
      />
      {inquiries ? (
        <Card>
          {inquiries.length === 0 ? (
            <p className="text-muted-foreground px-4 py-8 text-center text-xs">
              No inquiries from the public website yet.
            </p>
          ) : (
            <ul className="divide-y">
              {inquiries.map((i) => (
                <li key={i.id} className="px-4 py-3 text-[13px]">
                  <div className="flex flex-wrap justify-between gap-2">
                    <span className="font-medium">
                      {i.name}{" "}
                      {i.company ? <span className="text-muted-foreground">· {i.company}</span> : null}
                    </span>
                    <span className="text-muted-foreground text-xs">{formatDateTime(i.createdAt)}</span>
                  </div>
                  <div className="text-xs">
                    <a className="text-navy-600 hover:underline" href={`mailto:${i.email}`}>
                      {i.email}
                    </a>{" "}
                    {i.phone ? `· ${i.phone}` : ""}
                  </div>
                  <p className="text-muted-foreground mt-1 whitespace-pre-wrap">{i.message}</p>
                </li>
              ))}
            </ul>
          )}
        </Card>
      ) : (
        <>
          <form method="get" className="mb-3 flex gap-2">
            {sp.type ? <input type="hidden" name="type" value={sp.type} /> : null}
            <Input
              name="q"
              defaultValue={sp.q}
              placeholder="Search name or city"
              className="w-64"
              aria-label="Search"
            />
            <Button type="submit" variant="outline">
              Search
            </Button>
          </form>
          <Card>
            <CompanyTable orgId={ctx.orgId} types={[type]} q={sp.q} />
          </Card>
        </>
      )}
    </>
  );
}
