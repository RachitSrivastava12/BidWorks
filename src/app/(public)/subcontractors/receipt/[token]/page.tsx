import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getQuoteByToken } from "@/server/services/quotes";
import { formatDateTime, titleCase } from "@/lib/utils";
import { formatUSD } from "@/lib/money";
import { PageHero, Section } from "@/components/public/blocks";
import { WithdrawButton } from "./withdraw";

export const metadata: Metadata = {
  title: "Quotation receipt",
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};

/** Private receipt — access requires the unguessable token issued at submission (stored only as a hash). */
export default async function ReceiptPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const q = await getQuoteByToken(token);
  if (!q) notFound();
  return (
    <>
      <PageHero
        eyebrow="Quotation receipt"
        title={q.quoteRequest.title}
        lead={`Submitted ${formatDateTime(q.submittedAt)} by ${q.contactName}, ${q.companyName}`}
      />
      <Section>
        <dl className="grid max-w-xl grid-cols-[160px_1fr] gap-y-2 text-sm">
          <dt className="text-muted-foreground">Amount</dt>
          <dd className="font-semibold">{formatUSD(q.amount)}</dd>
          <dt className="text-muted-foreground">Status</dt>
          <dd>{titleCase(q.status)}</dd>
          <dt className="text-muted-foreground">Email</dt>
          <dd>{q.email}</dd>
          <dt className="text-muted-foreground">Inclusions</dt>
          <dd>{q.inclusions ?? "—"}</dd>
          <dt className="text-muted-foreground">Exclusions</dt>
          <dd>{q.exclusions ?? "—"}</dd>
          <dt className="text-muted-foreground">Files</dt>
          <dd>{q.documents.map((d) => d.name).join(", ") || "—"}</dd>
        </dl>
        {q.status === "SUBMITTED" || q.status === "UNDER_REVIEW" ? (
          <div className="mt-6">
            <WithdrawButton token={token} />
          </div>
        ) : null}
      </Section>
    </>
  );
}
