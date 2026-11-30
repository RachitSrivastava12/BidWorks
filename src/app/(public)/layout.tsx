import Link from "next/link";
import { getPublicOrg } from "@/server/public";
import { Logo, PublicNav } from "@/components/public/nav";

// Rendered per request so builds never need a database; responses are small and cacheable at the edge.
export const dynamic = "force-dynamic";

export default async function PublicLayout({ children }: { children: React.ReactNode }) {
  const org = await getPublicOrg();
  const name = org?.name ?? "Summit Ridge Civil Constructors";
  const address = [org?.addressLine1, org?.city, org?.state, org?.postalCode].filter(Boolean).join(", ");
  const tel = org?.phone ? `tel:${org.phone.replace(/[^\d+]/g, "")}` : null;
  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "GeneralContractor",
    name,
    description: "Fictional demonstration company. Asphalt paving and civil construction for public owners.",
    telephone: org?.phone ?? undefined,
    email: org?.email ?? undefined,
    address: org
      ? {
          "@type": "PostalAddress",
          streetAddress: org.addressLine1,
          addressLocality: org.city,
          addressRegion: org.state,
          postalCode: org.postalCode,
          addressCountry: "US",
        }
      : undefined,
    areaServed: org?.serviceStates.map((s) => ({ "@type": "State", name: s })),
    url: process.env.APP_URL,
  };
  const year = new Date().getFullYear();
  return (
    <div className="bg-warm-white text-charcoal flex min-h-screen flex-col">
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 focus:rounded-sm focus:bg-white focus:px-3 focus:py-2 focus:shadow"
      >
        Skip to content
      </a>
      <div className="bg-navy-950 text-[12px] text-white/75">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-6 px-5 py-2 sm:px-8">
          <p>
            Demonstration website for a fictional company. Projects, credentials and photography are
            illustrative.
          </p>
          <div className="hidden shrink-0 items-center gap-5 md:flex">
            {tel ? (
              <a className="hover:text-white" href={tel}>
                {org?.phone}
              </a>
            ) : null}
            <Link className="hover:text-white" href="/login">
              Employee sign in
            </Link>
          </div>
        </div>
      </div>
      <PublicNav name={name} phone={org?.phone} />
      <main id="main" className="flex-1">
        {children}
      </main>
      <footer className="bg-navy-950 text-white/75">
        <div className="mx-auto grid max-w-7xl gap-12 px-5 py-16 sm:px-8 md:grid-cols-2 lg:grid-cols-12">
          <div className="lg:col-span-5">
            <Logo name={name} inverted />
            <p className="mt-5 max-w-md text-sm leading-relaxed">
              Asphalt paving, site development, drainage and pavement maintenance for federal, state and local
              public owners across {org?.serviceStates.join(", ") ?? "the Southeast"}. A fictional
              demonstration company.
            </p>
            <address className="mt-6 space-y-1 text-sm not-italic">
              {address ? <p>{address}</p> : null}
              <p>
                {tel ? (
                  <a className="hover:text-white" href={tel}>
                    {org?.phone}
                  </a>
                ) : null}
                {tel && org?.email ? " · " : null}
                {org?.email ? (
                  <a className="hover:text-white" href={`mailto:${org.email}`}>
                    {org.email}
                  </a>
                ) : null}
              </p>
            </address>
          </div>
          <FooterNav
            title="Services"
            className="lg:col-span-2"
            links={[
              ["Asphalt paving", "/services/asphalt-paving"],
              ["Civil construction", "/services/civil-construction"],
              ["Federal contracting", "/federal-contracting"],
              ["Capabilities", "/capabilities"],
            ]}
          />
          <FooterNav
            title="Company"
            className="lg:col-span-2"
            links={[
              ["About", "/about"],
              ["Projects", "/projects"],
              ["Contact", "/contact"],
              ["Photo credits", "/credits"],
            ]}
          />
          <FooterNav
            title="Partners"
            className="lg:col-span-3"
            links={[
              ["Subcontractor bid portal", "/subcontractors"],
              ["Request a quote", "/contact"],
              ["Employee sign in", "/login"],
            ]}
          />
        </div>
        <div className="border-t border-white/10">
          <div className="mx-auto flex max-w-7xl flex-col gap-2 px-5 py-6 text-xs text-white/60 sm:px-8 lg:flex-row lg:justify-between">
            <p>
              © {year} {name}. Fictional demonstration company — not affiliated with any government agency.
            </p>
            <p>
              Representative photography from Wikimedia Commons under Creative Commons licenses —{" "}
              <Link href="/credits" className="underline hover:text-white">
                photo credits
              </Link>
              .
            </p>
          </div>
        </div>
      </footer>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, "\\u003c") }}
      />
    </div>
  );
}

function FooterNav({
  title,
  links,
  className,
}: {
  title: string;
  links: [string, string][];
  className?: string;
}) {
  return (
    <nav aria-label={`Footer — ${title}`} className={className}>
      <p className="eyebrow text-[11px] text-white">{title}</p>
      <ul className="mt-4 space-y-2.5 text-sm">
        {links.map(([l, h]) => (
          <li key={l}>
            <Link className="hover:text-white" href={h}>
              {l}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}
