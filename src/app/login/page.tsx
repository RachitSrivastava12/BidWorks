import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { getSession } from "@/server/session";
import { LoginForm } from "./login-form";

export const metadata: Metadata = { title: "Sign in", robots: { index: false } };

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ callbackUrl?: string }>;
}) {
  if (await getSession()) redirect("/app");
  const sp = await searchParams;
  const demo = process.env.NODE_ENV !== "production" || process.env.SHOW_DEMO_CREDENTIALS === "true";
  return (
    <main className="grid min-h-screen lg:grid-cols-[1fr_480px]">
      <section className="bg-navy-900 relative hidden flex-col justify-between p-10 text-white lg:flex">
        <div className="flex items-center gap-2 text-sm font-semibold tracking-wide">
          <span className="bg-accent grid size-7 place-items-center rounded text-[13px] font-bold">B</span>{" "}
          BidWorks
        </div>
        <div className="max-w-lg">
          <p className="text-3xl leading-tight font-semibold">
            Find the right government work, price it with confidence, and run it to closeout.
          </p>
          <p className="text-navy-100 mt-4 text-sm">
            Opportunity discovery · Bid pipeline · Estimating · Projects · Change orders · Compliance
          </p>
        </div>
        <p className="text-navy-100/70 text-xs">
          Demo environment with fictional data. Not affiliated with any government agency.
        </p>
      </section>
      <section className="bg-surface flex items-center justify-center p-6">
        <div className="w-full max-w-sm">
          <h1 className="text-xl font-semibold">Sign in to BidWorks</h1>
          <p className="text-muted-foreground mt-1 mb-6 text-[13px]">Use your work account.</p>
          <LoginForm callbackUrl={sp.callbackUrl ?? "/app"} demo={demo} />
          {demo ? (
            <div className="bg-muted/50 text-muted-foreground mt-6 rounded-md border p-3 text-xs">
              <p className="text-foreground font-medium">Demo accounts (password BidWorksDemo!2026)</p>
              <ul className="mt-1 space-y-0.5">
                <li>admin@summitridge.example — Admin</li>
                <li>estimator@summitridge.example — Estimator</li>
                <li>pm@summitridge.example — Project manager</li>
                <li>finance@summitridge.example — Finance</li>
                <li>viewer@summitridge.example — Viewer</li>
              </ul>
            </div>
          ) : null}
          <p className="mt-6 text-center text-xs">
            <Link href="/" className="text-navy-600 hover:underline">
              ← Back to public website
            </Link>
          </p>
        </div>
      </section>
    </main>
  );
}
