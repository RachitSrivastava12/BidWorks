import Link from "next/link";
import { getPublicOrg } from "@/server/public";
import { PublicNav } from "@/components/public/nav";

// Rendered per request so builds never need a database; responses are small and cacheable at the edge.
export const dynamic = "force-dynamic";

export default async function PublicLayout({ children }: { children: React.ReactNode }) {
  const org = await getPublicOrg();
  const name = org?.name ?? "Summit Ridge Civil Constructors";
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
  return (
    <div className="flex min-h-screen flex-col bg-white">
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 focus:rounded focus:bg-white focus:px-3 focus:py-2"
      >
        Skip to content
      </a>
      <div className="bg-charcoal px-4 py-1.5 text-center text-[11px] text-white/80">
        Demonstration website for a fictional company, built with BidWorks. Projects and credentials shown are
        illustrative.
      </div>
      <PublicNav name={name} />
      <main id="main" className="flex-1">
        {children}
      </main>
      <footer className="bg-navy-900 text-navy-100">
        <div className="mx-auto grid max-w-6xl gap-8 px-6 py-12 md:grid-cols-4">
          <div className="md:col-span-2">
            <p className="text-base font-semibold text-white">{name}</p>
            <p className="text-navy-100/80 mt-2 max-w-sm text-sm">
              Asphalt paving, site development and pavement maintenance for federal, state and local public
              owners (fictional demo company).
            </p>
            <p className="mt-4 text-sm">
              {[org?.addressLine1, org?.city, org?.state, org?.postalCode].filter(Boolean).join(", ")}
              <br />
              {org?.phone} · {org?.email}
            </p>
          </div>
          <nav aria-label="Footer">
            <p className="mb-2 text-xs font-semibold tracking-wider text-white uppercase">Company</p>
            <ul className="space-y-1.5 text-sm">
              {[
                ["About", "/about"],
                ["Capabilities", "/capabilities"],
                ["Projects", "/projects"],
                ["Contact", "/contact"],
              ].map(([l, h]) => (
                <li key={h}>
                  <Link className="hover:text-white" href={h!}>
                    {l}
                  </Link>
                </li>
              ))}
            </ul>
          </nav>
          <nav aria-label="Services">
            <p className="mb-2 text-xs font-semibold tracking-wider text-white uppercase">Work with us</p>
            <ul className="space-y-1.5 text-sm">
              {[
                ["Asphalt paving", "/services/asphalt-paving"],
                ["Civil construction", "/services/civil-construction"],
                ["Federal contracting", "/federal-contracting"],
                ["Subcontractor bid portal", "/subcontractors"],
                ["Employee sign in", "/login"],
              ].map(([l, h]) => (
                <li key={h}>
                  <Link className="hover:text-white" href={h!}>
                    {l}
                  </Link>
                </li>
              ))}
            </ul>
          </nav>
        </div>
        <div className="text-navy-100/60 border-t border-white/10 py-4 text-center text-xs">
          © {new Date().getFullYear()} {name} — fictional demo. Not affiliated with any government agency.
        </div>
      </footer>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, "\\u003c") }}
      />
    </div>
  );
}
