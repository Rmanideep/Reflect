"use client";

import { useCallback, useEffect, useState } from "react";
import { ProfileDetailsForm, isProfileComplete } from "@/components/ProfileDetailsForm";
import { WorkspaceShell } from "@/components/WorkspaceShell";
import { ApiError, apiFetch } from "@/lib/api";
import { useAuth } from "@/lib/auth";

interface OirSetMeta {
  set_number: number;
  title: string;
  total_questions: number;
  total_minutes: number;
}

interface OirQuestion {
  id: string;
  number: number;
  category: string;
  prompt: string;
  options: string[];
}

interface OirSetDetail {
  set_number: number;
  title: string;
  total_questions: number;
  total_minutes: number;
  booklet_1: OirQuestion[];
}

interface OirReviewItem extends OirQuestion {
  selected_index: number | null;
  correct_index: number | null;
  is_correct: boolean;
}

interface OirResult {
  set_number: number;
  title: string;
  total: number;
  correct: number;
  incorrect: number;
  unanswered: number;
  percentage: number;
  oir_band: string;
  band_note: string;
  review: OirReviewItem[];
}

const OPTION_LETTERS = ["A", "B", "C", "D"];

export default function ScreeningOirPage() {
  const { user, loading: authLoading } = useAuth();
  const profileComplete = isProfileComplete(user);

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
  const [reviewFilter, setReviewFilter] = useState<"all" | "wrong" | "unanswered" | "correct">("all");

  useEffect(() => {
    apiFetch<{ sets: OirSetMeta[] }>("/api/v1/screening/oir/sets")
      .then((d) => setSets(d.sets || []))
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
      if (["a", "b", "c", "d"].includes(k)) {
        setAnswers((prev) => ({ ...prev, [currentQ.id]: ["a", "b", "c", "d"].indexOf(k) }));
      } else if (["1", "2", "3", "4"].includes(k)) {
        setAnswers((prev) => ({ ...prev, [currentQ.id]: Number(k) - 1 }));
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
    setReviewFilter("all");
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
    const answeredCount = currentQuestions.filter((q) => answers[q.id] !== undefined).length;
    return (
      <div className="fixed inset-0 z-50 flex flex-col bg-[#f5f6f3] text-ink overscroll-none">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-hairline bg-white px-5 py-3.5 sm:px-8">
          <div>
            <p className="text-sm font-medium text-ink">{activeSet.title}</p>
            <p className="text-xs text-muted tabular-nums">
              {answeredCount}/{currentQuestions.length} answered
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
              {submitting ? "Submitting..." : "Submit"}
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
          <main className="flex flex-col justify-between p-6 sm:p-10 lg:col-span-9">
            <div className="mx-auto w-full max-w-2xl space-y-6">
              <div className="flex items-baseline justify-between gap-2">
                <span className="text-sm font-semibold text-accent tabular-nums">
                  Q{currentQ.number} of {currentQuestions.length}
                </span>
                <span className="text-xs text-muted">{currentQ.category}</span>
              </div>

              <h2 className="text-lg font-medium leading-relaxed text-ink sm:text-xl">
                {currentQ.prompt}
              </h2>

              <div className="grid gap-3 sm:grid-cols-2">
                {currentQ.options.map((opt, oi) => {
                  const selected = answers[currentQ.id] === oi;
                  return (
                    <button
                      key={oi}
                      type="button"
                      onClick={() => setAnswers((prev) => ({ ...prev, [currentQ.id]: oi }))}
                      className={`flex items-center gap-4 rounded-xl border p-4 text-left transition ${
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
                        {OPTION_LETTERS[oi]}
                      </span>
                      <span className="text-sm">{opt}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="mx-auto mt-10 flex w-full max-w-2xl flex-wrap items-center justify-between gap-3 border-t border-hairline pt-4">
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
                  {marked[currentQ.id] ? "Unmark" : "Mark"}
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
                {qIdx < currentQuestions.length - 1 ? "Next" : "Submit"}
              </button>
            </div>
          </main>

          <aside className="border-t border-hairline bg-white p-5 lg:col-span-3 lg:border-l lg:border-t-0">
            <p className="mb-3 text-xs font-semibold text-ink">OMR Sheet</p>
            <div className="grid grid-cols-10 gap-1.5 lg:grid-cols-5">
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
          <p className="mt-2 max-w-xl text-[15px] leading-relaxed text-muted">
            Officer Intelligence Rating · Timed reasoning sets.
          </p>
        </section>

        {error && (
          <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
            {error}
          </div>
        )}

        {!authLoading && user && !profileComplete && <ProfileDetailsForm />}

        {!authLoading && user && profileComplete && !result && (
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
                    {s.total_questions} MCQs · {s.total_minutes} min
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
        )}

        {result && (
          <div className="space-y-6">
            <section className="glass divide-y divide-hairline rounded-2xl">
              <div className="flex flex-wrap items-baseline justify-between gap-4 px-6 py-6 sm:px-8">
                <div>
                  <h2 className="font-serif text-3xl font-normal text-ink">{result.oir_band}</h2>
                  <p className="mt-1 text-sm text-muted">{result.band_note}</p>
                </div>
                <p className="text-2xl font-medium text-accent tabular-nums">
                  {result.correct}/{result.total} ({result.percentage}%)
                </p>
              </div>
              <div className="flex flex-wrap items-center justify-between gap-3 px-6 py-4 sm:px-8">
                <p className="text-xs text-muted tabular-nums">
                  Correct: {result.correct} · Wrong: {result.incorrect} · Unanswered: {result.unanswered}
                </p>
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
            </section>

            {(() => {
              const filtered = result.review.filter((r) => {
                if (reviewFilter === "wrong") return !r.is_correct && r.selected_index !== null;
                if (reviewFilter === "unanswered") return r.selected_index === null;
                if (reviewFilter === "correct") return r.is_correct;
                return true;
              });
              return (
                <section className="glass rounded-2xl p-6 sm:p-8">
                  <div className="flex flex-wrap items-center justify-between gap-3 border-b border-hairline pb-4">
                    <h3 className="font-serif text-xl font-normal text-ink">Review</h3>
                    <div className="flex flex-wrap gap-1.5 text-[11px]">
                      {(
                        [
                          ["all", `All (${result.total})`],
                          ["wrong", `Wrong (${result.incorrect})`],
                          ["unanswered", `Unanswered (${result.unanswered})`],
                          ["correct", `Correct (${result.correct})`],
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
                          : "bg-red-50 text-red-700 border-red-200";
                      const badgeLabel = r.is_correct ? "Correct" : isSkipped ? "Skipped" : "Wrong";
                      return (
                        <li key={r.id} className="space-y-1.5 py-4">
                          <div className="flex items-start justify-between gap-3">
                            <p className="text-sm font-medium leading-snug text-ink">
                              <span className="mr-2 text-xs font-normal text-muted tabular-nums">
                                Q{r.number}
                              </span>
                              {r.prompt}
                            </p>
                            <span
                              className={`shrink-0 rounded-full border px-2.5 py-0.5 text-[10px] font-medium ${badgeClass}`}
                            >
                              {badgeLabel}
                            </span>
                          </div>
                          {!r.is_correct && r.correct_index !== null && (
                            <p className="text-xs text-muted">
                              Correct answer:{" "}
                              <span className="font-medium text-emerald-700">
                                {OPTION_LETTERS[r.correct_index]}) {r.options[r.correct_index]}
                              </span>
                            </p>
                          )}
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
