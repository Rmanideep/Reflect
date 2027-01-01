import type { Metadata } from "next";
import { LegalArticle } from "@/components/LegalArticle";
import { PublicSiteShell } from "@/components/PublicSiteShell";
import { getLegalPage } from "@/lib/legal-content";

const page = getLegalPage("terms")!;

export const metadata: Metadata = {
  title: page.title,
  description: page.description,
  alternates: { canonical: "/terms" },
  openGraph: {
    title: page.title,
    description: page.description,
    url: "/terms",
  },
};

export default function TermsPage() {
  return (
    <PublicSiteShell>
      <LegalArticle page={page} />
    </PublicSiteShell>
  );
}
