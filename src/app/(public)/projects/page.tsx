import type { Metadata } from "next";
import { listPublishedProjects } from "@/server/public";
import { PageHero, ProjectCard, Section } from "@/components/public/blocks";

export const metadata: Metadata = {
  title: "Project portfolio",
  description: "Illustrative asphalt paving, site and pavement maintenance projects for public owners.",
};

export default async function ProjectsPage() {
  const projects = await listPublishedProjects();
  return (
    <>
      <PageHero
        eyebrow="Portfolio"
        title="Project portfolio"
        lead="Selected work, published only after internal approval. All projects on this demonstration site are illustrative."
      />
      <Section>
        {projects.length ? (
          <div className="grid gap-5 md:grid-cols-2 lg:grid-cols-3">
            {projects.map((p) => (
              <ProjectCard key={p.publicSlug} p={p} />
            ))}
          </div>
        ) : (
          <p className="text-muted-foreground text-sm">No published projects yet.</p>
        )}
      </Section>
    </>
  );
}
