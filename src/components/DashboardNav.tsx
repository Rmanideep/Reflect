"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { ChevronDown, LogOut, User } from "lucide-react";
import { Logo } from "@/components/Logo";
import { useAuth } from "@/lib/auth";

const dashboardLinks = [
  { label: "Dashboard", href: "/dashboard" },
  { label: "Practice", href: "/practice" },
  { label: "Evaluation", href: "/evaluation" },
  { label: "Reports", href: "/reports" },
];

export function DashboardNav() {
  const pathname = usePathname();
  const router = useRouter();
  const { user, loading, logout } = useAuth();
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    function handleOutside(e: MouseEvent) {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    }
    function handleEsc(e: KeyboardEvent) {
      if (e.key === "Escape") setMenuOpen(false);
    }
    document.addEventListener("mousedown", handleOutside);
    document.addEventListener("keydown", handleEsc);
    return () => {
      document.removeEventListener("mousedown", handleOutside);
      document.removeEventListener("keydown", handleEsc);
    };
  }, []);

  function handleSignOut() {
    setMenuOpen(false);
    logout();
    router.push("/login");
  }

  return (
    <header className="sticky top-0 z-40 border-b border-hairline bg-canvas">
      <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-6 sm:px-8">
        <div className="flex items-center gap-8">
          <Link
            href={user ? "/dashboard" : "/"}
            className="inline-flex items-center gap-2.5 text-lg font-semibold tracking-tight text-ink transition-opacity hover:opacity-75 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-accent sm:text-xl"
          >
            <Logo className="h-6 w-6 sm:h-7 sm:w-7" />
            <span>Reflect</span>
          </Link>

          <nav
            aria-label="Dashboard navigation"
            className="hidden items-center gap-6 sm:flex sm:gap-7"
          >
            {dashboardLinks.map((link) => {
              const isActive =
                pathname === link.href ||
                (link.href !== "/dashboard" && pathname.startsWith(link.href));
              return (
                <Link
                  key={link.href}
                  href={link.href}
                  className={`text-sm transition-colors focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-accent ${
                    isActive
                      ? "font-medium text-accent"
                      : "text-muted hover:text-accent"
                  }`}
                >
                  {link.label}
                </Link>
              );
            })}
          </nav>
        </div>

        <div className="flex items-center gap-5">
          {!loading && user ? (
            <div ref={menuRef} className="relative">
              <button
                type="button"
                aria-haspopup="menu"
                aria-expanded={menuOpen}
                onClick={() => setMenuOpen((prev) => !prev)}
                className={`group inline-flex items-center gap-2 rounded-sm border py-1.5 pr-2.5 pl-3 text-sm transition-all duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent ${
                  menuOpen || pathname === "/profile"
                    ? "border-accent bg-subtle text-ink"
                    : "border-hairline bg-canvas text-ink hover:border-accent hover:bg-subtle/70"
                }`}
              >
                <span className="hidden font-serif text-[15px] italic capitalize tracking-tight text-ink sm:inline">
                  {user.full_name || user.email}
                </span>
                <span
                  className={`inline-flex h-6 w-6 items-center justify-center rounded-sm transition-colors ${
                    menuOpen || pathname === "/profile"
                      ? "bg-accent text-white"
                      : "bg-subtle text-ink group-hover:bg-accent group-hover:text-white"
                  }`}
                >
                  <User className="h-3.5 w-3.5" strokeWidth={1.75} />
                </span>
                <ChevronDown
                  className={`h-3.5 w-3.5 text-muted transition-transform duration-150 ${
                    menuOpen ? "rotate-180 text-accent" : ""
                  }`}
                />
              </button>

              {menuOpen && (
                <div
                  role="menu"
                  aria-label="Account menu"
                  className="absolute right-0 mt-2 w-48 origin-top-right border border-hairline bg-canvas shadow-[0_6px_24px_rgba(0,0,0,0.06)]"
                >
                  <div className="border-b border-hairline px-3.5 py-2.5">
                    <p className="truncate text-[11px] text-muted">
                      {user.email}
                    </p>
                  </div>

                  <div className="py-1">
                    <Link
                      role="menuitem"
                      href="/profile"
                      onClick={() => setMenuOpen(false)}
                      className="flex items-center justify-between px-3.5 py-2 text-xs text-ink transition-colors hover:bg-subtle/70"
                    >
                      <span>My Profile</span>
                      <User className="h-3.5 w-3.5 text-muted" strokeWidth={1.6} />
                    </Link>
                    <button
                      role="menuitem"
                      type="button"
                      onClick={handleSignOut}
                      className="flex w-full items-center justify-between px-3.5 py-2 text-left text-xs text-muted transition-colors hover:bg-subtle/70 hover:text-ink"
                    >
                      <span>Sign out</span>
                      <LogOut className="h-3.5 w-3.5" strokeWidth={1.6} />
                    </button>
                  </div>
                </div>
              )}
            </div>
          ) : (
            !loading && (
              <Link
                href="/login"
                className="text-sm text-muted transition-colors hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-accent"
              >
                Sign in
              </Link>
            )
          )}
        </div>
      </div>

      {/* Mobile secondary nav */}
      <nav
        aria-label="Mobile dashboard navigation"
        className="flex items-center gap-5 overflow-x-auto border-t border-hairline px-6 py-2.5 sm:hidden"
      >
        {dashboardLinks.map((link) => {
          const isActive = pathname === link.href;
          return (
            <Link
              key={link.href}
              href={link.href}
              className={`shrink-0 text-xs transition-colors ${
                isActive ? "font-medium text-ink" : "text-muted"
              }`}
            >
              {link.label}
            </Link>
          );
        })}
      </nav>
    </header>
  );
}
