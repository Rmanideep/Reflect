import type { NextConfig } from "next";

const backendUrl = process.env.BACKEND_INTERNAL_URL?.replace(/\/$/, "");
const mediaUrl = process.env.MEDIA_PUBLIC_URL?.replace(/\/$/, "");

if (process.env.VERCEL && !backendUrl) {
  throw new Error(
    "BACKEND_INTERNAL_URL is required on Vercel so /api and /media reach the Render backend.",
  );
}

const DEFAULT_MEDIA_PUBLIC_URL = "https://pub-48106004ef3a4345bb31bc5e2406b83c.r2.dev";
const DEFAULT_GOOGLE_CLIENT_ID =
  "600544012817-clm8rk1mjt0o3ps6knq753tr15plqlno.apps.googleusercontent.com";
const rewriteTarget = backendUrl || "http://127.0.0.1:8000";
const mediaTarget = mediaUrl || DEFAULT_MEDIA_PUBLIC_URL;

const contentSecurityPolicy = [
  "default-src 'self'",
  "script-src 'self' 'unsafe-inline' 'unsafe-eval' https://accounts.google.com https://apis.google.com https://checkout.razorpay.com",
  "style-src 'self' 'unsafe-inline' https://accounts.google.com https://fonts.googleapis.com",
  "img-src 'self' data: blob: https:",
  "font-src 'self' data: https://fonts.gstatic.com",
  "connect-src 'self' https://accounts.google.com https://api.razorpay.com https://lumberjack.razorpay.com",
  "frame-src https://accounts.google.com https://api.razorpay.com https://checkout.razorpay.com",
  "media-src 'self' blob:",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'self'",
].join("; ");

const nextConfig: NextConfig = {
  poweredByHeader: false,
  env: {
    NEXT_PUBLIC_GOOGLE_CLIENT_ID:
      process.env.GOOGLE_CLIENT_ID ||
      process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID ||
      DEFAULT_GOOGLE_CLIENT_ID,
  },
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
          {
            key: "Content-Security-Policy",
            value: contentSecurityPolicy,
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
