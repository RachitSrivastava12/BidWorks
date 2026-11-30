import type { Metadata } from "next";
import type { DocumentKind } from "@prisma/client";
import { requireSession } from "@/server/session";
import { can } from "@/server/auth/rbac";
import { DOCUMENT_KINDS } from "@/server/documents/model";
import { templateConfig } from "@/server/documents/generate";
import { NoAccess, PageHeader } from "@/components/app/primitives";
import { Card, CardHeader, CardBody } from "@/components/ui/card";
import { TemplateForm } from "./form";

export const metadata: Metadata = { title: "Document templates" };

export default async function DocumentTemplatesPage() {
  const { ctx } = await requireSession();
  if (!can(ctx.role, "org:manage")) return <NoAccess what="document template settings" />;
  const kinds = Object.keys(DOCUMENT_KINDS) as DocumentKind[];
  const configs = await Promise.all(kinds.map((k) => templateConfig(ctx.orgId, k)));
  return (
    <>
      <PageHeader
        breadcrumbs={[{ label: "Documents", href: "/app/documents" }, { label: "Templates" }]}
        title="Document templates"
        description="Configure branding and which sections appear in each generated PDF. Templates never claim to be official government forms."
      />
      <div className="grid gap-4 lg:grid-cols-2">
        {kinds.map((k, i) => (
          <Card key={k}>
            <CardHeader title={DOCUMENT_KINDS[k].label} />
            <CardBody>
              <TemplateForm kind={k} sections={DOCUMENT_KINDS[k].sections} config={configs[i]!} />
            </CardBody>
          </Card>
        ))}
      </div>
    </>
  );
}
