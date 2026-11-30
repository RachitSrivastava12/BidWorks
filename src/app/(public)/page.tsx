import Image from "next/image";
import type { Metadata } from "next";
import { getPublicOrg, listPublishedProjects } from "@/server/public";
import { listPublishedQuoteRequests } from "@/server/services/quotes";
import { CTA, FeatureGrid, ProjectCard, Section } from "@/components/public/blocks";

export const metadata: Metadata = {
  title: { absolute: "Summit Ridge Civil Constructors — Asphalt Paving & Civil Construction (demo)" },
  description:
    "Fictional demo contractor: asphalt paving, site development and pavement maintenance for federal, state and local public owners across the Southeast.",
  openGraph: {
    title: "Summit Ridge Civil Constructors (demo)",
    description: "Asphalt paving and civil construction for public owners — fictional demonstration company.",
    type: "website",
    images: ["/img/hero-road.svg"],
  },
};

export default async function HomePage() {
  const [org, projects, quotes] = await Promise.all([
    getPublicOrg(),
    listPublishedProjects(3),
    listPublishedQuoteRequests(),
  ]);
  return (
    <>
      <section className="bg-navy-900 relative overflow-hidden text-white">
        <Image
          src="/img/hero-road.svg"
          alt=""
          fill
          className="object-cover object-right opacity-70"
          unoptimized
          priority
        />
        <div
          aria-hidden
          className="from-navy-900 via-navy-900/90 to-navy-900/20 absolute inset-0 bg-gradient-to-r"
        />
        <div className="relative mx-auto max-w-6xl px-6 py-24 sm:py-32">
          <p className="text-xs font-semibold tracking-[0.16em] text-orange-500 uppercase">
            Asphalt paving · Civil · Public works
          </p>
          <h1 className="mt-4 max-w-3xl text-4xl leading-tight font-semibold sm:text-5xl">
            Roads, sites and pavements built for public owners — on schedule and to spec.
          </h1>
          <p className="text-navy-100 mt-5 max-w-2xl text-lg">
            {org?.name ?? "Summit Ridge"} self-performs milling, paving and site work for federal, state and
            local agencies across {org?.serviceStates.join(", ") ?? "the Southeast"}.
          </p>
          <div className="mt-8 flex flex-wrap gap-3">
            <CTA href="/contact">Request a quote</CTA>
            <CTA href="/projects" variant="secondary">
              See our work
            </CTA>
          </div>
        </div>
      </section>
      <section className="border-b bg-white">
        <dl className="mx-auto grid max-w-6xl grid-cols-2 gap-6 px-6 py-8 md:grid-cols-4">
          {[
            ["Self-performed", "Milling, paving & site crews"],
            ["Public-sector", "Federal, state & local owners"],
            [org?.serviceStates.length ? `${org.serviceStates.length} states` : "Southeast", "Service area"],
            ["Bonded & insured", "Capacity details on request"],
          ].map(([k, v]) => (
            <div key={k}>
              <dt className="text-navy-900 text-xl font-semibold">{k}</dt>
              <dd className="text-muted-foreground text-sm">{v}</dd>
            </div>
          ))}
        </dl>
      </section>
      <Section title="What we build" lead="Focused capabilities, delivered by our own crews and equipment.">
        <FeatureGrid
          items={[
            [
              "Asphalt milling & resurfacing",
              "Mill-and-overlay, structural courses and friction courses for park roads, arterials and access roads.",
            ],
            [
              "Parking & ADA rehabilitation",
              "Crack sealing, full-depth patching, overlays, ADA stalls and restriping for busy public facilities.",
            ],
            [
              "Site development",
              "Clearing, grading, base, curb and gutter, sidewalks and restoration for new and renovated facilities.",
            ],
            [
              "Storm drainage",
              "Pipe, inlets, swales and regrading that fix ponding and protect pavement investments.",
            ],
            [
              "Pavement maintenance",
              "IDIQ and task-order maintenance inside active and secured installations.",
            ],
            [
              "Maintenance of traffic",
              "Phased work plans that keep visitors, staff and the public moving safely.",
            ],
          ]}
        />
      </Section>
      <Section
        title="Recent projects"
        lead="A sample of illustrative work for this demonstration company."
        className="border-t"
      >
        <div className="grid gap-5 md:grid-cols-3">
          {projects.map((p) => (
            <ProjectCard key={p.publicSlug} p={p} />
          ))}
        </div>
        <div className="mt-6">
          <CTA href="/projects" variant="secondary">
            All projects
          </CTA>
        </div>
      </Section>
      <section className="bg-navy-50/70">
        <div className="mx-auto grid max-w-6xl items-center gap-8 px-6 py-14 md:grid-cols-2">
          <div>
            <h2 className="text-navy-900 text-2xl font-semibold">
              Subcontractors and suppliers: bid with us
            </h2>
            <p className="text-charcoal/75 mt-2 text-[15px]">
              We publish scopes we are pricing and accept quotations online.{" "}
              {quotes.length
                ? `${quotes.length} scope${quotes.length > 1 ? "s are" : " is"} open right now.`
                : "Check back for open scopes."}
            </p>
            <div className="mt-5">
              <CTA href="/subcontractors">Open quotation requests</CTA>
            </div>
          </div>
          <Image
            src="/img/sitework.svg"
            alt=""
            width={600}
            height={400}
            className="w-full rounded-lg border"
            unoptimized
          />
        </div>
      </section>
    </>
  );
}
