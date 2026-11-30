import Link from "next/link";
import type { CompanyType } from "@prisma/client";
import { db } from "@/lib/db";
import { daysUntil, titleCase } from "@/lib/utils";
import { Badge } from "@/components/ui/badge";
import { Table, TBody, TD, TH, THead, TR } from "@/components/ui/table";
import { EmptyState } from "./primitives";

export async function CompanyTable({ orgId, types, q }: { orgId: string; types: CompanyType[]; q?: string }) {
  const now = new Date();
  const companies = await db.company.findMany({
    where: {
      orgId,
      type: { in: types },
      ...(q
        ? {
            OR: [
              { name: { contains: q, mode: "insensitive" } },
              { trades: { has: q } },
              { city: { contains: q, mode: "insensitive" } },
            ],
          }
        : {}),
    },
    include: {
      _count: { select: { contacts: true, bids: true, projects: true, quotes: true } },
      insurance: { where: { expiresAt: { not: null } }, orderBy: { expiresAt: "asc" }, take: 1 },
      certifications: { where: { expiresAt: { not: null } }, orderBy: { expiresAt: "asc" }, take: 1 },
    },
    orderBy: { name: "asc" },
  });
  if (!companies.length)
    return (
      <EmptyState title="No records" description="Add one, or import a CSV from Settings → Data import." />
    );
  const showTrades = types.some((t) => t === "SUBCONTRACTOR" || t === "SUPPLIER");
  return (
    <Table>
      <THead>
        <TR>
          <TH>Name</TH>
          <TH>{showTrades ? "Trades" : "Level"}</TH>
          <TH>Location</TH>
          <TH numeric>Contacts</TH>
          <TH numeric>{showTrades ? "Quotes" : "Bids"}</TH>
          <TH numeric>Projects</TH>
          <TH>Next expiration</TH>
        </TR>
      </THead>
      <TBody>
        {companies.map((c) => {
          const exp = [c.insurance[0]?.expiresAt, c.certifications[0]?.expiresAt]
            .filter((d): d is Date => !!d && d >= now)
            .sort((a, b) => a.getTime() - b.getTime())[0];
          const expired = [c.insurance[0]?.expiresAt, c.certifications[0]?.expiresAt].some(
            (d) => d && d < now,
          );
          const dl = daysUntil(exp);
          return (
            <TR key={c.id}>
              <TD>
                <Link href={`/app/crm/${c.id}`} className="font-medium hover:underline">
                  {c.name}
                </Link>
                {c.email ? <div className="text-muted-foreground text-xs">{c.email}</div> : null}
              </TD>
              <TD className="text-xs">
                {showTrades ? (
                  <div className="flex flex-wrap gap-1">
                    {c.trades.slice(0, 3).map((t) => (
                      <Badge key={t}>{t}</Badge>
                    ))}
                  </div>
                ) : (
                  titleCase(c.governmentLevel)
                )}
              </TD>
              <TD className="text-xs">{[c.city, c.state].filter(Boolean).join(", ") || "—"}</TD>
              <TD numeric>{c._count.contacts}</TD>
              <TD numeric>{showTrades ? c._count.quotes : c._count.bids}</TD>
              <TD numeric>{c._count.projects}</TD>
              <TD className="text-xs">
                {expired ? (
                  <Badge tone="red">Expired item</Badge>
                ) : exp ? (
                  <span className={dl !== null && dl <= 30 ? "text-warning font-medium" : ""}>
                    {exp.toISOString().slice(0, 10)}
                    {dl !== null && dl <= 30 ? ` (${dl}d)` : ""}
                  </span>
                ) : (
                  "—"
                )}
              </TD>
            </TR>
          );
        })}
      </TBody>
    </Table>
  );
}
