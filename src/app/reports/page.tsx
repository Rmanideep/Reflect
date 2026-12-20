"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { ArrowRight, FileText } from "lucide-react";
import { EvaluationJobStatus } from "@/components/EvaluationJobStatus";
import { WorkspaceShell } from "@/components/WorkspaceShell";
import { API_BASE, ApiError, apiFetch, getStoredToken } from "@/lib/api";
import { useAuth } from "@/lib/auth";

interface ReportHistoryItem {
  report_id: string | null;
  evaluation_id: string;
  session_id: string;
  status: string;
  summary: string;
  limitations: string;
  model_provider: string | null;
  prompt_version: string | null;
  created_at: string;
}

export default function ReportsPage() {
  const { user, loading: authLoading } = useAuth();
  const [reports, setReports] = useState<ReportHistoryItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [downloadingId, setDownloadingId] = useState<string | null>(null);

  const loadReports = useCallback(async (showSpinner = true) => {
    if (showSpinner) setLoading(true);
    setError(null);
    try {
      const data = await apiFetch<ReportHistoryItem[]>("/api/v1/reports");
      setReports(data.sort((a, b) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime()));
    } catch (err) {
      setError(
        err instanceof ApiError
          ? err.message
          : "Failed to load evaluation reports.",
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
    loadReports(true);
  }, [authLoading, user, loadReports]);

  // Poll silently while any evaluation is still being assessed
  const hasPending = reports.some((r) => !r.report_id && r.status !== "failed");
  useEffect(() => {
    if (!user || !hasPending) return;
    const timer = window.setInterval(() => {
      loadReports(false);
    }, 8000);
    return () => window.clearInterval(timer);
  }, [user, hasPending, loadReports]);

  async function handleDownloadPdf(reportId: string) {
    if (downloadingId) return;
    setDownloadingId(reportId);
    setError(null);
    try {
      const token = getStoredToken();
      const res = await fetch(`${API_BASE}/api/v1/reports/${reportId}/pdf`, {
        headers: token ? { Authorization: `Bearer ${token}` } : undefined,
      });
      if (!res.ok) {
        const body = await res.json().catch(() => null);
        throw new Error(body?.detail || `Failed to download PDF (${res.status})`);
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `reflect_ssb_report_${reportId.slice(0, 8)}.pdf`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 60_000);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to download report PDF.",
      );
    } finally {
      setDownloadingId(null);
    }
  }

  return (
    <WorkspaceShell mainClassName="mx-auto w-full max-w-6xl flex-1 px-6 py-8 sm:px-8">
        <div className="animate-fade-up space-y-6">
          <div className="glass rounded-[1.75rem] p-6">
            <h1 className="type-page text-ink">
              Evaluations
            </h1>
          </div>

          {user ? (
            <EvaluationJobStatus variant="banner" onCompleted={() => void loadReports(false)} />
          ) : null}

          {!authLoading && !user ? (
            <div className="mt-10 max-w-lg border border-hairline bg-subtle p-8">
              <p className="text-sm text-ink">
                Sign in to view your evaluation reports.
              </p>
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
            <p className="mt-10 text-sm text-muted">Loading evaluations...</p>
          ) : error ? (
            <div className="mt-10 border border-hairline bg-subtle p-6 text-xs text-ink">
              {error}
            </div>
          ) : reports.length === 0 ? (
            <div className="glass rounded-[1.75rem] p-8 sm:p-10">
              <h2 className="font-serif text-xl font-normal text-ink">
                No evaluations yet
              </h2>
              <p className="mt-2 text-sm text-muted">
                Complete a psychological evaluation to generate your report PDF.
              </p>
              <div className="mt-6">
                <Link
                  href="/evaluation"
                  className="inline-flex items-center gap-2 rounded-full bg-accent px-4 py-2 text-xs font-medium text-white hover:bg-accent-hover"
                >
                  Start Evaluation
                  <ArrowRight className="h-3.5 w-3.5" />
                </Link>
              </div>
            </div>
          ) : (
            <div className="divide-y divide-hairline overflow-hidden glass rounded-[1.75rem]">
              {reports.map((item, idx) => {
                const evalNumber = idx + 1;
                const formattedDate = new Date(item.created_at).toLocaleString(
                  undefined,
                  {
                    dateStyle: "medium",
                    timeStyle: "short",
                  },
                );

                return (
                  <div
                    key={item.evaluation_id}
                    className="flex flex-col gap-3 px-6 py-5 transition-colors duration-150 hover:bg-subtle/50 sm:flex-row sm:items-center sm:justify-between"
                  >
                    <div>
                      <p className="text-sm font-medium text-ink">
                        Evaluation #{evalNumber}
                      </p>
                      <p className="mt-0.5 text-xs text-muted">{formattedDate}</p>
                    </div>

                    {item.report_id ? (
                      <div className="flex flex-wrap items-center gap-2.5 self-start sm:self-auto">
                        <Link
                          href={`/reports/${item.report_id}`}
                          className="inline-flex items-center gap-1.5 rounded-full border border-white/70 bg-white/60 px-3.5 py-2 text-xs font-medium text-ink transition-colors hover:border-accent hover:text-accent"
                        >
                          View Report
                          <ArrowRight className="h-3.5 w-3.5" />
                        </Link>
                        <Link
                          href={`/reports/${item.report_id}#answer-booklet`}
                          className="inline-flex items-center gap-1.5 rounded-md border border-hairline bg-subtle px-3.5 py-2 text-xs font-medium text-ink transition-colors hover:border-accent hover:text-accent"
                        >
                          Answer Booklet
                        </Link>
                        <button
                          type="button"
                          onClick={() => handleDownloadPdf(item.report_id!)}
                          disabled={downloadingId === item.report_id}
                          className="inline-flex shrink-0 items-center gap-2 rounded-md border border-accent bg-canvas px-3.5 py-2 text-xs font-medium text-accent transition-colors hover:bg-accent hover:text-white disabled:opacity-60"
                        >
                          <FileText className="h-3.5 w-3.5" />
                          {downloadingId === item.report_id
                            ? "Downloading..."
                            : "Report PDF"}
                        </button>
                      </div>
                    ) : (
                      <span className="shrink-0 font-mono text-xs text-muted">
                        {item.status === "failed" ? "Did not finish" : "Being assessed..."}
                      </span>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
    </WorkspaceShell>
  );
}
