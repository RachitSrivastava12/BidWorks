"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { Menu, X } from "lucide-react";
import { cn } from "@/lib/utils";

const LINKS = [
  ["Asphalt paving", "/services/asphalt-paving"],
  ["Civil construction", "/services/civil-construction"],
  ["Federal contracting", "/federal-contracting"],
  ["Projects", "/projects"],
  ["Capabilities", "/capabilities"],
  ["About", "/about"],
] as const;

export function Logo({ name, inverted }: { name: string; inverted?: boolean }) {
  return (
    <span className="flex items-center gap-3">
      <span
        aria-hidden
        className="bg-navy-900 grid size-9 shrink-0 place-items-center rounded-sm ring-1 ring-white/10"
      >
        <svg viewBox="0 0 24 24" className="size-5" fill="none">
          <path d="M3 19 10 5h4l7 14" stroke="#fff" strokeWidth="2" strokeLinejoin="round" />
          <path d="M11.2 12.5h1.6M10.6 15.5h2.8" stroke="#e07a1f" strokeWidth="2" strokeLinecap="round" />
        </svg>
      </span>
      <span className="leading-tight">
        <span
          className={cn(
            "block text-[15px] font-semibold tracking-tight",
            inverted ? "text-white" : "text-navy-950",
          )}
        >
          {name}
        </span>
        <span
          className={cn(
            "block text-[11px] tracking-wide",
            inverted ? "text-white/65" : "text-muted-foreground",
          )}
        >
          Paving · Civil · Public works
        </span>
      </span>
    </span>
  );
}

export function PublicNav({ name, phone }: { name: string; phone?: string | null }) {
  const path = usePathname();
  const [openFor, setOpenFor] = useState<string | null>(null);
  const open = openFor === path; // closes automatically on navigation
  const active = (h: string) => path === h || path.startsWith(`${h}/`);
  return (
    <header className="border-sand-dark bg-warm-white/95 supports-[backdrop-filter]:bg-warm-white/85 sticky top-0 z-40 border-b backdrop-blur">
      <div className="mx-auto flex h-[68px] max-w-7xl items-center justify-between gap-6 px-5 sm:px-8">
        <Link href="/" aria-label={`${name} — home`} className="rounded-sm">
          <Logo name={name} />
        </Link>
        <nav aria-label="Main" className="hidden items-center gap-1 xl:flex">
          {LINKS.map(([l, h]) => (
            <Link
              key={h}
              href={h}
              aria-current={active(h) ? "page" : undefined}
              className={cn(
                "relative rounded-sm px-2.5 py-2 text-[13.5px] font-medium transition-colors",
                active(h)
                  ? "text-navy-950 after:bg-accent after:absolute after:inset-x-2.5 after:-bottom-[15px] after:h-0.5"
                  : "text-charcoal/80 hover:text-navy-950",
              )}
            >
              {l}
            </Link>
          ))}
        </nav>
        <div className="hidden items-center gap-2 xl:flex">
          <Link
            href="/subcontractors"
            aria-current={active("/subcontractors") ? "page" : undefined}
            className="border-navy-900/20 text-navy-900 hover:border-navy-900/40 rounded-sm border px-3.5 py-2 text-[13px] font-semibold hover:bg-white"
          >
            Bid with us
          </Link>
          <Link
            href="/contact"
            className="bg-accent rounded-sm px-4 py-2 text-[13px] font-semibold text-white shadow-sm hover:bg-orange-600"
          >
            Request a quote
          </Link>
        </div>
        <button
          className="text-navy-950 hover:bg-sand rounded-sm p-2 xl:hidden"
          aria-label={open ? "Close menu" : "Open menu"}
          aria-expanded={open}
          aria-controls="mobile-nav"
          onClick={() => setOpenFor(open ? null : path)}
        >
          {open ? <X className="size-6" /> : <Menu className="size-6" />}
        </button>
      </div>
      {open ? (
        <nav
          id="mobile-nav"
          aria-label="Mobile"
          className="border-sand-dark bg-warm-white border-t px-5 pt-2 pb-5 sm:px-8 xl:hidden"
        >
          <ul className="divide-sand-dark divide-y">
            {[
              ...LINKS,
              ["Subcontractor bid portal", "/subcontractors"] as const,
              ["Contact", "/contact"] as const,
            ].map(([l, h]) => (
              <li key={h}>
                <Link
                  href={h}
                  aria-current={active(h) ? "page" : undefined}
                  className={cn(
                    "block py-3 text-[15px]",
                    active(h) ? "text-navy-950 font-semibold" : "text-charcoal",
                  )}
                >
                  {l}
                </Link>
              </li>
            ))}
          </ul>
          <div className="mt-4 grid gap-2 sm:grid-cols-2">
            <Link
              href="/contact"
              className="bg-accent rounded-sm px-4 py-3 text-center text-sm font-semibold text-white"
            >
              Request a quote
            </Link>
            {phone ? (
              <a
                href={`tel:${phone.replace(/[^\d+]/g, "")}`}
                className="border-navy-900/20 text-navy-900 rounded-sm border px-4 py-3 text-center text-sm font-semibold"
              >
                Call {phone}
              </a>
            ) : null}
          </div>
        </nav>
      ) : null}
    </header>
  );
}
