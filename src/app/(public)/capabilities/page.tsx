import Link from "next/link";
import type { Metadata } from "next";
import { getPublicCredentials, getPublicOrg, listPublishedProjects } from "@/server/public";
import { PHOTOS } from "@/content/photos";
import { titleCase } from "@/lib/utils";
import { CTA, ContactBand, Container, DemoNote, PageHero } from "@/components/public/blocks";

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
      <PageHero
        eyebrow="Capability statement"
        title="Capabilities at a glance"
        lead={org?.overview ?? undefined}
      >
        <CTA href="/contact">Request a capability statement</CTA>
      </PageHero>
      <section className="bg-white">
        <Container className="grid gap-12 py-16 lg:grid-cols-12 lg:py-24">
          <div className="min-w-0 space-y-14 lg:col-span-8">
            <Block title="Core competencies">
              <ul className="grid gap-3 sm:grid-cols-2">
                {org?.coreCompetencies.map((c) => (
                  <li
                    key={c}
                    className="border-sand-dark bg-warm-white text-navy-950 flex gap-3 rounded-sm border p-4 text-[15px]"
                  >
                    <span aria-hidden className="bg-accent mt-2 size-1.5 shrink-0" />
                    {c}
                  </li>
                ))}
              </ul>
            </Block>
            <Block title="Differentiators">
              <ol className="space-y-4">
                {org?.differentiators.map((c, i) => (
                  <li key={c} className="border-sand-dark text-charcoal flex gap-5 border-b pb-4 text-[15px]">
                    <span className="font-mono text-sm text-orange-600">
                      {String(i + 1).padStart(2, "0")}
                    </span>
                    {c}
                  </li>
                ))}
              </ol>
            </Block>
            <Block title="Past performance (illustrative)">
              <div className="border-sand-dark overflow-x-auto rounded-sm border">
                <table className="w-full min-w-[520px] text-left text-[15px]">
                  <thead className="bg-sand/70 text-muted-foreground text-xs tracking-wide uppercase">
                    <tr>
                      <th scope="col" className="px-4 py-3 font-semibold">
                        Project
                      </th>
                      <th scope="col" className="px-4 py-3 font-semibold">
                        Client type
                      </th>
                      <th scope="col" className="px-4 py-3 font-semibold">
                        Year
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-sand-dark divide-y">
                    {projects.map((p) => (
                      <tr key={p.publicSlug}>
                        <td className="px-4 py-3">
                          <Link
                            href={`/projects/${p.publicSlug}`}
                            className="text-navy-900 font-medium hover:underline"
                          >
                            {p.publicTitle}
                          </Link>
                        </td>
                        <td className="text-charcoal/80 px-4 py-3">{p.publicClientLabel}</td>
                        <td className="text-charcoal/80 px-4 py-3">{p.publicYear}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Block>
          </div>
          <aside className="space-y-6 lg:col-span-4">
            <div className="bg-navy-950 rounded-sm p-7 text-white">
              <p className="eyebrow text-[11px] text-orange-500">Company data</p>
              <dl className="mt-5 space-y-4 text-[15px]">
                {[
                  ["UEI", org?.uei],
                  ["CAGE", org?.cageCode],
                  ["NAICS", org?.naicsCodes.join(", ")],
                  ["Service area", org?.serviceStates.join(", ")],
                  ["Contact", [org?.phone, org?.email].filter(Boolean).join(" · ")],
                ].map(([k, v]) => (
                  <div key={k}>
                    <dt className="text-xs text-white/60">{k}</dt>
                    <dd className="mt-0.5 font-medium break-words">{v || "—"}</dd>
                  </div>
                ))}
              </dl>
            </div>
            <div className="border-sand-dark bg-warm-white rounded-sm border p-7">
              <p className="eyebrow text-muted-foreground text-[11px]">Credentials (as recorded)</p>
              <ul className="mt-4 space-y-3 text-[15px]">
                {creds.map((c) => (
                  <li key={c.name}>
                    <span className="text-navy-950">{c.name}</span>
                    <span className="text-muted-foreground block text-xs">{titleCase(c.kind)}</span>
                  </li>
                ))}
              </ul>
              <DemoNote className="mt-4">
                Fictional demo records. Credentials must be verified independently.
              </DemoNote>
            </div>
          </aside>
        </Container>
      </section>
      <ContactBand photo={PHOTOS.finishedRoad} />
    </>
  );
}

function Block({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section>
      <h2 className="display text-navy-950 mb-6 text-2xl sm:text-3xl">{title}</h2>
      {children}
    </section>
  );
}
