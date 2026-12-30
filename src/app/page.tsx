import type { Metadata } from "next";
import { LandingShell } from "@/components/LandingShell";
import { jsonLdScript } from "@/lib/json-ld";
import { HOME_FAQS } from "@/lib/seo-content";

const TITLE = "TAT, WAT, SRT, SDT & Interview Practice";
const DESCRIPTION =
  "Free SSB psychology practice for TAT, WAT, SRT, and SDT. Also OIR, PPDT, lecturette, and PIQ interview prep, with cross-test reports from your own answers.";

export const metadata: Metadata = {
  title: {
    absolute: `Reflect SSB — ${TITLE}`,
  },
  description: DESCRIPTION,
  alternates: {
    canonical: "/",
  },
  openGraph: {
    title: TITLE,
    description: DESCRIPTION,
    url: "/",
  },
};

export default function HomePage() {
  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: HOME_FAQS.map((item) => ({
      "@type": "Question",
      name: item.question,
      acceptedAnswer: { "@type": "Answer", text: item.answer },
    })),
  };

  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: jsonLdScript(jsonLd) }}
      />
      <LandingShell />
    </>
  );
}
