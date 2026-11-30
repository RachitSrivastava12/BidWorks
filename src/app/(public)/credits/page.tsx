import type { Metadata } from "next";
import { PHOTOS } from "@/content/photos";
import { SitePhoto } from "@/components/public/photo";
import { Container, PageHero } from "@/components/public/blocks";

export const metadata: Metadata = {
  title: "Photo credits",
  description: "Sources and licenses for photography on this demonstration website.",
};

export default function CreditsPage() {
  return (
    <>
      <PageHero
        eyebrow="Photo credits"
        title="Photography sources and licenses"
        lead="This demonstration site uses representative construction photography from Wikimedia Commons. None of these images show work by the fictional company. Images were resized and converted to WebP; no other changes were made."
      />
      <section className="bg-white">
        <Container className="py-14 sm:py-20">
          <ul className="grid gap-8 md:grid-cols-2">
            {Object.values(PHOTOS).map((p) => (
              <li
                key={p.key}
                className="border-sand-dark bg-warm-white grid gap-5 rounded-sm border p-4 sm:grid-cols-[180px_1fr]"
              >
                <SitePhoto photo={p} credit="none" className="aspect-[3/2] rounded-sm" sizes="180px" />
                <div className="text-sm">
                  <p className="text-navy-950 font-semibold">{p.subject}</p>
                  <dl className="text-charcoal/85 mt-2 space-y-1">
                    <div>
                      <dt className="text-muted-foreground inline">Author: </dt>
                      <dd className="inline">{p.author}</dd>
                    </div>
                    <div>
                      <dt className="text-muted-foreground inline">License: </dt>
                      <dd className="inline">
                        <a
                          className="text-navy-800 underline"
                          href={p.licenseUrl}
                          target="_blank"
                          rel="noopener noreferrer license"
                        >
                          {p.license}
                        </a>
                      </dd>
                    </div>
                    <div>
                      <dt className="text-muted-foreground inline">Source: </dt>
                      <dd className="inline">
                        <a
                          className="text-navy-800 break-all underline"
                          href={p.sourceUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                        >
                          Wikimedia Commons
                        </a>
                      </dd>
                    </div>
                  </dl>
                </div>
              </li>
            ))}
          </ul>
          <p className="text-muted-foreground mt-10 max-w-3xl text-sm">
            Images licensed CC BY-SA are redistributed under the same license. Inclusion of a photograph does
            not imply endorsement by its author or by any agency or company that may appear in it.
          </p>
        </Container>
      </section>
    </>
  );
}
