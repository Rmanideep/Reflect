import type { Metadata } from "next";
import { LegalArticle } from "@/components/LegalArticle";
import { PublicSiteShell } from "@/components/PublicSiteShell";
import { getLegalPage } from "@/lib/legal-content";

const page = getLegalPage("privacy")!;

export const metadata: Metadata = {
  title: page.title,
  description: page.description,
  alternates: { canonical: "/privacy" },
  openGraph: {
    title: page.title,
    description: page.description,
    url: "/privacy",
  },
};

export default function PrivacyPage() {
  return (
    <PublicSiteShell>
      <LegalArticle page={page} />
    </PublicSiteShell>
  );
}
