import type { Metadata } from "next";
import { db } from "@/lib/db";
import { requireSession } from "@/server/session";
import { can } from "@/server/auth/rbac";
import { NoAccess, PageHeader } from "@/components/app/primitives";
import { Card, CardBody } from "@/components/ui/card";
import { BidForm } from "../bid-form";

export const metadata: Metadata = { title: "New bid" };

export default async function NewBidPage() {
  const { ctx } = await requireSession();
  if (!can(ctx.role, "bid:write")) return <NoAccess what="creating bids" />;
  const [clients, members] = await Promise.all([
    db.company.findMany({
      where: { orgId: ctx.orgId, type: { in: ["AGENCY", "COMMERCIAL_CLIENT"] } },
      select: { id: true, name: true },
      orderBy: { name: "asc" },
    }),
    db.membership.findMany({
      where: { orgId: ctx.orgId },
      include: { user: { select: { id: true, name: true } } },
    }),
  ]);
  return (
    <>
      <PageHeader
        breadcrumbs={[{ label: "Bid pipeline", href: "/app/bids" }, { label: "New bid" }]}
        title="New bid"
        description="For pursuits that did not come from opportunity discovery (e.g. private clients or invitations)."
      />
      <Card className="max-w-3xl">
        <CardBody>
          <BidForm clients={clients} members={members.map((m) => ({ id: m.userId, name: m.user.name }))} />
        </CardBody>
      </Card>
    </>
  );
}
