"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { WorkspaceShell } from "@/components/WorkspaceShell";
import { ApiError, apiFetch, parseServerDate } from "@/lib/api";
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

function JsonSection({ label, value }: { label: string; value: unknown }) {
  if (value === null || value === undefined || value === "") return null;
  if (Array.isArray(value) && value.length === 0) return null;
  return (
    <div className="space-y-1.5">
      <h3 className="text-xs font-semibold uppercase tracking-wide text-muted">{label}</h3>
      {typeof value === "string" ? (
        <p className="whitespace-pre-wrap text-sm leading-relaxed text-ink">{value}</p>
      ) : Array.isArray(value) && value.every((x) => typeof x === "string") ? (
        <ul className="list-disc space-y-1 pl-5 text-sm text-ink">
          {(value as string[]).map((item, i) => (
            <li key={i}>{item}</li>
          ))}
        </ul>
      ) : (
        <pre className="overflow-x-auto rounded-xl border border-hairline bg-subtle p-4 text-xs text-ink">
          {JSON.stringify(value, null, 2)}
        </pre>
      )}
    </div>
  );
}

export default function AttemptDetailPage() {
  const params = useParams<{ kind: string; id: string }>();
  const { user, loading: authLoading } = useAuth();
  const [attempt, setAttempt] = useState<AttemptDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (authLoading || !user || !params?.kind || !params?.id) return;
    apiFetch<AttemptDetail>(`/api/v1/reports/attempts/${params.kind}/${params.id}`)
      .then((res) => setAttempt(res))
      .catch((err) => setError(err instanceof ApiError ? err.message : "Could not load attempt."))
      .finally(() => setLoading(false));
  }, [authLoading, user, params]);

  const data = (attempt?.data || {}) as Record<string, unknown>;
  const payload = (data.payload || {}) as Record<string, unknown>;
  const result = (data.result || {}) as Record<string, unknown>;

  return (
    <WorkspaceShell mainClassName="mx-auto w-full max-w-4xl flex-1 px-6 py-8 sm:px-8">
      <div className="animate-fade-up space-y-6">
        <Link
          href="/reports"
          className="inline-flex items-center gap-1.5 text-xs font-medium text-muted hover:text-ink"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Back to Reports &amp; Attempts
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
              <p className="text-xs font-medium uppercase tracking-wide text-accent">
                {attempt.kind.replace("_", " ")}
              </p>
              <h1 className="mt-1 font-serif text-2xl font-normal text-ink sm:text-3xl">
                {attempt.title}
              </h1>
              {attempt.subtitle && <p className="mt-2 text-sm text-muted">{attempt.subtitle}</p>}
              {attempt.created_at && (
                <p className="mt-2 text-xs text-muted tabular-nums">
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
                  <JsonSection label="Action Line" value={payload.box_action} />
                  <JsonSection label="Your Story" value={payload.story_text} />
                  <JsonSection label="Summary" value={result.summary} />
                  <JsonSection label="Box Alignment" value={result.box_alignment} />
                  <JsonSection label="Story Structure" value={result.story_structure} />
                  <JsonSection label="OLQs Demonstrated" value={result.olqs} />
                  <JsonSection label="Strengths" value={result.strengths} />
                  <JsonSection label="Improvements" value={result.improvements} />
                  <JsonSection label="Narration Tips" value={result.narration_tips} />
                </>
              )}

              {(attempt.kind === "piq_random" || attempt.kind === "piq_ciq") && (
                <>
                  {Array.isArray(payload.turns) && (
                    <div className="space-y-4">
                      <h3 className="text-xs font-semibold uppercase tracking-wide text-muted">
                        Interview Q&amp;A
                      </h3>
                      {(payload.turns as Array<Record<string, unknown>>).map((t, i) => (
                        <div key={i} className="rounded-xl border border-hairline bg-white p-4">
                          <p className="text-xs font-semibold text-accent">Q{i + 1}</p>
                          <p className="mt-1 text-sm font-medium text-ink">
                            {String(t.question || "")}
                          </p>
                          <p className="mt-2 whitespace-pre-wrap text-sm text-muted">
                            {String(t.answer || "")}
                          </p>
                        </div>
                      ))}
                    </div>
                  )}
                  <JsonSection label="Your Answer" value={payload.answer_text} />
                  <JsonSection label="Questions" value={payload.questions} />
                  <JsonSection label="AI Evaluation" value={result} />
                </>
              )}

              {attempt.kind === "lecturette" && (
                <>
                  <JsonSection label="Prep Notes" value={data.prep_notes} />
                  <JsonSection label="Speech Transcript" value={data.speech_text} />
                  <JsonSection label="Category Scores" value={data.category_scores} />
                  <JsonSection label="AI Assessment" value={data.ai_analysis} />
                </>
              )}

              {attempt.kind === "interview_lesson" && Array.isArray(data.answers) && (
                <div className="space-y-4">
                  {(data.answers as Array<Record<string, unknown>>).map((a, i) => (
                    <div key={i} className="rounded-xl border border-hairline bg-white p-4">
                      <p className="text-xs font-semibold text-accent">
                        Question {String(a.question_id || i + 1)}
                      </p>
                      <p className="mt-2 whitespace-pre-wrap text-sm leading-relaxed text-ink">
                        {String(a.answer_text || "")}
                      </p>
                      {Boolean(a.ai_analysis) && (
                        <div className="mt-3">
                          <JsonSection label="AI Feedback" value={a.ai_analysis} />
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}

              {attempt.kind === "oir" && Array.isArray(data.review) && (
                <div className="space-y-3">
                  <JsonSection label="Band Note" value={data.band_note} />
                  <ol className="divide-y divide-hairline">
                    {(data.review as Array<Record<string, unknown>>).map((r, i) => {
                      const opts = Array.isArray(r.options) ? (r.options as string[]) : [];
                      const sel = typeof r.selected_index === "number" ? r.selected_index : null;
                      return (
                        <li key={i} className="py-3">
                          <p className="text-sm font-medium text-ink">
                            Q{String(r.number || i + 1)}. {String(r.prompt || "")}
                          </p>
                          <p className="mt-1 text-xs text-muted">
                            Your answer: {sel !== null ? opts[sel] ?? sel + 1 : "Unanswered"}
                          </p>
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
