import type { NextConfig } from "next";

const backendUrl = process.env.BACKEND_INTERNAL_URL?.replace(/\/$/, "");
const mediaUrl = process.env.MEDIA_PUBLIC_URL?.replace(/\/$/, "");

if (process.env.VERCEL && !backendUrl) {
  throw new Error(
    "BACKEND_INTERNAL_URL is required on Vercel so /api and /media reach the Render backend.",
  );
}

const rewriteTarget = backendUrl || "http://127.0.0.1:8000";
const mediaTarget = mediaUrl || rewriteTarget;

const nextConfig: NextConfig = {
  experimental: {
    proxyTimeout: 300_000,
  },
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          {
            key: "Strict-Transport-Security",
            value: "max-age=63072000; includeSubDomains; preload",
          },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "X-Frame-Options", value: "SAMEORIGIN" },
          {
            key: "Referrer-Policy",
            value: "strict-origin-when-cross-origin",
          },
          {
            key: "Permissions-Policy",
            value: "camera=(self), microphone=(self), geolocation=()",
          },
        ],
      },
    ];
  },
  async rewrites() {
    return [
      {
        source: "/api/:path*",
        destination: `${rewriteTarget}/api/:path*`,
      },
      {
        source: "/media/:path*",
        destination: `${mediaTarget}/media/:path*`,
      },
      {
        source: "/health",
        destination: `${rewriteTarget}/health`,
      },
    ];
  },
};

export default nextConfig;
