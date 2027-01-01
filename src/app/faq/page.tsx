import type { Metadata } from "next";
import Link from "next/link";
import { FaqList } from "@/components/FaqList";
import { PublicSiteShell } from "@/components/PublicSiteShell";
import { jsonLdScript } from "@/lib/json-ld";
import { FAQ_GROUPS, GUIDE_PAGES } from "@/lib/seo-content";
import { SITE_URL } from "@/lib/site";

const TITLE = "SSB FAQ — Psychology, Practice, Interview, and Lecturette";
const DESCRIPTION =
  "Answers on SSB psychology tests, TAT, WAT, SRT, SDT, OIR, PPDT, interview, lecturette, and how Reflect practice works.";

export const metadata: Metadata = {
  title: TITLE,
  description: DESCRIPTION,
  alternates: { canonical: "/faq" },
  openGraph: {
    title: TITLE,
    description: DESCRIPTION,
    url: "/faq",
  },
};

export default function FaqPage() {
  const faqs = FAQ_GROUPS.flatMap((group) => group.items);
  const jsonLd = {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "FAQPage",
        url: `${SITE_URL}/faq`,
        mainEntity: faqs.map((item) => ({
          "@type": "Question",
          name: item.question,
          acceptedAnswer: { "@type": "Answer", text: item.answer },
        })),
      },
      {
        "@type": "BreadcrumbList",
        itemListElement: [
          { "@type": "ListItem", position: 1, name: "Home", item: `${SITE_URL}/` },
          { "@type": "ListItem", position: 2, name: "FAQ", item: `${SITE_URL}/faq` },
        ],
      },
    ],
  };

  return (
    <PublicSiteShell>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: jsonLdScript(jsonLd) }}
      />
      <div className="section-shell py-12 sm:py-16 lg:py-20">
        <nav aria-label="Breadcrumb" className="text-sm text-muted">
          <Link href="/" className="transition-colors hover:text-ink">
            Home
          </Link>
          <span aria-hidden="true" className="px-2">
            /
          </span>
          <span className="text-ink">FAQ</span>
        </nav>

        <h1 className="type-display mt-6 max-w-3xl text-ink">
          SSB questions, answered plainly.
        </h1>
        <p className="type-lede public-lede">
          Psychology, screening, interview, lecturette, and how practice on
          Reflect actually works.
        </p>

        <div className="mt-12 space-y-10">
          {FAQ_GROUPS.map((group) => (
            <section key={group.heading} className="glass rounded-[1.75rem] px-6 py-6 sm:px-8">
              <h2 className="type-section text-ink">{group.heading}</h2>
              <div className="mt-2">
                <FaqList items={group.items} />
              </div>
            </section>
          ))}
        </div>

        <section className="mt-14">
          <h2 className="type-section text-ink">Practice pages</h2>
          <ul className="mt-5 grid grid-cols-1 gap-2 text-sm sm:grid-cols-2">
            {GUIDE_PAGES.map((guide) => (
              <li key={guide.slug}>
                <Link
                  href={`/${guide.slug}`}
                  className="font-medium text-accent underline-offset-4 hover:underline"
                >
                  {guide.title}
                </Link>
              </li>
            ))}
          </ul>
        </section>

        <section className="mt-14">
          <h2 className="type-section text-ink">Policies</h2>
          <ul className="mt-5 grid grid-cols-1 gap-2 text-sm sm:grid-cols-2">
            <li>
              <Link href="/privacy" className="font-medium text-accent underline-offset-4 hover:underline">
                Privacy policy
              </Link>
            </li>
            <li>
              <Link href="/terms" className="font-medium text-accent underline-offset-4 hover:underline">
                Terms of use
              </Link>
            </li>
            <li>
              <Link href="/refund" className="font-medium text-accent underline-offset-4 hover:underline">
                Refund policy
              </Link>
            </li>
            <li>
              <Link href="/contact" className="font-medium text-accent underline-offset-4 hover:underline">
                Contact
              </Link>
            </li>
          </ul>
        </section>
      </div>
    </PublicSiteShell>
  );
}
