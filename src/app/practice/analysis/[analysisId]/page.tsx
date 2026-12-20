"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { ArrowLeft, BarChart3, Download } from "lucide-react";
import { ColorSplit, OlqBars } from "@/components/PracticeCharts";
import { ProUpgradeCard } from "@/components/ProUpgradeCard";
import { WorkspaceShell } from "@/components/WorkspaceShell";
import { ApiError, apiFetch } from "@/lib/api";
import {
  AnalysisResult,
  COLOR_STYLES,
  PracticeAnalysis,
  TEST_NAMES,
  TEST_SLUGS,
  downloadPracticePdf,
} from "@/lib/practice";

const POLL_MS = 3000;
const MAX_POLL_FAILURES = 10;
const SLOW_PENDING_MS = 3 * 60 * 1000;

function AnalysisBody({ result }: { result: AnalysisResult }) {
  return (
    <div className="space-y-6">
      <section className="glass rounded-[1.75rem] p-6">
        <div className="flex flex-wrap items-baseline justify-between gap-3">
          <h2 className="font-serif text-xl font-normal text-ink">How your answers were marked</h2>
          <span className="font-mono text-xs text-muted">
            {result.attempted} of {result.total} answered
          </span>
        </div>
        <div className="mt-4">
          <ColorSplit counts={result.counts} />
        </div>
        {result.summary && <p className="mt-4 text-sm leading-relaxed text-muted">{result.summary}</p>}
      </section>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <section className="glass rounded-[1.75rem] p-6">
          <h2 className="font-serif text-xl font-normal text-ink">Flags</h2>
          {result.flags.length === 0 ? (
            <p className="mt-3 text-sm text-muted">Nothing flagged in this set.</p>
          ) : (
            <ul className="mt-4 space-y-3">
              {result.flags.map((f, idx) => (
                <li
                  key={`${f.kind}-${idx}`}
                  className={`border-l-2 pl-3 ${f.severity === "red" ? "border-red-600" : "border-amber-500"}`}
                >
                  <p className="text-sm font-medium text-ink">{f.title}</p>
                  <p className="mt-0.5 text-xs leading-relaxed text-muted">{f.detail}</p>
                  {f.items.length > 0 && (
                    <p className="mt-1 font-mono text-[11px] text-muted">
                      Items {f.items.slice(0, 15).join(", ")}
                      {f.items.length > 15 ? "..." : ""}
                    </p>
                  )}
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="glass rounded-[1.75rem] p-6">
          <h2 className="font-serif text-xl font-normal text-ink">How to improve</h2>
          {result.improvements.length === 0 ? (
            <p className="mt-3 text-sm text-muted">No changes needed in this set.</p>
          ) : (
            <ol className="mt-4 list-decimal space-y-2.5 pl-5 text-sm leading-relaxed text-ink">
              {result.improvements.map((note) => (
                <li key={note}>{note}</li>
              ))}
            </ol>
          )}
        </section>
      </div>

      <section className="glass rounded-[1.75rem] p-6">
        <h2 className="font-serif text-xl font-normal text-ink">OLQ recurrence</h2>
        <p className="mt-1 text-xs text-muted">
          Ticked means an answer showed the quality in a practical way.
        </p>
        <div className="mt-4">
          <OlqBars rows={result.olq_recurrence} />
        </div>
        {result.olqs_not_seen.length > 0 && (
          <div className="mt-5">
            <p className="text-xs font-medium text-ink">Not seen in this set</p>
            <ul className="mt-2 flex flex-wrap gap-1.5">
              {result.olqs_not_seen.map((o) => (
                <li
                  key={o}
                  className="rounded-full border border-white/70 bg-white/50 px-2.5 py-1 text-[11px] text-muted"
                >
                  {o}
                </li>
              ))}
            </ul>
          </div>
        )}
      </section>

      <section className="glass rounded-[1.75rem] p-6">
        <h2 className="font-serif text-xl font-normal text-ink">Your answers, highlighted</h2>
        <ol className="mt-5 space-y-5">
          {result.highlights.map((h) => (
            <li key={h.sequence} className="border-t border-white/60 pt-4 first:border-t-0 first:pt-0">
              <div className="flex items-start gap-3">
                <span className="mt-0.5 font-mono text-xs font-semibold text-accent">{h.sequence}</span>
                <div className="min-w-0 flex-1">
                  <div className="flex items-start gap-3">
                    {h.media_url && (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={h.media_url}
                        alt={`Picture ${h.sequence}`}
                        className="h-14 w-18 shrink-0 rounded-lg object-cover"
                      />
                    )}
                    <p className="text-xs text-muted">
                      {h.stimulus_text}
                      {h.category && h.category !== "blank" && (
                        <span className="ml-2 rounded-full bg-white/60 px-2 py-0.5 text-[10px] uppercase">
                          {h.category}
                        </span>
                      )}
                    </p>
                  </div>
                  <p className="mt-2 text-sm leading-relaxed text-ink">
                    {h.sentences.map((s, i) => (
                      <span key={i} className={`${COLOR_STYLES[s.color].mark} rounded-sm px-0.5`}>
                        {s.text}
                        {i < h.sentences.length - 1 ? " " : ""}
                      </span>
                    ))}
                  </p>
                  {h.olqs.length > 0 && (
                    <p className="mt-2 text-xs text-emerald-700">✓ {h.olqs.join(" · ")}</p>
                  )}
                  {h.improvement && (
                    <p className="mt-1.5 text-xs leading-relaxed text-muted">
                      <span className="font-medium text-ink">Improve:</span> {h.improvement}
                    </p>
                  )}
                </div>
              </div>
            </li>
          ))}
        </ol>
      </section>
    </div>
  );
}

export default function PracticeAnalysisPage() {
  const params = useParams<{ analysisId: string }>();
  const analysisId = params.analysisId;
  const [analysis, setAnalysis] = useState<PracticeAnalysis | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [needsPro, setNeedsPro] = useState(false);
  const [downloading, setDownloading] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);
  const [slowPending, setSlowPending] = useState(false);

  useEffect(() => {
    let cancelled = false;
    let timer: number | undefined;
    let failures = 0;
    setError(null);
    async function load() {
      try {
        const data = await apiFetch<PracticeAnalysis>(`/api/v1/practice/analyses/${analysisId}`);
        if (cancelled) return;
        failures = 0;
        setAnalysis(data);
        setNeedsPro(false);
        setSlowPending(
          data.status === "pending" && Date.now() - new Date(data.created_at).getTime() > SLOW_PENDING_MS,
        );
        if (data.status === "pending") timer = window.setTimeout(load, POLL_MS);
      } catch (err) {
        if (cancelled) return;
        if (err instanceof ApiError && err.status === 402) {
          setNeedsPro(true);
          return;
        }
        const transient = !(err instanceof ApiError) || err.status === 0 || err.status >= 500;
        failures += 1;
        if (transient && failures <= MAX_POLL_FAILURES) {
          timer = window.setTimeout(load, POLL_MS * Math.min(failures + 1, 5));
          return;
        }
        setError(err instanceof ApiError ? err.message : "Could not load this analysis.");
      }
    }
    void load();
    return () => {
      cancelled = true;
      if (timer) window.clearTimeout(timer);
    };
  }, [analysisId, reloadKey]);

  async function handleDownload() {
    setDownloading(true);
    try {
      await downloadPracticePdf(analysisId);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Download failed.");
    } finally {
      setDownloading(false);
    }
  }

  const testType = analysis?.test_type || "";
  const slug = TEST_SLUGS[testType];

  return (
    <WorkspaceShell>
      <div className="animate-fade-up space-y-6">
        <Link
          href={slug ? `/practice/${slug}` : "/practice"}
          className="inline-flex items-center gap-1.5 text-xs font-medium text-muted hover:text-ink"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          {slug ? `${testType} dashboard` : "Practice"}
        </Link>

        {needsPro ? (
          <ProUpgradeCard
            title="Pro has ended. Renew to see this analysis."
            onActivated={() => setReloadKey((k) => k + 1)}
          />
        ) : error ? (
          <div className="glass rounded-[1.75rem] p-6">
            <p className="text-sm text-red-700">{error}</p>
            <button
              type="button"
              onClick={() => setReloadKey((k) => k + 1)}
              className="mt-4 inline-flex rounded-full border border-white/70 bg-white/60 px-4 py-2 text-xs font-medium text-ink hover:border-ink/30"
            >
              Try again
            </button>
          </div>
        ) : !analysis ? (
          <p className="text-sm text-muted">Loading...</p>
        ) : (
          <>
            <header className="glass flex flex-col gap-4 rounded-[1.75rem] p-6 sm:flex-row sm:items-end sm:justify-between">
              <div>
                <p className="font-mono text-xs text-muted">
                  {TEST_NAMES[testType]} ·{" "}
                  {new Date(analysis.created_at).toLocaleDateString("en-IN", {
                    day: "numeric",
                    month: "short",
                    year: "numeric",
                  })}
                </p>
                <h1 className="type-page mt-1 text-ink">
                  {testType}{" "}
                  {analysis.set_number
                    ? `Set ${analysis.set_number}`
                    : testType === "SDT"
                      ? "practice"
                      : "custom test"}
                </h1>
              </div>
              {analysis.status === "completed" && (
                <div className="flex flex-wrap gap-2">
                  {slug && (
                    <Link
                      href={`/practice/${slug}`}
                      className="inline-flex items-center gap-2 rounded-full border border-white/70 bg-white/60 px-4 py-2 text-xs font-medium text-ink hover:border-ink/30"
                    >
                      <BarChart3 className="h-3.5 w-3.5 text-accent" strokeWidth={1.75} />
                      Dashboard
                    </Link>
                  )}
                  <button
                    type="button"
                    onClick={handleDownload}
                    disabled={downloading}
                    className="inline-flex items-center gap-2 rounded-full bg-[#1f3522] px-4 py-2 text-xs font-medium text-white hover:bg-[#162718] disabled:opacity-60"
                  >
                    <Download className="h-3.5 w-3.5" strokeWidth={1.75} />
                    {downloading ? "Preparing PDF..." : "Download PDF"}
                  </button>
                </div>
              )}
            </header>

            {analysis.status === "pending" && (
              <div className="glass rounded-[1.75rem] p-8 text-center">
                <p className="font-serif text-xl text-ink">Marking your answers...</p>
                <p className="mt-2 text-sm text-muted">
                  {slowPending
                    ? "This is taking longer than usual. It is still running, and the page updates by itself. You can leave and open it later from your practice dashboard."
                    : "This usually takes under a minute. The page updates by itself."}
                </p>
              </div>
            )}
            {analysis.status === "failed" && (
              <div className="glass rounded-[1.75rem] p-8">
                <p className="text-sm text-red-700">
                  {analysis.error_message || "This analysis failed."}
                </p>
                <Link
                  href={
                    slug && analysis.set_number
                      ? `/tests/${slug}?mode=practice&set=${analysis.set_number}`
                      : "/practice"
                  }
                  className="mt-4 inline-flex text-xs font-medium text-accent underline"
                >
                  {analysis.set_number ? "Practise this set again" : "Back to practice"}
                </Link>
              </div>
            )}
            {analysis.status === "completed" && analysis.result && (
              <AnalysisBody result={analysis.result} />
            )}
          </>
        )}
      </div>
    </WorkspaceShell>
  );
}
