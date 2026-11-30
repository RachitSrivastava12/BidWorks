import type { Metadata } from "next";
import { getPublicOrg } from "@/server/public";
import { CTA, FeatureGrid, PageHero, Section } from "@/components/public/blocks";

export const metadata: Metadata = {
  title: "Federal contracting",
  description:
    "How our demo company supports federal, state and local contracting officers: registrations, bonding, compliance and site-safe execution.",
};

export default async function FederalPage() {
  const org = await getPublicOrg();
  return (
    <>
      <PageHero
        eyebrow="Government contracting"
        title="A dependable partner for federal, state and local owners"
        lead="We understand solicitation requirements, secured-site logistics and the documentation contracting officers need from award through closeout."
        image="/img/federal.svg"
      >
        <CTA href="/capabilities">Capability statement details</CTA>
        <CTA href="/contact" variant="secondary">
          Contact our contracts team
        </CTA>
      </PageHero>
      <Section title="Contracting data">
        <dl className="grid gap-4 text-sm sm:grid-cols-2 lg:grid-cols-4">
          {[
            ["UEI", org?.uei ?? "—"],
            ["CAGE", org?.cageCode ?? "—"],
            ["Primary NAICS", org?.naicsCodes.join(", ") ?? "—"],
            ["Service area", org?.serviceStates.join(", ") ?? "—"],
          ].map(([k, v]) => (
            <div key={k} className="rounded-lg border p-4">
              <dt className="text-muted-foreground text-xs font-semibold uppercase">{k}</dt>
              <dd className="text-navy-900 mt-1 font-mono">{v}</dd>
            </div>
          ))}
        </dl>
        <p className="text-muted-foreground mt-3 text-xs">
          Identifiers shown belong to a fictional demonstration company and are not registered with SAM.gov.
        </p>
      </Section>
      <Section title="How we work with contracting officers" className="border-t">
        <FeatureGrid
          items={[
            [
              "Responsive proposals",
              "Complete, compliant submissions with acknowledged amendments and clear pricing.",
            ],
            [
              "Bonding & insurance",
              "Bid, performance and payment bonds and insurance certificates provided as required.",
            ],
            ["Secured-site execution", "Badging, escorts and work windows planned with installation staff."],
            ["Submittals & RFIs", "A tracked submittal register so reviews never hold up the schedule."],
            [
              "Change management",
              "Documented change requests with cost and schedule impact before work proceeds.",
            ],
            ["Closeout", "As-builts, warranties, releases and final reports delivered on time."],
          ]}
        />
      </Section>
    </>
  );
}
