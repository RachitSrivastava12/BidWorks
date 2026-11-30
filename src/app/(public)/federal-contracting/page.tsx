import type { Metadata } from "next";
import { FileCheck2, HardHat, ScrollText, ShieldCheck, Stamp, Truck } from "lucide-react";
import { getPublicCredentials, getPublicOrg } from "@/server/public";
import { PHOTOS } from "@/content/photos";
import { titleCase } from "@/lib/utils";
import { SitePhoto } from "@/components/public/photo";
import { CTA, ContactBand, Container, DemoNote, PageHero, Section } from "@/components/public/blocks";

export const metadata: Metadata = {
  title: "Federal contracting",
  description:
    "How our demo company supports federal, state and local contracting officers: registrations, compliant proposals, submittals, change control and closeout.",
};

const WAYS = [
  [
    ScrollText,
    "Responsive proposals",
    "Complete, compliant submissions with every amendment acknowledged and pricing checked by a second estimator.",
  ],
  [
    ShieldCheck,
    "Bonding & insurance",
    "Bid, performance and payment bonds and insurance certificates provided as each solicitation requires.",
  ],
  [
    HardHat,
    "Secured-site execution",
    "Badging, escorts and work windows planned with installation and facility staff.",
  ],
  [FileCheck2, "Submittals & RFIs", "A tracked submittal register so reviews never hold up the schedule."],
  [
    Stamp,
    "Change management",
    "Documented change requests with cost and schedule impact before work proceeds.",
  ],
  [Truck, "Closeout", "As-builts, warranties, releases and final reports delivered on time."],
] as const;

export default async function FederalPage() {
  const org = await getPublicOrg();
  const credentials = org ? await getPublicCredentials(org.id) : [];
  return (
    <>
      <PageHero
        eyebrow="Government contracting"
        title="A dependable partner for federal, state and local owners."
        lead="We understand solicitation requirements, secured-site logistics and the documentation contracting officers need from award through closeout."
        photo={PHOTOS.highwayPaving}
      >
        <CTA href="/capabilities">Capability overview</CTA>
        <CTA href="/contact" variant="light">
          Contact our contracts team
        </CTA>
      </PageHero>
      <section className="border-sand-dark border-b bg-white">
        <Container className="py-12">
          <dl className="border-sand-dark bg-sand-dark grid gap-px overflow-hidden rounded-sm border sm:grid-cols-2 lg:grid-cols-4">
            {[
              ["UEI", org?.uei ?? "—"],
              ["CAGE code", org?.cageCode ?? "—"],
              ["NAICS", org?.naicsCodes.join(", ") || "—"],
              ["Service area", org?.serviceStates.join(", ") || "—"],
            ].map(([k, v]) => (
              <div key={k} className="bg-white p-6">
                <dt className="eyebrow text-muted-foreground text-[11px]">{k}</dt>
                <dd className="text-navy-950 mt-2 font-mono text-[15px]">{v}</dd>
              </div>
            ))}
          </dl>
          <DemoNote className="mt-3">
            Identifiers shown belong to a fictional demonstration company and are not registered with SAM.gov.
          </DemoNote>
        </Container>
      </section>
      <Section tone="warm" eyebrow="Working with agencies" title="How we support contracting officers">
        <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
          {WAYS.map(([Icon, t, d]) => (
            <div key={t} className="border-sand-dark rounded-sm border bg-white p-7">
              <Icon className="size-6 text-orange-600" aria-hidden />
              <h3 className="text-navy-950 mt-4 text-lg font-semibold">{t}</h3>
              <p className="text-charcoal/75 mt-2 text-[15px] leading-relaxed">{d}</p>
            </div>
          ))}
        </div>
      </Section>
      <section className="bg-white">
        <Container className="grid items-center gap-12 py-20 lg:grid-cols-2">
          <SitePhoto
            photo={PHOTOS.pavingCrewNight}
            className="aspect-[3/2] rounded-sm"
            sizes="(min-width: 1024px) 50vw, 100vw"
          />
          <div>
            <p className="eyebrow text-orange-600">Credentials on record</p>
            <h2 className="display text-navy-950 mt-3 text-3xl">
              Registrations, licenses and certifications
            </h2>
            <ul className="divide-sand-dark border-sand-dark mt-6 divide-y border-y">
              {credentials.map((c) => (
                <li key={c.name} className="flex flex-wrap justify-between gap-x-4 gap-y-1 py-3 text-[15px]">
                  <span className="text-navy-950">{c.name}</span>
                  <span className="text-muted-foreground text-xs">{titleCase(c.kind)}</span>
                </li>
              ))}
            </ul>
            <DemoNote className="mt-4">
              Fictional demo records shown as entered in the company&apos;s system. Verify credentials
              independently.
            </DemoNote>
          </div>
        </Container>
      </section>
      <ContactBand
        photo={PHOTOS.goldenHourRolling}
        title="Have a solicitation we should see?"
        lead="Send the solicitation number or a link to the notice. We review fit, schedule and bonding requirements and respond quickly."
      />
    </>
  );
}
