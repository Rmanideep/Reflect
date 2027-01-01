"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { WorkspaceShell } from "@/components/WorkspaceShell";
import {
  LecturetteDashboard,
  type LecturetteAssessmentPayload,
} from "@/components/LecturetteDashboard";
import { API_BASE, ApiError, apiFetch, parseServerDate } from "@/lib/api";
import { useAuth } from "@/lib/auth";

interface AttemptDetail {
  id: string;
  kind: string;
  title: string;
  subtitle: string;
  status: string;
  created_at: string | null;
  data: Record<string, unknown>;
}

const HIDDEN_KEYS = new Set([
  "model_provider",
  "model_identifier",
  "model",
  "provider",
  "attempt_id",
  "rubric_version",
  "input_tokens",
  "output_tokens",
  "total_tokens",
  "processing_time_ms",
  "estimated_cost_usd",
  "actual_cost_usd",
  "cost_usd",
  "raw",
]);

const LABEL_MAP: Record<string, string> = {
  olqs: "OLQs Demonstrated",
  potential_olqs: "OLQs Demonstrated",
  better_wording: "Better Wording",
  box_alignment: "Box Alignment",
  story_structure: "Story Structure",
  narration_tips: "Narration Tips",
  category_scores: "Category Scores",
  overall_score: "Overall Score",
  overall_feedback: "Overall Feedback",
  follow_up_questions: "Follow-up Questions",
  followups: "Follow-up Questions",
  missed_items: "Missed Points",
  missed_questions: "Questions Missed",
  answered_indices: "Questions Answered",
  order_status: "Answer Order",
  order_feedback: "Order & Structure",
  red_flags: "Points to Watch",
  answer_order: "Answer Order",
};

function formatLabel(key: string): string {
  if (LABEL_MAP[key]) return LABEL_MAP[key];
  return key
    .replace(/_/g, " ")
    .replace(/\b\w/g, (ch) => ch.toUpperCase());
}

function isEmptyValue(val: unknown): boolean {
  if (val === null || val === undefined || val === "") return true;
  if (Array.isArray(val) && val.length === 0) return true;
  if (typeof val === "object" && !Array.isArray(val) && Object.keys(val as object).length === 0) {
    return true;
  }
  return false;
}

function StructuredValue({
  label,
  value,
  depth = 0,
}: {
  label?: string;
  value: unknown;
  depth?: number;
}) {
  if (isEmptyValue(value)) return null;

  const isPillField =
    label !== undefined &&
    (label.toLowerCase().includes("olq") || label.toLowerCase().includes("tag"));
  const isHighlightField =
    label !== undefined &&
    (label.toLowerCase().includes("better wording") ||
      label.toLowerCase().includes("suggested") ||
      label.toLowerCase().includes("sample"));

  // Primitive value
  if (typeof value === "string" || typeof value === "number" || typeof value === "boolean") {
    const display = typeof value === "boolean" ? (value ? "Yes" : "No") : String(value);
    return (
      <div className="space-y-1.5">
        {label && (
          <h3 className="text-[11px] font-semibold uppercase tracking-[0.06em] text-muted">
            {label}
          </h3>
        )}
        <p
          className={
            isHighlightField
              ? "whitespace-pre-wrap rounded-xl border border-emerald-200/80 bg-emerald-50/50 px-4 py-3 text-sm leading-relaxed text-ink"
              : "whitespace-pre-wrap text-sm leading-relaxed text-ink"
          }
        >
          {display}
        </p>
      </div>
    );
  }

  // Array of strings/numbers -> pills (for OLQs) or clean bullet list
  if (
    Array.isArray(value) &&
    value.every((x) => typeof x === "string" || typeof x === "number")
  ) {
    return (
      <div className="space-y-2">
        {label && (
          <h3 className="text-[11px] font-semibold uppercase tracking-[0.06em] text-muted">
            {label}
          </h3>
        )}
        {isPillField ? (
          <div className="flex flex-wrap gap-2">
            {(value as Array<string | number>).map((item, i) => (
              <span
                key={i}
                className="rounded-full border border-emerald-200 bg-emerald-50 px-3 py-1 text-xs font-medium text-emerald-900"
              >
                {String(item)}
              </span>
            ))}
          </div>
        ) : (
          <ul className="list-disc space-y-1.5 pl-5 text-sm leading-relaxed text-ink">
            {(value as Array<string | number>).map((item, i) => (
              <li key={i}>{String(item)}</li>
            ))}
          </ul>
        )}
      </div>
    );
  }

  // Array of objects -> crisp stacked cards
  if (Array.isArray(value)) {
    return (
      <div className="space-y-2.5">
        {label && (
          <h3 className="text-[11px] font-semibold uppercase tracking-[0.06em] text-muted">
            {label}
          </h3>
        )}
        <div className="space-y-3">
          {value.map((item, i) => (
            <div
              key={i}
              className="space-y-3 rounded-xl border border-hairline bg-white p-4"
            >
              <StructuredValue value={item} depth={depth + 1} />
            </div>
          ))}
        </div>
      </div>
    );
  }

  // Plain object -> filter internal keys; render numeric maps as clean score rows
  const entries = Object.entries(value as Record<string, unknown>).filter(
    ([k, v]) => !HIDDEN_KEYS.has(k) && !isEmptyValue(v),
  );
  if (entries.length === 0) return null;

  const allNumeric = entries.every(([, v]) => typeof v === "number");
  if (allNumeric) {
    return (
      <div className="space-y-2.5">
        {label && (
          <h3 className="text-[11px] font-semibold uppercase tracking-[0.06em] text-muted">
            {label}
          </h3>
        )}
        <div className="grid gap-2.5 sm:grid-cols-2">
          {entries.map(([k, v]) => (
            <div
              key={k}
              className="flex items-center justify-between rounded-xl border border-hairline bg-white px-4 py-3"
            >
              <span className="text-xs font-medium text-ink">{formatLabel(k)}</span>
              <span className="text-sm font-semibold text-accent tabular-nums">
                {String(v)}
              </span>
            </div>
          ))}
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {label && (
        <h3 className="text-[11px] font-semibold uppercase tracking-[0.06em] text-muted">
          {label}
        </h3>
      )}
      <div
        className={
          depth === 0
            ? "space-y-4"
            : "space-y-4 rounded-xl border border-hairline bg-subtle/40 p-4"
        }
      >
        {entries.map(([k, v]) => (
          <StructuredValue key={k} label={formatLabel(k)} value={v} depth={depth + 1} />
        ))}
      </div>
    </div>
  );
}

export default function AttemptDetailPage() {
  const params = useParams<{ kind: string; id: string }>();
  const { user, loading: authLoading } = useAuth();
  const [attempt, setAttempt] = useState<AttemptDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [analyzing, setAnalyzing] = useState(false);

  const loadAttempt = useCallback(async () => {
    if (!params?.kind || !params?.id) return;
    setLoading(true);
    setError(null);
    try {
      const res = await apiFetch<AttemptDetail>(`/api/v1/reports/attempts/${params.kind}/${params.id}`);
      setAttempt(res);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not load attempt.");
    } finally {
      setLoading(false);
    }
  }, [params]);

  useEffect(() => {
    if (authLoading || !user) return;
    void loadAttempt();
  }, [authLoading, user, loadAttempt]);

  async function runLecturetteAnalysis() {
    if (!attempt || analyzing) return;
    setAnalyzing(true);
    setError(null);
    try {
      await apiFetch(`/api/v1/lecturette/attempts/${attempt.id}/analyze`, { method: "POST" });
      await loadAttempt();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not run lecturette analysis.");
    } finally {
      setAnalyzing(false);
    }
  }

  const data = (attempt?.data || {}) as Record<string, unknown>;
  const payload = (data.payload || {}) as Record<string, unknown>;
  const result = (data.result || {}) as Record<string, unknown>;

  return (
    <WorkspaceShell
      mainClassName={`mx-auto w-full flex-1 px-6 pt-8 pb-24 sm:px-8 lg:pb-8 ${
        attempt?.kind === "lecturette" ? "max-w-5xl" : "max-w-4xl"
      }`}
    >
      <div className="animate-fade-up space-y-6">
        <Link
          href="/reports"
          className="inline-flex items-center gap-1.5 text-xs font-medium text-muted hover:text-ink"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Back to Reports
        </Link>

        {loading ? (
          <p className="text-sm text-muted">Loading attempt...</p>
        ) : error ? (
          <div className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800">
            {error}
          </div>
        ) : attempt ? (
          <>
            <section className="glass rounded-[1.75rem] p-6 sm:p-8">
              <h1 className="font-serif text-2xl font-normal text-ink sm:text-3xl">
                {attempt.title}
              </h1>
              {attempt.created_at && (
                <p className="mt-1.5 text-xs text-muted tabular-nums">
                  {parseServerDate(attempt.created_at).toLocaleString(undefined, {
                    dateStyle: "medium",
                    timeStyle: "short",
                  })}
                </p>
              )}
            </section>

            <section className="glass space-y-6 rounded-[1.75rem] p-6 sm:p-8">
              {attempt.kind === "ppdt" && (
                <>
                  <StructuredValue label="Action Line" value={payload.box_action} />
                  <StructuredValue label="Your Story" value={payload.story_text} />
                  <StructuredValue label="AI Feedback" value={result} />
                </>
              )}

              {attempt.kind === "piq_random" && (
                <>
                  {typeof result.summary === "string" && result.summary && (
                    <div className="space-y-1.5">
                      <h3 className="text-[11px] font-semibold uppercase tracking-[0.06em] text-muted">
                        Summary
                      </h3>
                      <p className="text-sm leading-relaxed text-ink">{result.summary}</p>
                    </div>
                  )}
                  <StructuredValue label="OLQs Demonstrated" value={result.olqs} />
                  <StructuredValue label="Strengths" value={result.strengths} />
                  <StructuredValue label="Points to Watch" value={result.red_flags} />
                  <StructuredValue label="How to Improve" value={result.improvements} />
                  <StructuredValue label="Tighter Phrasing" value={result.better_wording} />
                  {Array.isArray(payload.turns) && payload.turns.length > 0 && (
                    <div className="space-y-3 border-t border-hairline pt-5">
                      <h3 className="text-[11px] font-semibold uppercase tracking-[0.06em] text-muted">
                        Interview Q&amp;A
                      </h3>
                      {(payload.turns as Array<Record<string, unknown>>).map((t, i) => (
                        <div key={i} className="rounded-xl border border-hairline bg-white p-4">
                          <p className="text-xs font-semibold text-accent">Q{i + 1}</p>
                          <p className="mt-1 text-sm font-medium text-ink">
                            {String(t.question || "")}
                          </p>
                          <p className="mt-2 whitespace-pre-wrap text-sm leading-relaxed text-muted">
                            {String(t.answer || "")}
                          </p>
                        </div>
                      ))}
                    </div>
                  )}
                </>
              )}

              {attempt.kind === "piq_ciq" && (() => {
                const qs = Array.isArray(payload.questions)
                  ? (payload.questions as Array<Record<string, unknown>>)
                  : [];
                const answered = Array.isArray(result.answered_indices)
                  ? (result.answered_indices as number[])
                  : [];
                const missed = Array.isArray(result.missed_questions)
                  ? (result.missed_questions as Array<Record<string, unknown>>)
                  : [];
                const followups = Array.isArray(result.followups)
                  ? (result.followups as Array<Record<string, unknown>>)
                  : [];
                const orderLabel =
                  result.order_status === "in_order"
                    ? "In order"
                    : result.order_status === "out_of_order"
                      ? "Out of order"
                      : "Mostly in order";
                return (
                  <>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <h2 className="font-serif text-xl font-normal text-ink">
                        CIQ Analysis
                      </h2>
                      <span className="rounded-full bg-[#162718]/8 px-3 py-1 text-xs font-medium text-[#162718]">
                        {orderLabel}
                      </span>
                    </div>
                    {typeof result.summary === "string" && result.summary && (
                      <p className="text-sm leading-relaxed text-ink">{result.summary}</p>
                    )}
                    <StructuredValue label="Order & Structure" value={result.order_feedback} />
                    <div className="grid gap-3 sm:grid-cols-2">
                      <div className="rounded-xl bg-emerald-50/70 p-4">
                        <p className="text-xs font-medium text-emerald-900">Answered</p>
                        <p className="mt-1 text-sm font-semibold text-emerald-800 tabular-nums">
                          {answered.length} of {qs.length || answered.length + missed.length}
                        </p>
                      </div>
                      <div className="rounded-xl bg-amber-50/70 p-4">
                        <p className="text-xs font-medium text-amber-900">Missed</p>
                        <p className="mt-1 text-sm font-semibold text-amber-800 tabular-nums">
                          {missed.length}
                        </p>
                      </div>
                    </div>
                    {missed.length > 0 && (
                      <div className="space-y-2">
                        <h3 className="text-[11px] font-semibold uppercase tracking-[0.06em] text-muted">
                          Questions Missed
                        </h3>
                        <ul className="space-y-1.5 text-sm text-ink">
                          {missed.map((q, i) => (
                            <li key={i}>
                              <span className="font-mono text-xs text-amber-700">
                                Q{String(q.index ?? i + 1)}
                              </span>{" "}
                              {String(q.text || "")}
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}
                    <StructuredValue label="OLQs Demonstrated" value={result.olqs} />
                    <StructuredValue label="Strengths" value={result.strengths} />
                    <StructuredValue label="How to Improve" value={result.improvements} />
                    {followups.length > 0 && (
                      <div className="space-y-2.5 border-t border-hairline pt-5">
                        <h3 className="text-[11px] font-semibold uppercase tracking-[0.06em] text-muted">
                          Follow-up Questions
                        </h3>
                        <ol className="space-y-3">
                          {followups.map((f, i) => (
                            <li key={i} className="rounded-xl border border-hairline bg-white p-4">
                              <p className="text-sm font-medium text-ink">
                                {String(f.index ?? i + 1)}. {String(f.prompt || "")}
                              </p>
                              {Boolean(f.based_on) && (
                                <p className="mt-1 text-xs text-muted">{String(f.based_on)}</p>
                              )}
                            </li>
                          ))}
                        </ol>
                      </div>
                    )}
                    {typeof payload.answer_text === "string" && payload.answer_text.trim() && (
                      <div className="border-t border-hairline pt-5">
                        <StructuredValue label="Your Answer" value={payload.answer_text} />
                      </div>
                    )}
                    {qs.length > 0 && (
                      <div className="space-y-2 border-t border-hairline pt-5">
                        <h3 className="text-[11px] font-semibold uppercase tracking-[0.06em] text-muted">
                          Questions Asked
                        </h3>
                        <ol className="space-y-1.5 text-sm text-muted">
                          {qs.map((q, i) => (
                            <li key={i}>
                              <span className="font-mono text-xs text-ink">
                                Q{String(q.index ?? i + 1)}
                              </span>{" "}
                              {String(q.text || "")}
                            </li>
                          ))}
                        </ol>
                      </div>
                    )}
                  </>
                );
              })()}

              {attempt.kind === "lecturette" && (() => {
                const assessmentResult = data.assessment_result as LecturetteAssessmentPayload | null | undefined;
                const history = Array.isArray(data.history)
                  ? (data.history as Array<{
                      id: string;
                      topic_title: string;
                      overall_score: number | null;
                      created_at: string;
                    }>)
                  : [];
                const audioUrl =
                  typeof data.audio_url === "string" && data.audio_url
                    ? `${API_BASE}${data.audio_url}`
                    : null;
                const speechText = typeof data.speech_text === "string" ? data.speech_text.trim() : "";
                const hasAnalysis = Boolean(assessmentResult || !isEmptyValue(data.ai_analysis));
                const isInterrupted =
                  attempt.status === "evaluating_lecturette" ||
                  attempt.status === "preprocessing" ||
                  attempt.status === "transcribing";

                return (
                  <div className="space-y-6">
                    {assessmentResult && (
                      <LecturetteDashboard
                        result={assessmentResult}
                        audioUrl={audioUrl}
                        history={history}
                      />
                    )}

                    {!assessmentResult && !isEmptyValue(data.ai_analysis) && (
                      <>
                        <StructuredValue label="Overall Score" value={data.overall_score} />
                        <StructuredValue label="Category Scores" value={data.category_scores} />
                        <StructuredValue label="AI Analysis" value={data.ai_analysis} />
                      </>
                    )}

                    {!hasAnalysis && (
                      <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-amber-200/80 bg-amber-50/70 p-5">
                        <div className="space-y-1">
                          <p className="text-sm font-medium text-amber-950">
                            {isInterrupted
                              ? "Analysis was interrupted before completing."
                              : "Analysis has not been generated for this talk yet."}
                          </p>
                          {typeof data.error_message === "string" && data.error_message && (
                            <p className="text-xs text-amber-900/80">{data.error_message}</p>
                          )}
                        </div>
                        {speechText && (
                          <button
                            type="button"
                            disabled={analyzing}
                            onClick={() => void runLecturetteAnalysis()}
                            className="rounded-full bg-accent px-4 py-2 text-xs font-medium text-white transition hover:bg-accent-hover disabled:opacity-60"
                          >
                            {analyzing ? "Analyzing..." : "Run analysis"}
                          </button>
                        )}
                      </div>
                    )}

                    <StructuredValue label="Speech Transcript" value={data.speech_text} />
                    <StructuredValue label="Prep Notes" value={data.prep_notes} />
                  </div>
                );
              })()}

              {attempt.kind === "interview_lesson" && Array.isArray(data.answers) && (
                <div className="space-y-5">
                  {(data.answers as Array<Record<string, unknown>>).map((a, i) => (
                    <div key={i} className="space-y-4 rounded-xl border border-hairline bg-white p-5">
                      <div>
                        <p className="text-xs font-semibold text-accent">
                          Question {i + 1}
                        </p>
                        <p className="mt-2 whitespace-pre-wrap text-sm leading-relaxed text-ink">
                          {String(a.answer_text || "")}
                        </p>
                      </div>
                      {!isEmptyValue(a.ai_analysis) && (
                        <div className="border-t border-hairline pt-4">
                          <StructuredValue label="AI Feedback" value={a.ai_analysis} />
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}

              {attempt.kind === "oir" && Array.isArray(data.review) && (
                <div className="space-y-4">
                  <StructuredValue label="Summary" value={data.band_note} />
                  <ol className="divide-y divide-hairline">
                    {(data.review as Array<Record<string, unknown>>).map((r, i) => {
                      const opts = Array.isArray(r.options) ? (r.options as string[]) : [];
                      const sel = typeof r.selected_index === "number" ? r.selected_index : null;
                      const corr = typeof r.correct_index === "number" ? r.correct_index : null;
                      const isCorrect = Boolean(r.is_correct);
                      const letters = ["A", "B", "C", "D"];
                      return (
                        <li key={i} className="space-y-1 py-3">
                          <p className="text-sm font-medium text-ink">
                            Q{String(r.number || i + 1)}. {String(r.prompt || "")}
                          </p>
                          <p className="text-xs text-muted">
                            Your answer:{" "}
                            <span className={isCorrect ? "font-medium text-emerald-700" : sel !== null ? "font-medium text-red-700" : "text-muted"}>
                              {sel !== null ? `${letters[sel] ?? sel + 1}) ${opts[sel] ?? sel + 1}` : "Unanswered"}
                            </span>
                          </p>
                          {!isCorrect && corr !== null && opts[corr] && (
                            <p className="text-xs text-muted">
                              Correct answer:{" "}
                              <span className="font-medium text-emerald-700">
                                {letters[corr] ?? corr + 1}) {opts[corr]}
                              </span>
                            </p>
                          )}
                        </li>
                      );
                    })}
                  </ol>
                </div>
              )}
            </section>
          </>
        ) : null}
      </div>
    </WorkspaceShell>
  );
}
