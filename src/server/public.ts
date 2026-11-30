import "server-only";
import { z } from "zod";
import { createHash } from "node:crypto";
import { db } from "@/lib/db";
import { env } from "@/lib/env";
import { AppError } from "@/lib/errors";
import { rateLimit } from "./rate-limit";
import { notify } from "./notifications/service";

/**
 * Public-site data access. Every query selects an explicit allow-list of fields; internal project
 * financials, documents, contacts and notes are never selected here.
 */
export async function getPublicOrg() {
  return db.organization.findUnique({
    where: { slug: env().PUBLIC_ORG_SLUG },
    select: {
      id: true,
      name: true,
      legalName: true,
      isDemo: true,
      overview: true,
      coreCompetencies: true,
      differentiators: true,
      naicsCodes: true,
      serviceStates: true,
      uei: true,
      cageCode: true,
      phone: true,
      email: true,
      website: true,
      addressLine1: true,
      city: true,
      state: true,
      postalCode: true,
    },
  });
}

export async function getPublicCredentials(orgId: string) {
  return db.certification.findMany({
    where: { orgId, companyId: null },
    select: { name: true, kind: true, issuer: true },
    orderBy: { name: "asc" },
  });
}

const projectFields = {
  publicSlug: true,
  publicTitle: true,
  publicSummary: true,
  publicClientLabel: true,
  publicLocation: true,
  publicYear: true,
  serviceLine: true,
} as const;

export async function listPublishedProjects(limit = 50) {
  const org = await getPublicOrg();
  if (!org) return [];
  return db.project.findMany({
    where: { orgId: org.id, isPublished: true, publicSlug: { not: null } },
    select: projectFields,
    orderBy: [{ publicYear: "desc" }, { publishedAt: "desc" }],
    take: limit,
  });
}

export async function getPublishedProject(slug: string) {
  const org = await getPublicOrg();
  if (!org) return null;
  return db.project.findFirst({
    where: { orgId: org.id, isPublished: true, publicSlug: slug },
    select: projectFields,
  });
}

export const contactSchema = z.object({
  name: z.string().trim().min(2, "Enter your name").max(200),
  email: z.string().trim().email("Enter a valid email").max(254),
  company: z.string().trim().max(200).optional(),
  phone: z.string().trim().max(40).optional(),
  message: z.string().trim().min(10, "Tell us a bit more (10+ characters)").max(5000),
  website: z.string().max(0, "Spam detected").optional(), // honeypot — must stay empty
  startedAt: z.coerce.number().int(),
});

export function hashIp(ip: string | null | undefined) {
  return createHash("sha256")
    .update(`${ip ?? "unknown"}|${env().AUTH_SECRET ?? "bidworks"}`)
    .digest("hex")
    .slice(0, 32);
}

/** Store a website inquiry with rate limiting, a honeypot and a minimum fill time. */
export async function submitContact(input: z.infer<typeof contactSchema>, ip: string | null) {
  if (Date.now() - input.startedAt < 3000)
    throw new AppError("Please take a moment to complete the form.", "SPAM", 429);
  if (!(await rateLimit(`contact:${hashIp(ip)}`, 5, 3600)))
    throw new AppError(
      "Too many messages from your network. Please try again later or call us.",
      "RATE_LIMITED",
      429,
    );
  const org = await getPublicOrg();
  if (!org) throw new AppError("Contact form is not available", "UNAVAILABLE", 503);
  const s = await db.contactSubmission.create({
    data: {
      orgId: org.id,
      name: input.name,
      email: input.email.toLowerCase(),
      company: input.company || null,
      phone: input.phone || null,
      message: input.message,
    },
  });
  await notify({
    orgId: org.id,
    roles: ["ADMIN"],
    type: "WEBSITE_INQUIRY",
    title: `Website inquiry from ${input.name}`,
    body: input.message.slice(0, 200),
    link: "/app/crm?type=inquiries",
    dedupeKey: `contact:${s.id}`,
  });
  return s.id;
}
