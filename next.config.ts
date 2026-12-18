import type { NextConfig } from "next";

const backendUrl = process.env.BACKEND_INTERNAL_URL?.replace(/\/$/, "");

if (process.env.VERCEL && !backendUrl) {
  throw new Error(
    "BACKEND_INTERNAL_URL is required on Vercel so /api and /media reach the Render backend.",
  );
}

const rewriteTarget = backendUrl || "http://127.0.0.1:8000";

const nextConfig: NextConfig = {
  experimental: {
    proxyTimeout: 300_000,
  },
  async rewrites() {
    return [
      {
        source: "/api/:path*",
        destination: `${rewriteTarget}/api/:path*`,
      },
      {
        source: "/media/:path*",
        destination: `${rewriteTarget}/media/:path*`,
      },
      {
        source: "/health",
        destination: `${rewriteTarget}/health`,
      },
    ];
  },
};

export default nextConfig;
