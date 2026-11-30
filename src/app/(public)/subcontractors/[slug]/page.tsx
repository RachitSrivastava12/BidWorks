import Link from "next/link";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ArrowLeft, CalendarClock, MapPin, Wrench } from "lucide-react";
import { getPublishedQuoteRequest } from "@/server/services/quotes";
import { formatDateTime } from "@/lib/utils";
import { Container } from "@/components/public/blocks";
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
      <section className="border-sand-dark bg-warm-white border-b">
        <Container className="pt-10 pb-12">
          <Link
            href="/subcontractors"
            className="text-navy-800 inline-flex items-center gap-1.5 text-sm font-medium hover:underline"
          >
            <ArrowLeft className="size-4" aria-hidden /> All open scopes
          </Link>
          <p className="eyebrow mt-8 text-orange-600">Quotation request</p>
          <h1 className="display text-navy-950 mt-3 max-w-4xl text-3xl sm:text-5xl">{r.title}</h1>
          <dl className="mt-6 flex flex-wrap gap-x-8 gap-y-3 text-[15px]">
            <div className="flex items-center gap-2">
              <Wrench className="size-4 text-orange-600" aria-hidden />
              <dt className="sr-only">Trade</dt>
              <dd className="text-navy-950 font-medium">{r.trade}</dd>
            </div>
            <div className="flex items-center gap-2">
              <CalendarClock className="size-4 text-orange-600" aria-hidden />
              <dt className="sr-only">Quotes due</dt>
              <dd className="text-navy-950 font-medium">Quotes due {formatDateTime(r.dueAt)}</dd>
            </div>
            {r.location ? (
              <div className="flex items-center gap-2">
                <MapPin className="size-4 text-orange-600" aria-hidden />
                <dt className="sr-only">Location</dt>
                <dd className="text-navy-950 font-medium">{r.location}</dd>
              </div>
            ) : null}
          </dl>
        </Container>
      </section>
      <section className="bg-white">
        <Container className="grid gap-12 py-14 lg:grid-cols-12 lg:py-20">
          <div className="lg:col-span-5">
            <h2 className="text-navy-950 text-xl font-semibold">Scope of work</h2>
            <p className="text-charcoal/85 mt-4 text-[15px] leading-relaxed whitespace-pre-wrap">{r.scope}</p>
            <p className="bg-sand text-charcoal/80 mt-6 rounded-sm px-4 py-3 text-xs">
              This is a summary for pricing purposes. It does not replace the owner&apos;s contract documents.
            </p>
          </div>
          <div className="border-sand-dark bg-warm-white rounded-sm border p-6 sm:p-8 lg:col-span-7">
            <h2 className="text-navy-950 text-xl font-semibold">Submit your quotation</h2>
            <p className="text-muted-foreground mt-1 mb-6 text-sm">
              Fields marked * are required. You&apos;ll receive a private receipt link.
            </p>
            {closed ? (
              <p className="text-muted-foreground">This request has closed.</p>
            ) : (
              <PortalQuoteForm slug={r.publicSlug} />
            )}
          </div>
        </Container>
      </section>
    </>
  );
}
