"use client";

import { useCallback, useEffect, useState } from "react";
import { ProfileDetailsForm, isProfileComplete } from "@/components/ProfileDetailsForm";
import { WorkspaceShell } from "@/components/WorkspaceShell";
import { API_BASE_URL, ApiError, apiFetch } from "@/lib/api";
import { useAuth } from "@/lib/auth";

interface OirBankSummary {
  source_pdf: string;
  total_pdf_pages: number;
  unique_sets: number;
  unique_pages: number;
  duplicate_pages_skipped: number;
  total_questions: number;
  answer_key_pages: number[];
}

interface OirAnswerKeySheet {
  page: number;
  filename: string;
  url: string;
}

interface OirSetMeta {
  set_number: number;
  title: string;
  source_header?: string | null;
  page_range: string;
  total_questions: number;
  total_minutes: number;
  booklet_1_count: number;
  booklet_2_count: number;
  booklet_1_minutes: number;
  booklet_2_minutes: number;
  has_verified_keys: boolean;
}

interface OirQuestion {
  id: string;
  number: number;
  booklet_number?: number;
  booklet: 1 | 2;
  page?: number | null;
  category: string;
  prompt: string;
  options: string[];
  image_url?: string | null;
  has_answer_key?: boolean;
}

interface OirSetDetail {
  set_number: number;
  title: string;
  source_header?: string | null;
  page_range: string;
  total_questions: number;
  total_minutes: number;
  booklet_1_minutes: number;
  booklet_2_minutes: number;
  marking: string;
  target_pace: string;
  has_verified_keys: boolean;
  booklet_1: OirQuestion[];
  booklet_2: OirQuestion[];
}

interface OirReviewItem extends OirQuestion {
  selected_index: number | null;
  correct_index: number | null;
  is_correct: boolean;
  explanation: string;
}

interface OirResult {
  set_number: number;
  title: string;
  page_range: string;
  total: number;
  graded_total: number;
  correct: number;
  incorrect: number;
  unanswered: number;
  ungraded: number;
  percentage: number;
  oir_band: string;
  band_note: string;
  category_breakdown: Array<{ category: string; correct: number; total: number }>;
  review: OirReviewItem[];
}

const OPTION_LETTERS = ["A", "B", "C", "D", "E"];

function resolveImageUrl(url?: string | null): string | null {
  if (!url) return null;
  if (url.startsWith("http://") || url.startsWith("https://")) return url;
  return `${API_BASE_URL}${url}`;
}

export default function ScreeningOirPage() {
  const { user, loading: authLoading } = useAuth();
  const profileComplete = isProfileComplete(user);

  const [summary, setSummary] = useState<OirBankSummary | null>(null);
  const [answerKeys, setAnswerKeys] = useState<OirAnswerKeySheet[]>([]);
  const [sets, setSets] = useState<OirSetMeta[]>([]);
  const [activeSet, setActiveSet] = useState<OirSetDetail | null>(null);
  const [qIdx, setQIdx] = useState(0);
  const [answers, setAnswers] = useState<Record<string, number>>({});
  const [marked, setMarked] = useState<Record<string, boolean>>({});
  const [visited, setVisited] = useState<Record<string, boolean>>({});
  const [secondsLeft, setSecondsLeft] = useState(0);
  const [result, setResult] = useState<OirResult | null>(null);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showEscPrompt, setShowEscPrompt] = useState(false);
  const [showAnswerKeys, setShowAnswerKeys] = useState(false);
  const [reviewFilter, setReviewFilter] = useState<"all" | "answered" | "unanswered" | "wrong">("all");

  useEffect(() => {
    apiFetch<{
      summary?: OirBankSummary;
      answer_keys?: OirAnswerKeySheet[];
      sets: OirSetMeta[];
    }>("/api/v1/screening/oir/sets")
      .then((d) => {
        setSummary(d.summary || null);
        setAnswerKeys(d.answer_keys || []);
        setSets(d.sets || []);
      })
      .catch((err) => setError(err instanceof ApiError ? err.message : "Could not load OIR sets."))
      .finally(() => setLoading(false));
  }, []);

  const submitSet = useCallback(
    async (setObj?: OirSetDetail, ansMap?: Record<string, number>) => {
      const target = setObj || activeSet;
      if (!target || submitting) return;
      setSubmitting(true);
      setError(null);
      try {
        const res = await apiFetch<OirResult>(
          `/api/v1/screening/oir/sets/${target.set_number}/submit`,
          {
            method: "POST",
            body: JSON.stringify({ answers: ansMap || answers }),
          },
        );
        if (typeof document !== "undefined" && document.fullscreenElement) {
          void document.exitFullscreen().catch(() => {});
        }
        setResult(res);
      } catch (err) {
        setError(err instanceof ApiError ? err.message : "Could not submit OIR test.");
      } finally {
        setSubmitting(false);
      }
    },
    [activeSet, answers, submitting],
  );

  // Active countdown timer
  useEffect(() => {
    if (!activeSet || result) return;
    const id = window.setInterval(() => {
      setSecondsLeft((prev) => {
        if (prev <= 1) {
          void submitSet();
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(id);
  }, [activeSet, result, submitSet]);

  const currentQuestions = activeSet ? activeSet.booklet_1 : [];
  const currentQ = currentQuestions[qIdx];

  // Block accidental back/unload during active test
  useEffect(() => {
    if (!activeSet || result) return;
    const prevHtmlOverscroll = document.documentElement.style.overscrollBehavior;
    const prevBodyOverscroll = document.body.style.overscrollBehavior;
    document.documentElement.style.overscrollBehavior = "none";
    document.body.style.overscrollBehavior = "none";

    window.history.pushState({ oirLock: true }, "", window.location.href);
    const onPopState = () => window.history.pushState({ oirLock: true }, "", window.location.href);
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = "";
    };
    const onFs = () => {
      if (!document.fullscreenElement) setShowEscPrompt(true);
    };
    const onEsc = (e: KeyboardEvent) => {
      if (e.key === "Escape") setShowEscPrompt(true);
    };
    window.addEventListener("popstate", onPopState);
    window.addEventListener("beforeunload", onBeforeUnload);
    document.addEventListener("fullscreenchange", onFs);
    window.addEventListener("keydown", onEsc);
    return () => {
      document.documentElement.style.overscrollBehavior = prevHtmlOverscroll;
      document.body.style.overscrollBehavior = prevBodyOverscroll;
      window.removeEventListener("popstate", onPopState);
      window.removeEventListener("beforeunload", onBeforeUnload);
      document.removeEventListener("fullscreenchange", onFs);
      window.removeEventListener("keydown", onEsc);
    };
  }, [activeSet, result]);

  useEffect(() => {
    if (!currentQ) return;
    setVisited((prev) => (prev[currentQ.id] ? prev : { ...prev, [currentQ.id]: true }));
  }, [currentQ]);

  useEffect(() => {
    if (!activeSet || result || !currentQ) return;
    function onKey(e: KeyboardEvent) {
      const k = e.key.toLowerCase();
      if (["a", "b", "c", "d", "e"].includes(k)) {
        const oi = ["a", "b", "c", "d", "e"].indexOf(k);
        if (oi < currentQ.options.length) {
          setAnswers((prev) => ({ ...prev, [currentQ.id]: oi }));
        }
      } else if (["1", "2", "3", "4", "5"].includes(k)) {
        const oi = Number(k) - 1;
        if (oi < currentQ.options.length) {
          setAnswers((prev) => ({ ...prev, [currentQ.id]: oi }));
        }
      } else if (k === "m") {
        setMarked((prev) => ({ ...prev, [currentQ.id]: !prev[currentQ.id] }));
      } else if (e.key === "ArrowRight") {
        setQIdx((i) => Math.min(currentQuestions.length - 1, i + 1));
      } else if (e.key === "ArrowLeft") {
        setQIdx((i) => Math.max(0, i - 1));
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [activeSet, result, currentQ, currentQuestions.length]);

  async function startSet(setNumber: number) {
    setError(null);
    setResult(null);
    setAnswers({});
    setMarked({});
    setVisited({});
    setQIdx(0);
    if (typeof document !== "undefined" && document.documentElement.requestFullscreen) {
      void document.documentElement.requestFullscreen().catch(() => {});
    }
    try {
      const data = await apiFetch<OirSetDetail>(`/api/v1/screening/oir/sets/${setNumber}`);
      setActiveSet(data);
      setSecondsLeft(data.total_minutes * 60);
    } catch (err) {
      if (typeof document !== "undefined" && document.fullscreenElement) {
        void document.exitFullscreen().catch(() => {});
      }
      setError(err instanceof ApiError ? err.message : "Could not load OIR test.");
    }
  }

  function exitOirToMenu() {
    setShowEscPrompt(false);
    if (typeof document !== "undefined" && document.fullscreenElement) {
      void document.exitFullscreen().catch(() => {});
    }
    setActiveSet(null);
    setResult(null);
    setAnswers({});
    setMarked({});
    setVisited({});
  }

  const mm = String(Math.floor(secondsLeft / 60)).padStart(2, "0");
  const ss = String(secondsLeft % 60).padStart(2, "0");

  // Full-screen exam mode
  if (activeSet && !result && currentQ) {
    const answeredCountTotal = currentQuestions.filter((q) => answers[q.id] !== undefined).length;
    const imgSrc = resolveImageUrl(currentQ.image_url);
    return (
      <div className="fixed inset-0 z-50 flex flex-col bg-[#f5f6f3] text-ink overscroll-none">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-hairline bg-white px-5 py-3.5 sm:px-8">
          <div>
            <p className="text-sm font-medium text-ink">
              {activeSet.title} · {activeSet.page_range}
            </p>
            <p className="text-xs text-muted tabular-nums">
              {answeredCountTotal}/{currentQuestions.length} answered · {activeSet.marking}
            </p>
          </div>
          <div className="flex items-center gap-2.5">
            <span className="rounded-full bg-accent px-4 py-1.5 text-sm font-semibold text-white tabular-nums">
              {mm}:{ss}
            </span>
            <button
              type="button"
              disabled={submitting}
              onClick={() => void submitSet()}
              className="rounded-full border border-hairline bg-white px-4 py-1.5 text-xs font-medium text-ink transition hover:bg-subtle disabled:opacity-60"
            >
              {submitting ? "Submitting..." : "Finish & review"}
            </button>
            <button
              type="button"
              onClick={exitOirToMenu}
              className="rounded-full border border-red-200 bg-red-50 px-4 py-1.5 text-xs font-medium text-red-700 transition hover:bg-red-100"
            >
              End
            </button>
          </div>
        </div>

        {showEscPrompt && (
          <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/60 p-4">
            <div className="w-full max-w-sm rounded-2xl border border-hairline bg-white p-6 text-ink shadow-2xl">
              <h3 className="font-serif text-xl font-normal">End OIR test?</h3>
              <p className="mt-2 text-xs text-muted">
                You exited full screen. Resume to continue, or end and return to the OIR sets.
              </p>
              <div className="mt-5 flex justify-end gap-2.5">
                <button
                  type="button"
                  onClick={() => {
                    setShowEscPrompt(false);
                    if (typeof document !== "undefined" && document.documentElement.requestFullscreen) {
                      void document.documentElement.requestFullscreen().catch(() => {});
                    }
                  }}
                  className="rounded-full border border-hairline px-4 py-1.5 text-xs font-medium text-ink hover:bg-subtle"
                >
                  Resume
                </button>
                <button
                  type="button"
                  onClick={exitOirToMenu}
                  className="rounded-full bg-accent px-4 py-1.5 text-xs font-medium text-white hover:bg-accent-hover"
                >
                  End test
                </button>
              </div>
            </div>
          </div>
        )}

        <div className="grid flex-1 overflow-y-auto lg:grid-cols-12">
          <main className="flex flex-col justify-between p-5 sm:p-8 lg:col-span-9">
            <div className="mx-auto grid w-full max-w-5xl gap-6 lg:grid-cols-12">
              {/* Scanned booklet page */}
              <div className="lg:col-span-7">
                {imgSrc ? (
                  <div className="overflow-hidden rounded-xl border border-hairline bg-white p-2 shadow-sm">
                    <div className="mb-1.5 flex items-center justify-between px-1 text-[11px] text-muted tabular-nums">
                      <span>Booklet page {currentQ.page}</span>
                      <span>Original Q{currentQ.booklet_number ?? currentQ.number}</span>
                    </div>
                    <img
                      src={imgSrc}
                      alt={`OIR booklet page ${currentQ.page}, question ${currentQ.number}`}
                      className="max-h-[68vh] w-full rounded-lg border border-hairline object-contain bg-white"
                    />
                  </div>
                ) : (
                  <div className="rounded-xl border border-hairline bg-white p-6 text-sm text-muted">
                    No scanned page image available for this item.
                  </div>
                )}
              </div>

              {/* Question prompt + Options */}
              <div className="flex flex-col justify-start space-y-5 lg:col-span-5">
                <div className="flex items-baseline justify-between gap-2">
                  <span className="text-sm font-semibold text-accent tabular-nums">
                    Q{currentQ.number} of {currentQuestions.length}
                  </span>
                  <span className="rounded-full bg-subtle px-2.5 py-0.5 text-[11px] text-muted">
                    {currentQ.category}
                  </span>
                </div>

                <p className="text-sm leading-relaxed text-ink">
                  {currentQ.prompt}
                </p>

                <div className="grid gap-2.5">
                  {currentQ.options.map((opt, oi) => {
                    const selected = answers[currentQ.id] === oi;
                    return (
                      <button
                        key={oi}
                        type="button"
                        onClick={() => setAnswers((prev) => ({ ...prev, [currentQ.id]: oi }))}
                        className={`flex items-center gap-3 rounded-xl border p-3.5 text-left transition ${
                          selected
                            ? "border-accent bg-accent text-white"
                            : "border-hairline bg-white text-ink hover:bg-subtle"
                        }`}
                      >
                        <span
                          className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full border text-xs font-semibold ${
                            selected
                              ? "border-white/50 bg-white/15 text-white"
                              : "border-hairline text-ink"
                          }`}
                        >
                          {OPTION_LETTERS[oi] ?? oi + 1}
                        </span>
                        <span className="text-xs sm:text-sm">{opt}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

            <div className="mx-auto mt-8 flex w-full max-w-5xl flex-wrap items-center justify-between gap-3 border-t border-hairline pt-4">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={qIdx === 0}
                  onClick={() => setQIdx((i) => Math.max(0, i - 1))}
                  className="rounded-full border border-hairline bg-white px-5 py-2 text-xs font-medium text-ink disabled:opacity-40"
                >
                  Previous
                </button>
                <button
                  type="button"
                  onClick={() => setMarked((prev) => ({ ...prev, [currentQ.id]: !prev[currentQ.id] }))}
                  className={`rounded-full border px-4 py-2 text-xs font-medium transition ${
                    marked[currentQ.id]
                      ? "border-amber-500 bg-amber-500 text-white"
                      : "border-amber-300 bg-amber-50 text-amber-900 hover:bg-amber-100"
                  }`}
                >
                  {marked[currentQ.id] ? "Unmark review" : "Mark for review"}
                </button>
              </div>
              <button
                type="button"
                onClick={() => {
                  if (qIdx < currentQuestions.length - 1) setQIdx((i) => i + 1);
                  else void submitSet();
                }}
                className="rounded-full bg-accent px-6 py-2 text-xs font-medium text-white hover:bg-accent-hover"
              >
                {qIdx < currentQuestions.length - 1 ? "Next question" : "Submit test"}
              </button>
            </div>
          </main>

          <aside className="border-t border-hairline bg-white p-5 lg:col-span-3 lg:border-l lg:border-t-0">
            <p className="mb-3 text-xs font-semibold text-ink">
              OMR Sheet · {currentQuestions.length} Qs
            </p>
            <div className="grid max-h-[60vh] grid-cols-10 gap-1.5 overflow-y-auto pr-1 lg:grid-cols-5">
              {currentQuestions.map((q, idx) => {
                const isCurr = idx === qIdx;
                const isMarked = Boolean(marked[q.id]);
                const isDone = answers[q.id] !== undefined;
                const isVisited = Boolean(visited[q.id]);
                const tone = isMarked
                  ? "bg-amber-500 text-white"
                  : isDone
                    ? "bg-emerald-600 text-white"
                    : isVisited
                      ? "border border-red-200 bg-red-100 text-red-800"
                      : "bg-subtle text-muted hover:text-ink";
                return (
                  <button
                    key={q.id}
                    type="button"
                    onClick={() => setQIdx(idx)}
                    className={`h-8 rounded-md text-[11px] font-medium tabular-nums transition ${tone} ${
                      isCurr ? "ring-2 ring-accent ring-offset-1" : ""
                    }`}
                  >
                    {q.number}
                  </button>
                );
              })}
            </div>

            <p className="mt-4 text-[11px] text-muted">
              Shortcuts: 1–4 or A–D select, M mark for review, arrow keys move.
            </p>
          </aside>
        </div>
      </div>
    );
  }

  return (
    <WorkspaceShell mainClassName="mx-auto w-full max-w-5xl flex-1 px-5 py-8 sm:px-8 sm:py-10">
      <div className="animate-fade-up space-y-8">
        <section className="glass rounded-[1.75rem] p-7 sm:p-9">
          <h1 className="type-page text-ink">OIR</h1>
          <p className="mt-2.5 max-w-2xl text-[15px] leading-relaxed text-muted">
            Officer Intelligence Rating sets built directly from the original scanned booklet (
            {summary?.source_pdf || "All original oir.pdf"}), split into separate tests wherever the
            question numbering ends and restarts.
          </p>
        </section>

        {error && (
          <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
            {error}
          </div>
        )}

        {!authLoading && user && !profileComplete && <ProfileDetailsForm />}

        {!authLoading && user && profileComplete && !result && (
          <div className="space-y-6">
            {summary && (
              <section className="glass overflow-hidden rounded-2xl">
                <div className="grid divide-y divide-hairline sm:grid-cols-4 sm:divide-x sm:divide-y-0">
                  <div className="px-6 py-4">
                    <p className="text-xs text-muted">OIR sets</p>
                    <p className="mt-1 text-2xl font-medium text-ink tabular-nums">
                      {summary.unique_sets}
                    </p>
                  </div>
                  <div className="px-6 py-4">
                    <p className="text-xs text-muted">Indexed questions</p>
                    <p className="mt-1 text-2xl font-medium text-ink tabular-nums">
                      {summary.total_questions}
                    </p>
                  </div>
                  <div className="px-6 py-4">
                    <p className="text-xs text-muted">Unique booklet pages</p>
                    <p className="mt-1 text-2xl font-medium text-ink tabular-nums">
                      {summary.unique_pages}
                      <span className="ml-1.5 text-xs font-normal text-muted">
                        / {summary.total_pdf_pages}
                      </span>
                    </p>
                  </div>
                  <div className="px-6 py-4">
                    <p className="text-xs text-muted">Duplicates skipped</p>
                    <p className="mt-1 text-2xl font-medium text-ink tabular-nums">
                      {summary.duplicate_pages_skipped}
                    </p>
                  </div>
                </div>
                {answerKeys.length > 0 && (
                  <div className="flex flex-wrap items-center justify-between gap-3 border-t border-hairline bg-subtle px-6 py-3">
                    <p className="text-xs text-muted">
                      Includes {answerKeys.length} original scanned Answer Key sheet(s) from the booklet.
                    </p>
                    <button
                      type="button"
                      onClick={() => setShowAnswerKeys((v) => !v)}
                      className="rounded-full border border-hairline bg-white px-4 py-1 text-xs font-medium text-ink hover:bg-subtle"
                    >
                      {showAnswerKeys ? "Hide answer keys" : "View answer key sheets"}
                    </button>
                  </div>
                )}
              </section>
            )}

            {showAnswerKeys && answerKeys.length > 0 && (
              <section className="glass space-y-4 rounded-2xl p-6">
                <h2 className="font-serif text-lg font-normal text-ink">
                  Original Scanned Answer Key Sheets
                </h2>
                <div className="grid gap-4 sm:grid-cols-2">
                  {answerKeys.map((ak) => {
                    const url = resolveImageUrl(ak.url);
                    return (
                      <div key={ak.filename} className="overflow-hidden rounded-xl border border-hairline bg-white p-2">
                        <p className="mb-1.5 px-1 text-xs font-medium text-muted tabular-nums">
                          Booklet page {ak.page}
                        </p>
                        {url && (
                          <img
                            src={url}
                            alt={`OIR Answer Key page ${ak.page}`}
                            className="w-full rounded-lg border border-hairline object-contain"
                          />
                        )}
                      </div>
                    );
                  })}
                </div>
              </section>
            )}

            <div className="grid gap-4 sm:grid-cols-2">
              {loading && <p className="text-sm text-muted">Loading OIR sets...</p>}
              {sets.map((s) => (
                <div
                  key={s.set_number}
                  className="glass flex items-center justify-between gap-4 rounded-2xl px-6 py-5"
                >
                  <div>
                    <h2 className="font-serif text-lg font-normal text-ink">{s.title}</h2>
                    <p className="mt-0.5 text-xs text-muted tabular-nums">
                      {s.total_questions} Qs · {s.total_minutes} min · {s.page_range}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => void startSet(s.set_number)}
                    className="shrink-0 rounded-full bg-accent px-5 py-2 text-xs font-medium text-white transition hover:bg-accent-hover"
                  >
                    Start
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}

        {result && (
          <div className="space-y-6">
            <section className="glass divide-y divide-hairline rounded-2xl">
              <div className="flex flex-wrap items-baseline justify-between gap-4 px-6 py-6 sm:px-8">
                <div>
                  <p className="text-xs text-muted">{result.title} · {result.page_range}</p>
                  <h2 className="font-serif text-3xl font-normal text-ink">{result.oir_band}</h2>
                  <p className="mt-1 text-sm text-muted">{result.band_note}</p>
                </div>
                {result.graded_total > 0 ? (
                  <p className="text-2xl font-medium text-accent tabular-nums">
                    {result.correct}/{result.graded_total} ({result.percentage}%)
                  </p>
                ) : (
                  <p className="text-lg font-medium text-accent tabular-nums">
                    {result.ungraded}/{result.total} answered
                  </p>
                )}
              </div>
              <div className="flex flex-wrap items-center justify-between gap-3 px-6 py-4 sm:px-8">
                <p className="text-xs text-muted tabular-nums">
                  {result.graded_total > 0
                    ? `Correct: ${result.correct} · Incorrect: ${result.incorrect} · Unanswered: ${result.unanswered}`
                    : `Recorded: ${result.ungraded} · Unanswered: ${result.unanswered}`}
                </p>
                <div className="flex items-center gap-2">
                  {answerKeys.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setShowAnswerKeys((v) => !v)}
                      className="rounded-full border border-hairline bg-white px-4 py-2 text-xs font-medium text-ink hover:bg-subtle"
                    >
                      {showAnswerKeys ? "Hide answer keys" : "View answer keys"}
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      setResult(null);
                      setActiveSet(null);
                    }}
                    className="rounded-full bg-accent px-5 py-2 text-xs font-medium text-white hover:bg-accent-hover"
                  >
                    Take another OIR
                  </button>
                </div>
              </div>
            </section>

            {showAnswerKeys && answerKeys.length > 0 && (
              <section className="glass grid gap-4 rounded-2xl p-6 sm:grid-cols-2">
                {answerKeys.map((ak) => {
                  const url = resolveImageUrl(ak.url);
                  return (
                    <div key={ak.filename} className="overflow-hidden rounded-xl border border-hairline bg-white p-2">
                      <p className="mb-1 text-xs text-muted tabular-nums">Answer Key page {ak.page}</p>
                      {url && <img src={url} alt={`Answer Key page ${ak.page}`} className="w-full rounded-lg object-contain" />}
                    </div>
                  );
                })}
              </section>
            )}

            {(() => {
              const filtered = result.review.filter((r) => {
                if (reviewFilter === "answered") return r.selected_index !== null;
                if (reviewFilter === "unanswered") return r.selected_index === null;
                if (reviewFilter === "wrong") return r.has_answer_key && !r.is_correct && r.selected_index !== null;
                return true;
              });
              return (
                <section className="glass rounded-2xl p-6 sm:p-8">
                  <div className="flex flex-wrap items-center justify-between gap-3 border-b border-hairline pb-4">
                    <h3 className="font-serif text-xl font-normal text-ink">Response review</h3>
                    <div className="flex flex-wrap gap-1.5 text-[11px]">
                      {(
                        [
                          ["all", `All (${result.total})`],
                          ["answered", `Answered (${result.total - result.unanswered})`],
                          ["unanswered", `Unanswered (${result.unanswered})`],
                        ] as const
                      ).map(([key, label]) => (
                        <button
                          key={key}
                          type="button"
                          onClick={() => setReviewFilter(key)}
                          className={`rounded-full px-3 py-1 font-medium tabular-nums transition ${
                            reviewFilter === key ? "bg-ink text-white" : "bg-subtle text-muted hover:text-ink"
                          }`}
                        >
                          {label}
                        </button>
                      ))}
                    </div>
                  </div>

                  <ol className="mt-3 divide-y divide-hairline">
                    {filtered.map((r) => {
                      const isSkipped = r.selected_index === null;
                      const badgeClass = r.is_correct
                        ? "bg-emerald-50 text-emerald-800 border-emerald-200"
                        : isSkipped
                          ? "bg-subtle text-muted border-hairline"
                          : !r.has_answer_key
                            ? "bg-amber-50 text-amber-800 border-amber-200"
                            : "bg-red-50 text-red-700 border-red-200";
                      const badgeLabel = r.is_correct
                        ? "Correct"
                        : isSkipped
                          ? "Skipped"
                          : !r.has_answer_key
                            ? "Recorded"
                            : "Wrong";
                      return (
                        <li key={r.id} className="space-y-2 py-4">
                          <div className="flex items-start justify-between gap-3">
                            <p className="text-sm font-medium leading-snug text-ink">
                              <span className="mr-2 text-xs font-normal text-muted tabular-nums">
                                Q{r.number} · p.{r.page}
                              </span>
                              {r.prompt}
                            </p>
                            <span className={`shrink-0 rounded-full border px-2.5 py-0.5 text-[10px] font-medium ${badgeClass}`}>
                              {badgeLabel}
                            </span>
                          </div>
                          <div className="flex flex-wrap items-center gap-x-5 gap-y-1 text-xs text-muted">
                            <span>
                              Your answer:{" "}
                              <span className="font-medium text-ink">
                                {isSkipped ? "Unanswered" : r.options[r.selected_index!]}
                              </span>
                            </span>
                            {r.has_answer_key && r.correct_index !== null && (
                              <span>
                                Correct:{" "}
                                <span className="font-medium text-emerald-700">
                                  {r.options[r.correct_index]}
                                </span>
                              </span>
                            )}
                          </div>
                        </li>
                      );
                    })}
                  </ol>
                </section>
              );
            })()}
          </div>
        )}
      </div>
    </WorkspaceShell>
  );
}
