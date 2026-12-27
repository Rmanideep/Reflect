import type { Metadata } from "next";
import { Inter, Newsreader } from "next/font/google";
import { ScrollToTopOnLoad } from "@/components/ScrollToTopOnLoad";
import { AuthProvider } from "@/lib/auth";
import { SITE_URL } from "@/lib/site";
import "./globals.css";

const sans = Inter({
  subsets: ["latin"],
  variable: "--font-inter",
  display: "swap",
});

const serif = Newsreader({
  subsets: ["latin"],
  variable: "--font-newsreader",
  display: "swap",
  style: ["normal", "italic"],
});

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: "Reflect — You Are What You Think You Are | Cross-Test SSB Psychology",
  description:
    "Evidence-based analysis across TAT, WAT, SRT, and SDT together. Get one psych eval today and discover what your responses reveal—without expensive coaching fees.",
  manifest: "/site.webmanifest",
  icons: {
    icon: [
      { url: "/favicon.ico", sizes: "any" },
      { url: "/icon-48.png", sizes: "48x48", type: "image/png" },
      { url: "/icon-192.png", sizes: "192x192", type: "image/png" },
      { url: "/icon.svg", type: "image/svg+xml" },
    ],
    shortcut: "/favicon.ico",
    apple: [{ url: "/apple-touch-icon.png", sizes: "180x180", type: "image/png" }],
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      className={`${sans.variable} ${serif.variable}`}
      data-scroll-behavior="smooth"
    >
      <body className="min-h-screen text-ink antialiased">
        <ScrollToTopOnLoad />
        <AuthProvider>{children}</AuthProvider>
      </body>
    </html>
  );
}
