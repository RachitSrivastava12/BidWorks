import type { Metadata } from "next";
import { getPublicCredentials, getPublicOrg, listPublishedProjects } from "@/server/public";
import { titleCase } from "@/lib/utils";
import { CTA, PageHero, Section } from "@/components/public/blocks";

export const metadata: Metadata = {
  title: "Capabilities",
  description:
    "Core competencies, differentiators, company data and credentials of our demonstration contractor.",
};

export default async function CapabilitiesPage() {
  const org = await getPublicOrg();
  const [creds, projects] = await Promise.all([
    org ? getPublicCredentials(org.id) : [],
    listPublishedProjects(6),
  ]);
  return (
    <>
      <PageHero eyebrow="Capabilities" title="Capability overview" lead={org?.overview ?? ""}>
        <CTA href="/contact">Request a capability statement</CTA>
      </PageHero>
      <Section>
        <div className="grid gap-10 md:grid-cols-2">
          <div>
            <h2 className="text-navy-900 text-xl font-semibold">Core competencies</h2>
            <ul className="text-charcoal/80 mt-3 list-disc space-y-1.5 pl-5 text-sm">
              {org?.coreCompetencies.map((c) => (
                <li key={c}>{c}</li>
              ))}
            </ul>
          </div>
          <div>
            <h2 className="text-navy-900 text-xl font-semibold">Differentiators</h2>
            <ul className="text-charcoal/80 mt-3 list-disc space-y-1.5 pl-5 text-sm">
              {org?.differentiators.map((c) => (
                <li key={c}>{c}</li>
              ))}
            </ul>
          </div>
          <div>
            <h2 className="text-navy-900 text-xl font-semibold">Company data</h2>
            <dl className="mt-3 grid grid-cols-[140px_1fr] gap-y-1.5 text-sm">
              <dt className="text-muted-foreground">UEI</dt>
              <dd className="font-mono">{org?.uei}</dd>
              <dt className="text-muted-foreground">CAGE</dt>
              <dd className="font-mono">{org?.cageCode}</dd>
              <dt className="text-muted-foreground">NAICS</dt>
              <dd className="font-mono">{org?.naicsCodes.join(", ")}</dd>
              <dt className="text-muted-foreground">Service area</dt>
              <dd>{org?.serviceStates.join(", ")}</dd>
            </dl>
          </div>
          <div>
            <h2 className="text-navy-900 text-xl font-semibold">Credentials (as recorded)</h2>
            <ul className="text-charcoal/80 mt-3 space-y-1.5 text-sm">
              {creds.map((c) => (
                <li key={c.name}>
                  {c.name} <span className="text-muted-foreground text-xs">· {titleCase(c.kind)}</span>
                </li>
              ))}
            </ul>
            <p className="text-muted-foreground mt-2 text-xs">
              Fictional demo records. Credentials must be independently verified.
            </p>
          </div>
        </div>
      </Section>
      <Section title="Past performance (illustrative)" className="border-t">
        <ul className="divide-y rounded-lg border">
          {projects.map((p) => (
            <li key={p.publicSlug} className="flex flex-wrap justify-between gap-2 px-4 py-3 text-sm">
              <a href={`/projects/${p.publicSlug}`} className="text-navy-800 font-medium hover:underline">
                {p.publicTitle}
              </a>
              <span className="text-muted-foreground">
                {p.publicClientLabel} · {p.publicYear}
              </span>
            </li>
          ))}
        </ul>
      </Section>
    </>
  );
}
