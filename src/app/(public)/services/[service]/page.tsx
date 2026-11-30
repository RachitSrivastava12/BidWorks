import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { listPublishedProjects } from "@/server/public";
import { PHOTOS, type Photo } from "@/content/photos";
import { SitePhoto } from "@/components/public/photo";
import {
  CTA,
  ContactBand,
  Container,
  FeatureGrid,
  PageHero,
  ProjectGrid,
  Section,
} from "@/components/public/blocks";

interface Service {
  title: string;
  eyebrow: string;
  lead: string;
  hero: Photo;
  detail: Photo;
  lines: string[];
  intro: string;
  scope: string[];
  features: [string, string][];
}

const SERVICES: Record<string, Service> = {
  "asphalt-paving": {
    title: "Asphalt paving & pavement rehabilitation",
    eyebrow: "Asphalt paving",
    lead: "Milling, resurfacing, structural and friction courses, patching and striping — self-performed with our own paving crews and equipment.",
    hero: PHOTOS.goldenHourRolling,
    detail: PHOTOS.rollerCompactor,
    lines: ["ASPHALT_PAVING", "STRIPING_SIGNAGE", "FACILITY_MAINTENANCE"],
    intro:
      "Public pavements carry visitors, staff and freight every day. We plan paving around the owner's operations — phasing lanes and parking areas, coordinating maintenance of traffic, and documenting density and mix quality for acceptance.",
    scope: [
      "Cold milling with grade and slope control",
      "Full-depth base repair and patching",
      "Superpave structural and friction courses",
      "Parking facility and ADA rehabilitation",
      "Crack routing and sealing programs",
      "Thermoplastic striping and raised markers",
    ],
    features: [
      [
        "Mill & overlay",
        "Cold milling with grade control, tack, and Superpave structural or friction courses.",
      ],
      ["Full-depth repair", "Base failures removed and rebuilt before overlay so the new surface lasts."],
      ["Parking facilities", "Phased parking-lot rehabilitation that keeps facilities open."],
      ["Preventive maintenance", "Crack sealing and patching programs that extend pavement life."],
      ["Striping & markings", "Thermoplastic, paint, RPMs and ADA layouts coordinated with paving."],
      ["Quality control", "Density, temperature and mix testing documented for owner acceptance."],
    ],
  },
  "civil-construction": {
    title: "Civil & site construction",
    eyebrow: "Civil construction",
    lead: "Site development, drainage and utilities for public facilities — from clearing and grading through curb, sidewalk, paving and restoration.",
    hero: PHOTOS.excavatorLoading,
    detail: PHOTOS.stormPipe,
    lines: ["CIVIL_SITEWORK", "DRAINAGE_UTILITIES"],
    intro:
      "Most pavement failures start below the surface. Our site crews build the subgrade, drainage and base that let paving perform — and keep erosion control, testing and as-built records in order along the way.",
    scope: [
      "Clearing, grubbing and demolition",
      "Excavation, embankment and fine grading",
      "Storm pipe, inlets, manholes and swales",
      "Limerock and graded aggregate base",
      "Curb, gutter, sidewalk and ADA ramps",
      "Erosion control, sod and restoration",
    ],
    features: [
      ["Earthwork & grading", "Clearing, excavation, embankment and fine grading to design."],
      ["Storm drainage", "RCP and HDPE pipe, inlets, manholes, swales and outfalls."],
      ["Base & paving", "Aggregate base followed by asphalt or concrete surfaces."],
      ["Concrete flatwork", "Curb and gutter, sidewalks and ADA ramps through trusted partners."],
      ["Erosion control", "SWPPP measures, turbidity barriers and restoration."],
      ["Survey & as-builts", "Layout and record drawings delivered at closeout."],
    ],
  },
};

export function generateStaticParams() {
  return Object.keys(SERVICES).map((service) => ({ service }));
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ service: string }>;
}): Promise<Metadata> {
  const s = SERVICES[(await params).service];
  return s
    ? {
        title: s.title,
        description: s.lead,
        openGraph: { title: s.title, description: s.lead, images: [{ url: s.hero.small }] },
      }
    : {};
}

export default async function ServicePage({ params }: { params: Promise<{ service: string }> }) {
  const s = SERVICES[(await params).service];
  if (!s) notFound();
  const projects = (await listPublishedProjects()).filter((p) => s.lines.includes(p.serviceLine));
  return (
    <>
      <PageHero eyebrow={s.eyebrow} title={s.title} lead={s.lead} photo={s.hero}>
        <CTA href="/contact">Discuss your project</CTA>
        <CTA href="/projects" variant="light">
          Representative projects
        </CTA>
      </PageHero>
      <section className="bg-white">
        <Container className="grid items-start gap-12 py-20 lg:grid-cols-2 lg:py-24">
          <div>
            <p className="eyebrow text-orange-600">Our approach</p>
            <h2 className="display text-navy-950 mt-3 text-3xl sm:text-4xl">
              Built around the owner&apos;s operations.
            </h2>
            <p className="prose-measure text-charcoal/80 mt-5 text-[17px] leading-relaxed">{s.intro}</p>
            <h3 className="text-navy-950 mt-10 text-sm font-semibold tracking-wide uppercase">
              Typical scope
            </h3>
            <ul className="mt-4 grid gap-x-8 gap-y-3 sm:grid-cols-2">
              {s.scope.map((x) => (
                <li key={x} className="text-charcoal flex gap-3 text-[15px]">
                  <span aria-hidden className="bg-accent mt-2 size-1.5 shrink-0" />
                  {x}
                </li>
              ))}
            </ul>
          </div>
          <SitePhoto
            photo={s.detail}
            className="aspect-[4/3] rounded-sm"
            sizes="(min-width: 1024px) 50vw, 100vw"
          />
        </Container>
      </section>
      <Section tone="warm" eyebrow="Capabilities" title="What our crews self-perform and manage">
        <FeatureGrid items={s.features} />
      </Section>
      {projects.length ? (
        <Section tone="white" eyebrow="Portfolio" title="Related representative projects">
          <ProjectGrid projects={projects} />
        </Section>
      ) : null}
      <ContactBand photo={PHOTOS.finishedRoad} />
    </>
  );
}
