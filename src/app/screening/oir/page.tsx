"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ProfileDetailsForm, isProfileComplete } from "@/components/ProfileDetailsForm";
import { WorkspaceShell } from "@/components/WorkspaceShell";
import { useAuth } from "@/lib/auth";
import { ApiError, apiFetch } from "@/lib/api";

interface OirSetMeta {
  set_number: number;
  title: string;
  duration_minutes: number;
  question_count: number;
}

interface OirQuestion {
  id: string;
  category: string;
  prompt: string;
  options: string[];
}

interface OirSetDetail extends OirSetMeta {
  questions: OirQuestion[];
}

interface OirReviewItem extends OirQuestion {
  selected_index: number | null;
  correct_index: number;
  is_correct: boolean;
  explanation: string;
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
  category_breakdown: Array<{ category: string; correct: number; total: number }>;
  review: OirReviewItem[];
}

export default function ScreeningOirPage() {
  const { user, loading: authLoading } = useAuth();
  const profileComplete = isProfileComplete(user);
  const [sets, setSets] = useState<OirSetMeta[]>([]);
  const [activeSet, setActiveSet] = useState<OirSetDetail | null>(null);
  const [answers, setAnswers] = useState<Record<string, number>>({});
  const [secondsLeft, setSecondsLeft] = useState(0);
  const [result, setResult] = useState<OirResult | null>(null);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    apiFetch<{ sets: OirSetMeta[] }>("/api/v1/screening/oir/sets")
      .then((d) => setSets(d.sets || []))
      .catch((err) => setError(err instanceof ApiError ? err.message : "Could not load OIR sets."))
      .finally(() => setLoading(false));
  }, []);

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
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeSet, result]);

  async function startSet(setNumber: number) {
    setError(null);
    setResult(null);
    setAnswers({});
    try {
      const data = await apiFetch<OirSetDetail>(`/api/v1/screening/oir/sets/${setNumber}`);
      setActiveSet(data);
      setSecondsLeft(data.duration_minutes * 60);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not load OIR set.");
    }
  }

  async function submitSet() {
    if (!activeSet || submitting) return;
    setSubmitting(true);
    setError(null);
    try {
      const res = await apiFetch<OirResult>(
        `/api/v1/screening/oir/sets/${activeSet.set_number}/submit`,
        {
          method: "POST",
          body: JSON.stringify({ answers }),
        },
      );
      setResult(res);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not score OIR set.");
    } finally {
      setSubmitting(false);
    }
  }

  const mm = String(Math.floor(secondsLeft / 60)).padStart(2, "0");
  const ss = String(secondsLeft % 60).padStart(2, "0");
  const answeredCount = Object.keys(answers).length;

  return (
    <WorkspaceShell>
      <div className="mx-auto max-w-4xl space-y-6 py-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h1 className="font-serif text-3xl font-normal text-ink">
            OIR Practice Sets
          </h1>
          <div className="flex items-center gap-2">
            {activeSet && (
              <button
                type="button"
                onClick={() => {
                  setActiveSet(null);
                  setResult(null);
                  setAnswers({});
                }}
                className="rounded-full border border-black/10 bg-white/70 px-4 py-1.5 text-xs font-medium text-ink"
              >
                All sets
              </button>
            )}
            <Link
              href="/screening"
              className="rounded-full border border-black/10 bg-white/70 px-4 py-1.5 text-xs font-medium text-muted hover:text-ink"
            >
              Back to Screening
            </Link>
          </div>
        </div>

        {error && (
          <div className="rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
            {error}
          </div>
        )}

        {!authLoading && user && !profileComplete ? (
          <ProfileDetailsForm />
        ) : (
          <>
        {/* Set selector */}
        {!activeSet && (
          <div className="grid gap-4 sm:grid-cols-2">
            {loading && <p className="text-sm text-muted">Loading OIR sets...</p>}
            {sets.map((s) => (
              <div
                key={s.set_number}
                className="glass flex flex-col justify-between rounded-[1.5rem] p-5"
              >
                <div>
                  <span className="font-mono text-[11px] text-[#162718]">
                    SET {String(s.set_number).padStart(2, "0")}
                  </span>
                  <h2 className="mt-1 font-serif text-xl font-normal text-ink">
                    {s.title}
                  </h2>
                  <p className="mt-1 text-xs text-muted">
                    {s.question_count} questions · {s.duration_minutes} minutes
                  </p>
                </div>
                <div className="mt-4">
                  <button
                    type="button"
                    onClick={() => startSet(s.set_number)}
                    className="rounded-full bg-[#162718] px-5 py-2 text-xs font-medium text-white hover:opacity-90"
                  >
                    Start set
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}

        {/* Active timed set */}
        {activeSet && !result && (
          <div className="space-y-4">
            <div className="glass sticky top-2 z-10 flex flex-wrap items-center justify-between gap-3 rounded-2xl px-5 py-3">
              <div>
                <p className="text-xs font-medium text-ink">
                  Set {activeSet.set_number}: {activeSet.title}
                </p>
                <p className="text-[11px] text-muted">
                  {answeredCount} of {activeSet.question_count} answered
                </p>
              </div>
              <div className="flex items-center gap-3">
                <span className="rounded-full bg-[#162718] px-3 py-1 font-mono text-xs text-white">
                  {mm}:{ss}
                </span>
                <button
                  type="button"
                  disabled={submitting}
                  onClick={submitSet}
                  className="rounded-full bg-[#162718] px-5 py-1.5 text-xs font-medium text-white hover:opacity-90 disabled:opacity-60"
                >
                  {submitting ? "Scoring..." : "Submit test"}
                </button>
              </div>
            </div>

            <ol className="space-y-4">
              {activeSet.questions.map((q, idx) => (
                <li key={q.id} className="glass rounded-[1.5rem] p-5 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-xs text-[#162718]">Q{idx + 1}</span>
                    <span className="rounded-full bg-black/[0.04] px-2.5 py-0.5 text-[10px] text-muted">
                      {q.category}
                    </span>
                  </div>
                  <p className="text-sm font-medium text-ink">{q.prompt}</p>
                  <div className="grid gap-2 sm:grid-cols-2">
                    {q.options.map((opt, oi) => {
                      const selected = answers[q.id] === oi;
                      return (
                        <button
                          key={oi}
                          type="button"
                          onClick={() => setAnswers((prev) => ({ ...prev, [q.id]: oi }))}
                          className={`rounded-xl border px-3.5 py-2.5 text-left text-xs transition ${
                            selected
                              ? "border-[#162718] bg-[#162718] text-white"
                              : "border-black/10 bg-white/80 text-ink hover:bg-white"
                          }`}
                        >
                          {opt}
                        </button>
                      );
                    })}
                  </div>
                </li>
              ))}
            </ol>
          </div>
        )}

        {/* Instant results */}
        {activeSet && result && (
          <div className="space-y-5">
            <div className="glass rounded-[1.75rem] p-6 space-y-4">
              <div className="flex flex-wrap items-baseline justify-between gap-3">
                <div>
                  <p className="text-xs text-muted">Practice rating band</p>
                  <h2 className="font-serif text-3xl font-normal text-ink">
                    {result.oir_band}
                  </h2>
                </div>
                <p className="font-mono text-xl text-[#162718]">
                  {result.correct}/{result.total} ({result.percentage}%)
                </p>
              </div>
              <p className="text-sm text-muted">{result.band_note}</p>
              <div className="grid gap-2 sm:grid-cols-3">
                {result.category_breakdown.map((c) => (
                  <div key={c.category} className="rounded-xl bg-black/[0.03] px-3.5 py-2.5">
                    <p className="text-[11px] text-muted">{c.category}</p>
                    <p className="font-mono text-sm text-ink">
                      {c.correct}/{c.total}
                    </p>
                  </div>
                ))}
              </div>
            </div>

            <div className="glass rounded-[1.75rem] p-6 space-y-4">
              <h3 className="font-serif text-xl font-normal text-ink">Answer review</h3>
              <ol className="space-y-4">
                {result.review.map((r, idx) => (
                  <li key={r.id} className="border-t border-black/5 pt-4 first:border-t-0 first:pt-0 space-y-1">
                    <p className="text-sm font-medium text-ink">
                      <span className="mr-2 font-mono text-xs text-muted">Q{idx + 1}</span>
                      {r.prompt}
                    </p>
                    <p className={`text-xs ${r.is_correct ? "text-emerald-700" : "text-red-700"}`}>
                      {r.is_correct
                        ? `Correct: ${r.options[r.correct_index]}`
                        : `Your answer: ${r.selected_index !== null ? r.options[r.selected_index] : "Unanswered"} · Correct: ${r.options[r.correct_index]}`}
                    </p>
                    <p className="text-xs text-muted">{r.explanation}</p>
                  </li>
                ))}
              </ol>
            </div>
          </div>
        )}
          </>
        )}
      </div>
    </WorkspaceShell>
  );
}
