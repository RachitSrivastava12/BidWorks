import type { Metadata } from "next";
import { getPublicOrg } from "@/server/public";
import { CTA, FeatureGrid, PageHero, Section } from "@/components/public/blocks";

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
        lead="A fictional South Florida civil contractor created to demonstrate the BidWorks platform. Everything on this site — people, projects and credentials — is illustrative."
      >
        <CTA href="/contact">Get in touch</CTA>
      </PageHero>
      <Section title="What we value">
        <FeatureGrid
          items={[
            [
              "Safety first",
              "Daily task planning, traffic control discipline and stop-work authority for every crew member.",
            ],
            ["Self-performance", "Our own crews and equipment mean we control quality and schedule."],
            ["Straight answers", "Clear pricing, documented changes and no surprises at closeout."],
            ["Public stewardship", "We build for agencies spending public money and act accordingly."],
          ]}
        />
      </Section>
      <Section title="Where we work" className="border-t">
        <p className="text-charcoal/80 text-sm">
          Headquartered in {org?.city}, {org?.state}. Serving {org?.serviceStates.join(", ")}.
        </p>
      </Section>
    </>
  );
}
