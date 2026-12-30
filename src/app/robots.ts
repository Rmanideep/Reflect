import type { MetadataRoute } from "next";
import { SITE_URL } from "@/lib/site";

export default function robots(): MetadataRoute.Robots {
  return {
    rules: {
      userAgent: "*",
      allow: "/",
      disallow: [
        "/admin",
        "/api/",
        "/dashboard",
        "/evaluation",
        "/health",
        "/inbox/",
        "/interview",
        "/lecturette",
        "/login",
        "/media/",
        "/practice",
        "/pricing",
        "/profile",
        "/reports",
        "/sample-booklet",
        "/screening",
        "/signup",
        "/tests",
        "/gto",
      ],
    },
    sitemap: `${SITE_URL}/sitemap.xml`,
    host: SITE_URL,
  };
}
