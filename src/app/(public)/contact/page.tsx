import type { Metadata } from "next";
import { getPublicOrg } from "@/server/public";
import { PageHero, Section } from "@/components/public/blocks";
import { ContactForm } from "@/components/public/forms";

export const metadata: Metadata = {
  title: "Contact",
  description: "Request a quote or contact our estimating team (demo company).",
};

export default async function ContactPage() {
  const org = await getPublicOrg();
  return (
    <>
      <PageHero
        eyebrow="Contact"
        title="Request a quote or talk to an estimator"
        lead="Tell us about your project, solicitation or teaming opportunity. Messages from this demo site go to the demo organization's inbox inside BidWorks."
      />
      <Section>
        <div className="grid gap-12 md:grid-cols-[1fr_300px]">
          <ContactForm />
          <aside className="space-y-4 text-sm">
            <div>
              <p className="text-muted-foreground text-xs font-semibold uppercase">Phone</p>
              <p>{org?.phone}</p>
            </div>
            <div>
              <p className="text-muted-foreground text-xs font-semibold uppercase">Email</p>
              <p>{org?.email}</p>
            </div>
            <div>
              <p className="text-muted-foreground text-xs font-semibold uppercase">Office</p>
              <p>{[org?.addressLine1, org?.city, org?.state, org?.postalCode].filter(Boolean).join(", ")}</p>
            </div>
            <p className="text-muted-foreground text-xs">Contact details are fictional (.example domain).</p>
          </aside>
        </div>
      </Section>
    </>
  );
}
