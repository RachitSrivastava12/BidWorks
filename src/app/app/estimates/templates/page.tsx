import type { Metadata } from "next";
import { Trash2 } from "lucide-react";
import { db } from "@/lib/db";
import { requireSession } from "@/server/session";
import { can } from "@/server/auth/rbac";
import { calculateEstimate } from "@/server/estimating/engine";
import { formatUSD } from "@/lib/money";
import { formatDate, titleCase } from "@/lib/utils";
import { EmptyState, PageHeader } from "@/components/app/primitives";
import { Card, CardHeader } from "@/components/ui/card";
import { ActionButton } from "@/components/ui/form";
import { deleteTemplateAction } from "../actions";

export const metadata: Metadata = { title: "Estimate templates" };

const ZERO_RATES = { overheadPct: 0, contingencyPct: 0, bondInsurancePct: 0, taxPct: 0, profitPct: 0 };

export default async function TemplatesPage() {
  const { ctx } = await requireSession();
  const templates = await db.estimateTemplate.findMany({
    where: { orgId: ctx.orgId },
    include: { items: { orderBy: { sortOrder: "asc" } } },
    orderBy: { name: "asc" },
  });
  return (
    <>
      <PageHeader
        breadcrumbs={[{ label: "Estimates", href: "/app/estimates" }, { label: "Templates" }]}
        title="Estimate templates"
        description="Create a template from any estimate version (“Save as template”), then start new estimates from it on a bid."
      />
      {templates.length === 0 ? (
        <Card>
          <EmptyState
            title="No templates yet"
            description="Open an estimate and choose “Save as template”."
          />
        </Card>
      ) : (
        <div className="grid gap-4 lg:grid-cols-2">
          {templates.map((t) => {
            const direct = calculateEstimate(t.items, ZERO_RATES).directCost;
            return (
              <Card key={t.id}>
                <CardHeader
                  title={t.name}
                  description={`${titleCase(t.serviceLine)} · ${t.items.length} lines · direct cost ${formatUSD(direct)} · updated ${formatDate(t.updatedAt)}`}
                  actions={
                    can(ctx.role, "estimate:write") ? (
                      <ActionButton
                        action={deleteTemplateAction}
                        fields={{ id: t.id }}
                        variant="ghost"
                        size="sm"
                        confirm={`Delete template "${t.name}"?`}
                        success="Template deleted"
                      >
                        <Trash2 /> Delete
                      </ActionButton>
                    ) : null
                  }
                />
                {t.description ? (
                  <p className="text-muted-foreground px-4 pt-2 text-xs">{t.description}</p>
                ) : null}
                <ul className="max-h-56 divide-y overflow-y-auto px-4 py-1 text-xs">
                  {t.items.map((i) => (
                    <li key={i.id} className="flex justify-between gap-2 py-1">
                      <span className="truncate">{i.description}</span>
                      <span className="text-muted-foreground tabular whitespace-nowrap">
                        {Number(i.quantity).toLocaleString()} {i.unit} × {formatUSD(i.unitCost)}
                      </span>
                    </li>
                  ))}
                </ul>
              </Card>
            );
          })}
        </div>
      )}
    </>
  );
}
