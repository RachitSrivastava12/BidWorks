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
  ["Subcontractors", "/subcontractors"],
] as const;

export function PublicNav({ name }: { name: string }) {
  const path = usePathname();
  const [open, setOpen] = useState(false);
  return (
    <header className="sticky top-0 z-30 border-b bg-white/95 backdrop-blur">
      <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-8 px-6">
        <Link href="/" className="flex shrink-0 items-center gap-2.5" aria-label={`${name} home`}>
          <span className="bg-navy-800 grid size-8 place-items-center rounded text-sm font-bold text-white">
            SR
          </span>
          <span className="leading-tight">
            <span className="text-foreground block text-sm font-semibold">{name}</span>
            <span className="text-muted-foreground block text-[11px]">Paving · Civil · Federal</span>
          </span>
        </Link>
        <nav aria-label="Main" className="hidden items-center gap-4 lg:flex xl:gap-5">
          {LINKS.map(([l, h]) => (
            <Link
              key={h}
              href={h}
              aria-current={path === h || path.startsWith(`${h}/`) ? "page" : undefined}
              className={cn(
                "hover:text-navy-700 text-[13px]",
                path === h || path.startsWith(`${h}/`) ? "text-navy-800 font-semibold" : "text-charcoal",
              )}
            >
              {l}
            </Link>
          ))}
          <Link
            href="/contact"
            className="bg-accent rounded-md px-3.5 py-2 text-[13px] font-semibold text-white hover:bg-orange-600"
          >
            Request a quote
          </Link>
        </nav>
        <button
          className="rounded p-2 lg:hidden"
          aria-label={open ? "Close menu" : "Open menu"}
          aria-expanded={open}
          onClick={() => setOpen(!open)}
        >
          {open ? <X className="size-5" /> : <Menu className="size-5" />}
        </button>
      </div>
      {open ? (
        <nav aria-label="Mobile" className="border-t px-6 py-3 lg:hidden">
          <ul className="space-y-1">
            {[...LINKS, ["Contact", "/contact"] as const].map(([l, h]) => (
              <li key={h}>
                <Link
                  href={h}
                  onClick={() => setOpen(false)}
                  className="hover:bg-muted block rounded px-2 py-2 text-sm"
                >
                  {l}
                </Link>
              </li>
            ))}
          </ul>
        </nav>
      ) : null}
    </header>
  );
}
