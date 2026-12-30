import Link from "next/link";
import { FaqList } from "@/components/FaqList";
import { HOME_FAQS } from "@/lib/seo-content";

export function HomeFaqSection() {
  return (
    <section id="faq" className="py-16 sm:py-20 lg:py-24">
      <div className="section-shell">
        <div className="max-w-2xl">
          <h2 className="type-section text-ink">Questions candidates ask first.</h2>
          <p className="type-lede">
            Short answers on SSB psychology, free practice, and what Reflect
            will and will not do.
          </p>
        </div>
        <div className="glass mt-10 rounded-[1.75rem] px-6 py-2 sm:px-8">
          <FaqList items={HOME_FAQS} />
        </div>
        <p className="mt-6 text-sm text-muted">
          More answers are on the{" "}
          <Link href="/faq" className="font-medium text-accent underline-offset-4 hover:underline">
            SSB FAQ
          </Link>
          .
        </p>
      </div>
    </section>
  );
}
