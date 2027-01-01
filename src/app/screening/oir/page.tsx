"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { ProfileDetailsForm, isProfileComplete } from "@/components/ProfileDetailsForm";
import { WorkspaceShell } from "@/components/WorkspaceShell";
import { ApiError, apiFetch } from "@/lib/api";
import { useAuth } from "@/lib/auth";

interface OirSetMeta {
  set_number: number;
  title: string;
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
  booklet: number;
  section?: "verbal" | "non_verbal";
  category: string;
  prompt: string;
  image_url?: string;
  options: string[];
}

interface OirSetDetail {
  set_number: number;
  title: string;
  total_questions: number;
  total_minutes: number;
  booklet_1_minutes: number;
  booklet_2_minutes: number;
  booklet_1: OirQuestion[];
  booklet_2: OirQuestion[];
}

interface OirReviewItem extends OirQuestion {
  selected_index: number | null;
  correct_index: number | null;
  is_correct: boolean;
}

interface OirCategoryStat {
  category: string;
  correct: number;
  total: number;
}

interface OirResult {
  set_number: number;
  title: string;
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
  category_breakdown: OirCategoryStat[];
  review: OirReviewItem[];
}

const OPTION_LETTERS = ["A", "B", "C", "D", "E", "F"];

export default function ScreeningOirPage() {
  const { user, loading: authLoading } = useAuth();
  const profileComplete = isProfileComplete(user);

  const [sets, setSets] = useState<OirSetMeta[]>([]);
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
  const [reviewFilter, setReviewFilter] = useState<"all" | "wrong" | "unanswered" | "correct">("all");
  const [reviewBooklet, setReviewBooklet] = useState<0 | 1 | 2>(0);
  const [bookletNotice, setBookletNotice] = useState<string | null>(null);
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const timerArmedRef = useRef(false);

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

  const moveToBooklet2 = useCallback(() => {
    if (!activeSet || activeSet.booklet_2.length === 0) {
      void submitSet();
      return;
    }
    setBooklet(2);
    setQIdx(0);
    setSecondsLeft(Math.max(60, activeSet.booklet_2_minutes * 60));
    timerArmedRef.current = true;
    setBookletNotice("Booklet 1 complete. Booklet 2 (Non-Verbal) has started.");
    scrollRef.current?.scrollTo({ top: 0 });
  }, [activeSet, submitSet]);

  useEffect(() => {
    if (!bookletNotice) return;
    const t = window.setTimeout(() => setBookletNotice(null), 4000);
    return () => window.clearTimeout(t);
  }, [bookletNotice]);

  useEffect(() => {
    if (!activeSet || result) return;
    const id = window.setInterval(() => {
      setSecondsLeft((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => window.clearInterval(id);
  }, [activeSet, result]);

  useEffect(() => {
    if (!activeSet || result || secondsLeft > 0 || !timerArmedRef.current) return;
    timerArmedRef.current = false;
    if (booklet === 1 && activeSet.booklet_2.length > 0) {
      moveToBooklet2();
    } else {
      void submitSet();
    }
  }, [activeSet, booklet, moveToBooklet2, result, secondsLeft, submitSet]);

  const currentQuestions = activeSet
    ? booklet === 1
      ? activeSet.booklet_1
      : activeSet.booklet_2
    : [];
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
    scrollRef.current?.scrollTo({ top: 0 });
  }, [currentQ]);

  useEffect(() => {
    if (!activeSet || result || !currentQ) return;
    function onKey(e: KeyboardEvent) {
      const k = e.key.toLowerCase();
      const letterIdx = OPTION_LETTERS.map((l) => l.toLowerCase()).indexOf(k);
      if (letterIdx >= 0 && letterIdx < currentQ.options.length) {
        setAnswers((prev) => ({ ...prev, [currentQ.id]: letterIdx }));
      } else if (/^[1-6]$/.test(k)) {
        const numIdx = Number(k) - 1;
        if (numIdx < currentQ.options.length) {
          setAnswers((prev) => ({ ...prev, [currentQ.id]: numIdx }));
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
    setBooklet(1);
    setQIdx(0);
    setReviewFilter("all");
    setReviewBooklet(0);
    if (typeof document !== "undefined" && document.documentElement.requestFullscreen) {
      void document.documentElement.requestFullscreen().catch(() => {});
    }
    try {
      const data = await apiFetch<OirSetDetail>(`/api/v1/screening/oir/sets/${setNumber}`);
      setActiveSet(data);
      setBooklet(1);
      setQIdx(0);
      setBookletNotice(null);
      setSecondsLeft(Math.max(60, (data.booklet_1_minutes || data.total_minutes) * 60));
      timerArmedRef.current = true;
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
    setBooklet(1);
    setBookletNotice(null);
    timerArmedRef.current = false;
    setAnswers({});
    setMarked({});
    setVisited({});
  }

  const mm = String(Math.floor(secondsLeft / 60)).padStart(2, "0");
  const ss = String(secondsLeft % 60).padStart(2, "0");

  if (activeSet && !result && currentQ) {
    const answeredInBooklet = currentQuestions.filter((q) => answers[q.id] !== undefined).length;
    const totalAnswered =
      activeSet.booklet_1.filter((q) => answers[q.id] !== undefined).length +
      activeSet.booklet_2.filter((q) => answers[q.id] !== undefined).length;
    const hasBooklet2 = activeSet.booklet_2.length > 0;
    const isLastInBooklet = qIdx === currentQuestions.length - 1;

    return (
      <div className="fixed inset-0 z-50 flex flex-col bg-[#f5f6f3] text-ink overscroll-none">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-hairline bg-white px-5 py-3 sm:px-8">
          <div className="flex items-center gap-3">
            <div>
              <p className="text-sm font-medium text-ink">{activeSet.title}</p>
              <div className="mt-0.5 flex flex-wrap items-center gap-2 text-xs text-muted tabular-nums">
                <span className={booklet === 1 ? "font-semibold text-accent" : ""}>
                  Booklet 1: Verbal
                </span>
                {hasBooklet2 && (
                  <>
                    <span>→</span>
                    <span className={booklet === 2 ? "font-semibold text-accent" : ""}>
                      Booklet 2: Non-Verbal
                    </span>
                  </>
                )}
                <span>·</span>
                <span>
                  {answeredInBooklet}/{currentQuestions.length} in booklet ({totalAnswered}/
                  {activeSet.total_questions} total)
                </span>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <span className="rounded-full bg-accent px-4 py-1.5 text-sm font-semibold text-white tabular-nums">
              {mm}:{ss}
            </span>
            <button
              type="button"
              onClick={exitOirToMenu}
              className="rounded-full border border-red-200 bg-red-50 px-4 py-1.5 text-xs font-medium text-red-700 transition hover:bg-red-100"
            >
              End
            </button>
          </div>
        </div>

        {bookletNotice && (
          <div className="border-b border-emerald-200 bg-emerald-50 px-5 py-2 text-center text-xs font-medium text-emerald-900">
            {bookletNotice}
          </div>
        )}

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

        <div ref={scrollRef} className="grid flex-1 overflow-y-auto lg:grid-cols-12">
          <main className="flex flex-col justify-between p-6 sm:p-8 lg:col-span-9">
            <div className="mx-auto w-full max-w-3xl space-y-5">
              <div className="flex items-baseline justify-between gap-2">
                <span className="text-sm font-semibold text-accent tabular-nums">
                  Q{currentQ.number} of {currentQuestions.length}
                </span>
                <span className="rounded-full border border-hairline bg-white px-3 py-0.5 text-[11px] text-muted">
                  {currentQ.category}
                </span>
              </div>

              <h2 className="text-lg font-medium leading-relaxed text-ink sm:text-xl">
                {currentQ.prompt}
              </h2>

              {currentQ.image_url && (
                <div className="overflow-hidden rounded-2xl border border-hairline bg-white p-3 shadow-sm">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={currentQ.image_url}
                    alt={`${activeSet.title} Booklet ${booklet} Q${currentQ.number}`}
                    className="mx-auto max-h-[46vh] w-auto object-contain"
                  />
                </div>
              )}

              <div
                className={`grid gap-3 ${
                  currentQ.options.length === 2
                    ? "grid-cols-2"
                    : currentQ.options.length >= 5
                      ? "grid-cols-2 sm:grid-cols-3"
                      : "sm:grid-cols-2"
                }`}
              >
                {currentQ.options.map((opt, oi) => {
                  const selected = answers[currentQ.id] === oi;
                  return (
                    <button
                      key={oi}
                      type="button"
                      onClick={() => setAnswers((prev) => ({ ...prev, [currentQ.id]: oi }))}
                      className={`flex items-center gap-3.5 rounded-xl border p-3.5 text-left transition ${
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
                        {OPTION_LETTERS[oi] ?? String(oi + 1)}
                      </span>
                      <span className="text-sm">{opt}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="mx-auto mt-8 flex w-full max-w-3xl flex-wrap items-center justify-between gap-3 border-t border-hairline pt-4">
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
              <div className="flex items-center gap-2">
                {!isLastInBooklet && (
                  <button
                    type="button"
                    onClick={() => setQIdx((i) => i + 1)}
                    className="rounded-full bg-accent px-6 py-2 text-xs font-medium text-white transition hover:bg-accent-hover"
                  >
                    Next
                  </button>
                )}
                {booklet === 1 && hasBooklet2 ? (
                  <button
                    type="button"
                    onClick={moveToBooklet2}
                    className={`rounded-full px-6 py-2 text-xs font-medium transition ${
                      isLastInBooklet
                        ? "bg-accent text-white hover:bg-accent-hover"
                        : "border border-hairline bg-white text-ink hover:bg-subtle"
                    }`}
                  >
                    {isLastInBooklet ? "Next Booklet →" : "Go to Booklet 2 →"}
                  </button>
                ) : (
                  <button
                    type="button"
                    disabled={submitting}
                    onClick={() => void submitSet()}
                    className={`rounded-full px-6 py-2 text-xs font-medium transition disabled:opacity-60 ${
                      isLastInBooklet
                        ? "bg-accent text-white hover:bg-accent-hover"
                        : "border border-hairline bg-white text-ink hover:bg-subtle"
                    }`}
                  >
                    {submitting ? "Submitting..." : "Submit"}
                  </button>
                )}
              </div>
            </div>
          </main>

          <aside className="border-t border-hairline bg-white p-5 lg:col-span-3 lg:border-l lg:border-t-0">
            <p className="mb-1 text-xs font-semibold text-ink">
              OMR Sheet · {booklet === 1 ? "Verbal" : "Non-Verbal"}
            </p>
            <p className="mb-3 text-[11px] text-muted">
              {currentQuestions.length} questions · +1 mark, no negative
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
          </aside>
        </div>
      </div>
    );
  }

  return (
    <WorkspaceShell mainClassName="mx-auto w-full max-w-5xl flex-1 px-5 pt-8 pb-24 sm:px-8 sm:pt-10 lg:pb-10">
      <div className="animate-fade-up space-y-8">
        <section className="glass rounded-[1.75rem] p-7 sm:p-9">
          <h1 className="type-page text-ink">OIR</h1>
          <p className="mt-2 max-w-xl text-[15px] leading-relaxed text-muted">
            Officer Intelligence Rating · 2-Booklet SSB Format (Verbal + Non-Verbal).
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
                className="glass flex flex-col justify-between gap-4 rounded-2xl p-6"
              >
                <div className="space-y-1.5">
                  <div className="flex items-baseline justify-between gap-2">
                    <h2 className="font-serif text-xl font-normal text-ink">{s.title}</h2>
                    <span className="text-xs font-medium text-muted tabular-nums">
                      {s.total_questions} Qs · {s.total_minutes} min
                    </span>
                  </div>
                  <p className="text-xs text-muted tabular-nums">
                    Booklet 1: Verbal ({s.booklet_1_count} Qs · {s.booklet_1_minutes} min)
                  </p>
                  <p className="text-xs text-muted tabular-nums">
                    Booklet 2: Non-Verbal ({s.booklet_2_count} Qs · {s.booklet_2_minutes} min)
                  </p>
                </div>
                <div className="flex justify-end">
                  <button
                    type="button"
                    onClick={() => void startSet(s.set_number)}
                    className="rounded-full bg-accent px-6 py-2 text-xs font-medium text-white transition hover:bg-accent-hover"
                  >
                    Start Exam
                  </button>
                </div>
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
              <div className="grid gap-3 px-6 py-4 text-xs sm:grid-cols-3 sm:px-8">
                <div className="rounded-xl border border-hairline bg-white/70 px-4 py-3">
                  <p className="text-muted">Booklet 1 · Verbal</p>
                  <p className="mt-0.5 text-base font-semibold text-ink tabular-nums">
                    {result.booklet_1_score}/{result.booklet_1_total}
                  </p>
                </div>
                <div className="rounded-xl border border-hairline bg-white/70 px-4 py-3">
                  <p className="text-muted">Booklet 2 · Non-Verbal</p>
                  <p className="mt-0.5 text-base font-semibold text-ink tabular-nums">
                    {result.booklet_2_score}/{result.booklet_2_total}
                  </p>
                </div>
                <div className="flex flex-col justify-center gap-2">
                  <p className="text-muted tabular-nums">
                    Correct: {result.correct} · Wrong: {result.incorrect} · Skipped: {result.unanswered}
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      setResult(null);
                      setActiveSet(null);
                    }}
                    className="w-fit rounded-full bg-accent px-5 py-1.5 text-xs font-medium text-white hover:bg-accent-hover"
                  >
                    Take another OIR
                  </button>
                </div>
              </div>
            </section>

            {result.category_breakdown?.length > 0 && (
              <section className="glass rounded-2xl p-6 sm:p-8">
                <h3 className="font-serif text-xl font-normal text-ink">Category Breakdown</h3>
                {(() => {
                  const weak = [...result.category_breakdown]
                    .filter((c) => c.total > 0 && c.correct / c.total < 0.6)
                    .sort((a, b) => a.correct / a.total - b.correct / b.total)
                    .slice(0, 3);
                  if (weak.length === 0) {
                    return (
                      <p className="mt-3 text-sm text-muted">
                        No weak category in this set. Take another OIR and keep the same pace.
                      </p>
                    );
                  }
                  return (
                    <p className="mt-3 text-sm leading-relaxed text-ink">
                      Practise these first: {weak.map((c) => `${c.category} (${c.correct}/${c.total})`).join(", ")}. Review the wrong items below, then take another set.
                    </p>
                  );
                })()}
                <div className="mt-4 grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
                  {result.category_breakdown.map((c) => (
                    <div
                      key={c.category}
                      className="flex items-center justify-between rounded-xl border border-hairline bg-white px-4 py-2.5 text-xs"
                    >
                      <span className="text-ink">{c.category}</span>
                      <span className="font-semibold text-accent tabular-nums">
                        {c.correct}/{c.total}
                      </span>
                    </div>
                  ))}
                </div>
              </section>
            )}

            {(() => {
              const filtered = result.review.filter((r) => {
                if (reviewBooklet !== 0 && r.booklet !== reviewBooklet) return false;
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
                          [0, "Both Booklets"],
                          [1, "Verbal"],
                          [2, "Non-Verbal"],
                        ] as const
                      ).map(([bk, lbl]) => (
                        <button
                          key={bk}
                          type="button"
                          onClick={() => setReviewBooklet(bk)}
                          className={`rounded-full px-3 py-1 font-medium transition ${
                            reviewBooklet === bk
                              ? "bg-accent text-white"
                              : "bg-subtle text-muted hover:text-ink"
                          }`}
                        >
                          {lbl}
                        </button>
                      ))}
                      {(
                        [
                          ["all", `All (${result.total})`],
                          ["wrong", `Wrong (${result.incorrect})`],
                          ["unanswered", `Skipped (${result.unanswered})`],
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
                        <li key={r.id} className="space-y-2 py-4">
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
                          {r.image_url && (
                            <div className="max-w-md overflow-hidden rounded-xl border border-hairline bg-white p-2">
                              {/* eslint-disable-next-line @next/next/no-img-element */}
                              <img
                                src={r.image_url}
                                alt={`Booklet ${r.booklet} Q${r.number}`}
                                className="max-h-48 w-auto object-contain"
                              />
                            </div>
                          )}
                          {!r.is_correct && r.correct_index !== null && (
                            <p className="text-xs text-muted">
                              Correct answer:{" "}
                              <span className="font-medium text-emerald-700">
                                {OPTION_LETTERS[r.correct_index] ?? String(r.correct_index + 1)}){" "}
                                {r.options[r.correct_index]}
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
