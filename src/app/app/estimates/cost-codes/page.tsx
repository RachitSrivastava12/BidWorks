import Link from "next/link";
import type { Metadata } from "next";
import { Download, Upload } from "lucide-react";
import { db } from "@/lib/db";
import { requireSession } from "@/server/session";
import { can } from "@/server/auth/rbac";
import { formatUSD } from "@/lib/money";
import { titleCase } from "@/lib/utils";
import { PageHeader } from "@/components/app/primitives";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Table, TBody, TD, TH, THead, TR } from "@/components/ui/table";
import { CostCodeDialog } from "./dialog";

export const metadata: Metadata = { title: "Cost codes" };

export default async function CostCodesPage() {
  const { ctx } = await requireSession();
  const codes = await db.costCode.findMany({
    where: { orgId: ctx.orgId },
    orderBy: { code: "asc" },
    include: { _count: { select: { lineItems: true } } },
  });
  const w = can(ctx.role, "estimate:write");
  return (
    <>
      <PageHeader
        breadcrumbs={[{ label: "Estimates", href: "/app/estimates" }, { label: "Cost codes" }]}
        title="Cost code library"
        description="Default units and unit costs prefill estimate lines; edit the line to override for a specific bid."
        actions={
          <>
            <Button asChild variant="outline">
              <a href="/api/export/cost-codes">
                <Download /> Export CSV
              </a>
            </Button>
            {can(ctx.role, "import:run") ? (
              <Button asChild variant="outline">
                <Link href="/app/settings/data?entity=COST_CODES">
                  <Upload /> Import CSV
                </Link>
              </Button>
            ) : null}
            {w ? <CostCodeDialog /> : null}
          </>
        }
      />
      <Card>
        <Table>
          <THead>
            <TR>
              <TH>Code</TH>
              <TH>Description</TH>
              <TH>Category</TH>
              <TH>Unit</TH>
              <TH numeric>Unit cost</TH>
              <TH numeric>Used on lines</TH>
              <TH />
            </TR>
          </THead>
          <TBody>
            {codes.map((c) => (
              <TR key={c.id}>
                <TD className="font-mono text-xs">{c.code}</TD>
                <TD>{c.description}</TD>
                <TD className="text-xs">{titleCase(c.category)}</TD>
                <TD className="text-xs">{c.defaultUnit}</TD>
                <TD numeric>{formatUSD(c.defaultUnitCost)}</TD>
                <TD numeric>{c._count.lineItems}</TD>
                <TD className="text-right">
                  {w ? (
                    <CostCodeDialog
                      values={{
                        id: c.id,
                        code: c.code,
                        description: c.description,
                        category: c.category,
                        defaultUnit: c.defaultUnit,
                        defaultUnitCost: c.defaultUnitCost.toString(),
                      }}
                    />
                  ) : null}
                </TD>
              </TR>
            ))}
          </TBody>
        </Table>
      </Card>
    </>
  );
}
