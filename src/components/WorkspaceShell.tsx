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
  MessageSquare,
  User,
  X,
} from "lucide-react";
import { AnchoredMenu } from "@/components/AnchoredMenu";
import { Logo } from "@/components/Logo";
import { ApiError, apiFetch } from "@/lib/api";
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
  const [feedbackOpen, setFeedbackOpen] = useState(false);
  const [feedbackCategory, setFeedbackCategory] = useState("Suggestion");
  const [feedbackMessage, setFeedbackMessage] = useState("");
  const [feedbackSending, setFeedbackSending] = useState(false);
  const [feedbackStatus, setFeedbackStatus] = useState<string | null>(null);
  const [feedbackError, setFeedbackError] = useState<string | null>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const menuPanelRef = useRef<HTMLDivElement>(null);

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

  const firstName = useMemo(() => {
    const raw = user?.full_name?.trim().split(" ")[0] || "";
    return raw ? raw.charAt(0).toUpperCase() + raw.slice(1) : "Candidate";
  }, [user]);

  function handleSignOut() {
    setMenuOpen(false);
    logout();
    router.push("/");
  }

  async function handleSubmitFeedback(e: React.FormEvent) {
    e.preventDefault();
    if (feedbackSending || feedbackMessage.trim().length < 5) return;
    setFeedbackSending(true);
    setFeedbackError(null);
    setFeedbackStatus(null);
    try {
      const res = await apiFetch<{ message?: string }>("/api/v1/auth/feedback", {
        method: "POST",
        body: JSON.stringify({
          category: feedbackCategory,
          message: feedbackMessage.trim(),
        }),
      });
      setFeedbackStatus(res.message || "Thank you! Your feedback has been sent.");
      setFeedbackMessage("");
    } catch (err) {
      setFeedbackError(
        err instanceof ApiError ? err.message : "Could not send feedback.",
      );
    } finally {
      setFeedbackSending(false);
    }
  }

  return (
    <div className="flex min-h-screen text-ink print:block print:bg-white">
      {/* Persistent glass left sidebar */}
      <aside
        className="glass-sidebar sticky top-3 m-3 hidden h-[calc(100vh-1.5rem)] w-60 shrink-0 flex-col justify-between overflow-hidden rounded-[1.75rem] text-white lg:flex print:hidden"
        style={{ viewTransitionName: "workspace-sidebar" }}
      >
        <div>
          <div className="flex h-16 items-center border-b border-white/10 px-5">
            <Link
              href="/dashboard"
              className="group inline-flex items-center gap-3 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-white/70"
            >
              <span className="flex h-9 w-9 items-center justify-center rounded-2xl border border-white/25 bg-white/90 shadow-xs transition-transform duration-200 group-hover:scale-105">
                <Logo className="h-5 w-5 text-ink" />
              </span>
              <span className="flex flex-col leading-none">
                <span className="font-serif text-[21px] font-semibold tracking-tight text-white">
                  Reflect
                </span>
                <span className="mt-0.5 text-[9px] font-semibold tracking-[0.16em] text-accent-mist uppercase">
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
      </aside>

      {/* Main Content Column */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Top Bar */}
        <header
          className="sticky top-0 z-30 px-3 pt-3 sm:px-4 print:hidden"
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
              <span className="font-serif text-lg font-semibold tracking-tight text-ink">
                Reflect
              </span>
            </Link>
          </div>

          <div className="flex items-center gap-3">
            {user && (
              <button
                type="button"
                onClick={() => {
                  setFeedbackStatus(null);
                  setFeedbackError(null);
                  setFeedbackOpen(true);
                }}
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
                <AnchoredMenu
                  open={menuOpen}
                  anchorRef={menuRef}
                  panelRef={menuPanelRef}
                  label="Account menu"
                >
                  <Link
                    role="menuitem"
                    href="/profile"
                    onClick={() => setMenuOpen(false)}
                    className="flex items-center justify-between gap-4 px-3.5 py-2.5 text-sm text-ink transition-colors hover:bg-white/70"
                  >
                    <span>My Profile</span>
                    <User className="h-4 w-4 shrink-0 text-muted" strokeWidth={1.75} />
                  </Link>
                  <button
                    role="menuitem"
                    type="button"
                    onClick={handleSignOut}
                    className="flex w-full items-center justify-between gap-4 px-3.5 py-2.5 text-left text-sm text-muted transition-colors hover:bg-white/70 hover:text-ink"
                  >
                    <span>Sign out</span>
                    <LogOut className="h-4 w-4 shrink-0" strokeWidth={1.75} />
                  </button>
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
          <div className="glass-modal w-full max-w-md rounded-[1.75rem] p-6">
            <div className="flex items-start justify-between gap-4">
              <div>
                <h2 className="font-serif text-2xl font-normal text-ink">
                  Feedback &amp; Suggestions
                </h2>
                <p className="mt-1 text-xs text-muted">
                  Sending as <span className="font-medium text-ink">{user.full_name || user.email}</span> ({user.email})
                </p>
              </div>
              <button
                type="button"
                aria-label="Close feedback modal"
                onClick={() => setFeedbackOpen(false)}
                className="rounded-full p-1.5 text-muted hover:bg-white/60 hover:text-ink"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleSubmitFeedback} className="mt-5 space-y-4">
              <div>
                <label className="block text-xs font-medium text-ink">
                  Type
                </label>
                <div className="mt-1.5 flex gap-2">
                  {["Suggestion", "Bug Report", "Feedback"].map((cat) => (
                    <button
                      key={cat}
                      type="button"
                      onClick={() => setFeedbackCategory(cat)}
                      className={`rounded-full border px-3 py-1.5 text-xs font-medium transition-colors ${
                        feedbackCategory === cat
                          ? "border-accent bg-accent text-white"
                          : "border-white/70 bg-white/50 text-muted hover:text-ink"
                      }`}
                    >
                      {cat}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label
                  htmlFor="workspace-feedback-msg"
                  className="block text-xs font-medium text-ink"
                >
                  Message
                </label>
                <textarea
                  id="workspace-feedback-msg"
                  required
                  minLength={5}
                  rows={4}
                  value={feedbackMessage}
                  onChange={(e) => setFeedbackMessage(e.target.value)}
                  placeholder="Share a suggestion, issue, or what would help your SSB prep..."
                  className="field mt-1.5 text-xs leading-relaxed"
                />
              </div>

              {feedbackError && (
                <p className="text-xs text-red-700">{feedbackError}</p>
              )}
              {feedbackStatus && (
                <p className="text-xs font-medium text-accent">{feedbackStatus}</p>
              )}

              <div className="flex items-center justify-end gap-2.5 pt-1">
                <button
                  type="button"
                  onClick={() => setFeedbackOpen(false)}
                  className="rounded-full border border-white/70 px-3.5 py-2 text-xs font-medium text-muted hover:text-ink"
                >
                  Close
                </button>
                <button
                  type="submit"
                  disabled={feedbackSending || feedbackMessage.trim().length < 5}
                  className="rounded-full bg-accent px-4 py-2 text-xs font-medium text-white hover:bg-accent-hover disabled:opacity-50"
                >
                  {feedbackSending ? "Sending..." : "Send Feedback"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
