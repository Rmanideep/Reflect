"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Menu, X } from "lucide-react";
import { AuthModalMode } from "@/components/AuthModal";
import { Logo } from "@/components/Logo";
import { WeatherMode } from "@/components/WeatherAtmosphere";
import { useAuth } from "@/lib/auth";

const navLinks = [
  { label: "Why Reflect", href: "/#why-reflect", id: "why-reflect" },
  { label: "Tests", href: "/#about", id: "about" },
  { label: "How it works", href: "/#how-it-works", id: "how-it-works" },
  { label: "Pricing", href: "/#pricing", id: "pricing" },
];

export function Navbar({
  onOpenAuth,
  weather = "sunny",
}: {
  onOpenAuth?: (mode: AuthModalMode) => void;
  weather?: WeatherMode;
}) {
  const pathname = usePathname();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [scrollProgress, setScrollProgress] = useState(0);
  const [scrolled, setScrolled] = useState(false);
  const [activeId, setActiveId] = useState<string>(pathname === "/app" ? "app" : "why-reflect");
  const { user } = useAuth();

  const isDarkSky = weather === "night" || weather === "rainy";

  useEffect(() => {
    if (pathname === "/app") {
      setActiveId("app");
      return;
    }
    const handleScroll = () => {
      const y = window.scrollY;
      setScrolled(y > 24);
      const doc = document.documentElement;
      const maxScroll = doc.scrollHeight - window.innerHeight;
      if (maxScroll <= 0) {
        setScrollProgress(0);
        return;
      }
      setScrollProgress(Math.min(100, Math.max(0, (y / maxScroll) * 100)));

      // Update active section indicator
      const marker = y + 180;
      let current = navLinks[0].id;
      for (const link of navLinks) {
        const el = document.getElementById(link.id);
        if (el && el.offsetTop <= marker) {
          current = link.id;
        }
      }
      setActiveId(current);
    };
    handleScroll();
    window.addEventListener("scroll", handleScroll, { passive: true });
    return () => window.removeEventListener("scroll", handleScroll);
  }, [pathname]);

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
    const id = hash.slice(1);
    setActiveId(id);
    if (window.location.pathname !== "/") {
      if (closeMenu) setMobileOpen(false);
      return;
    }
    const target = document.getElementById(id);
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

  const textPrimary = isDarkSky ? "text-[#f4f7fb]" : "text-ink";
  const textMuted = isDarkSky
    ? "text-[#d2dee9]/85 hover:text-white"
    : "text-ink/70 hover:text-ink";
  const dockClasses = isDarkSky
    ? "border-white/20 bg-[#102030]/55 shadow-[0_12px_36px_rgb(0_0_0/0.24),inset_0_1px_0_rgb(255_255_255/0.14)]"
    : "border-white/85 bg-white/62 shadow-[0_6px_20px_rgb(22_39_24/0.07),inset_0_1px_0_rgb(255_255_255/0.85)]";
  const activePillClasses = isDarkSky
    ? "bg-white text-[#162718] shadow-[0_2px_8px_rgb(0_0_0/0.18)]"
    : "bg-[#1f3522] text-white shadow-[0_2px_8px_rgb(22_39_24/0.18)]";
  const ctaClasses = isDarkSky
    ? "inline-flex min-h-10 items-center justify-center rounded-[10px] bg-[#f4f7fb] px-4 py-2 text-sm font-medium text-[#121f14] shadow-xs transition-all hover:bg-white active:scale-[0.98]"
    : "btn-primary min-h-10 !rounded-[10px] px-4 py-2";

  return (
    <header
      className={`sticky top-0 z-40 px-4 transition-all duration-300 sm:px-6 lg:px-8 ${
        scrolled
          ? isDarkSky
            ? "py-2.5 backdrop-blur-md bg-[#0e1b29]/45 border-b border-white/10"
            : "py-2.5 backdrop-blur-md bg-white/35 border-b border-ink/6"
          : "py-4 sm:py-5 bg-transparent border-b border-transparent"
      }`}
      style={{ viewTransitionName: "site-nav" }}
    >
      <div className="mx-auto flex max-w-7xl items-center justify-between gap-4">
        {/* Left: Brand Mark */}
        <Link
          href={user ? "/dashboard" : "/"}
          onClick={() => {
            if (!user && typeof window !== "undefined" && window.location.pathname === "/") {
              window.scrollTo({ top: 0, left: 0, behavior: "smooth" });
            }
          }}
          className={`inline-flex shrink-0 items-center gap-3 transition-opacity hover:opacity-80 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-accent ${textPrimary}`}
        >
          <Logo className="h-8 w-8 sm:h-9 sm:w-9" inverted={isDarkSky} />
          <span className="wordmark !text-[1.45rem] sm:!text-[1.65rem] leading-none">Reflect</span>
        </Link>

        {/* Center: Sharp Glass Tray with Forest Pine Active Pill (Option B) */}
        <nav
          aria-label="Primary navigation"
          className={`relative hidden items-center gap-1 overflow-hidden rounded-[12px] border p-1 backdrop-blur-xl transition-colors duration-500 md:flex ${dockClasses}`}
        >
          {navLinks.map((link) => {
            const isActive = activeId === link.id;
            return (
              <Link
                key={link.href}
                href={link.href}
                onClick={(event) => moveToSection(event)}
                className={`rounded-[8px] px-3.5 py-1.5 text-[13px] font-medium whitespace-nowrap transition-all duration-300 ease-out focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent ${
                  isActive ? activePillClasses : textMuted
                }`}
              >
                {link.label}
              </Link>
            );
          })}
          <Link
            href="/app"
            onClick={() => setActiveId("app")}
            className={`rounded-[8px] px-3.5 py-1.5 text-[13px] font-medium whitespace-nowrap transition-all duration-300 ease-out focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent ${
              activeId === "app" ? activePillClasses : textMuted
            }`}
          >
            App
          </Link>

          {/* Subtle scroll progress line inside the dock */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute right-3 bottom-0 left-3 h-[2px] overflow-hidden rounded-full"
          >
            <div
              className={`h-full rounded-full transition-[width] duration-75 ${
                isDarkSky ? "bg-white/70" : "bg-accent/75"
              }`}
              style={{ width: `${scrollProgress}%` }}
            />
          </div>
        </nav>

        {/* Right: Actions (Desktop) */}
        <div className="hidden shrink-0 items-center gap-2.5 md:flex">
          {onOpenAuth ? (
            <>
              <button
                type="button"
                onClick={() => onOpenAuth("login")}
                className={`rounded-full px-3 py-2 text-sm font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-accent ${textMuted}`}
              >
                Sign in
              </button>
              <button
                type="button"
                onClick={() => onOpenAuth("signup")}
                className={ctaClasses}
              >
                Get started
              </button>
            </>
          ) : (
            <>
              <Link
                href="/login"
                className={`rounded-full px-3 py-2 text-sm font-medium transition-colors ${textMuted}`}
              >
                Sign in
              </Link>
              <Link href="/signup" className={ctaClasses}>
                Get started
              </Link>
            </>
          )}
        </div>

        {/* Mobile Menu Toggle */}
        <button
          type="button"
          onClick={() => setMobileOpen((prev) => !prev)}
          aria-expanded={mobileOpen}
          aria-label={mobileOpen ? "Close navigation menu" : "Open navigation menu"}
          className={`inline-flex h-10 w-10 items-center justify-center rounded-full border backdrop-blur-md transition-colors md:hidden ${
            isDarkSky
              ? "border-white/20 bg-[#102030]/55 text-white"
              : "border-white/70 bg-white/60 text-ink"
          }`}
        >
          {mobileOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
        </button>
      </div>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="mx-auto mt-3 max-w-7xl rounded-[1.5rem] border border-hairline bg-white/95 px-5 py-5 shadow-[0_14px_40px_rgb(18_31_20/0.16)] backdrop-blur-xl md:hidden">
          <nav aria-label="Mobile navigation" className="flex flex-col gap-4">
            {navLinks.map((link) => (
              <Link
                key={link.href}
                href={link.href}
                onClick={(event) => moveToSection(event, true)}
                className="text-sm font-medium text-muted transition-colors hover:text-ink"
              >
                {link.label}
              </Link>
            ))}
            <Link
              href="/app"
              onClick={() => setMobileOpen(false)}
              className="text-sm font-medium text-muted transition-colors hover:text-ink"
            >
              App
            </Link>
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
