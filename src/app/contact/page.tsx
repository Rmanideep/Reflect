import type { Metadata } from "next";
import { LegalArticle } from "@/components/LegalArticle";
import { PublicSiteShell } from "@/components/PublicSiteShell";
import { getLegalPage } from "@/lib/legal-content";

const page = getLegalPage("contact")!;

export const metadata: Metadata = {
  title: page.title,
  description: page.description,
  alternates: { canonical: "/contact" },
  openGraph: {
    title: page.title,
    description: page.description,
    url: "/contact",
  },
};

export default function ContactPage() {
  return (
    <PublicSiteShell>
      <LegalArticle page={page} />
    </PublicSiteShell>
  );
}
