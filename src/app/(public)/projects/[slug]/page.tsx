import type { Metadata } from "next";
import Image from "next/image";
import { notFound } from "next/navigation";
import { getPublishedProject } from "@/server/public";
import { titleCase } from "@/lib/utils";
import { CTA, PageHero, Section } from "@/components/public/blocks";

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const p = await getPublishedProject((await params).slug);
  if (!p) return { title: "Project not found" };
  return {
    title: p.publicTitle ?? "Project",
    description: p.publicSummary ?? undefined,
    openGraph: {
      title: p.publicTitle ?? undefined,
      description: p.publicSummary ?? undefined,
      type: "article",
    },
  };
}

export default async function ProjectPage({ params }: { params: Promise<{ slug: string }> }) {
  const p = await getPublishedProject((await params).slug);
  if (!p) notFound();
  const img =
    p.serviceLine === "CIVIL_SITEWORK" || p.serviceLine === "DRAINAGE_UTILITIES"
      ? "/img/sitework.svg"
      : p.serviceLine === "FACILITY_MAINTENANCE"
        ? "/img/federal.svg"
        : "/img/hero-road.svg";
  return (
    <>
      <PageHero
        eyebrow={titleCase(p.serviceLine)}
        title={p.publicTitle ?? "Project"}
        lead={p.publicSummary ?? ""}
      />
      <Section>
        <div className="grid gap-10 md:grid-cols-[1fr_320px]">
          <Image src={img} alt="" width={600} height={400} className="w-full rounded-lg border" unoptimized />
          <aside>
            <dl className="space-y-3 text-sm">
              <div>
                <dt className="text-muted-foreground text-xs font-semibold uppercase">Client</dt>
                <dd>{p.publicClientLabel}</dd>
              </div>
              <div>
                <dt className="text-muted-foreground text-xs font-semibold uppercase">Location</dt>
                <dd>{p.publicLocation}</dd>
              </div>
              <div>
                <dt className="text-muted-foreground text-xs font-semibold uppercase">Year</dt>
                <dd>{p.publicYear}</dd>
              </div>
              <div>
                <dt className="text-muted-foreground text-xs font-semibold uppercase">Service</dt>
                <dd>{titleCase(p.serviceLine)}</dd>
              </div>
            </dl>
            <p className="bg-muted text-muted-foreground mt-4 rounded p-2 text-xs">
              Illustrative project for a fictional demonstration company.
            </p>
            <div className="mt-6">
              <CTA href="/contact">Discuss a similar project</CTA>
            </div>
          </aside>
        </div>
      </Section>
    </>
  );
}
