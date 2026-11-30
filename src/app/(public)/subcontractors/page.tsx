import Link from "next/link";
import type { Metadata } from "next";
import { ArrowRight, CalendarClock, MapPin } from "lucide-react";
import { listPublishedQuoteRequests } from "@/server/services/quotes";
import { PHOTOS } from "@/content/photos";
import { daysUntil, formatDateTime } from "@/lib/utils";
import { Container, PageHero, Section } from "@/components/public/blocks";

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
        lead="We invite qualified subcontractors and suppliers to quote the scopes below. Owners' solicitation documents are obtained from the issuing agency — we publish only our own scope summaries here."
        photo={PHOTOS.stormPipe}
      />
      <section className="bg-warm-white">
        <Container className="py-14 sm:py-20">
          <div className="mb-6 flex items-end justify-between gap-4">
            <h2 className="text-navy-950 text-2xl font-semibold">
              {reqs.length} open scope{reqs.length === 1 ? "" : "s"}
            </h2>
          </div>
          {reqs.length === 0 ? (
            <p className="border-sand-dark text-muted-foreground rounded-sm border bg-white p-8">
              No open quotation requests right now. Check back soon.
            </p>
          ) : (
            <ul className="grid gap-4">
              {reqs.map((r) => {
                const d = daysUntil(r.dueAt);
                return (
                  <li
                    key={r.publicSlug}
                    className="group border-sand-dark relative grid gap-4 rounded-sm border bg-white p-6 transition-shadow hover:shadow-md sm:grid-cols-[1fr_auto] sm:items-center"
                  >
                    <div>
                      <p className="eyebrow text-[11px] text-orange-600">{r.trade}</p>
                      <h3 className="text-navy-950 mt-1.5 text-xl font-semibold">
                        <Link
                          href={`/subcontractors/${r.publicSlug}`}
                          className="after:absolute after:inset-0 focus-visible:outline-none"
                        >
                          {r.title}
                        </Link>
                      </h3>
                      <p className="text-charcoal/75 mt-2 line-clamp-2 text-[15px]">{r.scope}</p>
                      <p className="text-muted-foreground mt-3 flex flex-wrap gap-x-5 gap-y-1 text-sm">
                        <span className="inline-flex items-center gap-1.5">
                          <CalendarClock className="size-4" aria-hidden /> Due {formatDateTime(r.dueAt)}
                        </span>
                        {r.location ? (
                          <span className="inline-flex items-center gap-1.5">
                            <MapPin className="size-4" aria-hidden /> {r.location}
                          </span>
                        ) : null}
                      </p>
                    </div>
                    <div className="flex items-center gap-4 sm:flex-col sm:items-end">
                      {d !== null ? (
                        <span
                          className={
                            d <= 3
                              ? "rounded-sm bg-orange-50 px-2.5 py-1 text-sm font-semibold text-orange-600"
                              : "bg-sand text-charcoal rounded-sm px-2.5 py-1 text-sm font-medium"
                          }
                        >
                          {d <= 0 ? "Due today" : `${d} day${d === 1 ? "" : "s"} left`}
                        </span>
                      ) : null}
                      <span className="text-navy-800 inline-flex items-center gap-1 text-sm font-semibold group-hover:text-orange-600">
                        View & quote <ArrowRight className="size-4" aria-hidden />
                      </span>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </Container>
      </section>
      <Section tone="white" eyebrow="How it works" title="Quoting is quick">
        <ol className="grid gap-8 sm:grid-cols-3">
          {[
            [
              "Review the scope",
              "Each request lists the trade, scope summary, general location and due date.",
            ],
            [
              "Submit online",
              "Enter your price, inclusions and exclusions, and attach supporting documents.",
            ],
            ["Keep your receipt", "A private receipt link lets you check status or withdraw your quotation."],
          ].map(([t, d], i) => (
            <li key={t} className="border-navy-900 border-t-2 pt-5">
              <span className="font-mono text-sm text-orange-600">{String(i + 1).padStart(2, "0")}</span>
              <h3 className="text-navy-950 mt-2 text-lg font-semibold">{t}</h3>
              <p className="text-charcoal/75 mt-2 text-[15px]">{d}</p>
            </li>
          ))}
        </ol>
      </Section>
    </>
  );
}
