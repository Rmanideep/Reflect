import type { Metadata } from "next";
import { LegalArticle } from "@/components/LegalArticle";
import { PublicSiteShell } from "@/components/PublicSiteShell";
import { getLegalPage } from "@/lib/legal-content";

const page = getLegalPage("refund")!;

export const metadata: Metadata = {
  title: page.title,
  description: page.description,
  alternates: { canonical: "/refund" },
  openGraph: {
    title: page.title,
    description: page.description,
    url: "/refund",
  },
};

export default function RefundPage() {
  return (
    <PublicSiteShell>
      <LegalArticle page={page} />
    </PublicSiteShell>
  );
}
