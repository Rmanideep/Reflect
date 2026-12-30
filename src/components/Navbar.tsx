"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Menu, X } from "lucide-react";
import { AuthModalMode } from "@/components/AuthModal";
import { Logo } from "@/components/Logo";
import { useAuth } from "@/lib/auth";

const navLinks = [
  { label: "Why Reflect", href: "/#why-reflect" },
  { label: "Tests", href: "/#about" },
  { label: "How it works", href: "/#how-it-works" },
  { label: "Pricing", href: "/#pricing" },
];

function AppLink({ onClick }: { onClick?: () => void }) {
  return (
    <Link
      href="/app"
      onClick={onClick}
      className="text-sm font-medium text-muted transition-colors hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-accent"
    >
      App
    </Link>
  );
}

export function Navbar({
  onOpenAuth,
}: {
  onOpenAuth?: (mode: AuthModalMode) => void;
}) {
  const [mobileOpen, setMobileOpen] = useState(false);
  const [scrollProgress, setScrollProgress] = useState(0);
  const { user } = useAuth();

  useEffect(() => {
    const handleScroll = () => {
      const doc = document.documentElement;
      const maxScroll = doc.scrollHeight - window.innerHeight;
      if (maxScroll <= 0) {
        setScrollProgress(0);
        return;
      }
      setScrollProgress(Math.min(100, Math.max(0, (window.scrollY / maxScroll) * 100)));
    };
    handleScroll();
    window.addEventListener("scroll", handleScroll, { passive: true });
    return () => window.removeEventListener("scroll", handleScroll);
  }, []);

  useEffect(() => {
    const close = () => setMobileOpen(false);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") close();
    };
    window.addEventListener("hashchange", close);
    document.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("hashchange", close);
      document.removeEventListener("keydown", onKey);
    };
  }, []);

  function moveToSection(
    event: React.MouseEvent<HTMLAnchorElement>,
    closeMenu = false,
  ) {
    const href = event.currentTarget.getAttribute("href") ?? "";
    const hashIdx = href.indexOf("#");
    if (hashIdx === -1) return;
    const hash = href.slice(hashIdx);
    if (window.location.pathname !== "/") {
      if (closeMenu) setMobileOpen(false);
      return;
    }
    const target = document.getElementById(hash.slice(1));
    if (!target) return;
    event.preventDefault();
    if (closeMenu) setMobileOpen(false);
    const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const scroll = () => {
      target.scrollIntoView({ behavior: reduceMotion ? "auto" : "smooth", block: "start" });
    };
    if (closeMenu) {
      window.requestAnimationFrame(() => window.requestAnimationFrame(scroll));
    } else {
      scroll();
    }
    if (window.location.hash !== hash) {
      window.history.pushState(null, "", hash);
    }
  }

  return (
    <header
      className="sticky top-0 z-40 px-3 pt-3 sm:px-5 sm:pt-4"
      style={{ viewTransitionName: "site-nav" }}
    >
      <div className="glass-nav relative mx-auto flex h-14 max-w-7xl items-center justify-between overflow-hidden rounded-full px-4 sm:h-16 sm:px-6">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute right-5 bottom-0 left-5 h-[2px] overflow-hidden rounded-full"
        >
          <div
            className="h-full rounded-full bg-accent/80 transition-[width] duration-75"
            style={{ width: `${scrollProgress}%` }}
          />
        </div>
        <div className="flex items-center gap-8 lg:gap-10">
          <Link
            href={user ? "/dashboard" : "/"}
            onClick={() => {
              if (!user && typeof window !== "undefined" && window.location.pathname === "/") {
                window.scrollTo({ top: 0, left: 0, behavior: "smooth" });
              }
            }}
            className="inline-flex items-center gap-2.5 text-[17px] font-semibold tracking-tight text-ink transition-opacity hover:opacity-75 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-accent sm:text-lg"
          >
            <Logo className="h-6 w-6 sm:h-7 sm:w-7" />
            <span className="wordmark">Reflect</span>
          </Link>

          <nav
            aria-label="Primary navigation"
            className="hidden items-center gap-7 md:flex"
          >
            {navLinks.map((link) => (
              <a
                key={link.href}
                href={link.href}
                onClick={(event) => moveToSection(event)}
                className="text-sm font-medium text-muted transition-colors hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-accent"
              >
                {link.label}
              </a>
            ))}
            <AppLink />
          </nav>
        </div>

        <div className="hidden items-center gap-3 md:flex">
          {onOpenAuth ? (
            <>
              <button
                type="button"
                onClick={() => onOpenAuth("login")}
                className="rounded-full px-3 py-2 text-sm font-medium text-muted transition-colors hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-accent"
              >
                Sign in
              </button>
              <button
                type="button"
                onClick={() => onOpenAuth("signup")}
                className="btn-primary min-h-10 px-4 py-2"
              >
                Get started
              </button>
            </>
          ) : (
            <>
              <Link
                href="/login"
                className="rounded-full px-3 py-2 text-sm font-medium text-muted transition-colors hover:text-ink"
              >
                Sign in
              </Link>
              <Link href="/signup" className="btn-primary min-h-10 px-4 py-2">
                Get started
              </Link>
            </>
          )}
        </div>

        <button
          type="button"
          onClick={() => setMobileOpen((prev) => !prev)}
          aria-expanded={mobileOpen}
          aria-label={mobileOpen ? "Close navigation menu" : "Open navigation menu"}
          className="inline-flex h-10 w-10 items-center justify-center rounded-full text-ink transition-colors hover:bg-white/50 md:hidden"
        >
          {mobileOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
        </button>
      </div>

      {mobileOpen && (
        <div className="mx-auto mt-2 max-w-7xl rounded-[1.5rem] border border-hairline bg-white px-5 py-5 shadow-[0_10px_30px_rgb(31_53_34/0.07),0_1px_2px_rgb(28_28_30/0.04)] md:hidden">
          <nav aria-label="Mobile navigation" className="flex flex-col gap-4">
            {navLinks.map((link) => (
              <a
                key={link.href}
                href={link.href}
                onClick={(event) => moveToSection(event, true)}
                className="text-sm font-medium text-muted transition-colors hover:text-ink"
              >
                {link.label}
              </a>
            ))}
            <AppLink onClick={() => setMobileOpen(false)} />
            <div className="mt-2 flex flex-col gap-3 border-t border-hairline pt-4">
              {onOpenAuth ? (
                <>
                  <button
                    type="button"
                    onClick={() => {
                      setMobileOpen(false);
                      onOpenAuth("login");
                    }}
                    className="text-left text-sm font-medium text-muted transition-colors hover:text-ink"
                  >
                    Sign in
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setMobileOpen(false);
                      onOpenAuth("signup");
                    }}
                    className="btn-primary w-full"
                  >
                    Get started
                  </button>
                </>
              ) : (
                <>
                  <Link
                    href="/login"
                    onClick={() => setMobileOpen(false)}
                    className="text-sm font-medium text-muted"
                  >
                    Sign in
                  </Link>
                  <Link
                    href="/signup"
                    onClick={() => setMobileOpen(false)}
                    className="btn-primary w-full"
                  >
                    Get started
                  </Link>
                </>
              )}
            </div>
          </nav>
        </div>
      )}
    </header>
  );
}
