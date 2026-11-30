import type { Metadata } from "next";
import { getPublicOrg } from "@/server/public";
import { PHOTOS } from "@/content/photos";
import { SitePhoto } from "@/components/public/photo";
import { CTA, ContactBand, Container, FeatureGrid, PageHero, Section } from "@/components/public/blocks";

export const metadata: Metadata = {
  title: "About",
  description: "About our fictional demonstration civil contractor: values, safety and service area.",
};

export default async function AboutPage() {
  const org = await getPublicOrg();
  return (
    <>
      <PageHero
        eyebrow="About us"
        title={`About ${org?.name ?? "us"}`}
        lead="A fictional South Florida civil contractor created to demonstrate the BidWorks platform. Everything on this site — company, projects and credentials — is illustrative."
        photo={PHOTOS.excavator}
      />
      <section className="bg-white">
        <Container className="grid items-center gap-12 py-20 lg:grid-cols-2 lg:py-24">
          <div>
            <p className="eyebrow text-orange-600">Our company</p>
            <h2 className="display text-navy-950 mt-3 text-3xl sm:text-4xl">
              Self-performing crews. Public-sector discipline.
            </h2>
            <p className="prose-measure text-charcoal/80 mt-5 text-[17px] leading-relaxed">{org?.overview}</p>
            <p className="prose-measure text-charcoal/80 mt-4 text-[17px] leading-relaxed">
              Headquartered in {org?.city}, {org?.state}, the company serves {org?.serviceStates.join(", ")}.
            </p>
            <div className="mt-8 flex flex-wrap gap-3">
              <CTA href="/capabilities">Capabilities</CTA>
              <CTA href="/projects" variant="secondary">
                Representative projects
              </CTA>
            </div>
          </div>
          <SitePhoto
            photo={PHOTOS.rollerCompactor}
            className="aspect-[4/3] rounded-sm"
            sizes="(min-width: 1024px) 50vw, 100vw"
          />
        </Container>
      </section>
      <Section tone="warm" eyebrow="What we value" title="How we work">
        <FeatureGrid
          columns={2}
          items={[
            [
              "Safety first",
              "Daily task planning, traffic-control discipline and stop-work authority for every crew member.",
            ],
            ["Self-performance", "Our own crews and equipment mean we control quality and schedule."],
            ["Straight answers", "Clear pricing, documented changes and no surprises at closeout."],
            ["Public stewardship", "We build for agencies spending public money and act accordingly."],
          ]}
        />
      </Section>
      <ContactBand photo={PHOTOS.goldenHourRolling} />
    </>
  );
}
