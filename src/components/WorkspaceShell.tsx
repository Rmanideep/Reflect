"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  BarChart3,
  BookOpen,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  ClipboardCheck,
  CreditCard,
  Eye,
  FileText,
  LayoutDashboard,
  LogOut,
  Menu,
  MessageSquare,
  Mic,
  User,
  Users,
  X,
} from "lucide-react";
import { AnchoredMenu } from "@/components/AnchoredMenu";
import { Logo } from "@/components/Logo";
import { ApiError, getStoredToken } from "@/lib/api";
import { ProBadge } from "@/components/ProBadge";
import { useAuth } from "@/lib/auth";

const WORKSPACE_LINKS = [
  { label: "Dashboard", href: "/dashboard", icon: LayoutDashboard },
  { label: "Screening", href: "/screening", icon: Eye },
  { label: "Full Test", href: "/evaluation", icon: ClipboardCheck },
  { label: "GTO", href: "/gto", icon: Users },
  { label: "Interview Practice", href: "/interview", icon: Mic },
  { label: "Practice", href: "/practice", icon: BookOpen },
  { label: "Reports", href: "/reports", icon: FileText },
  { label: "Sample Booklet", href: "/sample-booklet", icon: BarChart3 },
  { label: "Pricing", href: "/pricing", icon: CreditCard },
  { label: "My Profile", href: "/profile", icon: User },
];

const MOBILE_BOTTOM_LINKS = [
  { label: "Home", href: "/dashboard", icon: LayoutDashboard },
  { label: "Full Test", href: "/evaluation", icon: ClipboardCheck },
  { label: "Practice", href: "/practice", icon: BookOpen },
  { label: "Reports", href: "/reports", icon: FileText },
];

export function WorkspaceShell({
  children,
  mainClassName,
  navLocked = false,
  onNavBlocked,
}: {
  children: React.ReactNode;
  mainClassName?: string;
  navLocked?: boolean;
  onNavBlocked?: () => void;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const { user, loading, logout } = useAuth();
  const [menuOpen, setMenuOpen] = useState(false);
  const [avatarFailed, setAvatarFailed] = useState(false);
  const [feedbackOpen, setFeedbackOpen] = useState(false);
  const [feedbackCategory, setFeedbackCategory] = useState("Suggestion");
  const [feedbackMessage, setFeedbackMessage] = useState("");
  const [feedbackError, setFeedbackError] = useState<string | null>(null);
  const [sideMenuOpen, setSideMenuOpen] = useState(false);
  const [mobileDrawerOpen, setMobileDrawerOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);
  const menuPanelRef = useRef<HTMLDivElement>(null);
  const sideMenuRef = useRef<HTMLDivElement>(null);
  const sideMenuPanelRef = useRef<HTMLDivElement>(null);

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
      const target = e.target as Node;
      if (!menuRef.current?.contains(target) && !menuPanelRef.current?.contains(target)) {
        setMenuOpen(false);
      }
      if (!sideMenuRef.current?.contains(target) && !sideMenuPanelRef.current?.contains(target)) {
        setSideMenuOpen(false);
      }
    }
    function handleEsc(e: KeyboardEvent) {
      if (e.key === "Escape") {
        setMenuOpen(false);
        setSideMenuOpen(false);
        setMobileDrawerOpen(false);
      }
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

  useEffect(() => {
    setMobileDrawerOpen(false);
  }, [pathname]);

  useEffect(() => {
    if (!mobileDrawerOpen) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, [mobileDrawerOpen]);

  function openFeedback() {
    setMobileDrawerOpen(false);
    setFeedbackError(null);
    setFeedbackOpen(true);
  }

  function handleSignOut() {
    setMenuOpen(false);
    setSideMenuOpen(false);
    setMobileDrawerOpen(false);
    logout();
    router.push("/");
  }

  function handleSubmitFeedback(e: React.FormEvent) {
    e.preventDefault();
    const message = feedbackMessage.trim();
    if (message.length < 5) {
      setFeedbackError("Add a few words first.");
      return;
    }
    const category = feedbackCategory;
    const token = getStoredToken();
    setFeedbackError(null);
    setFeedbackMessage("");
    setFeedbackOpen(false);
    void fetch("/inbox/feedback", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: JSON.stringify({ category, message }),
      signal: AbortSignal.timeout(12000),
    })
      .then(async (res) => {
        if (res.ok) return;
        const data = (await res.json().catch(() => ({}))) as { detail?: string };
        throw new ApiError(data.detail || "Could not send feedback.", res.status);
      })
      .catch(() => {
        setFeedbackCategory(category);
        setFeedbackMessage(message);
        setFeedbackError("Could not send that. Try once more.");
        setFeedbackOpen(true);
      });
  }

  const avatar =
    user?.avatar_url && !avatarFailed ? (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={user.avatar_url}
        alt={user.full_name || user.email}
        referrerPolicy="no-referrer"
        onError={() => setAvatarFailed(true)}
        className="h-8 w-8 shrink-0 rounded-full border border-hairline object-cover"
      />
    ) : (
      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#1f3522] text-xs font-semibold text-white">
        {firstName.charAt(0).toUpperCase()}
      </span>
    );

  function accountMenuItems(close: () => void) {
    return (
      <>
        <Link
          role="menuitem"
          href="/profile"
          onClick={close}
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
      </>
    );
  }

  const isTimedFocusRoute =
    pathname.startsWith("/tests/") ||
    pathname.startsWith("/evaluation") ||
    pathname.startsWith("/screening/") ||
    pathname.startsWith("/interview/");

  return (
    <div
      className="relative flex min-h-screen text-ink print:block print:bg-white"
      onClickCapture={(e) => {
        if (!navLocked) return;
        if (!(e.target as HTMLElement).closest("a[href]")) return;
        e.preventDefault();
        e.stopPropagation();
        onNavBlocked?.();
      }}
    >
      {/* Subtle daylight clouds & mountains backdrop — no themes/weather, quiet for focus */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 -z-10 overflow-hidden bg-[#edf2ef] print:hidden"
      >
        <img
          src="/images/hero-atmosphere.jpg"
          alt=""
          className={`h-full w-full object-cover object-bottom transition-opacity duration-700 ${
            isTimedFocusRoute ? "opacity-22 saturate-[0.75]" : "opacity-55 saturate-[0.95]"
          }`}
        />

        {/* Light sky wash placed UNDER sculpted clouds so clouds stay crisp & visible */}
        <div
          className="absolute inset-0"
          style={{
            background: isTimedFocusRoute
              ? "linear-gradient(180deg, rgb(238 243 241 / 0.56) 0%, rgb(242 246 243 / 0.48) 55%, rgb(238 243 239 / 0.52) 100%)"
              : "linear-gradient(180deg, rgb(214 228 232 / 0.34) 0%, rgb(234 240 238 / 0.24) 55%, rgb(236 241 236 / 0.36) 100%)",
          }}
        />

        {/* Sculpted drifting daylight cloud banks */}
        <div
          className={`auth-mist-a absolute inset-x-[-20%] top-[2%] h-[36%] transition-opacity duration-700 ${
            isTimedFocusRoute ? "opacity-40" : "opacity-90"
          }`}
          style={{
            background:
              "radial-gradient(42% 52% at 24% 48%, rgb(255 255 255 / 0.88) 0%, rgb(222 232 234 / 0.42) 52%, transparent 78%), radial-gradient(38% 48% at 72% 40%, rgb(255 255 255 / 0.82) 0%, rgb(214 226 228 / 0.38) 55%, transparent 78%)",
            filter: "blur(18px)",
          }}
        />
        <div
          className={`auth-mist-b absolute inset-x-[-20%] top-[18%] h-[34%] transition-opacity duration-700 ${
            isTimedFocusRoute ? "opacity-35" : "opacity-85"
          }`}
          style={{
            background:
              "radial-gradient(44% 48% at 54% 52%, rgb(255 255 255 / 0.78) 0%, rgb(206 220 218 / 0.34) 56%, transparent 80%), radial-gradient(30% 42% at 16% 58%, rgb(196 210 212 / 0.36) 0%, transparent 74%)",
            filter: "blur(20px)",
          }}
        />

        {/* Crisp soft drifting cloud puffs across the upper sky */}
        <svg
          viewBox="0 0 1440 260"
          preserveAspectRatio="none"
          className={`auth-mist-a absolute inset-x-0 top-0 h-44 w-full transition-opacity duration-700 sm:h-52 ${
            isTimedFocusRoute ? "opacity-25" : "opacity-65"
          }`}
        >
          <g fill="#ffffff">
            <path d="M120 120c0-26 22-46 50-46 6-22 27-38 52-38 28 0 51 20 55 46 21 3 38 20 38 40 0 22-19 40-43 40H156c-20 0-36-18-36-42z" opacity="0.72" />
            <path d="M560 92c0-22 19-40 44-40 6-19 24-32 46-32 24 0 45 17 48 39 18 3 32 17 32 34 0 19-16 34-36 34h-102c-18 0-32-16-32-35z" opacity="0.58" />
            <path d="M1010 116c0-24 21-44 48-44 7-21 28-36 53-36 27 0 49 19 53 44 21 3 37 19 37 38 0 21-18 38-41 38h-114c-20 0-36-17-36-40z" opacity="0.68" />
          </g>
        </svg>

        {/* Gentle pine mountain ridges along the bottom horizon */}
        <svg
          viewBox="0 0 1440 240"
          preserveAspectRatio="none"
          className={`absolute inset-x-0 bottom-0 h-48 w-full transition-opacity duration-700 sm:h-60 ${
            isTimedFocusRoute ? "opacity-45" : "opacity-90"
          }`}
        >
          <defs>
            <linearGradient id="ws-ridge-far" gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="0" y2="240">
              <stop offset="0%" stopColor="#1f3522" stopOpacity="0.2" />
              <stop offset="72%" stopColor="#1f3522" stopOpacity="0.09" />
              <stop offset="100%" stopColor="#edf2ef" stopOpacity="0" />
            </linearGradient>
            <linearGradient id="ws-ridge-near" gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="0" y2="240">
              <stop offset="0%" stopColor="#162718" stopOpacity="0.3" />
              <stop offset="70%" stopColor="#162718" stopOpacity="0.14" />
              <stop offset="100%" stopColor="#edf2ef" stopOpacity="0" />
            </linearGradient>
          </defs>
          <path
            d="M0,214 L155,180 L250,196 L410,146 L520,166 L695,112 L815,134 L1005,78 L1125,100 L1320,46 L1440,58 L1440,240 L0,240 Z"
            fill="url(#ws-ridge-far)"
          />
          <path
            d="M0,226 L175,198 L280,212 L465,164 L570,180 L760,126 L865,146 L1065,92 L1175,114 L1380,58 L1440,70 L1440,240 L0,240 Z"
            fill="url(#ws-ridge-near)"
          />
        </svg>
      </div>
      {/* Persistent glass left sidebar */}
      <aside
        className="glass-sidebar sticky top-3 m-3 hidden h-[calc(100vh-1.5rem)] w-60 shrink-0 flex-col justify-between overflow-hidden rounded-[1.75rem] text-white lg:flex print:hidden"
        style={{ viewTransitionName: "workspace-sidebar" }}
      >
        <div className="flex min-h-0 flex-1 flex-col">
          <div className="flex h-16 shrink-0 items-center border-b border-white/10 px-5">
            <Link
              href="/dashboard"
              className="group inline-flex items-center gap-3 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-white/70"
            >
              <span className="flex h-9 w-9 items-center justify-center rounded-2xl border border-white/25 bg-white/90 shadow-xs transition-transform duration-200 group-hover:scale-105">
                <Logo className="h-5 w-5 text-ink" />
              </span>
              <span className="flex flex-col leading-none">
                <span className="wordmark text-[1.25rem] text-white">
                  Reflect
                </span>
                <span className="mt-0.5 text-[9px] font-semibold tracking-[0.16em] text-accent-mist uppercase">
                  SSB Prep
                </span>
              </span>
            </Link>
          </div>

          <nav aria-label="Workspace navigation" className="min-h-0 flex-1 space-y-1.5 overflow-y-auto px-3 py-5">
            {WORKSPACE_LINKS.map((item) => {
              const Icon = item.icon;
              const isActive =
                pathname === item.href ||
                (item.href === "/gto" && pathname.startsWith("/lecturette")) ||
                (item.href !== "/dashboard" && pathname.startsWith(item.href));
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className={`group flex items-center justify-between rounded-2xl px-3.5 py-2.5 text-sm transition-all duration-150 ${
                    isActive
                      ? "bg-accent font-medium text-white shadow-xs"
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

        {user && (
          <div className="shrink-0 space-y-1 border-t border-white/10 p-3">
            <button
              type="button"
              onClick={openFeedback}
              className="group flex w-full items-center gap-3 rounded-2xl px-3.5 py-2.5 text-sm text-white/70 transition-colors hover:bg-white/8 hover:text-white"
            >
              <MessageSquare
                className="h-4 w-4 shrink-0 text-white/60 group-hover:text-white"
                strokeWidth={1.75}
              />
              Feedback
            </button>
            <div ref={sideMenuRef}>
              <button
                type="button"
                aria-haspopup="menu"
                aria-expanded={sideMenuOpen}
                onClick={() => setSideMenuOpen((v) => !v)}
                className={`flex w-full items-center gap-3 rounded-2xl px-2.5 py-2 text-left transition-colors ${
                  sideMenuOpen ? "bg-white/10" : "hover:bg-white/8"
                }`}
              >
                {avatar}
                <span className="min-w-0 flex-1">
                  <span className="flex items-center gap-1.5 text-sm font-medium text-white">
                    <span className="truncate">{firstName}</span>
                    {user.pro_active && <ProBadge tone="dark" />}
                  </span>
                  <span className="block truncate text-[11px] text-white/50">{user.email}</span>
                </span>
                <ChevronUp
                  className={`h-3.5 w-3.5 shrink-0 text-white/50 transition-transform duration-150 ${
                    sideMenuOpen ? "" : "rotate-180"
                  }`}
                  strokeWidth={1.75}
                />
              </button>
              <AnchoredMenu
                open={sideMenuOpen}
                anchorRef={sideMenuRef}
                panelRef={sideMenuPanelRef}
                label="Account menu"
                placement="above"
              >
                {accountMenuItems(() => setSideMenuOpen(false))}
              </AnchoredMenu>
            </div>
          </div>
        )}
      </aside>

      {/* Main Content Column */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Mobile Top Bar */}
        <header
          className="sticky top-0 z-30 px-3 pt-2.5 sm:px-4 lg:hidden print:hidden"
          style={{ viewTransitionName: "workspace-topbar" }}
        >
          <div className="glass-nav flex h-13 items-center justify-between rounded-full px-2.5 sm:h-15 sm:px-4">
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setMobileDrawerOpen(true)}
              aria-label="Open navigation menu"
              className="inline-flex h-10 w-10 items-center justify-center rounded-full text-ink transition-colors hover:bg-ink/5 active:bg-ink/10"
            >
              <Menu className="h-5 w-5" strokeWidth={1.85} />
            </button>
            <Link
              href="/dashboard"
              className="group inline-flex items-center gap-2 lg:hidden"
            >
              <span className="flex h-7.5 w-7.5 items-center justify-center rounded-xl border border-hairline bg-subtle/80">
                <Logo className="h-4 w-4 text-ink" />
              </span>
              <span className="wordmark text-[1.1rem] text-ink">
                Reflect
              </span>
            </Link>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2.5">
            {user && (
              <button
                type="button"
                onClick={openFeedback}
                aria-label="Send feedback or suggestion"
                className="inline-flex h-9 w-9 items-center justify-center rounded-full border border-hairline bg-subtle/60 text-ink transition-colors hover:border-accent/40 hover:text-accent sm:w-auto sm:gap-1.5 sm:px-3"
              >
                <MessageSquare className="h-4 w-4 text-accent" strokeWidth={1.75} />
                <span className="hidden text-xs font-medium sm:inline">Feedback</span>
              </button>
            )}
            {user && (
              <div ref={menuRef} className="relative">
                <button
                  type="button"
                  aria-haspopup="menu"
                  aria-expanded={menuOpen}
                  onClick={() => setMenuOpen((v) => !v)}
                  className={`inline-flex items-center gap-1.5 rounded-full p-0.5 pr-1.5 text-sm font-medium text-ink transition-colors sm:py-1 sm:pl-1 sm:pr-2.5 ${
                    menuOpen ? "bg-subtle" : "hover:bg-subtle/80"
                  }`}
                >
                  {avatar}
                  <span className="hidden text-xs font-medium text-ink sm:inline">
                    {firstName}
                  </span>
                  {user.pro_active && <ProBadge />}
                  <ChevronDown
                    className={`h-3.5 w-3.5 text-muted transition-transform duration-150 ${
                      menuOpen ? "rotate-180 text-ink" : ""
                    }`}
                    strokeWidth={1.75}
                  />
                </button>
                <AnchoredMenu
                  open={menuOpen}
                  anchorRef={menuRef}
                  panelRef={menuPanelRef}
                  label="Account menu"
                >
                  {accountMenuItems(() => setMenuOpen(false))}
                </AnchoredMenu>
              </div>
            )}
          </div>
          </div>
        </header>

        {/* Mobile Slide-Over Drawer (mirrors desktop sidebar) */}
        {mobileDrawerOpen && (
          <div
            className="fixed inset-0 z-50 flex lg:hidden print:hidden"
            role="dialog"
            aria-modal="true"
            aria-label="Navigation menu"
          >
            <div
              className="fixed inset-0 bg-[#0d140e]/55 backdrop-blur-[2px]"
              onClick={() => setMobileDrawerOpen(false)}
            />
            <aside className="glass-sidebar relative z-10 flex h-full w-[82vw] max-w-72 flex-col justify-between text-white shadow-2xl">
              <div className="flex min-h-0 flex-1 flex-col">
                <div className="flex h-16 shrink-0 items-center justify-between border-b border-white/10 px-4">
                  <Link
                    href="/dashboard"
                    onClick={() => setMobileDrawerOpen(false)}
                    className="inline-flex items-center gap-2.5"
                  >
                    <span className="flex h-8 w-8 items-center justify-center rounded-xl border border-white/25 bg-white/95">
                      <Logo className="h-4.5 w-4.5 text-ink" />
                    </span>
                    <span className="flex flex-col leading-none">
                      <span className="wordmark text-[1.15rem] text-white">Reflect</span>
                      <span className="mt-0.5 text-[9px] font-semibold tracking-[0.16em] text-accent-mist uppercase">
                        SSB Prep
                      </span>
                    </span>
                  </Link>
                  <button
                    type="button"
                    onClick={() => setMobileDrawerOpen(false)}
                    aria-label="Close navigation menu"
                    className="inline-flex h-9 w-9 items-center justify-center rounded-full text-white/75 transition-colors hover:bg-white/10 hover:text-white"
                  >
                    <X className="h-5 w-5" strokeWidth={1.75} />
                  </button>
                </div>

                <nav aria-label="Mobile drawer navigation" className="min-h-0 flex-1 space-y-1 overflow-y-auto px-3 py-4">
                  {WORKSPACE_LINKS.map((item) => {
                    const Icon = item.icon;
                    const isActive =
                      pathname === item.href ||
                      (item.href === "/gto" && pathname.startsWith("/lecturette")) ||
                      (item.href !== "/dashboard" && pathname.startsWith(item.href));
                    return (
                      <Link
                        key={item.href}
                        href={item.href}
                        onClick={() => setMobileDrawerOpen(false)}
                        className={`flex min-h-11 items-center justify-between rounded-2xl px-3.5 py-2.5 text-sm transition-colors ${
                          isActive
                            ? "bg-accent font-medium text-white"
                            : "text-white/75 hover:bg-white/8 hover:text-white"
                        }`}
                      >
                        <span className="flex items-center gap-3">
                          <Icon
                            className={`h-4 w-4 shrink-0 ${
                              isActive ? "text-[#d4a024]" : "text-white/60"
                            }`}
                            strokeWidth={1.75}
                          />
                          <span>{item.label}</span>
                        </span>
                        <ChevronRight
                          className={`h-3.5 w-3.5 ${
                            isActive ? "text-[#d4a024] opacity-100" : "opacity-0"
                          }`}
                          strokeWidth={1.75}
                        />
                      </Link>
                    );
                  })}
                </nav>
              </div>

              {user && (
                <div className="shrink-0 space-y-1.5 border-t border-white/10 p-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))]">
                  <button
                    type="button"
                    onClick={openFeedback}
                    className="flex min-h-10 w-full items-center gap-3 rounded-2xl px-3.5 py-2 text-sm text-white/75 transition-colors hover:bg-white/8 hover:text-white"
                  >
                    <MessageSquare className="h-4 w-4 shrink-0 text-white/60" strokeWidth={1.75} />
                    <span>Feedback</span>
                  </button>
                  <div className="flex items-center gap-3 rounded-2xl bg-white/6 px-3 py-2.5">
                    {avatar}
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5 text-sm font-medium text-white">
                        <span className="truncate">{firstName}</span>
                        {user.pro_active && <ProBadge tone="dark" />}
                      </div>
                      <p className="truncate text-[11px] text-white/55">{user.email}</p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={handleSignOut}
                    className="flex min-h-10 w-full items-center gap-3 rounded-2xl px-3.5 py-2 text-sm text-white/75 transition-colors hover:bg-white/8 hover:text-white"
                  >
                    <LogOut className="h-4 w-4 shrink-0 text-white/60" strokeWidth={1.75} />
                    <span>Sign out</span>
                  </button>
                </div>
              )}
            </aside>
          </div>
        )}

        <main className={mainClassName ?? "mx-auto w-full max-w-6xl flex-1 px-4 pt-4 pb-24 sm:px-6 sm:py-8 lg:px-8 lg:pb-8"}>
          {children}
        </main>

        {/* Fixed Mobile Bottom Navigation Bar */}
        <nav
          aria-label="Quick mobile navigation"
          className="fixed inset-x-0 bottom-0 z-30 border-t border-hairline bg-white/95 pb-[env(safe-area-inset-bottom)] shadow-[0_-4px_20px_rgb(28_28_30/0.05)] backdrop-blur-md lg:hidden print:hidden"
        >
          <div className="grid h-16 grid-cols-5 items-center px-1">
            {MOBILE_BOTTOM_LINKS.map((item) => {
              const Icon = item.icon;
              const isActive =
                pathname === item.href ||
                (item.href !== "/dashboard" && pathname.startsWith(item.href));
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className={`flex h-full flex-col items-center justify-center gap-1 text-[10px] font-medium transition-colors ${
                    isActive ? "text-accent" : "text-muted"
                  }`}
                >
                  <span
                    className={`flex h-7 w-11 items-center justify-center rounded-full transition-colors ${
                      isActive ? "bg-accent/10" : ""
                    }`}
                  >
                    <Icon className="h-[18px] w-[18px]" strokeWidth={isActive ? 2.1 : 1.75} />
                  </span>
                  <span className="truncate">{item.label}</span>
                </Link>
              );
            })}
            <button
              type="button"
              onClick={() => setMobileDrawerOpen(true)}
              className={`flex h-full flex-col items-center justify-center gap-1 text-[10px] font-medium transition-colors ${
                mobileDrawerOpen ? "text-accent" : "text-muted"
              }`}
            >
              <span className="flex h-7 w-11 items-center justify-center rounded-full">
                <Menu className="h-[18px] w-[18px]" strokeWidth={1.75} />
              </span>
              <span>More</span>
            </button>
          </div>
        </nav>
      </div>

      {feedbackOpen && user && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Send feedback or suggestion"
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#1c1c1e]/35 px-4 backdrop-blur-md print:hidden"
        >
          <div className="glass-modal w-full max-w-md rounded-[1.75rem] p-8">
            <div className="flex items-center justify-between gap-4">
              <h2 className="font-serif text-3xl font-normal tracking-tight text-ink">
                Feedback
              </h2>
              <button
                type="button"
                aria-label="Close feedback modal"
                onClick={() => setFeedbackOpen(false)}
                className="rounded-full p-1.5 text-muted hover:bg-white/60 hover:text-ink"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleSubmitFeedback} className="mt-6 space-y-5">
              <div className="flex flex-wrap gap-2">
                {["Suggestion", "Bug Report", "Feedback"].map((cat) => (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => setFeedbackCategory(cat)}
                    className={`rounded-full border px-4 py-2 text-sm font-medium transition-colors ${
                      feedbackCategory === cat
                        ? "border-accent bg-accent text-white"
                        : "border-white/70 bg-white/50 text-ink hover:border-ink/20"
                    }`}
                  >
                    {cat}
                  </button>
                ))}
              </div>

              <textarea
                id="workspace-feedback-msg"
                aria-label="Feedback message"
                rows={5}
                value={feedbackMessage}
                onChange={(e) => {
                  setFeedbackMessage(e.target.value);
                  if (feedbackError) setFeedbackError(null);
                }}
                placeholder="What should we change?"
                className="field text-sm leading-relaxed"
              />

              {feedbackError && (
                <p className="text-sm text-red-700">{feedbackError}</p>
              )}

              <button type="submit" className="btn-primary w-full">
                Send
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
