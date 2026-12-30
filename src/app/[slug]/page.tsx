import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { GuideArticle } from "@/components/GuideArticle";
import { PublicSiteShell } from "@/components/PublicSiteShell";
import { GUIDE_SLUGS, getGuidePage } from "@/lib/seo-content";

type GuideRouteProps = {
  params: Promise<{ slug: string }>;
};

export const dynamicParams = false;

export function generateStaticParams() {
  return GUIDE_SLUGS.map((slug) => ({ slug }));
}

export async function generateMetadata({
  params,
}: GuideRouteProps): Promise<Metadata> {
  const { slug } = await params;
  const guide = getGuidePage(slug);
  if (!guide) return {};

  return {
    title: guide.title,
    description: guide.description,
    alternates: { canonical: `/${guide.slug}` },
    openGraph: {
      title: guide.title,
      description: guide.description,
      url: `/${guide.slug}`,
      type: "article",
    },
  };
}

export default async function GuideRoutePage({ params }: GuideRouteProps) {
  const { slug } = await params;
  const guide = getGuidePage(slug);
  if (!guide) notFound();

  return (
    <PublicSiteShell>
      <GuideArticle guide={guide} />
    </PublicSiteShell>
  );
}
