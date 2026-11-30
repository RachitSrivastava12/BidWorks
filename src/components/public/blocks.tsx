import Link from "next/link";
import { ArrowRight, ArrowUpRight } from "lucide-react";
import { cn, titleCase } from "@/lib/utils";
import { photoForServiceLine, type Photo } from "@/content/photos";
import { SitePhoto } from "./photo";

export function Container({ className, children }: { className?: string; children: React.ReactNode }) {
  return <div className={cn("mx-auto w-full max-w-7xl px-5 sm:px-8", className)}>{children}</div>;
}

/** Interior-page hero: full-bleed photo with a navy scrim, or a quiet warm band without one. */
export function PageHero({
  eyebrow,
  title,
  lead,
  photo,
  children,
}: {
  eyebrow: string;
  title: string;
  lead?: string;
  photo?: Photo;
  children?: React.ReactNode;
}) {
  if (!photo) {
    return (
      <section className="border-sand-dark bg-sand/60 border-b">
        <Container className="py-14 sm:py-20">
          <p className="eyebrow text-orange-600">{eyebrow}</p>
          <h1 className="display text-navy-950 mt-4 max-w-4xl text-4xl sm:text-5xl">{title}</h1>
          {lead ? <p className="prose-measure text-charcoal/80 mt-5 text-lg">{lead}</p> : null}
          {children ? <div className="mt-8 flex flex-wrap gap-3">{children}</div> : null}
        </Container>
      </section>
    );
  }
  return (
    <section className="bg-navy-950 relative isolate overflow-hidden text-white">
      <SitePhoto
        photo={photo}
        size="large"
        fill
        priority
        className="absolute inset-0 -z-10"
        imgClassName="opacity-70"
      />
      <div
        aria-hidden
        className="from-navy-950 via-navy-950/85 to-navy-950/30 absolute inset-0 -z-10 bg-gradient-to-r"
      />
      <Container className="py-20 sm:py-28">
        <p className="eyebrow text-orange-500">{eyebrow}</p>
        <h1 className="display mt-4 max-w-3xl text-4xl sm:text-5xl lg:text-6xl">{title}</h1>
        {lead ? <p className="prose-measure mt-6 text-lg text-white/80">{lead}</p> : null}
        {children ? <div className="mt-9 flex flex-wrap gap-3">{children}</div> : null}
      </Container>
    </section>
  );
}

export function Section({
  eyebrow,
  title,
  lead,
  children,
  className,
  tone = "white",
  id,
}: {
  eyebrow?: string;
  title?: string;
  lead?: string;
  children: React.ReactNode;
  className?: string;
  tone?: "white" | "warm" | "navy";
  id?: string;
}) {
  const tones = { white: "bg-white", warm: "bg-warm-white", navy: "bg-navy-950 text-white" };
  return (
    <section id={id} className={cn(tones[tone], className)}>
      <Container className="py-16 sm:py-24">
        {eyebrow || title || lead ? (
          <header className="mb-10 max-w-3xl sm:mb-14">
            {eyebrow ? (
              <p className={cn("eyebrow", tone === "navy" ? "text-orange-500" : "text-orange-600")}>
                {eyebrow}
              </p>
            ) : null}
            {title ? (
              <h2
                className={cn(
                  "display mt-3 text-3xl sm:text-4xl",
                  tone === "navy" ? "text-white" : "text-navy-950",
                )}
              >
                {title}
              </h2>
            ) : null}
            {lead ? (
              <p
                className={cn(
                  "prose-measure mt-4 text-[17px]",
                  tone === "navy" ? "text-white/75" : "text-charcoal/75",
                )}
              >
                {lead}
              </p>
            ) : null}
          </header>
        ) : null}
        {children}
      </Container>
    </section>
  );
}

export function CTA({
  href,
  children,
  variant = "primary",
}: {
  href: string;
  children: React.ReactNode;
  variant?: "primary" | "secondary" | "light";
}) {
  return (
    <Link
      href={href}
      className={cn(
        "inline-flex items-center gap-2 rounded-sm px-5 py-3 text-sm font-semibold transition-colors",
        variant === "primary" && "bg-accent text-white shadow-sm hover:bg-orange-600",
        variant === "secondary" &&
          "border-navy-900/25 text-navy-900 hover:border-navy-900/50 border bg-white",
        variant === "light" && "border border-white/40 text-white hover:bg-white/10",
      )}
    >
      {children} <ArrowRight className="size-4" aria-hidden />
    </Link>
  );
}

export interface PublicProject {
  publicSlug: string | null;
  publicTitle: string | null;
  publicSummary: string | null;
  publicClientLabel: string | null;
  publicLocation: string | null;
  publicYear: number | null;
  serviceLine: string;
}

export function ProjectCard({ p, headingLevel = "h3" }: { p: PublicProject; headingLevel?: "h2" | "h3" }) {
  const H = headingLevel;
  return (
    <article className="group border-sand-dark flex flex-col overflow-hidden rounded-sm border bg-white transition-shadow hover:shadow-lg">
      <SitePhoto
        photo={photoForServiceLine(p.serviceLine, p.publicSlug ?? "")}
        className="aspect-[3/2]"
        imgClassName="transition-transform duration-500 group-hover:scale-[1.03]"
        sizes="(min-width: 1024px) 33vw, 100vw"
      />
      <div className="flex flex-1 flex-col p-6">
        <p className="eyebrow text-[11px] text-orange-600">{titleCase(p.serviceLine)}</p>
        <H className="text-navy-950 mt-2 text-xl leading-snug font-semibold">
          <Link
            href={`/projects/${p.publicSlug}`}
            className="after:absolute after:inset-0 focus-visible:outline-none"
          >
            <span className="relative">{p.publicTitle}</span>
          </Link>
        </H>
        <p className="text-charcoal/75 mt-3 line-clamp-3 flex-1 text-[15px]">{p.publicSummary}</p>
        <dl className="border-sand-dark mt-5 grid grid-cols-2 gap-3 border-t pt-4 text-xs">
          <div>
            <dt className="text-muted-foreground">Client type</dt>
            <dd className="text-charcoal mt-0.5 font-medium">{p.publicClientLabel}</dd>
          </div>
          <div>
            <dt className="text-muted-foreground">Location · Year</dt>
            <dd className="text-charcoal mt-0.5 font-medium">
              {p.publicLocation} · {p.publicYear}
            </dd>
          </div>
        </dl>
        <p className="text-muted-foreground mt-4 text-[11px]">
          Illustrative project for a fictional company.
        </p>
      </div>
    </article>
  );
}

export function ProjectGrid({ projects }: { projects: PublicProject[] }) {
  return (
    <div className="grid gap-6 md:grid-cols-2 lg:grid-cols-3">
      {projects.map((p) => (
        <div key={p.publicSlug} className="relative">
          <ProjectCard p={p} />
        </div>
      ))}
    </div>
  );
}

export function FeatureGrid({ items, columns = 3 }: { items: [string, string][]; columns?: 2 | 3 }) {
  return (
    <div className={cn("grid gap-x-10 gap-y-9 sm:grid-cols-2", columns === 3 && "lg:grid-cols-3")}>
      {items.map(([t, d]) => (
        <div key={t} className="border-navy-900 border-t-2 pt-5">
          <h3 className="text-navy-950 text-lg font-semibold">{t}</h3>
          <p className="text-charcoal/75 mt-2 text-[15px] leading-relaxed">{d}</p>
        </div>
      ))}
    </div>
  );
}

export function ServiceCard({
  href,
  title,
  body,
  photo,
  points,
}: {
  href: string;
  title: string;
  body: string;
  photo: Photo;
  points: string[];
}) {
  return (
    <article className="group ring-sand-dark relative flex flex-col overflow-hidden rounded-sm bg-white shadow-sm ring-1 transition-shadow hover:shadow-lg">
      <SitePhoto
        photo={photo}
        className="aspect-[4/3]"
        imgClassName="transition-transform duration-500 group-hover:scale-[1.03]"
        sizes="(min-width: 1024px) 33vw, 100vw"
      />
      <div className="flex flex-1 flex-col p-7">
        <h3 className="text-navy-950 text-2xl font-semibold tracking-tight">
          <Link href={href} className="after:absolute after:inset-0 focus-visible:outline-none">
            {title}
          </Link>
        </h3>
        <p className="text-charcoal/75 mt-3 text-[15px] leading-relaxed">{body}</p>
        <ul className="text-charcoal mt-5 space-y-2 text-sm">
          {points.map((x) => (
            <li key={x} className="flex gap-2">
              <span aria-hidden className="bg-accent mt-2 size-1.5 shrink-0" />
              {x}
            </li>
          ))}
        </ul>
        <span className="text-navy-800 mt-6 inline-flex items-center gap-1.5 text-sm font-semibold group-hover:text-orange-600">
          Explore {title.toLowerCase()} <ArrowUpRight className="size-4" aria-hidden />
        </span>
      </div>
    </article>
  );
}

export function ContactBand({
  photo,
  title = "Planning a paving or site project?",
  lead,
}: {
  photo: Photo;
  title?: string;
  lead?: string;
}) {
  return (
    <section className="bg-navy-950 relative isolate overflow-hidden text-white">
      <SitePhoto
        photo={photo}
        size="large"
        fill
        className="absolute inset-0 -z-10"
        imgClassName="opacity-45"
      />
      <div aria-hidden className="from-navy-950/95 to-navy-950/60 absolute inset-0 -z-10 bg-gradient-to-r" />
      <Container className="flex flex-col items-start justify-between gap-8 py-16 sm:py-20 lg:flex-row lg:items-center">
        <div>
          <h2 className="display max-w-2xl text-3xl sm:text-4xl">{title}</h2>
          <p className="prose-measure mt-4 text-[17px] text-white/80">
            {lead ??
              "Send drawings, a solicitation number or a site address. Our estimating team responds within one business day."}
          </p>
        </div>
        <div className="flex flex-wrap gap-3">
          <CTA href="/contact">Request a quote</CTA>
          <CTA href="/capabilities" variant="light">
            View capabilities
          </CTA>
        </div>
      </Container>
    </section>
  );
}

export function DemoNote({ className, children }: { className?: string; children?: React.ReactNode }) {
  return (
    <p className={cn("text-muted-foreground text-xs", className)}>
      {children ??
        "Fictional demonstration company. Identifiers, credentials and projects are illustrative; photography is representative."}
    </p>
  );
}
