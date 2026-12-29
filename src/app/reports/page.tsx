"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { ChevronRight, Download } from "lucide-react";
import { WorkspaceShell } from "@/components/WorkspaceShell";
import { ApiError, apiFetch, downloadPdf, parseServerDate } from "@/lib/api";
import { useAuth } from "@/lib/auth";

interface UnifiedAttemptItem {
  id: string;
  kind: string;
  category: string;
  title: string;
  subtitle: string;
  status: string;
  href: string | null;
  created_at: string;
}

const CATEGORIES = ["All", "Full Test", "Practice", "OIR", "PPDT", "Interview", "Lecturette"] as const;

export default function ReportsPage() {
  const { user, loading: authLoading } = useAuth();
  const [attempts, setAttempts] = useState<UnifiedAttemptItem[]>([]);
  const [filter, setFilter] = useState<(typeof CATEGORIES)[number]>("All");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [downloadingId, setDownloadingId] = useState<string | null>(null);

  const loadHistory = useCallback(async (showSpinner = true) => {
    if (showSpinner) setLoading(true);
    setError(null);
    try {
      const data = await apiFetch<UnifiedAttemptItem[]>("/api/v1/reports/history");
      setAttempts(
        data.sort(
          (a, b) =>
            parseServerDate(b.created_at).getTime() - parseServerDate(a.created_at).getTime(),
        ),
      );
    } catch (err) {
      setError(
        err instanceof ApiError ? err.message : "Failed to load your attempts and reports.",
      );
    } finally {
      if (showSpinner) setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (authLoading) return;
    if (!user) {
      setLoading(false);
      return;
    }
    loadHistory(true);
  }, [authLoading, user, loadHistory]);

  const hasPending = attempts.some(
    (a) => a.status === "pending" || a.status === "processing" || (a.kind === "full_test" && !a.href),
  );
  useEffect(() => {
    if (!user || !hasPending) return;
    const timer = window.setInterval(() => {
      loadHistory(false);
    }, 8000);
    return () => window.clearInterval(timer);
  }, [user, hasPending, loadHistory]);

  async function handleDownloadPdf(reportId: string) {
    if (downloadingId) return;
    setDownloadingId(reportId);
    setError(null);
    try {
      await downloadPdf(
        `/api/v1/reports/${reportId}/pdf`,
        `reflect_ssb_report_${reportId.slice(0, 8)}.pdf`,
        "Failed to download PDF",
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to download report PDF.");
    } finally {
      setDownloadingId(null);
    }
  }

  const visible =
    filter === "All" ? attempts : attempts.filter((item) => item.category === filter);

  return (
    <WorkspaceShell mainClassName="mx-auto w-full max-w-6xl flex-1 px-6 py-8 sm:px-8">
      <div className="animate-fade-up space-y-6">
        <div className="glass rounded-[1.75rem] p-6 sm:p-7">
          <h1 className="type-page text-ink">Reports &amp; Attempts</h1>
          <p className="mt-1.5 text-sm text-muted">
            Every saved test, practice set, screening attempt, lecturette, and interview session in one place.
          </p>
        </div>

        {!authLoading && !user ? (
          <div className="mt-10 max-w-lg border border-hairline bg-subtle p-8">
            <p className="text-sm text-ink">Sign in to view your reports and past attempts.</p>
            <div className="mt-5 flex gap-3">
              <Link
                href="/login"
                className="rounded-full bg-accent px-4 py-2 text-xs font-medium text-white hover:bg-accent-hover"
              >
                Sign in
              </Link>
              <Link
                href="/signup"
                className="rounded-full border border-white/70 bg-white/60 px-4 py-2 text-xs font-medium text-ink"
              >
                Create account
              </Link>
            </div>
          </div>
        ) : loading ? (
          <p className="mt-10 text-sm text-muted">Loading your history...</p>
        ) : error ? (
          <div className="mt-10 border border-hairline bg-subtle p-6 text-xs text-ink">
            {error}
          </div>
        ) : (
          <>
            <div className="flex flex-wrap gap-2">
              {CATEGORIES.map((cat) => {
                const count =
                  cat === "All"
                    ? attempts.length
                    : attempts.filter((a) => a.category === cat).length;
                if (cat !== "All" && count === 0) return null;
                return (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => setFilter(cat)}
                    className={`rounded-full px-3.5 py-1.5 text-xs font-medium transition tabular-nums ${
                      filter === cat
                        ? "bg-accent text-white"
                        : "border border-hairline bg-white text-muted hover:text-ink"
                    }`}
                  >
                    {cat} ({count})
                  </button>
                );
              })}
            </div>

            {visible.length === 0 ? (
              <div className="glass rounded-[1.75rem] p-8 sm:p-10">
                <h2 className="font-serif text-xl font-normal text-ink">No attempts yet</h2>
                <p className="mt-2 text-sm text-muted">
                  Complete any test, screening set, lecturette, or interview to review it here.
                </p>
                <div className="mt-6">
                  <Link
                    href="/screening"
                    className="inline-flex items-center gap-2 rounded-full bg-accent px-4 py-2 text-xs font-medium text-white hover:bg-accent-hover"
                  >
                    Start Screening
                  </Link>
                </div>
              </div>
            ) : (
              <div className="glass divide-y divide-hairline overflow-hidden rounded-[1.75rem]">
                {visible.map((item) => {
                  const formattedDate = parseServerDate(item.created_at).toLocaleString(
                    undefined,
                    { dateStyle: "medium", timeStyle: "short" },
                  );
                  const isFullReady = item.kind === "full_test" && Boolean(item.href);

                  return (
                    <div
                      key={`${item.kind}-${item.id}`}
                      className="flex flex-col gap-3 px-6 py-5 transition-colors duration-150 hover:bg-subtle/50 sm:flex-row sm:items-center sm:justify-between"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="rounded-full bg-subtle px-2.5 py-0.5 text-[11px] font-medium text-accent">
                            {item.category}
                          </span>
                          <p className="truncate text-sm font-medium text-ink">{item.title}</p>
                        </div>
                        <p className="mt-1 line-clamp-1 text-xs text-muted">{item.subtitle}</p>
                        <p className="mt-0.5 text-[11px] text-muted tabular-nums">{formattedDate}</p>
                      </div>

                      <div className="flex flex-wrap items-center gap-2 self-start sm:self-auto">
                        {isFullReady && (
                          <>
                            <Link
                              href={`${item.href}/analysis`}
                              className="inline-flex items-center gap-1.5 rounded-full bg-accent px-3.5 py-2 text-xs font-medium text-white transition-colors hover:bg-accent-hover"
                            >
                              Analysis
                            </Link>
                            <button
                              type="button"
                              onClick={() => handleDownloadPdf(item.id)}
                              disabled={downloadingId === item.id}
                              className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-accent bg-canvas px-3.5 py-2 text-xs font-medium text-accent transition-colors hover:bg-accent hover:text-white disabled:opacity-60"
                            >
                              <Download className="h-3.5 w-3.5" />
                              {downloadingId === item.id ? "Downloading..." : "PDF"}
                            </button>
                          </>
                        )}
                        {!isFullReady && item.href && (
                          <Link
                            href={item.href}
                            className="inline-flex items-center gap-1 rounded-full border border-hairline bg-white px-3.5 py-2 text-xs font-medium text-ink transition-colors hover:bg-subtle"
                          >
                            View attempt
                            <ChevronRight className="h-3.5 w-3.5" />
                          </Link>
                        )}
                        {!item.href && (
                          <span className="shrink-0 font-mono text-xs text-muted">
                            {item.status === "failed" ? "Failed" : "Being assessed..."}
                          </span>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </>
        )}
      </div>
    </WorkspaceShell>
  );
}
