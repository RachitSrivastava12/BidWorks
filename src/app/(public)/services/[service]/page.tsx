import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { listPublishedProjects } from "@/server/public";
import { CTA, FeatureGrid, PageHero, ProjectCard, Section } from "@/components/public/blocks";

const SERVICES = {
  "asphalt-paving": {
    title: "Asphalt paving & pavement rehabilitation",
    eyebrow: "Asphalt paving",
    lead: "Milling, resurfacing, structural and friction courses, patching and striping — self-performed with our own paving crews and equipment fleet.",
    image: "/img/hero-road.svg",
    lines: ["ASPHALT_PAVING", "STRIPING_SIGNAGE", "FACILITY_MAINTENANCE"],
    features: [
      [
        "Mill & overlay",
        "Cold milling with grade control, tack, and Superpave structural or friction courses.",
      ],
      ["Full-depth repair", "Base failures removed and rebuilt before overlay so the new surface lasts."],
      ["Parking facilities", "Phased parking-lot rehabilitation that keeps facilities open."],
      ["Crack sealing & patching", "Preventive maintenance programs that extend pavement life."],
      ["Striping & markings", "Thermoplastic, paint, RPMs and ADA layouts coordinated with paving."],
      ["Quality control", "Density, temperature and mix testing documented for owner acceptance."],
    ] as [string, string][],
  },
  "civil-construction": {
    title: "Civil & site construction",
    eyebrow: "Civil construction",
    lead: "Site development, drainage and utilities for public facilities — from clearing and grading through curb, sidewalk, paving and restoration.",
    image: "/img/sitework.svg",
    lines: ["CIVIL_SITEWORK", "DRAINAGE_UTILITIES"],
    features: [
      ["Earthwork & grading", "Clearing, excavation, embankment and fine grading to design."],
      ["Storm drainage", "RCP and HDPE pipe, inlets, manholes, swales and outfalls."],
      ["Base & paving", "Limerock and graded aggregate base followed by asphalt or concrete surfaces."],
      ["Concrete flatwork", "Curb and gutter, sidewalks and ADA ramps through trusted partners."],
      ["Erosion control", "SWPPP measures, turbidity barriers and restoration."],
      ["Survey & as-builts", "Layout and record drawings delivered at closeout."],
    ] as [string, string][],
  },
} as const;

export function generateStaticParams() {
  return Object.keys(SERVICES).map((service) => ({ service }));
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ service: string }>;
}): Promise<Metadata> {
  const s = SERVICES[(await params).service as keyof typeof SERVICES];
  return s ? { title: s.title, description: s.lead, openGraph: { title: s.title, description: s.lead } } : {};
}

export default async function ServicePage({ params }: { params: Promise<{ service: string }> }) {
  const s = SERVICES[(await params).service as keyof typeof SERVICES];
  if (!s) notFound();
  const projects = (await listPublishedProjects()).filter((p) =>
    (s.lines as readonly string[]).includes(p.serviceLine),
  );
  return (
    <>
      <PageHero eyebrow={s.eyebrow} title={s.title} lead={s.lead} image={s.image}>
        <CTA href="/contact">Discuss your project</CTA>
      </PageHero>
      <Section title="Capabilities">
        <FeatureGrid items={s.features} />
      </Section>
      {projects.length ? (
        <Section title="Related projects" className="border-t">
          <div className="grid gap-5 md:grid-cols-3">
            {projects.map((p) => (
              <ProjectCard key={p.publicSlug} p={p} />
            ))}
          </div>
        </Section>
      ) : null}
    </>
  );
}
