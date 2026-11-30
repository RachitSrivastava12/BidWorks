import Link from "next/link";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { getPublishedProject, listPublishedProjects } from "@/server/public";
import { photoForServiceLine, PHOTO_NOTICE, PHOTOS } from "@/content/photos";
import { titleCase } from "@/lib/utils";
import { SitePhoto } from "@/components/public/photo";
import { CTA, ContactBand, Container, ProjectGrid, Section } from "@/components/public/blocks";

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
      images: [{ url: photoForServiceLine(p.serviceLine, p.publicSlug ?? "").small }],
    },
  };
}

export default async function ProjectPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const p = await getPublishedProject(slug);
  if (!p) notFound();
  const related = (await listPublishedProjects()).filter((x) => x.publicSlug !== slug).slice(0, 3);
  const photo = photoForServiceLine(p.serviceLine, p.publicSlug ?? "");
  return (
    <>
      <section className="border-sand-dark bg-warm-white border-b">
        <Container className="pt-10 pb-14 sm:pb-20">
          <Link
            href="/projects"
            className="text-navy-800 inline-flex items-center gap-1.5 text-sm font-medium hover:underline"
          >
            <ArrowLeft className="size-4" aria-hidden /> All projects
          </Link>
          <div className="mt-8 grid gap-10 lg:grid-cols-12">
            <div className="lg:col-span-7">
              <p className="eyebrow text-orange-600">{titleCase(p.serviceLine)}</p>
              <h1 className="display text-navy-950 mt-3 text-4xl sm:text-5xl">{p.publicTitle}</h1>
              <p className="prose-measure text-charcoal/80 mt-6 text-lg leading-relaxed">{p.publicSummary}</p>
              <p className="bg-sand text-charcoal/80 mt-6 inline-block rounded-sm px-3 py-1.5 text-xs">
                Illustrative project for a fictional demonstration company.
              </p>
            </div>
            <aside className="lg:col-span-5">
              <dl className="border-sand-dark bg-sand-dark grid grid-cols-2 gap-px overflow-hidden rounded-sm border">
                {[
                  ["Client type", p.publicClientLabel],
                  ["Location", p.publicLocation],
                  ["Year", p.publicYear],
                  ["Service line", titleCase(p.serviceLine)],
                ].map(([k, v]) => (
                  <div key={String(k)} className="bg-white p-5">
                    <dt className="eyebrow text-muted-foreground text-[10.5px]">{k}</dt>
                    <dd className="text-navy-950 mt-1.5 font-semibold">{v ?? "—"}</dd>
                  </div>
                ))}
              </dl>
              <div className="mt-6">
                <CTA href="/contact">Discuss a similar project</CTA>
              </div>
            </aside>
          </div>
        </Container>
      </section>
      <section className="bg-white">
        <Container className="py-12">
          <SitePhoto photo={photo} size="large" className="aspect-[21/9] rounded-sm" sizes="100vw" />
          <p className="text-muted-foreground mt-3 text-xs">{PHOTO_NOTICE}</p>
        </Container>
      </section>
      {related.length ? (
        <Section tone="warm" eyebrow="More work" title="Related representative projects">
          <ProjectGrid projects={related} />
        </Section>
      ) : null}
      <ContactBand photo={PHOTOS.goldenHourRolling} />
    </>
  );
}
