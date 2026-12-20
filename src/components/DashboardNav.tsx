"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { ChevronDown, LogOut, User } from "lucide-react";
import { AnchoredMenu } from "@/components/AnchoredMenu";
import { Logo } from "@/components/Logo";
import { ProBadge } from "@/components/ProBadge";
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
  const menuPanelRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    function handleOutside(e: MouseEvent) {
      const target = e.target as Node;
      if (
        menuRef.current?.contains(target) ||
        menuPanelRef.current?.contains(target)
      ) {
        return;
      }
      setMenuOpen(false);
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
    router.push("/");
  }

  return (
    <header
      className="sticky top-0 z-40 px-3 pt-3 sm:px-5"
      style={{ viewTransitionName: "test-nav" }}
    >
      <div className="glass-nav mx-auto flex h-14 max-w-6xl items-center justify-between rounded-full px-4 sm:h-16 sm:px-5">
        <div className="flex items-center gap-8">
          <Link
            href={user ? "/dashboard" : "/"}
            className="inline-flex items-center gap-2.5 text-lg font-semibold tracking-tight text-ink transition-opacity hover:opacity-75 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-accent sm:text-xl"
          >
            <Logo className="h-6 w-6 sm:h-7 sm:w-7" />
            <span className="wordmark">Reflect</span>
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
                  className={`text-sm font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-accent ${
                    isActive
                      ? "text-accent"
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
                className={`group inline-flex items-center gap-2 rounded-full border py-1.5 pr-2.5 pl-3 text-sm transition-all duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent ${
                  menuOpen || pathname === "/profile"
                    ? "border-accent/30 bg-white/70 text-ink"
                    : "border-white/70 bg-white/50 text-ink hover:border-accent/40 hover:bg-white/70"
                }`}
              >
                <span className="hidden font-serif text-[15px] italic capitalize tracking-tight text-ink sm:inline">
                  {user.full_name || user.email}
                </span>
                {user.pro_active && <ProBadge />}
                <span
                  className={`inline-flex h-6 w-6 items-center justify-center rounded-full transition-colors ${
                    menuOpen || pathname === "/profile"
                      ? "bg-accent text-white"
                      : "bg-white/80 text-ink group-hover:bg-accent group-hover:text-white"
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

              <AnchoredMenu
                open={menuOpen}
                anchorRef={menuRef}
                panelRef={menuPanelRef}
                label="Account menu"
              >
                <div className="border-b border-hairline px-3.5 py-2.5">
                  <p className="truncate text-xs text-muted">{user.email}</p>
                </div>
                <Link
                  role="menuitem"
                  href="/profile"
                  onClick={() => setMenuOpen(false)}
                  className="flex items-center justify-between gap-4 px-3.5 py-2.5 text-sm text-ink transition-colors hover:bg-ink/5"
                >
                  <span>My Profile</span>
                  <User className="h-4 w-4 shrink-0 text-ink" strokeWidth={1.75} />
                </Link>
                <button
                  role="menuitem"
                  type="button"
                  onClick={handleSignOut}
                  className="flex w-full items-center justify-between gap-4 px-3.5 py-2.5 text-left text-sm text-ink transition-colors hover:bg-ink/5"
                >
                  <span>Sign out</span>
                  <LogOut className="h-4 w-4 shrink-0" strokeWidth={1.75} />
                </button>
              </AnchoredMenu>
            </div>
          ) : (
            !loading && (
              <Link
                href="/login"
                className="text-sm font-medium text-muted transition-colors hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-accent"
              >
                Sign in
              </Link>
            )
          )}
        </div>
      </div>

      <nav
        aria-label="Mobile dashboard navigation"
        className="glass mx-auto mt-2 flex max-w-6xl items-center gap-5 overflow-x-auto rounded-full px-4 py-2.5 sm:hidden"
      >
        {dashboardLinks.map((link) => {
          const isActive = pathname === link.href;
          return (
            <Link
              key={link.href}
              href={link.href}
              className={`shrink-0 text-xs font-medium transition-colors ${
                isActive ? "text-ink" : "text-muted"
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
