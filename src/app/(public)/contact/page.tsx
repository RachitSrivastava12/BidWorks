import Link from "next/link";
import type { Metadata } from "next";
import { Clock, Mail, MapPin, Phone } from "lucide-react";
import { getPublicOrg } from "@/server/public";
import { Container, DemoNote, PageHero } from "@/components/public/blocks";
import { ContactForm } from "@/components/public/forms";

export const metadata: Metadata = {
  title: "Contact",
  description: "Request a quote or contact our estimating team (demo company).",
};

export default async function ContactPage() {
  const org = await getPublicOrg();
  const address = [org?.addressLine1, org?.city, org?.state, org?.postalCode].filter(Boolean).join(", ");
  return (
    <>
      <PageHero
        eyebrow="Contact"
        title="Request a quote or talk to an estimator"
        lead="Tell us about your project, solicitation or teaming opportunity. Messages from this demo site go to the demo organization's inbox inside BidWorks."
      />
      <section className="bg-white">
        <Container className="grid gap-12 py-16 lg:grid-cols-12 lg:py-20">
          <div className="lg:col-span-7">
            <h2 className="text-navy-950 text-2xl font-semibold">Send us a message</h2>
            <p className="text-muted-foreground mt-2 mb-8 text-[15px]">Fields marked * are required.</p>
            <ContactForm />
          </div>
          <aside className="space-y-4 lg:col-span-5">
            {[
              [
                Phone,
                "Phone",
                org?.phone,
                org?.phone ? `tel:${org.phone.replace(/[^\d+]/g, "")}` : undefined,
              ],
              [Mail, "Email", org?.email, org?.email ? `mailto:${org.email}` : undefined],
              [MapPin, "Office", address, undefined],
              [Clock, "Estimating hours", "Monday–Friday, 7:00 a.m.–5:00 p.m. ET", undefined],
            ].map(([Icon, label, value, href]) => {
              const I = Icon as typeof Phone;
              return (
                <div
                  key={label as string}
                  className="border-sand-dark bg-warm-white flex gap-4 rounded-sm border p-5"
                >
                  <I className="mt-0.5 size-5 shrink-0 text-orange-600" aria-hidden />
                  <div>
                    <p className="text-muted-foreground text-xs font-semibold tracking-wide uppercase">
                      {label as string}
                    </p>
                    {href ? (
                      <a
                        href={href as string}
                        className="text-navy-950 mt-1 block font-medium hover:underline"
                      >
                        {value as string}
                      </a>
                    ) : (
                      <p className="text-navy-950 mt-1 font-medium">{(value as string) || "—"}</p>
                    )}
                  </div>
                </div>
              );
            })}
            <div className="bg-navy-950 rounded-sm p-6 text-white">
              <p className="font-semibold">Subcontractor or supplier?</p>
              <p className="mt-1 text-sm text-white/75">
                Quote our open scopes directly through the bid portal.
              </p>
              <Link
                href="/subcontractors"
                className="mt-3 inline-block text-sm font-semibold text-orange-500 hover:underline"
              >
                Open the bid portal →
              </Link>
            </div>
            <DemoNote>Contact details are fictional (.example domain).</DemoNote>
          </aside>
        </Container>
      </section>
    </>
  );
}
