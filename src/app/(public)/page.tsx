import Link from "next/link";
import type { Metadata } from "next";
import { ArrowRight, CalendarClock, MapPin } from "lucide-react";
import { getPublicCredentials, getPublicOrg, listPublishedProjects } from "@/server/public";
import { listPublishedQuoteRequests } from "@/server/services/quotes";
import { PHOTOS } from "@/content/photos";
import { formatDate, titleCase } from "@/lib/utils";
import { SitePhoto } from "@/components/public/photo";
import {
  CTA,
  ContactBand,
  Container,
  DemoNote,
  ProjectGrid,
  Section,
  ServiceCard,
} from "@/components/public/blocks";

export const metadata: Metadata = {
  title: { absolute: "Summit Ridge Civil Constructors — Asphalt Paving & Civil Construction (demo)" },
  description:
    "Fictional demo contractor: asphalt paving, site development and pavement maintenance for federal, state and local public owners across the Southeast.",
  openGraph: {
    title: "Summit Ridge Civil Constructors (demo)",
    description: "Asphalt paving and civil construction for public owners — fictional demonstration company.",
    type: "website",
    images: [{ url: PHOTOS.pavingCrewNight.small, width: 960, height: PHOTOS.pavingCrewNight.smallHeight }],
  },
};

const PROCESS: [string, string][] = [
  ["Pursue & price", "Solicitation review, site visit, quantity take-off and a priced, checked bid package."],
  [
    "Plan & submit",
    "Schedule, maintenance-of-traffic plan, mix designs and submittals approved before mobilization.",
  ],
  ["Mobilize", "Crews, equipment and traffic control staged around the owner's operating hours."],
  ["Build & inspect", "Daily quality control, density testing and documented progress for the inspector."],
  ["Close out", "Punch list, as-builts, warranties, releases and a final report delivered on time."],
];

export default async function HomePage() {
  const [org, projects, quotes] = await Promise.all([
    getPublicOrg(),
    listPublishedProjects(3),
    listPublishedQuoteRequests(),
  ]);
  const credentials = org ? await getPublicCredentials(org.id) : [];
  return (
    <>
      {/* 2. Full-width photographic hero */}
      <section className="bg-navy-950 relative isolate overflow-hidden text-white">
        <SitePhoto
          photo={PHOTOS.pavingCrewNight}
          size="large"
          fill
          priority
          className="absolute inset-0 -z-10"
          imgClassName="object-[70%_50%]"
        />
        <div
          aria-hidden
          className="from-navy-950 via-navy-950/80 to-navy-950/10 absolute inset-0 -z-10 bg-gradient-to-r"
        />
        <div
          aria-hidden
          className="from-navy-950/80 absolute inset-x-0 bottom-0 -z-10 h-40 bg-gradient-to-t to-transparent"
        />
        <Container className="flex min-h-[min(86vh,760px)] flex-col justify-center py-24">
          <p className="eyebrow text-orange-500">Asphalt paving · Civil construction · Public works</p>
          <h1 className="display mt-5 max-w-3xl text-[2.6rem] sm:text-6xl lg:text-7xl">
            Roads and sites built for the public, to spec and on schedule.
          </h1>
          <p className="prose-measure mt-7 text-lg text-white/85 sm:text-xl">
            {org?.name ?? "Summit Ridge"} self-performs milling, paving, site work and drainage for federal,
            state and local agencies across {org?.serviceStates.join(", ") ?? "the Southeast"}.
          </p>
          <div className="mt-10 flex flex-wrap gap-3">
            <CTA href="/contact">Request a quote</CTA>
            <CTA href="/projects" variant="light">
              See representative work
            </CTA>
          </div>
        </Container>
      </section>

      {/* 3. Company overview */}
      <section className="bg-warm-white">
        <Container className="grid gap-12 py-20 lg:grid-cols-12 lg:py-28">
          <div className="lg:col-span-7">
            <p className="eyebrow text-orange-600">Who we are</p>
            <h2 className="display text-navy-950 mt-3 text-3xl sm:text-4xl">
              A self-performing civil contractor built around public-sector work.
            </h2>
            <p className="prose-measure text-charcoal/80 mt-6 text-[17px] leading-relaxed">{org?.overview}</p>
            <div className="mt-8">
              <CTA href="/about" variant="secondary">
                About the company
              </CTA>
            </div>
          </div>
          <aside className="lg:col-span-5">
            <div className="border-sand-dark rounded-sm border bg-white p-8">
              <p className="eyebrow text-muted-foreground text-[11px]">Company data</p>
              <dl className="divide-sand-dark mt-5 divide-y text-[15px]">
                {[
                  ["Headquarters", [org?.city, org?.state].filter(Boolean).join(", ") || "—"],
                  ["Service area", org?.serviceStates.join(", ") || "—"],
                  ["Primary NAICS", org?.naicsCodes.slice(0, 3).join(", ") || "—"],
                  ["UEI / CAGE", `${org?.uei ?? "—"} / ${org?.cageCode ?? "—"}`],
                  ["Credentials on record", String(credentials.length)],
                ].map(([k, v]) => (
                  <div key={k} className="flex justify-between gap-6 py-3">
                    <dt className="text-muted-foreground">{k}</dt>
                    <dd className="text-navy-950 text-right font-medium">{v}</dd>
                  </div>
                ))}
              </dl>
              <DemoNote className="mt-4">Identifiers are fictional and not registered with SAM.gov.</DemoNote>
            </div>
          </aside>
        </Container>
      </section>

      {/* 4. Service lines */}
      <Section
        tone="white"
        eyebrow="What we build"
        title="Three service lines, one accountable crew."
        lead="Paving, site development and government delivery share the same equipment fleet, superintendents and quality program."
      >
        <div className="grid gap-6 lg:grid-cols-3">
          <ServiceCard
            href="/services/asphalt-paving"
            title="Asphalt paving"
            photo={PHOTOS.rollerCompactor}
            body="Milling, resurfacing, structural and friction courses, patching and striping for roads and parking facilities."
            points={["Mill & overlay", "Parking & ADA rehabilitation", "Crack sealing & full-depth repair"]}
          />
          <ServiceCard
            href="/services/civil-construction"
            title="Civil construction"
            photo={PHOTOS.excavator}
            body="Clearing, grading, base, storm drainage, curb and sidewalk for new and renovated public facilities."
            points={["Earthwork & grading", "Storm drainage & utilities", "Base, curb & restoration"]}
          />
          <ServiceCard
            href="/federal-contracting"
            title="Government contracting"
            photo={PHOTOS.highwayPaving}
            body="Complete, compliant proposals and disciplined execution inside active federal, state and municipal sites."
            points={["Responsive bid packages", "Submittals & change control", "Documented closeout"]}
          />
        </div>
      </Section>

      {/* 5. Featured portfolio */}
      <Section
        tone="warm"
        eyebrow="Portfolio"
        title="Representative projects"
        lead="Projects shown are illustrative records of a fictional company, published from the BidWorks operations platform."
      >
        {projects.length ? (
          <ProjectGrid projects={projects} />
        ) : (
          <p className="text-muted-foreground">No published projects yet.</p>
        )}
        <div className="mt-10">
          <CTA href="/projects" variant="secondary">
            View the full portfolio
          </CTA>
        </div>
      </Section>

      {/* 6. Government contracting capabilities */}
      <Section
        tone="navy"
        eyebrow="Government contracting"
        title="Ready for contracting officers, inspectors and auditors."
        lead="Registrations, NAICS coverage and the documentation discipline public owners expect — recorded in our operations system."
      >
        <div className="grid gap-12 lg:grid-cols-12">
          <dl className="grid gap-px overflow-hidden rounded-sm bg-white/10 sm:grid-cols-2 lg:col-span-7">
            {[
              ["UEI", org?.uei ?? "—"],
              ["CAGE", org?.cageCode ?? "—"],
              ["NAICS", org?.naicsCodes.join(" · ") || "—"],
              ["Service area", org?.serviceStates.join(" · ") || "—"],
            ].map(([k, v]) => (
              <div key={k} className="bg-navy-950 p-6">
                <dt className="eyebrow text-[11px] text-white/60">{k}</dt>
                <dd className="mt-2 font-mono text-lg text-white">{v}</dd>
              </div>
            ))}
          </dl>
          <div className="lg:col-span-5">
            <h3 className="text-lg font-semibold text-white">Credentials on record</h3>
            <ul className="mt-4 divide-y divide-white/10 text-[15px]">
              {credentials.map((c) => (
                <li key={c.name} className="flex justify-between gap-4 py-3">
                  <span>{c.name}</span>
                  <span className="shrink-0 text-xs text-white/55">{titleCase(c.kind)}</span>
                </li>
              ))}
            </ul>
            <p className="mt-4 text-xs text-white/60">
              Fictional demo records. Credentials must be verified independently.
            </p>
            <div className="mt-8">
              <CTA href="/federal-contracting" variant="light">
                How we work with agencies
              </CTA>
            </div>
          </div>
        </div>
      </Section>

      {/* 7. Delivery process */}
      <Section tone="white" eyebrow="How we deliver" title="A delivery process built for public owners.">
        <ol className="grid gap-8 sm:grid-cols-2 lg:grid-cols-5">
          {PROCESS.map(([t, d], i) => (
            <li key={t} className="border-sand-dark relative border-t-2 pt-6">
              <span aria-hidden className="bg-accent absolute -top-[2px] left-0 h-0.5 w-10" />
              <span className="font-mono text-sm text-orange-600">{String(i + 1).padStart(2, "0")}</span>
              <h3 className="text-navy-950 mt-2 text-lg font-semibold">{t}</h3>
              <p className="text-charcoal/75 mt-2 text-[15px] leading-relaxed">{d}</p>
            </li>
          ))}
        </ol>
      </Section>

      {/* 8. Subcontractor opportunities */}
      <section className="bg-warm-white">
        <Container className="grid items-center gap-12 py-20 lg:grid-cols-2 lg:py-28">
          <SitePhoto
            photo={PHOTOS.excavatorLoading}
            className="aspect-[4/3] rounded-sm"
            sizes="(min-width: 1024px) 50vw, 100vw"
          />
          <div>
            <p className="eyebrow text-orange-600">Subcontractors & suppliers</p>
            <h2 className="display text-navy-950 mt-3 text-3xl sm:text-4xl">Bid on our open scopes.</h2>
            <p className="prose-measure text-charcoal/80 mt-5 text-[17px]">
              We publish the scopes we are pricing and accept quotations online — with private receipts so you
              can check or withdraw your submission.
            </p>
            <ul className="divide-sand-dark border-sand-dark mt-8 divide-y border-y">
              {quotes.slice(0, 3).map((q) => (
                <li key={q.publicSlug}>
                  <Link
                    href={`/subcontractors/${q.publicSlug}`}
                    className="group flex items-center justify-between gap-4 py-4"
                  >
                    <span>
                      <span className="eyebrow text-[10.5px] text-orange-600">{q.trade}</span>
                      <span className="text-navy-950 block font-semibold group-hover:underline">
                        {q.title}
                      </span>
                      <span className="text-muted-foreground mt-1 flex flex-wrap gap-x-4 text-xs">
                        <span className="inline-flex items-center gap-1">
                          <CalendarClock className="size-3.5" aria-hidden /> Due {formatDate(q.dueAt)}
                        </span>
                        {q.location ? (
                          <span className="inline-flex items-center gap-1">
                            <MapPin className="size-3.5" aria-hidden /> {q.location}
                          </span>
                        ) : null}
                      </span>
                    </span>
                    <ArrowRight className="text-navy-800 size-5 shrink-0" aria-hidden />
                  </Link>
                </li>
              ))}
              {quotes.length === 0 ? (
                <li className="text-muted-foreground py-4 text-sm">
                  No open scopes right now — check back soon.
                </li>
              ) : null}
            </ul>
            <div className="mt-8">
              <CTA href="/subcontractors">Open the bid portal</CTA>
            </div>
          </div>
        </Container>
      </section>

      {/* 9. Contact call to action */}
      <ContactBand photo={PHOTOS.goldenHourRolling} />
    </>
  );
}
