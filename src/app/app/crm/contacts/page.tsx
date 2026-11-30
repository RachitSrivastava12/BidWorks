import Link from "next/link";
import type { Metadata } from "next";
import { Download, Trash2 } from "lucide-react";
import { db } from "@/lib/db";
import { requireSession } from "@/server/session";
import { can } from "@/server/auth/rbac";
import { EmptyState, PageHeader } from "@/components/app/primitives";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ActionButton } from "@/components/ui/form";
import { Table, TBody, TD, TH, THead, TR } from "@/components/ui/table";
import { ContactDialog } from "../dialogs";
import { deleteContactAction } from "../actions";

export const metadata: Metadata = { title: "Contacts" };

export default async function ContactsPage({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  const { ctx } = await requireSession();
  const sp = await searchParams;
  const [contacts, companies] = await Promise.all([
    db.contact.findMany({
      where: {
        orgId: ctx.orgId,
        ...(sp.q
          ? {
              OR: [
                { firstName: { contains: sp.q, mode: "insensitive" } },
                { lastName: { contains: sp.q, mode: "insensitive" } },
                { email: { contains: sp.q, mode: "insensitive" } },
              ],
            }
          : {}),
      },
      include: { company: { select: { id: true, name: true, type: true } } },
      orderBy: [{ lastName: "asc" }, { firstName: "asc" }],
      take: 500,
    }),
    db.company.findMany({
      where: { orgId: ctx.orgId },
      select: { id: true, name: true },
      orderBy: { name: "asc" },
    }),
  ]);
  const w = can(ctx.role, "crm:write");
  return (
    <>
      <PageHeader
        breadcrumbs={[{ label: "CRM", href: "/app/crm" }, { label: "Contacts" }]}
        title="Contacts"
        actions={
          <>
            <Button asChild variant="outline">
              <a href="/api/export/contacts">
                <Download /> Export
              </a>
            </Button>
            {w ? <ContactDialog companies={companies} /> : null}
          </>
        }
      />
      <form method="get" className="mb-3 flex gap-2">
        <Input
          name="q"
          defaultValue={sp.q}
          placeholder="Search name or email"
          className="w-64"
          aria-label="Search contacts"
        />
        <Button type="submit" variant="outline">
          Search
        </Button>
      </form>
      <Card>
        {contacts.length === 0 ? (
          <EmptyState title="No contacts" />
        ) : (
          <Table>
            <THead>
              <TR>
                <TH>Name</TH>
                <TH>Title</TH>
                <TH>Company</TH>
                <TH>Email</TH>
                <TH>Phone</TH>
                <TH />
              </TR>
            </THead>
            <TBody>
              {contacts.map((c) => (
                <TR key={c.id}>
                  <TD className="font-medium">
                    {c.firstName} {c.lastName}
                  </TD>
                  <TD className="text-xs">{c.title ?? "—"}</TD>
                  <TD className="text-xs">
                    {c.company ? (
                      <Link className="hover:underline" href={`/app/crm/${c.company.id}`}>
                        {c.company.name}
                      </Link>
                    ) : (
                      "—"
                    )}
                  </TD>
                  <TD className="text-xs">
                    {c.email ? (
                      <a className="text-navy-600 hover:underline" href={`mailto:${c.email}`}>
                        {c.email}
                      </a>
                    ) : (
                      "—"
                    )}
                  </TD>
                  <TD className="text-xs whitespace-nowrap">{c.phone ?? "—"}</TD>
                  <TD className="text-right">
                    {w ? (
                      <ActionButton
                        action={deleteContactAction}
                        fields={{ id: c.id }}
                        variant="ghost"
                        size="icon"
                        confirm="Delete this contact?"
                        title="Delete"
                      >
                        <Trash2 />
                        <span className="sr-only">Delete contact</span>
                      </ActionButton>
                    ) : null}
                  </TD>
                </TR>
              ))}
            </TBody>
          </Table>
        )}
      </Card>
    </>
  );
}
