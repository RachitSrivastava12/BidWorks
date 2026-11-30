import type { Metadata } from "next";
import { requireSession } from "@/server/session";
import { can } from "@/server/auth/rbac";
import { NoAccess, PageHeader } from "@/components/app/primitives";
import { Card, CardBody } from "@/components/ui/card";
import { ManualOpportunityForm } from "./form";

export const metadata: Metadata = { title: "Add opportunity" };

export default async function NewOpportunityPage() {
  const { ctx } = await requireSession();
  if (!can(ctx.role, "opportunity:write")) return <NoAccess what="adding opportunities" />;
  return (
    <>
      <PageHeader
        breadcrumbs={[{ label: "Opportunities", href: "/app/opportunities" }, { label: "Add manually" }]}
        title="Add an opportunity"
        description="For solicitations found on portals without an authorized API (BidNet, state or county portals) or received directly."
      />
      <Card className="max-w-3xl">
        <CardBody>
          <ManualOpportunityForm />
        </CardBody>
      </Card>
    </>
  );
}
