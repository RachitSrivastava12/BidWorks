import Link from "next/link";
import type { Metadata } from "next";
import { listPublishedQuoteRequests } from "@/server/services/quotes";
import { formatDate } from "@/lib/utils";
import { PageHero, Section } from "@/components/public/blocks";

export const metadata: Metadata = {
  title: "Subcontractor bid portal",
  description: "Open quotation requests for subcontractors and suppliers.",
};

export default async function PortalPage() {
  const reqs = await listPublishedQuoteRequests();
  return (
    <>
      <PageHero
        eyebrow="Subcontractor bid portal"
        title="Open quotation requests"
        lead="We invite qualified subcontractors and suppliers to quote the scopes below. Full solicitation documents are provided by the issuing agency; we publish only our scope summary here."
      />
      <Section>
        {reqs.length === 0 ? (
          <p className="text-muted-foreground text-sm">No open quotation requests right now.</p>
        ) : (
          <ul className="divide-y rounded-lg border">
            {reqs.map((r) => (
              <li key={r.publicSlug} className="flex flex-wrap items-center justify-between gap-3 px-5 py-4">
                <div>
                  <p className="text-accent text-xs font-semibold tracking-wider uppercase">{r.trade}</p>
                  <Link
                    href={`/subcontractors/${r.publicSlug}`}
                    className="text-navy-900 text-base font-semibold hover:underline"
                  >
                    {r.title}
                  </Link>
                  <p className="text-muted-foreground text-sm">{r.location ?? "Location on request"}</p>
                </div>
                <p className="text-sm">
                  Quotes due <span className="font-semibold">{formatDate(r.dueAt)}</span>
                </p>
              </li>
            ))}
          </ul>
        )}
      </Section>
    </>
  );
}
