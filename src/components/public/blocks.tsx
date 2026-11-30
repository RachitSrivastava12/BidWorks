import Link from "next/link";
import Image from "next/image";
import { ArrowRight } from "lucide-react";
import { cn, titleCase } from "@/lib/utils";

export function PageHero({
  eyebrow,
  title,
  lead,
  image,
  children,
}: {
  eyebrow: string;
  title: string;
  lead: string;
  image?: string;
  children?: React.ReactNode;
}) {
  return (
    <section className="bg-navy-50/60 border-b">
      <div
        className={cn(
          "mx-auto grid max-w-6xl items-center gap-10 px-6 py-14",
          image && "md:grid-cols-[1.2fr_1fr]",
        )}
      >
        <div>
          <p className="text-accent text-xs font-semibold tracking-[0.14em] uppercase">{eyebrow}</p>
          <h1 className="text-navy-900 mt-3 text-3xl leading-tight font-semibold sm:text-4xl">{title}</h1>
          <p className="text-charcoal/80 mt-4 max-w-2xl text-base">{lead}</p>
          {children ? <div className="mt-6 flex flex-wrap gap-3">{children}</div> : null}
        </div>
        {image ? (
          <Image
            src={image}
            alt=""
            width={600}
            height={400}
            className="w-full rounded-lg border"
            unoptimized
            priority
          />
        ) : null}
      </div>
    </section>
  );
}

export function Section({
  title,
  lead,
  children,
  className,
}: {
  title?: string;
  lead?: string;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <section className={cn("mx-auto max-w-6xl px-6 py-14", className)}>
      {title ? <h2 className="text-navy-900 text-2xl font-semibold">{title}</h2> : null}
      {lead ? <p className="text-charcoal/75 mt-2 max-w-3xl text-[15px]">{lead}</p> : null}
      <div className={title || lead ? "mt-8" : ""}>{children}</div>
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
  variant?: "primary" | "secondary";
}) {
  return (
    <Link
      href={href}
      className={cn(
        "inline-flex items-center gap-1.5 rounded-md px-4 py-2.5 text-sm font-semibold",
        variant === "primary"
          ? "bg-accent text-white hover:bg-orange-600"
          : "border-navy-800/20 text-navy-800 hover:bg-navy-50 border bg-white",
      )}
    >
      {children} <ArrowRight className="size-4" />
    </Link>
  );
}

export function ProjectCard({
  p,
}: {
  p: {
    publicSlug: string | null;
    publicTitle: string | null;
    publicSummary: string | null;
    publicClientLabel: string | null;
    publicLocation: string | null;
    publicYear: number | null;
    serviceLine: string;
  };
}) {
  return (
    <Link
      href={`/projects/${p.publicSlug}`}
      className="group flex flex-col rounded-lg border bg-white p-5 transition-shadow hover:shadow-md"
    >
      <span className="text-accent text-[11px] font-semibold tracking-wider uppercase">
        {titleCase(p.serviceLine)}
      </span>
      <h3 className="text-navy-900 mt-2 text-lg font-semibold group-hover:underline">{p.publicTitle}</h3>
      <p className="text-charcoal/75 mt-2 line-clamp-3 flex-1 text-sm">{p.publicSummary}</p>
      <p className="text-muted-foreground mt-4 text-xs">
        {p.publicClientLabel} · {p.publicLocation} · {p.publicYear}
      </p>
      <span className="bg-muted text-muted-foreground mt-2 inline-block w-fit rounded px-1.5 py-0.5 text-[10px]">
        Illustrative project
      </span>
    </Link>
  );
}

export function FeatureGrid({ items }: { items: [string, string][] }) {
  return (
    <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
      {items.map(([t, d]) => (
        <div key={t} className="border-accent border-l-2 pl-4">
          <h3 className="text-navy-900 font-semibold">{t}</h3>
          <p className="text-charcoal/75 mt-1 text-sm">{d}</p>
        </div>
      ))}
    </div>
  );
}
