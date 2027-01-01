import Link from "next/link";
import type { LegalPageContent } from "@/lib/legal-content";
import { LEGAL_PAGES } from "@/lib/legal-content";

export function LegalArticle({ page }: { page: LegalPageContent }) {
  const related = LEGAL_PAGES.filter((item) => item.slug !== page.slug);

  return (
    <article className="section-shell py-12 sm:py-16 lg:py-20">
      <nav aria-label="Breadcrumb" className="text-sm text-muted">
        <Link href="/" className="transition-colors hover:text-ink">
          Home
        </Link>
        <span aria-hidden="true" className="px-2">
          /
        </span>
        <span className="text-ink">{page.title}</span>
      </nav>

      <h1 className="type-display mt-6 max-w-3xl text-ink">{page.h1}</h1>
      <p className="type-lede public-lede">{page.lede}</p>
      <p className="mt-4 text-sm text-muted">Last updated {page.updated}</p>

      <div className="mt-14 space-y-12">
        {page.sections.map((section) => (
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

      <section className="mt-14">
        <h2 className="type-section text-ink">Related pages</h2>
        <ul className="mt-5 grid grid-cols-1 gap-2 text-sm sm:grid-cols-2">
          {related.map((item) => (
            <li key={item.slug}>
              <Link
                href={`/${item.slug}`}
                className="font-medium text-accent underline-offset-4 hover:underline"
              >
                {item.title}
              </Link>
            </li>
          ))}
        </ul>
      </section>
    </article>
  );
}
