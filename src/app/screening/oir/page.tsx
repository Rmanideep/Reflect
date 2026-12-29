"use client";

import { useCallback, useEffect, useState } from "react";
import { NonVerbalSvg, VisualSpec } from "@/components/NonVerbalSvg";
import { ProfileDetailsForm, isProfileComplete } from "@/components/ProfileDetailsForm";
import { WorkspaceShell } from "@/components/WorkspaceShell";
import { ApiError, apiFetch } from "@/lib/api";
import { useAuth } from "@/lib/auth";

interface OirSetMeta {
  set_number: number;
  title: string;
  difficulty: string;
  total_questions: number;
  total_minutes: number;
  booklet_1_count: number;
  booklet_2_count: number;
  booklet_1_minutes: number;
  booklet_2_minutes: number;
}

interface OirQuestion {
  id: string;
  number: number;
  booklet: 1 | 2;
  category: string;
  prompt: string;
  options: string[];
  prompt_visuals?: VisualSpec[];
  option_visuals?: VisualSpec[];
}

interface OirSetDetail {
  set_number: number;
  title: string;
  difficulty: string;
  total_questions: number;
  total_minutes: number;
  booklet_1_minutes: number;
  booklet_2_minutes: number;
  marking: string;
  target_pace: string;
  booklet_1: OirQuestion[];
  booklet_2: OirQuestion[];
}

interface OirReviewItem extends OirQuestion {
  selected_index: number | null;
  correct_index: number;
  is_correct: boolean;
  explanation: string;
}

interface OirAttemptSummary {
  attempt_id: string;
  set_number: number;
  title: string;
  difficulty: string;
  total: number;
  correct: number;
  incorrect: number;
  unanswered: number;
  booklet_1_score: number;
  booklet_1_total: number;
  booklet_2_score: number;
  booklet_2_total: number;
  percentage: number;
  oir_band: string;
  band_note: string;
  duration_seconds: number | null;
  created_at: string | null;
}

interface OirResult extends OirAttemptSummary {
  answers?: Record<string, number>;
  category_breakdown: Array<{ category: string; correct: number; total: number }>;
  review: OirReviewItem[];
}

const SEQUENCE_CATEGORIES = new Set([
  "Figure Rotation",
  "Dual-Rule Series",
  "Dot Progression",
  "Shading & Shape Series",
  "Shape Series",
  "Position Shift",
  "Shading & Rotation",
]);

function difficultyBadgeClass(diff: string): string {
  if (diff === "Hard") return "border-red-200 bg-red-50 text-red-700";
  if (diff.includes("Hard")) return "border-amber-200 bg-amber-50 text-amber-800";
  return "border-accent/25 bg-accent/5 text-accent";
}

function formatDuration(seconds: number | null | undefined): string {
  if (!seconds || seconds <= 0) return "—";
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return `${m}m ${String(s).padStart(2, "0")}s`;
}

function formatAttemptDate(iso: string | null | undefined): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleString("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

const OPTION_LETTERS = ["A", "B", "C", "D"];

export default function ScreeningOirPage() {
  const { user, loading: authLoading } = useAuth();
  const profileComplete = isProfileComplete(user);

  const [sets, setSets] = useState<OirSetMeta[]>([]);
  const [attempts, setAttempts] = useState<OirAttemptSummary[]>([]);
  const [loadingAttempt, setLoadingAttempt] = useState(false);
  const [startedAtMs, setStartedAtMs] = useState<number | null>(null);
  const [activeSet, setActiveSet] = useState<OirSetDetail | null>(null);
  const [booklet, setBooklet] = useState<1 | 2>(1);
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
  const [reviewFilter, setReviewFilter] = useState<"all" | "correct" | "wrong" | "unanswered">("all");
  const [reviewBooklet, setReviewBooklet] = useState<0 | 1 | 2>(0);

  const loadAttempts = useCallback(async () => {
    try {
      const d = await apiFetch<{ attempts: OirAttemptSummary[] }>("/api/v1/screening/oir/attempts");
      setAttempts(d.attempts || []);
    } catch {
      // Keep UI usable even if attempts endpoint fails transiently
    }
  }, []);

  const openSavedAttempt = useCallback(async (attemptId: string, syncUrl = true) => {
    setLoadingAttempt(true);
    setError(null);
    setReviewFilter("all");
    setReviewBooklet(0);
    try {
      const detail = await apiFetch<OirResult>(`/api/v1/screening/oir/attempts/${attemptId}`);
      setActiveSet(null);
      setResult(detail);
      if (syncUrl && typeof window !== "undefined") {
        const url = new URL(window.location.href);
        url.searchParams.set("attempt", attemptId);
        window.history.replaceState(null, "", url.toString());
      }
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not load saved OIR attempt.");
    } finally {
      setLoadingAttempt(false);
    }
  }, []);

  useEffect(() => {
    Promise.all([
      apiFetch<{ sets: OirSetMeta[] }>("/api/v1/screening/oir/sets")
        .then((d) => setSets(d.sets || [])),
      loadAttempts(),
    ])
      .catch((err) => setError(err instanceof ApiError ? err.message : "Could not load OIR sets."))
      .finally(() => setLoading(false));
  }, [loadAttempts]);

  // Restore saved completed test if ?attempt=<id> is in URL (survives reload/share)
  useEffect(() => {
    if (typeof window === "undefined") return;
    const attemptId = new URLSearchParams(window.location.search).get("attempt");
    if (attemptId) {
      void openSavedAttempt(attemptId, false);
    }
  }, [openSavedAttempt]);

  const submitSet = useCallback(
    async (setObj?: OirSetDetail, ansMap?: Record<string, number>) => {
      const target = setObj || activeSet;
      if (!target || submitting) return;
      setSubmitting(true);
      setError(null);
      const durationSeconds = startedAtMs
        ? Math.max(0, Math.round((Date.now() - startedAtMs) / 1000))
        : null;
      try {
        const res = await apiFetch<OirResult>(
          `/api/v1/screening/oir/sets/${target.set_number}/submit`,
          {
            method: "POST",
            body: JSON.stringify({
              answers: ansMap || answers,
              duration_seconds: durationSeconds,
            }),
          },
        );
        if (typeof document !== "undefined" && document.fullscreenElement) {
          void document.exitFullscreen().catch(() => {});
        }
        setResult(res);
        setReviewFilter("all");
        setReviewBooklet(0);
        if (res.attempt_id && typeof window !== "undefined") {
          const url = new URL(window.location.href);
          url.searchParams.set("attempt", res.attempt_id);
          window.history.replaceState(null, "", url.toString());
        }
        void loadAttempts();
      } catch (err) {
        setError(err instanceof ApiError ? err.message : "Could not score OIR test.");
      } finally {
        setSubmitting(false);
      }
    },
    [activeSet, answers, loadAttempts, startedAtMs, submitting],
  );

  // Back-to-back booklet timers (no break between Booklet 1 and Booklet 2)
  useEffect(() => {
    if (!activeSet || result) return;
    const id = window.setInterval(() => {
      setSecondsLeft((prev) => {
        if (prev <= 1) {
          if (booklet === 1) {
            setBooklet(2);
            setQIdx(0);
            return activeSet.booklet_2_minutes * 60;
          }
          void submitSet();
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(id);
  }, [activeSet, result, booklet, submitSet]);

  const currentQuestions = activeSet
    ? booklet === 1
      ? activeSet.booklet_1
      : activeSet.booklet_2
    : [];
  const currentQ = currentQuestions[qIdx];

  // Block Back, horizontal trackpad swipe-back, overscroll pull, and unload during an active OIR test
  useEffect(() => {
    if (!activeSet || result) return;
    const prevHtmlOverscroll = document.documentElement.style.overscrollBehavior;
    const prevBodyOverscroll = document.body.style.overscrollBehavior;
    document.documentElement.style.overscrollBehavior = "none";
    document.body.style.overscrollBehavior = "none";

    window.history.pushState({ oirLock: true }, "", window.location.href);
    const onPopState = () => {
      window.history.pushState({ oirLock: true }, "", window.location.href);
    };
    const onWheel = (e: WheelEvent) => {
      if (Math.abs(e.deltaX) > Math.abs(e.deltaY)) {
        e.preventDefault();
      }
    };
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
    window.addEventListener("wheel", onWheel, { passive: false });
    window.addEventListener("beforeunload", onBeforeUnload);
    document.addEventListener("fullscreenchange", onFs);
    window.addEventListener("keydown", onEsc);
    return () => {
      document.documentElement.style.overscrollBehavior = prevHtmlOverscroll;
      document.body.style.overscrollBehavior = prevBodyOverscroll;
      window.removeEventListener("popstate", onPopState);
      window.removeEventListener("wheel", onWheel);
      window.removeEventListener("beforeunload", onBeforeUnload);
      document.removeEventListener("fullscreenchange", onFs);
      window.removeEventListener("keydown", onEsc);
    };
  }, [activeSet, result]);

  // Track visited questions for colour-coded OMR palette
  useEffect(() => {
    if (!currentQ) return;
    setVisited((prev) => (prev[currentQ.id] ? prev : { ...prev, [currentQ.id]: true }));
  }, [currentQ]);

  // Keyboard shortcuts (A/B/C/D, M to mark for review, and arrows) during full-screen test
  useEffect(() => {
    if (!activeSet || result || !currentQ) return;
    function onKey(e: KeyboardEvent) {
      const k = e.key.toLowerCase();
      if (k === "a" || k === "b" || k === "c" || k === "d") {
        const oi = ["a", "b", "c", "d"].indexOf(k);
        setAnswers((prev) => ({ ...prev, [currentQ.id]: oi }));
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
    setBooklet(1);
    setQIdx(0);
    if (typeof document !== "undefined" && document.documentElement.requestFullscreen) {
      void document.documentElement.requestFullscreen().catch(() => {});
    }
    try {
      const data = await apiFetch<OirSetDetail>(`/api/v1/screening/oir/sets/${setNumber}`);
      setActiveSet(data);
      setStartedAtMs(Date.now());
      setSecondsLeft(data.booklet_1_minutes * 60);
      if (typeof window !== "undefined") {
        const url = new URL(window.location.href);
        url.searchParams.delete("attempt");
        window.history.replaceState(null, "", url.toString());
      }
    } catch (err) {
      if (typeof document !== "undefined" && document.fullscreenElement) {
        void document.exitFullscreen().catch(() => {});
      }
      setError(err instanceof ApiError ? err.message : "Could not load OIR test.");
    }
  }

  function advanceBookletOrFinish() {
    if (!activeSet) return;
    if (booklet === 1) {
      setBooklet(2);
      setQIdx(0);
      setSecondsLeft(activeSet.booklet_2_minutes * 60);
    } else {
      void submitSet();
    }
  }

  const mm = String(Math.floor(secondsLeft / 60)).padStart(2, "0");
  const ss = String(secondsLeft % 60).padStart(2, "0");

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

  // Full-screen exam mode
  if (activeSet && !result && currentQ) {
    const bookletAnswered = currentQuestions.filter((q) => answers[q.id] !== undefined).length;
    return (
      <div className="fixed inset-0 z-50 flex flex-col bg-[#f5f6f3] text-ink overscroll-none">
        {/* Top bar */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-hairline bg-white px-5 py-3.5 sm:px-8">
          <div>
            <p className="text-sm font-medium text-ink">
              Booklet {booklet}: {booklet === 1 ? "Verbal Reasoning" : "Non-Verbal Reasoning"}
            </p>
            <p className="text-xs text-muted tabular-nums">
              {activeSet.title} · {bookletAnswered}/{currentQuestions.length} answered · +1 mark, no negative marking
            </p>
          </div>
          <div className="flex items-center gap-2.5">
            <span className="rounded-full bg-accent px-4 py-1.5 text-sm font-semibold text-white tabular-nums">
              {mm}:{ss}
            </span>
            <button
              type="button"
              disabled={submitting}
              onClick={advanceBookletOrFinish}
              className="rounded-full border border-hairline bg-white px-4 py-1.5 text-xs font-medium text-ink transition hover:bg-subtle disabled:opacity-60"
            >
              {booklet === 1
                ? "Next: Booklet 2"
                : submitting
                  ? "Scoring..."
                  : "Finish & score"}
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
                You exited full screen. Resume to continue in full screen, or end and return to the OIR sets.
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

        {/* Body: Question + OMR sheet */}
        <div className="grid flex-1 overflow-y-auto lg:grid-cols-12">
          <main className="flex flex-col justify-between p-6 sm:p-10 lg:col-span-9">
            <div className="mx-auto w-full max-w-2xl space-y-6">
              <div className="flex items-baseline justify-between gap-2">
                <span className="text-sm font-semibold text-accent tabular-nums">
                  Q{currentQ.number} of {currentQuestions.length}
                </span>
                <span className="text-xs text-muted">~20s target pace</span>
              </div>

              <h2 className="text-lg font-medium leading-relaxed text-ink sm:text-xl">
                {currentQ.prompt}
              </h2>

              {currentQ.prompt_visuals && currentQ.prompt_visuals.length > 0 && (
                <div className="flex flex-wrap items-center gap-3 rounded-xl border border-hairline bg-white p-4 text-ink">
                  {currentQ.prompt_visuals.map((v, i) => (
                    <NonVerbalSvg key={i} spec={v} size={68} />
                  ))}
                  {SEQUENCE_CATEGORIES.has(currentQ.category) && (
                    <span className="flex h-[68px] w-[68px] items-center justify-center rounded-lg border border-dashed border-neutral-400 text-lg font-semibold text-muted">
                      ?
                    </span>
                  )}
                </div>
              )}

              <div className="grid gap-3 sm:grid-cols-2">
                {currentQ.options.map((opt, oi) => {
                  const selected = answers[currentQ.id] === oi;
                  const visual = currentQ.option_visuals?.[oi];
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
                      {visual ? (
                        <NonVerbalSvg spec={visual} size={64} />
                      ) : (
                        <span className="text-sm">{opt}</span>
                      )}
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
                  {marked[currentQ.id] ? "Unmark review" : "Mark for review"}
                </button>
              </div>
              <button
                type="button"
                onClick={() => {
                  if (qIdx < currentQuestions.length - 1) setQIdx((i) => i + 1);
                  else advanceBookletOrFinish();
                }}
                className="rounded-full bg-accent px-6 py-2 text-xs font-medium text-white hover:bg-accent-hover"
              >
                {qIdx < currentQuestions.length - 1
                  ? "Next question"
                  : booklet === 1
                    ? "Start Booklet 2"
                    : "Submit test"}
              </button>
            </div>
          </main>

          {/* Compact OMR Answer Sheet sidebar */}
          <aside className="border-t border-hairline bg-white p-5 lg:col-span-3 lg:border-l lg:border-t-0">
            <p className="mb-3 text-xs font-semibold text-ink">
              OMR Sheet · Booklet {booklet}
            </p>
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

            {(() => {
              const markedCount = currentQuestions.filter((q) => marked[q.id]).length;
              const answeredCount = currentQuestions.filter(
                (q) => !marked[q.id] && answers[q.id] !== undefined,
              ).length;
              const notAttemptedCount = currentQuestions.filter(
                (q) => !marked[q.id] && answers[q.id] === undefined && visited[q.id],
              ).length;
              const notVisitedCount =
                currentQuestions.length - markedCount - answeredCount - notAttemptedCount;
              return (
                <div className="mt-5 grid grid-cols-2 gap-2 border-t border-hairline pt-4 text-[11px] text-ink">
                  <div className="flex items-center gap-2">
                    <span className="h-3 w-3 shrink-0 rounded-sm bg-emerald-600" />
                    <span className="tabular-nums">Answered ({answeredCount})</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="h-3 w-3 shrink-0 rounded-sm bg-amber-500" />
                    <span className="tabular-nums">Marked ({markedCount})</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="h-3 w-3 shrink-0 rounded-sm border border-red-200 bg-red-100" />
                    <span className="tabular-nums">Not attempted ({notAttemptedCount})</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="h-3 w-3 shrink-0 rounded-sm bg-subtle" />
                    <span className="tabular-nums">Not visited ({notVisitedCount})</span>
                  </div>
                </div>
              );
            })()}

            <p className="mt-4 text-[11px] text-muted">
              Shortcuts: A / B / C / D select, M mark, arrow keys move.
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
          <p className="mt-2.5 max-w-xl text-[15px] leading-relaxed text-muted">
            Officer Intelligence Rating · Two-booklet timed test.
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
            <section className="glass overflow-hidden rounded-2xl">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-hairline bg-subtle text-xs font-medium text-muted">
                  <tr>
                    <th className="px-6 py-3.5">Component</th>
                    <th className="px-6 py-3.5">Standard Specification</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-hairline text-ink">
                  <tr>
                    <td className="px-6 py-3.5 font-medium">Structure</td>
                    <td className="px-6 py-3.5">2 separate booklets (run back-to-back, no break)</td>
                  </tr>
                  <tr>
                    <td className="px-6 py-3.5 font-medium">Booklet 1: Verbal Reasoning</td>
                    <td className="px-6 py-3.5 tabular-nums">50 MCQs — 17 minutes</td>
                  </tr>
                  <tr>
                    <td className="px-6 py-3.5 font-medium">Booklet 2: Non-Verbal Reasoning</td>
                    <td className="px-6 py-3.5 tabular-nums">50 MCQs — 17 minutes</td>
                  </tr>
                  <tr>
                    <td className="px-6 py-3.5 font-medium">Total Volume &amp; Time</td>
                    <td className="px-6 py-3.5 tabular-nums">100 questions — 34 minutes active test time</td>
                  </tr>
                  <tr>
                    <td className="px-6 py-3.5 font-medium">Marking &amp; Mode</td>
                    <td className="px-6 py-3.5">4 options (A/B/C/D), +1 mark each, no negative marking, live OMR sheet</td>
                  </tr>
                  <tr>
                    <td className="px-6 py-3.5 font-medium">Target Pace</td>
                    <td className="px-6 py-3.5 tabular-nums">~20 seconds per question</td>
                  </tr>
                </tbody>
              </table>
            </section>

            <div className="grid gap-4 sm:grid-cols-2">
              {loading && <p className="text-sm text-muted">Loading OIR sets...</p>}
              {sets.map((s) => {
                const setAttempts = attempts.filter((a) => a.set_number === s.set_number);
                const latest = setAttempts[0];
                return (
                  <div
                    key={s.set_number}
                    className="glass flex flex-col justify-between gap-4 rounded-2xl px-6 py-5"
                  >
                    <div className="flex items-start justify-between gap-4">
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <h2 className="font-serif text-lg font-normal text-ink">
                            {s.title}
                          </h2>
                          <span
                            className={`rounded-full border px-2.5 py-0.5 text-[10px] font-medium ${difficultyBadgeClass(s.difficulty)}`}
                          >
                            {s.difficulty}
                          </span>
                        </div>
                        <p className="mt-1 text-xs text-muted tabular-nums">
                          {s.total_questions} MCQs · {s.total_minutes} min
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => void startSet(s.set_number)}
                        className="shrink-0 rounded-full bg-accent px-5 py-2 text-xs font-medium text-white transition hover:bg-accent-hover"
                      >
                        {latest ? "Retake" : "Start"}
                      </button>
                    </div>
                    {latest && (
                      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-hairline pt-3 text-xs">
                        <span className="text-muted tabular-nums">
                          Last: <strong className="font-medium text-ink">{latest.correct}/{latest.total}</strong> ({latest.oir_band}) · {setAttempts.length} {setAttempts.length === 1 ? "attempt" : "attempts"}
                        </span>
                        <button
                          type="button"
                          onClick={() => void openSavedAttempt(latest.attempt_id)}
                          className="font-medium text-accent hover:underline"
                        >
                          Review Q&amp;A
                        </button>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>

            {attempts.length > 0 && (
              <section className="glass overflow-hidden rounded-2xl">
                <div className="border-b border-hairline px-6 py-4">
                  <h2 className="font-serif text-xl font-normal text-ink">
                    Completed attempts
                  </h2>
                  <p className="mt-0.5 text-xs text-muted">
                    Every finished test, question, answer, and explanation is saved to your account.
                  </p>
                </div>
                <div className="divide-y divide-hairline">
                  {attempts.map((a) => (
                    <div
                      key={a.attempt_id}
                      className="flex flex-wrap items-center justify-between gap-4 px-6 py-4"
                    >
                      <div className="space-y-0.5">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-sm font-medium text-ink">{a.title}</span>
                          <span
                            className={`rounded-full border px-2 py-0.5 text-[10px] font-medium ${difficultyBadgeClass(a.difficulty)}`}
                          >
                            {a.difficulty}
                          </span>
                          <span className="rounded-full bg-subtle px-2 py-0.5 text-[10px] font-semibold text-ink">
                            {a.oir_band}
                          </span>
                        </div>
                        <p className="text-xs text-muted tabular-nums">
                          {formatAttemptDate(a.created_at)} · Verbal {a.booklet_1_score}/{a.booklet_1_total} · Non-Verbal {a.booklet_2_score}/{a.booklet_2_total} · Time {formatDuration(a.duration_seconds)}
                        </p>
                      </div>
                      <div className="flex items-center gap-4">
                        <span className="text-sm font-semibold text-accent tabular-nums">
                          {a.correct}/{a.total} ({a.percentage}%)
                        </span>
                        <button
                          type="button"
                          disabled={loadingAttempt}
                          onClick={() => void openSavedAttempt(a.attempt_id)}
                          className="rounded-full border border-hairline bg-white px-4 py-1.5 text-xs font-medium text-ink transition hover:bg-subtle disabled:opacity-50"
                        >
                          View Q&amp;A
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </section>
            )}
          </div>
        )}

        {result && (
          <div className="space-y-6">
            <section className="glass divide-y divide-hairline rounded-2xl">
              <div className="flex flex-wrap items-baseline justify-between gap-4 px-6 py-6 sm:px-8">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="text-xs text-muted">{result.title}</p>
                    <span
                      className={`rounded-full border px-2 py-0.5 text-[10px] font-medium ${difficultyBadgeClass(result.difficulty)}`}
                    >
                      {result.difficulty}
                    </span>
                  </div>
                  <h2 className="mt-1 font-serif text-3xl font-normal text-ink">
                    {result.oir_band}
                  </h2>
                  <p className="mt-1 text-sm text-muted">{result.band_note}</p>
                </div>
                <p className="text-2xl font-medium text-accent tabular-nums">
                  {result.correct}/{result.total} ({result.percentage}%)
                </p>
              </div>
              <div className="grid gap-4 px-6 py-5 sm:grid-cols-2 sm:divide-x sm:divide-hairline sm:px-8">
                <div>
                  <p className="text-xs text-muted">Booklet 1 · Verbal</p>
                  <p className="mt-1 text-lg font-medium text-ink tabular-nums">
                    {result.booklet_1_score}/{result.booklet_1_total}
                  </p>
                </div>
                <div className="sm:pl-6">
                  <p className="text-xs text-muted">Booklet 2 · Non-Verbal</p>
                  <p className="mt-1 text-lg font-medium text-ink tabular-nums">
                    {result.booklet_2_score}/{result.booklet_2_total}
                  </p>
                </div>
              </div>
              <div className="flex flex-wrap items-center justify-between gap-3 px-6 py-4 sm:px-8">
                <p className="text-xs text-muted tabular-nums">
                  Correct: {result.correct} · Incorrect: {result.incorrect} · Unanswered: {result.unanswered}
                  {result.duration_seconds ? ` · Time: ${formatDuration(result.duration_seconds)}` : ""}
                  {result.created_at ? ` · Saved ${formatAttemptDate(result.created_at)}` : ""}
                </p>
                <button
                  type="button"
                  onClick={() => {
                    setResult(null);
                    setActiveSet(null);
                    if (typeof window !== "undefined") {
                      const url = new URL(window.location.href);
                      url.searchParams.delete("attempt");
                      window.history.replaceState(null, "", url.toString());
                    }
                  }}
                  className="rounded-full bg-accent px-5 py-2 text-xs font-medium text-white hover:bg-accent-hover"
                >
                  Back to OIR sets
                </button>
              </div>
            </section>

            {result.category_breakdown && result.category_breakdown.length > 0 && (
              <section className="glass rounded-2xl p-6 sm:p-8">
                <h3 className="font-serif text-xl font-normal text-ink">Category accuracy</h3>
                <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                  {result.category_breakdown.map((cat) => {
                    const pct = cat.total ? Math.round((cat.correct / cat.total) * 100) : 0;
                    return (
                      <div key={cat.category} className="rounded-xl border border-hairline bg-white/60 p-3.5">
                        <div className="flex items-center justify-between gap-2 text-xs">
                          <span className="truncate font-medium text-ink">{cat.category}</span>
                          <span className="shrink-0 tabular-nums text-muted">
                            {cat.correct}/{cat.total} ({pct}%)
                          </span>
                        </div>
                        <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-subtle">
                          <div
                            className={`h-full rounded-full ${
                              pct >= 75 ? "bg-emerald-600" : pct >= 50 ? "bg-amber-500" : "bg-red-500"
                            }`}
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              </section>
            )}

            {(() => {
              const filtered = result.review.filter((r) => {
                if (reviewBooklet !== 0 && r.booklet !== reviewBooklet) return false;
                if (reviewFilter === "correct") return r.is_correct;
                if (reviewFilter === "wrong") return !r.is_correct && r.selected_index !== null;
                if (reviewFilter === "unanswered") return r.selected_index === null;
                return true;
              });
              return (
                <section className="glass rounded-2xl p-6 sm:p-8">
                  <div className="flex flex-wrap items-center justify-between gap-3 border-b border-hairline pb-4">
                    <h3 className="font-serif text-xl font-normal text-ink">Answer review</h3>
                    <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                      {([0, 1, 2] as const).map((b) => (
                        <button
                          key={b}
                          type="button"
                          onClick={() => setReviewBooklet(b)}
                          className={`rounded-full px-3 py-1 font-medium transition ${
                            reviewBooklet === b
                              ? "bg-accent text-white"
                              : "border border-hairline bg-white text-muted hover:text-ink"
                          }`}
                        >
                          {b === 0 ? "Both booklets" : b === 1 ? "Verbal" : "Non-Verbal"}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="mt-3 flex flex-wrap gap-1.5 text-[11px]">
                    {(
                      [
                        ["all", `All (${result.total})`],
                        ["correct", `Correct (${result.correct})`],
                        ["wrong", `Wrong (${result.incorrect})`],
                        ["unanswered", `Unanswered (${result.unanswered})`],
                      ] as const
                    ).map(([key, label]) => (
                      <button
                        key={key}
                        type="button"
                        onClick={() => setReviewFilter(key)}
                        className={`rounded-full px-3 py-1 font-medium tabular-nums transition ${
                          reviewFilter === key
                            ? "bg-ink text-white"
                            : "bg-subtle text-muted hover:text-ink"
                        }`}
                      >
                        {label}
                      </button>
                    ))}
                  </div>

                  {filtered.length === 0 ? (
                    <p className="py-8 text-center text-sm text-muted">
                      No questions match this filter.
                    </p>
                  ) : (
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
                          <li key={r.id} className="space-y-2.5 py-4">
                            <div className="flex items-start justify-between gap-3">
                              <p className="text-sm font-medium leading-snug text-ink">
                                <span className="mr-2 text-xs font-normal text-muted tabular-nums">
                                  B{r.booklet} · Q{r.number}
                                </span>
                                {r.prompt}
                              </p>
                              <span
                                className={`shrink-0 rounded-full border px-2.5 py-0.5 text-[10px] font-medium ${badgeClass}`}
                              >
                                {badgeLabel}
                              </span>
                            </div>

                            {r.prompt_visuals && r.prompt_visuals.length > 0 && (
                              <div className="flex flex-wrap items-center gap-2 text-ink">
                                {r.prompt_visuals.map((v, i) => (
                                  <NonVerbalSvg key={i} spec={v} size={46} />
                                ))}
                              </div>
                            )}

                            <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-xs">
                              <span className="text-muted">
                                Your answer:{" "}
                                <span
                                  className={`font-medium ${
                                    r.is_correct
                                      ? "text-emerald-700"
                                      : isSkipped
                                        ? "text-muted"
                                        : "text-red-700"
                                  }`}
                                >
                                  {isSkipped ? "Unanswered" : r.options[r.selected_index!]}
                                </span>
                              </span>
                              <span className="text-muted">
                                Correct:{" "}
                                <span className="font-medium text-emerald-700">
                                  {r.options[r.correct_index]}
                                </span>
                              </span>
                            </div>

                            {r.option_visuals && r.option_visuals[r.correct_index] && (
                              <div className="flex items-center gap-3 pt-0.5 text-ink">
                                <div className="inline-flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50/50 px-2.5 py-1.5">
                                  <span className="text-[10px] font-medium text-emerald-800">
                                    Answer ({r.options[r.correct_index]})
                                  </span>
                                  <NonVerbalSvg spec={r.option_visuals[r.correct_index]} size={38} />
                                </div>
                              </div>
                            )}

                            <p className="text-xs leading-relaxed text-muted">{r.explanation}</p>
                          </li>
                        );
                      })}
                    </ol>
                  )}
                </section>
              );
            })()}
          </div>
        )}
      </div>
    </WorkspaceShell>
  );
}
