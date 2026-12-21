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
  FileText,
  LayoutDashboard,
  LogOut,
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
  { label: "Practice", href: "/practice", icon: BookOpen },
  { label: "Interview Practice", href: "/interview", icon: Mic },
  { label: "Evaluation", href: "/evaluation", icon: ClipboardCheck },
  { label: "Reports", href: "/reports", icon: FileText },
  { label: "Sample Booklet", href: "/sample-booklet", icon: BarChart3 },
  { label: "Pricing", href: "/pricing", icon: CreditCard },
  { label: "My Profile", href: "/profile", icon: User },
];

const GTO_ACTIVE_LINKS = [
  { label: "Lecturette", href: "/lecturette", icon: Mic },
];

const COMING_SOON = [
  { label: "GD", icon: Users },
  { label: "GPE", icon: ClipboardCheck },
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
  const [feedbackOpen, setFeedbackOpen] = useState(false);
  const [feedbackCategory, setFeedbackCategory] = useState("Suggestion");
  const [feedbackMessage, setFeedbackMessage] = useState("");
  const [feedbackError, setFeedbackError] = useState<string | null>(null);
  const [sideMenuOpen, setSideMenuOpen] = useState(false);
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

  function openFeedback() {
    setFeedbackError(null);
    setFeedbackOpen(true);
  }

  function handleSignOut() {
    setMenuOpen(false);
    setSideMenuOpen(false);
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

  return (
    <div className="flex min-h-screen text-ink print:block print:bg-white">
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
            <div className="pt-4">
              <p className="px-3.5 pb-1.5 text-[10px] font-semibold uppercase tracking-[0.14em] text-white/40">
                GTO
              </p>
              <div className="space-y-1">
                {GTO_ACTIVE_LINKS.map((item) => {
                  const Icon = item.icon;
                  const isActive = pathname.startsWith(item.href);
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
                {COMING_SOON.map(({ label, icon: Icon }) => (
                  <div
                    key={label}
                    aria-disabled="true"
                    title={`${label} is coming soon`}
                    className="flex cursor-default items-center justify-between rounded-2xl px-3.5 py-2 text-sm text-white/45"
                  >
                    <span className="flex items-center gap-3">
                      <Icon className="h-4 w-4 shrink-0 text-white/40" strokeWidth={1.75} />
                      <span>{label}</span>
                    </span>
                    <span className="rounded-full bg-white/10 px-1.5 py-px text-[9px] font-semibold uppercase leading-[14px] tracking-[0.08em] text-[#d4a024]">
                      Soon
                    </span>
                  </div>
                ))}
              </div>
            </div>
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
        {/* Top Bar */}
        <header
          className="sticky top-0 z-30 px-3 pt-3 sm:px-4 lg:hidden print:hidden"
          style={{ viewTransitionName: "workspace-topbar" }}
        >
          <div className="glass-nav flex h-14 items-center justify-between rounded-full px-4 sm:h-16 sm:px-5">
          <div className="flex items-center gap-4">
            <Link
              href="/dashboard"
              className="group inline-flex items-center gap-2.5 lg:hidden"
            >
              <span className="flex h-8 w-8 items-center justify-center rounded-2xl border border-white/70 bg-white/70">
                <Logo className="h-4 w-4 text-ink" />
              </span>
              <span className="wordmark text-ink">
                Reflect
              </span>
            </Link>
          </div>

          <div className="flex items-center gap-3">
            {user && (
              <button
                type="button"
                onClick={openFeedback}
                aria-label="Send feedback or suggestion"
                className="inline-flex items-center gap-1.5 rounded-full border border-white/70 bg-white/55 px-3 py-1.5 text-xs font-medium text-ink transition-colors hover:border-accent/40 hover:text-accent"
              >
                <MessageSquare className="h-3.5 w-3.5 text-accent" strokeWidth={1.75} />
                <span className="hidden sm:inline">Feedback</span>
              </button>
            )}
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

        {/* Mobile Nav */}
        <nav
          aria-label="Mobile navigation"
          className="glass mx-3 mt-2 flex items-center gap-4 overflow-x-auto rounded-full px-4 py-2.5 lg:hidden print:hidden"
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
          {GTO_ACTIVE_LINKS.map((item) => {
            const isActive = pathname.startsWith(item.href);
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
          {COMING_SOON.map(({ label }) => (
            <span key={label} aria-disabled="true" className="shrink-0 cursor-default text-xs text-muted/70">
              GTO · {label} <span className="text-[9px] font-semibold uppercase tracking-[0.08em] text-accent">Soon</span>
            </span>
          ))}
        </nav>

        <main className={mainClassName ?? "mx-auto w-full max-w-6xl flex-1 px-6 py-8 sm:px-8"}>
          {children}
        </main>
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
