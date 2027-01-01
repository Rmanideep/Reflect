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

function rewriteStorageKey(analysisId: string): string {
  return `reflect_practice_rewrite_${analysisId}`;
}

function AnalysisBody({
  result,
  analysisId,
  previous,
  nextHref,
  againHref,
}: {
  result: AnalysisResult;
  analysisId: string;
  previous: PracticeAnalysis["previous"];
  nextHref: string | null;
  againHref: string;
}) {
  const flaggedItems = new Set(result.flags.flatMap((flag) => flag.items));
  const rewriteItems = result.highlights.filter(
    (h) => h.color === "red" || h.color === "yellow" || flaggedItems.has(h.sequence),
  );
  const [rewrites, setRewrites] = useState<Record<number, string>>({});
  const [savedNote, setSavedNote] = useState<string | null>(null);

  useEffect(() => {
    try {
      const raw = window.localStorage.getItem(rewriteStorageKey(analysisId));
      if (raw) setRewrites(JSON.parse(raw) as Record<number, string>);
    } catch {
      setRewrites({});
    }
  }, [analysisId]);

  function saveRewrites() {
    window.localStorage.setItem(rewriteStorageKey(analysisId), JSON.stringify(rewrites));
    setSavedNote("Rewrites saved on this device. Compare them with the marked answers above.");
  }

  const currentGreen = result.counts.green ?? 0;
  const previousGreen = previous?.counts.green ?? 0;
  const currentRed = result.counts.red ?? 0;
  const previousRed = previous?.counts.red ?? 0;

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
        {previous && (
          <p className="mt-3 text-sm leading-relaxed text-ink">
            Compared with your last attempt of this set: practical answers {previousGreen} → {currentGreen},
            needs-work answers {previousRed} → {currentRed}.
          </p>
        )}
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
                    <p className="mt-2 text-xs text-emerald-700">
                      <span className="font-medium">OLQs:</span> {h.olqs.join(" · ")}
                    </p>
                  )}
                  {h.improvement && (
                    <p className="mt-1.5 text-xs leading-relaxed text-muted">
                      <span className="font-medium text-ink">
                        {result.test_type === "WAT" || result.test_type === "SRT"
                          ? "Suggestion:"
                          : "Improvement:"}
                      </span>{" "}
                      {h.improvement}
                    </p>
                  )}
                </div>
              </div>
            </li>
          ))}
        </ol>
      </section>

      {rewriteItems.length > 0 && (
        <section className="glass rounded-[1.75rem] p-6">
          <h2 className="font-serif text-xl font-normal text-ink">Rewrite the answers that need work</h2>
          <p className="mt-1 text-sm text-muted">
            Write a stronger version beside the marked answer. Keep the same situation, and make the action practical.
          </p>
          <ol className="mt-5 space-y-5">
            {rewriteItems.map((h) => (
              <li key={h.sequence} className="border-t border-white/60 pt-4 first:border-t-0 first:pt-0">
                <p className="text-xs text-muted">
                  {h.sequence}. {h.stimulus_text}
                </p>
                <p className="mt-2 text-sm leading-relaxed text-ink">{h.response_text || "Skipped"}</p>
                {h.improvement && (
                  <p className="mt-1.5 text-xs leading-relaxed text-muted">{h.improvement}</p>
                )}
                <textarea
                  aria-label={`Rewrite answer ${h.sequence}`}
                  rows={result.test_type === "TAT" || result.test_type === "SDT" ? 5 : 2}
                  value={rewrites[h.sequence] ?? ""}
                  onChange={(e) =>
                    setRewrites((prev) => ({ ...prev, [h.sequence]: e.target.value }))
                  }
                  placeholder="Write the improved answer here"
                  className="field mt-2 text-sm leading-relaxed"
                />
                {(rewrites[h.sequence] || "").trim() && (
                  <p className="mt-2 text-xs text-accent">
                    Rewrite saved in the box. Read it against the original before the next set.
                  </p>
                )}
              </li>
            ))}
          </ol>
          <div className="mt-5 flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={saveRewrites}
              className="rounded-full bg-[#1f3522] px-4 py-2 text-xs font-medium text-white hover:bg-[#162718]"
            >
              Save rewrites
            </button>
            {savedNote && <p className="text-xs text-accent">{savedNote}</p>}
          </div>
        </section>
      )}

      <section className="glass flex flex-wrap items-center justify-between gap-3 rounded-[1.75rem] p-6">
        <p className="text-sm text-ink">Take the next step while this feedback is fresh.</p>
        <div className="flex flex-wrap gap-2">
          <Link
            href={againHref}
            className="rounded-full border border-white/70 bg-white/60 px-4 py-2 text-xs font-medium text-ink hover:border-ink/30"
          >
            Practise this set again
          </Link>
          {nextHref && (
            <Link
              href={nextHref}
              className="rounded-full bg-[#1f3522] px-4 py-2 text-xs font-medium text-white hover:bg-[#162718]"
            >
              Next set
            </Link>
          )}
        </div>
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

  useEffect(() => {
    let cancelled = false;
    let timer: number | undefined;
    let waitingVisibility = false;
    async function load() {
      if (document.visibilityState !== "visible") {
        waitingVisibility = true;
        return;
      }
      waitingVisibility = false;
      try {
        const data = await apiFetch<PracticeAnalysis>(`/api/v1/practice/analyses/${analysisId}`);
        if (cancelled) return;
        setAnalysis(data);
        setNeedsPro(false);
        if (data.status === "pending") timer = window.setTimeout(load, POLL_MS);
      } catch (err) {
        if (cancelled) return;
        if (err instanceof ApiError && err.status === 402) setNeedsPro(true);
        else setError(err instanceof ApiError ? err.message : "Could not load this analysis.");
      }
    }
    const onVis = () => {
      if (waitingVisibility && document.visibilityState === "visible") {
        void load();
      }
    };
    document.addEventListener("visibilitychange", onVis);
    void load();
    return () => {
      cancelled = true;
      document.removeEventListener("visibilitychange", onVis);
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
          <p className="glass rounded-[1.75rem] p-6 text-sm text-red-700">{error}</p>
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
                  This usually takes under a minute. The page updates by itself.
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
              <AnalysisBody
                result={analysis.result}
                analysisId={analysis.analysis_id}
                previous={analysis.previous}
                againHref={
                  slug && analysis.set_number
                    ? `/tests/${slug}?mode=practice&set=${analysis.set_number}`
                    : "/practice"
                }
                nextHref={
                  slug && analysis.set_number
                    ? `/tests/${slug}?mode=practice&set=${analysis.set_number + 1}`
                    : null
                }
              />
            )}
          </>
        )}
      </div>
    </WorkspaceShell>
  );
}
