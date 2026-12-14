"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  BarChart3,
  BookOpen,
  ChevronDown,
  ChevronRight,
  ClipboardCheck,
  CreditCard,
  FileText,
  LayoutDashboard,
  LogOut,
  User,
} from "lucide-react";
import { Logo } from "@/components/Logo";
import { useAuth } from "@/lib/auth";

const WORKSPACE_LINKS = [
  { label: "Dashboard", href: "/dashboard", icon: LayoutDashboard },
  { label: "Practice", href: "/practice", icon: BookOpen },
  { label: "Evaluation", href: "/evaluation", icon: ClipboardCheck },
  { label: "Reports", href: "/reports", icon: FileText },
  { label: "Sample Booklet", href: "/sample-booklet", icon: BarChart3 },
  { label: "Pricing", href: "/pricing", icon: CreditCard },
  { label: "My Profile", href: "/profile", icon: User },
];

export function WorkspaceShell({
  children,
  mainClassName,
}: {
  children: React.ReactNode;
  mainClassName?: string;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const { user, loading, logout } = useAuth();
  const [menuOpen, setMenuOpen] = useState(false);
  const [avatarFailed, setAvatarFailed] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!loading && !user) {
      router.replace("/");
    }
  }, [loading, router, user]);

  useEffect(() => {
    setAvatarFailed(false);
  }, [user?.avatar_url]);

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

  const firstName = useMemo(() => {
    const raw = user?.full_name?.trim().split(" ")[0] || "";
    return raw ? raw.charAt(0).toUpperCase() + raw.slice(1) : "Candidate";
  }, [user]);

  function handleSignOut() {
    setMenuOpen(false);
    logout();
    router.push("/");
  }

  return (
    <div className="flex min-h-screen bg-subtle text-ink print:block print:bg-canvas">
      {/* Persistent Dark Interactive Left Sidebar */}
      <aside className="sticky top-0 hidden h-screen w-60 shrink-0 flex-col justify-between border-r border-white/10 bg-[#172519] text-white lg:flex print:hidden">
        <div>
          <div className="flex h-16 items-center border-b border-white/10 px-5">
            <Link
              href="/dashboard"
              className="group inline-flex items-center gap-3 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-white/70"
            >
              <span className="flex h-9 w-9 items-center justify-center rounded-lg border border-white/25 bg-[#edf1eb] shadow-xs transition-transform duration-200 group-hover:scale-105">
                <Logo className="h-5 w-5 text-ink" />
              </span>
              <span className="flex flex-col leading-none">
                <span className="font-serif text-[21px] font-semibold tracking-tight text-white">
                  Reflect
                </span>
                <span className="mt-0.5 text-[9px] font-semibold tracking-[0.16em] text-[#a3be99] uppercase">
                  SSB Prep
                </span>
              </span>
            </Link>
          </div>

          <nav aria-label="Workspace navigation" className="space-y-1.5 px-3 py-5">
            {WORKSPACE_LINKS.map((item) => {
              const Icon = item.icon;
              const isActive =
                pathname === item.href ||
                (item.href !== "/dashboard" && pathname.startsWith(item.href));
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className={`group flex items-center justify-between rounded-lg px-3.5 py-2.5 text-sm transition-all duration-150 ${
                    isActive
                      ? "border-l-2 border-l-[#d4a024] bg-white/12 font-medium text-white shadow-xs"
                      : "text-white/70 hover:translate-x-0.5 hover:bg-white/8 hover:text-white"
                  }`}
                >
                  <span className="flex items-center gap-3">
                    <Icon
                      className={`h-4 w-4 shrink-0 transition-transform duration-150 ${
                        isActive
                          ? "text-[#d4a024]"
                          : "text-white/60 group-hover:scale-110 group-hover:text-white"
                      }`}
                      strokeWidth={1.75}
                    />
                    <span>{item.label}</span>
                  </span>
                  <ChevronRight
                    className={`h-3.5 w-3.5 transition-all duration-150 ${
                      isActive
                        ? "translate-x-0 text-[#d4a024] opacity-100"
                        : "-translate-x-1 text-white/50 opacity-0 group-hover:translate-x-0 group-hover:opacity-100"
                    }`}
                    strokeWidth={1.75}
                  />
                </Link>
              );
            })}
          </nav>
        </div>
      </aside>

      {/* Main Content Column */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Top Bar */}
        <header className="sticky top-0 z-30 flex h-16 items-center justify-between border-b border-hairline bg-canvas/95 px-6 backdrop-blur-sm sm:px-8 print:hidden">
          <div className="flex items-center gap-4">
            <Link
              href="/dashboard"
              className="group inline-flex items-center gap-2.5 lg:hidden"
            >
              <span className="flex h-8 w-8 items-center justify-center rounded-lg border border-[#dce3d8] bg-[#edf1eb]">
                <Logo className="h-4 w-4 text-ink" />
              </span>
              <span className="font-serif text-lg font-semibold tracking-tight text-ink">
                Reflect
              </span>
            </Link>
          </div>

          <div className="flex items-center gap-3">
            {user && (
              <div ref={menuRef} className="relative">
                <button
                  type="button"
                  aria-haspopup="menu"
                  aria-expanded={menuOpen}
                  onClick={() => setMenuOpen((v) => !v)}
                  className={`inline-flex items-center gap-2 rounded-full py-1 pl-1 pr-2.5 text-sm font-medium text-ink transition-colors ${
                    menuOpen ? "bg-subtle" : "hover:bg-subtle/80"
                  }`}
                >
                  {user.avatar_url && !avatarFailed ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={user.avatar_url}
                      alt={user.full_name || user.email}
                      referrerPolicy="no-referrer"
                      onError={() => setAvatarFailed(true)}
                      className="h-8 w-8 rounded-full border border-hairline object-cover"
                    />
                  ) : (
                    <span className="flex h-8 w-8 items-center justify-center rounded-full bg-[#1f3522] text-xs font-semibold text-white">
                      {firstName.charAt(0).toUpperCase()}
                    </span>
                  )}
                  <span className="hidden text-xs font-medium text-ink sm:inline">
                    {firstName}
                  </span>
                  <ChevronDown
                    className={`h-3.5 w-3.5 text-muted transition-transform duration-150 ${
                      menuOpen ? "rotate-180 text-ink" : ""
                    }`}
                    strokeWidth={1.75}
                  />
                </button>
                {menuOpen && (
                  <div
                    role="menu"
                    aria-label="Account menu"
                    className="absolute right-0 mt-2 w-44 rounded-lg border border-hairline bg-canvas py-1 shadow-[0_6px_24px_rgba(0,0,0,0.06)]"
                  >
                    <Link
                      role="menuitem"
                      href="/profile"
                      onClick={() => setMenuOpen(false)}
                      className="flex items-center justify-between px-3.5 py-2 text-xs text-ink transition-colors hover:bg-subtle"
                    >
                      <span>My Profile</span>
                      <User className="h-3.5 w-3.5 text-muted" strokeWidth={1.6} />
                    </Link>
                    <button
                      role="menuitem"
                      type="button"
                      onClick={handleSignOut}
                      className="flex w-full items-center justify-between px-3.5 py-2 text-left text-xs text-muted transition-colors hover:bg-subtle hover:text-ink"
                    >
                      <span>Sign out</span>
                      <LogOut className="h-3.5 w-3.5" strokeWidth={1.6} />
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>
        </header>

        {/* Mobile Nav */}
        <nav
          aria-label="Mobile navigation"
          className="flex items-center gap-4 overflow-x-auto border-b border-hairline bg-canvas px-6 py-2.5 lg:hidden print:hidden"
        >
          {WORKSPACE_LINKS.map((item) => {
            const isActive =
              pathname === item.href ||
              (item.href !== "/dashboard" && pathname.startsWith(item.href));
            return (
              <Link
                key={item.href}
                href={item.href}
                className={`shrink-0 text-xs transition-colors ${
                  isActive ? "font-medium text-accent" : "text-muted hover:text-ink"
                }`}
              >
                {item.label}
              </Link>
            );
          })}
        </nav>

        <main className={mainClassName ?? "mx-auto w-full max-w-6xl flex-1 px-6 py-8 sm:px-8"}>
          {children}
        </main>
      </div>
    </div>
  );
}
