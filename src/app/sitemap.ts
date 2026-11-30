import type { MetadataRoute } from "next";
import { listPublishedProjects } from "@/server/public";
import { listPublishedQuoteRequests } from "@/server/services/quotes";

export const dynamic = "force-dynamic";

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const base = process.env.APP_URL ?? "http://localhost:3000";
  const statics = [
    "",
    "/about",
    "/services/asphalt-paving",
    "/services/civil-construction",
    "/federal-contracting",
    "/projects",
    "/capabilities",
    "/contact",
    "/subcontractors",
    "/credits",
  ];
  const [projects, quotes] = await Promise.all([
    listPublishedProjects(200).catch(() => []),
    listPublishedQuoteRequests().catch(() => []),
  ]);
  return [
    ...statics.map((p) => ({
      url: `${base}${p}`,
      changeFrequency: "weekly" as const,
      priority: p === "" ? 1 : 0.7,
    })),
    ...projects.map((p) => ({
      url: `${base}/projects/${p.publicSlug}`,
      changeFrequency: "monthly" as const,
      priority: 0.6,
    })),
    ...quotes.map((q) => ({
      url: `${base}/subcontractors/${q.publicSlug}`,
      changeFrequency: "daily" as const,
      priority: 0.5,
    })),
  ];
}
