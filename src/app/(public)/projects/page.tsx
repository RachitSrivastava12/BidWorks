import Link from "next/link";
import type { Metadata } from "next";
import { listPublishedProjects } from "@/server/public";
import { PHOTOS } from "@/content/photos";
import { cn, titleCase } from "@/lib/utils";
import { ContactBand, Container, PageHero, ProjectGrid } from "@/components/public/blocks";

export const metadata: Metadata = {
  title: "Project portfolio",
  description: "Illustrative asphalt paving, site and pavement maintenance projects for public owners.",
};

export default async function ProjectsPage({
  searchParams,
}: {
  searchParams: Promise<{ service?: string }>;
}) {
  const sp = await searchParams;
  const all = await listPublishedProjects();
  const lines = [...new Set(all.map((p) => p.serviceLine))];
  const projects = sp.service ? all.filter((p) => p.serviceLine === sp.service) : all;
  return (
    <>
      <PageHero
        eyebrow="Portfolio"
        title="Project portfolio"
        lead="Projects appear here only after an administrator approves public copy in the operations platform. All projects are illustrative records of a fictional company; photographs are representative."
        photo={PHOTOS.finishedRoad}
      />
      <section className="bg-warm-white">
        <Container className="py-14 sm:py-20">
          <nav aria-label="Filter by service line" className="mb-10 flex flex-wrap gap-2">
            {[["", "All work"] as const, ...lines.map((l) => [l, titleCase(l)] as const)].map(([v, l]) => {
              const active = (sp.service ?? "") === v;
              return (
                <Link
                  key={v || "all"}
                  href={v ? `/projects?service=${v}` : "/projects"}
                  aria-current={active ? "page" : undefined}
                  className={cn(
                    "rounded-full border px-4 py-1.5 text-sm font-medium transition-colors",
                    active
                      ? "border-navy-900 bg-navy-900 text-white"
                      : "border-sand-dark text-charcoal hover:border-navy-900/40 bg-white",
                  )}
                >
                  {l}
                </Link>
              );
            })}
          </nav>
          {projects.length ? (
            <ProjectGrid projects={projects} />
          ) : (
            <p className="text-muted-foreground">No published projects in this category yet.</p>
          )}
        </Container>
      </section>
      <ContactBand photo={PHOTOS.goldenHourRolling} />
    </>
  );
}
