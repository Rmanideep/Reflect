"use client";

import Link from "next/link";
import { AuthModalMode } from "@/components/AuthModal";
import { Logo } from "@/components/Logo";
import { useAuth } from "@/lib/auth";

const footerLinks = [
  { label: "Why Reflect", href: "/#why-reflect" },
  { label: "Tests", href: "/#about" },
  { label: "How it works", href: "/#how-it-works" },
  { label: "Pricing", href: "/#pricing" },
  { label: "FAQ", href: "/faq" },
  { label: "App", href: "/app" },
];

const legalLinks = [
  { label: "Privacy", href: "/privacy" },
  { label: "Terms", href: "/terms" },
  { label: "Refunds", href: "/refund" },
  { label: "Contact", href: "/contact" },
];

export function Footer({
  onOpenAuth,
}: {
  onOpenAuth?: (mode: AuthModalMode) => void;
}) {
  const { user } = useAuth();

  function handleLogoClick() {
    if (!user && typeof window !== "undefined" && window.location.pathname === "/") {
      window.scrollTo({ top: 0, left: 0, behavior: "smooth" });
    }
  }

  return (
    <footer className="mt-6 px-3 pb-3 sm:px-5 sm:pb-4">
      <div className="glass-nav mx-auto flex max-w-7xl flex-col gap-4 rounded-3xl px-4 py-3.5 sm:rounded-[1.75rem] sm:px-6 sm:py-4">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <Link
            href={user ? "/dashboard" : "/"}
            onClick={handleLogoClick}
            className="inline-flex items-center gap-2.5 text-[17px] font-semibold tracking-tight text-ink transition-opacity hover:opacity-75 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-accent sm:text-lg"
          >
            <Logo className="h-6 w-6 sm:h-7 sm:w-7" />
            <span className="wordmark">Reflect</span>
          </Link>

          <nav
            aria-label="Footer navigation"
            className="flex flex-wrap items-center gap-5 text-sm font-medium text-muted sm:gap-7"
          >
            {footerLinks.map((link) => (
              <a
                key={link.href}
                href={link.href}
                className="transition-colors hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-accent"
              >
                {link.label}
              </a>
            ))}
            {onOpenAuth ? (
              <button
                type="button"
                onClick={() => onOpenAuth("login")}
                className="transition-colors hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-accent"
              >
                Sign in
              </button>
            ) : (
              <Link
                href="/login"
                className="transition-colors hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-accent"
              >
                Sign in
              </Link>
            )}
          </nav>
        </div>

        <nav
          aria-label="Legal"
          className="flex flex-wrap items-center gap-x-5 gap-y-2 border-t border-hairline pt-3 text-xs font-medium text-muted"
        >
          {legalLinks.map((link) => (
            <Link
              key={link.href}
              href={link.href}
              className="transition-colors hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-accent"
            >
              {link.label}
            </Link>
          ))}
        </nav>
      </div>
    </footer>
  );
}
