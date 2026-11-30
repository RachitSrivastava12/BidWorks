import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getPublishedQuoteRequest } from "@/server/services/quotes";
import { formatDateTime } from "@/lib/utils";
import { PageHero, Section } from "@/components/public/blocks";
import { PortalQuoteForm } from "@/components/public/forms";

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const r = await getPublishedQuoteRequest((await params).slug);
  return { title: r ? `Quote: ${r.title}` : "Quotation request" };
}

export default async function PortalRequestPage({ params }: { params: Promise<{ slug: string }> }) {
  const r = await getPublishedQuoteRequest((await params).slug);
  if (!r) notFound();
  const closed = r.dueAt < new Date();
  return (
    <>
      <PageHero
        eyebrow={`Quotation request · ${r.trade}`}
        title={r.title}
        lead={`Quotes due ${formatDateTime(r.dueAt)}${r.location ? ` · ${r.location}` : ""}`}
      />
      <Section>
        <div className="grid gap-12 md:grid-cols-[1fr_1.2fr]">
          <div>
            <h2 className="text-navy-900 text-lg font-semibold">Scope of work</h2>
            <p className="text-charcoal/80 mt-2 text-sm whitespace-pre-wrap">{r.scope}</p>
            <p className="text-muted-foreground mt-4 text-xs">
              This is a summary for pricing purposes. It does not replace the owner&apos;s contract documents.
            </p>
          </div>
          <div>
            <h2 className="text-navy-900 mb-4 text-lg font-semibold">Submit your quotation</h2>
            {closed ? (
              <p className="text-muted-foreground text-sm">This request has closed.</p>
            ) : (
              <PortalQuoteForm slug={r.publicSlug} />
            )}
          </div>
        </div>
      </Section>
    </>
  );
}
