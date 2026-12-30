import Link from "next/link";
import { FaqList } from "@/components/FaqList";
import { jsonLdScript } from "@/lib/json-ld";
import type { GuidePageContent } from "@/lib/seo-content";
import { SITE_URL } from "@/lib/site";

export function GuideArticle({ guide }: { guide: GuidePageContent }) {
  const pageUrl = `${SITE_URL}/${guide.slug}`;
  const jsonLd = {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "WebPage",
        name: guide.h1,
        description: guide.description,
        url: pageUrl,
        isPartOf: { "@type": "WebSite", name: "Reflect SSB", url: `${SITE_URL}/` },
      },
      {
        "@type": "BreadcrumbList",
        itemListElement: [
          { "@type": "ListItem", position: 1, name: "Home", item: `${SITE_URL}/` },
          { "@type": "ListItem", position: 2, name: guide.title, item: pageUrl },
        ],
      },
      {
        "@type": "FAQPage",
        mainEntity: guide.faqs.map((item) => ({
          "@type": "Question",
          name: item.question,
          acceptedAnswer: { "@type": "Answer", text: item.answer },
        })),
      },
    ],
  };

  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: jsonLdScript(jsonLd) }}
      />
      <article className="section-shell py-12 sm:py-16 lg:py-20">
        <nav aria-label="Breadcrumb" className="text-sm text-muted">
          <Link href="/" className="transition-colors hover:text-ink">
            Home
          </Link>
          <span aria-hidden="true" className="px-2">
            /
          </span>
          <span className="text-ink">{guide.title}</span>
        </nav>

        <h1 className="type-display mt-6 max-w-3xl text-ink">{guide.h1}</h1>
        <p className="type-lede public-lede">{guide.lede}</p>

        <div className="mt-8 flex flex-wrap gap-3">
          <Link href="/signup" className="btn-primary min-h-12 px-6 text-sm">
            Start free
          </Link>
          <Link href={guide.practiceHref} className="btn-secondary min-h-12 px-6 text-sm">
            {guide.practiceLabel}
          </Link>
        </div>

        <dl className="glass mt-12 grid grid-cols-1 gap-6 rounded-[1.75rem] p-6 sm:grid-cols-2 sm:p-8">
          {guide.facts.map((fact) => (
            <div key={fact.label}>
              <dt className="text-sm text-muted">{fact.label}</dt>
              <dd className="mt-1 text-[15px] font-medium text-ink">{fact.value}</dd>
            </div>
          ))}
        </dl>

        <div className="mt-14 space-y-12">
          {guide.sections.map((section) => (
            <section key={section.heading} className="max-w-[68ch]">
              <h2 className="type-section text-ink">{section.heading}</h2>
              {section.paragraphs.map((paragraph) => (
                <p key={paragraph} className="mt-4 text-[15px] leading-relaxed text-muted">
                  {paragraph}
                </p>
              ))}
            </section>
          ))}
        </div>

        <section className="glass mt-14 rounded-[1.75rem] p-6 sm:p-8">
          <h2 className="type-section text-ink">Questions about this test</h2>
          <div className="mt-4">
            <FaqList items={guide.faqs} />
          </div>
        </section>

        <section className="mt-14">
          <h2 className="type-section text-ink">Keep practising</h2>
          <ul className="mt-5 flex flex-wrap gap-x-5 gap-y-2 text-sm">
            {guide.related.map((item) => (
              <li key={item.href}>
                <Link
                  href={item.href}
                  className="font-medium text-accent underline-offset-4 hover:underline"
                >
                  {item.label}
                </Link>
              </li>
            ))}
          </ul>
        </section>
      </article>
    </>
  );
}
