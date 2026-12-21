"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import {
  ArrowLeft,
  ArrowRight,
  Check,
  CheckCircle2,
  ChevronDown,
  Download,
  Lightbulb,
  Lock,
  Mic,
  MicOff,
  Sparkles,
  Trophy,
  Upload,
  X,
} from "lucide-react";
import { API_BASE, ApiError, apiFetch, getStoredToken } from "@/lib/api";
import { useAuth } from "@/lib/auth";

interface InterviewQuestion {
  id: string;
  prompt: string;
  olqs: string[];
  audience: "all" | "fresher" | "repeater";
  follow_up: string;
  checklist: string[];
}

interface InterviewLesson {
  id: string;
  title: string;
  subtitle: string;
  estimated_minutes: number;
  xp: number;
  io_focus: string;
  tip: string;
  weak_example: string;
  strong_example: string;
  questions: InterviewQuestion[];
}

interface AIAnalysis {
  olqs: string[];
  strengths: string;
  improvements: string[];
  better_wording: string;
  model_provider?: string;
  model_identifier?: string;
}

interface SavedAnswer {
  answer_text: string;
  checklist_state: boolean[];
  ai_analysis?: AIAnalysis | null;
  updated_at: string;
}

interface LessonDetailResponse {
  pro_active: boolean;
  unit: {
    id: string;
    number: number;
    code: string;
    title: string;
  };
  lesson: InterviewLesson;
  answers: Record<string, SavedAnswer>;
  completed: boolean;
  completed_at: string | null;
  prev_lesson_id: string | null;
  next_lesson_id: string | null;
}

interface CompleteResponse {
  lesson_id: string;
  newly_completed: boolean;
  xp_awarded: number;
  stats: {
    xp: number;
    streak_days: number;
    completed_lessons: number;
    total_lessons: number;
  };
}

interface SpeechRecognitionLike {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((ev: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onerror: (() => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

const CONFETTI_PIECES = [
  { left: "12%", color: "#1f3522", delay: "0ms" },
  { left: "24%", color: "#d4a024", delay: "80ms" },
  { left: "36%", color: "#4f7a53", delay: "140ms" },
  { left: "48%", color: "#d4a024", delay: "40ms" },
  { left: "60%", color: "#1f3522", delay: "120ms" },
  { left: "72%", color: "#6e9e71", delay: "60ms" },
  { left: "84%", color: "#d4a024", delay: "160ms" },
  { left: "90%", color: "#1f3522", delay: "100ms" },
];

export default function InterviewLessonPage() {
  const params = useParams<{ lessonId: string }>();
  const router = useRouter();
  const { user, loading: authLoading } = useAuth();

  const [data, setData] = useState<LessonDetailResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // stepIndex: 0 = briefing, 1..N = questions, N+1 = complete
  const [stepIndex, setStepIndex] = useState(0);
  const [exampleTab, setExampleTab] = useState<"strong" | "weak">("strong");
  const [draftAnswers, setDraftAnswers] = useState<Record<string, string>>({});
  const [draftChecks, setDraftChecks] = useState<Record<string, boolean[]>>({});
  const [analyses, setAnalyses] = useState<Record<string, AIAnalysis | null>>({});
  const [analyzingQid, setAnalyzingQid] = useState<string | null>(null);
  const [exportingPdf, setExportingPdf] = useState(false);
  const [showFollowUp, setShowFollowUp] = useState<Record<string, boolean>>({});
  const [saving, setSaving] = useState(false);
  const [savedToast, setSavedToast] = useState<string | null>(null);
  const [completeResult, setCompleteResult] = useState<CompleteResponse | null>(null);
  const [listening, setListening] = useState(false);
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);

  useEffect(() => {
    if (authLoading) return;
    if (!user) {
      setLoading(false);
      return;
    }
    if (!params.lessonId) return;

    let cancelled = false;
    setLoading(true);
    apiFetch<LessonDetailResponse>(`/api/v1/interview/lessons/${params.lessonId}`)
      .then((res) => {
        if (cancelled) return;
        setData(res);
        const initialText: Record<string, string> = {};
        const initialChecks: Record<string, boolean[]> = {};
        const initialAnalyses: Record<string, AIAnalysis | null> = {};
        for (const q of res.lesson.questions) {
          initialText[q.id] = res.answers[q.id]?.answer_text ?? "";
          const savedChecks = res.answers[q.id]?.checklist_state;
          initialChecks[q.id] =
            savedChecks && savedChecks.length === q.checklist.length
              ? savedChecks
              : q.checklist.map(() => false);
          initialAnalyses[q.id] = res.pro_active
            ? (res.answers[q.id]?.ai_analysis ?? null)
            : null;
        }
        setDraftAnswers(initialText);
        setDraftChecks(initialChecks);
        setAnalyses(initialAnalyses);
      })
      .catch((err) => {
        if (!cancelled) {
          setError(
            err instanceof ApiError ? err.message : "Could not load this lesson.",
          );
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [authLoading, params.lessonId, user]);

  useEffect(() => {
    return () => {
      try {
        recognitionRef.current?.stop();
      } catch {
        // Ignore cleanup errors
      }
    };
  }, []);

  if (authLoading || loading) {
    return (
      <div className="flex min-h-screen items-center justify-center px-6 text-sm text-muted">
        Loading lesson...
      </div>
    );
  }

  if (!user) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center px-6 text-center">
        <p className="text-sm text-ink">Sign in to practice this interview lesson.</p>
        <div className="mt-4 flex gap-3">
          <Link href="/login" className="btn-primary">
            Sign in
          </Link>
          <Link href="/interview" className="btn-secondary">
            Back to Path
          </Link>
        </div>
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center px-6 text-center">
        <p className="text-sm text-red-700">{error || "Lesson not found."}</p>
        <Link href="/interview" className="btn-secondary mt-4">
          Back to Interview Path
        </Link>
      </div>
    );
  }

  const { lesson, unit } = data;
  const totalQuestions = lesson.questions.length;
  const totalSteps = totalQuestions + 1; // briefing + questions
  const isCompleteScreen = stepIndex > totalQuestions;
  const activeQuestion: InterviewQuestion | null =
    stepIndex >= 1 && stepIndex <= totalQuestions
      ? lesson.questions[stepIndex - 1]
      : null;

  const progressPct = isCompleteScreen
    ? 100
    : Math.round((stepIndex / totalSteps) * 100);

  function wordCount(text: string): number {
    return text.trim() ? text.trim().split(/\s+/).length : 0;
  }

  async function persistAnswer(q: InterviewQuestion): Promise<boolean> {
    setSaving(true);
    setError(null);
    try {
      await apiFetch(
        `/api/v1/interview/lessons/${lesson.id}/answers/${q.id}`,
        {
          method: "PUT",
          body: JSON.stringify({
            answer_text: draftAnswers[q.id] ?? "",
            checklist_state: draftChecks[q.id] ?? q.checklist.map(() => false),
          }),
        },
      );
      setSavedToast("Answer saved");
      window.setTimeout(() => setSavedToast(null), 1800);
      return true;
    } catch (err) {
      setError(
        err instanceof ApiError ? err.message : "Could not save your answer.",
      );
      return false;
    } finally {
      setSaving(false);
    }
  }

  async function handleNext() {
    if (listening) {
      recognitionRef.current?.stop();
      setListening(false);
    }
    if (stepIndex === 0) {
      setStepIndex(1);
      return;
    }
    if (!activeQuestion) return;

    const ok = await persistAnswer(activeQuestion);
    if (!ok) return;

    if (stepIndex < totalQuestions) {
      setStepIndex(stepIndex + 1);
      return;
    }

    // Complete the lesson
    setSaving(true);
    try {
      const done = await apiFetch<CompleteResponse>(
        `/api/v1/interview/lessons/${lesson.id}/complete`,
        { method: "POST" },
      );
      setCompleteResult(done);
      setStepIndex(totalQuestions + 1);
    } catch (err) {
      setError(
        err instanceof ApiError ? err.message : "Could not mark lesson complete.",
      );
    } finally {
      setSaving(false);
    }
  }

  function handleBack() {
    if (listening) {
      recognitionRef.current?.stop();
      setListening(false);
    }
    if (stepIndex > 0) setStepIndex(stepIndex - 1);
  }

  async function handleFileUpload(q: InterviewQuestion, file: File) {
    try {
      const text = await file.text();
      if (!text.trim()) {
        setError("That file appears to be empty.");
        return;
      }
      setDraftAnswers((prev) => ({
        ...prev,
        [q.id]: text.slice(0, 5800),
      }));
      setSavedToast(`Loaded ${file.name}`);
      window.setTimeout(() => setSavedToast(null), 2000);
    } catch {
      setError("Could not read that file. Please upload a .txt or .md note.");
    }
  }

  function toggleVoiceInput(q: InterviewQuestion) {
    if (listening) {
      recognitionRef.current?.stop();
      setListening(false);
      return;
    }
    const win = window as unknown as {
      SpeechRecognition?: new () => SpeechRecognitionLike;
      webkitSpeechRecognition?: new () => SpeechRecognitionLike;
    };
    const Ctor = win.SpeechRecognition || win.webkitSpeechRecognition;
    if (!Ctor) {
      setError(
        "Voice dictation is not supported in this browser. You can type or upload a text note instead.",
      );
      return;
    }
    const rec = new Ctor();
    rec.lang = "en-IN";
    rec.continuous = true;
    rec.interimResults = false;
    rec.onresult = (event) => {
      let transcript = "";
      for (let i = 0; i < event.results.length; i += 1) {
        const piece = event.results[i]?.[0]?.transcript;
        if (piece) transcript += `${piece} `;
      }
      const cleaned = transcript.trim();
      if (cleaned) {
        setDraftAnswers((prev) => ({
          ...prev,
          [q.id]: `${(prev[q.id] || "").trim()} ${cleaned}`.trim(),
        }));
      }
    };
    rec.onerror = () => setListening(false);
    rec.onend = () => setListening(false);
    recognitionRef.current = rec;
    setError(null);
    setListening(true);
    rec.start();
  }

  function toggleCheck(qId: string, checkIdx: number) {
    setDraftChecks((prev) => {
      const next = [...(prev[qId] || [])];
      next[checkIdx] = !next[checkIdx];
      return { ...prev, [qId]: next };
    });
  }

  async function handleExportPdf() {
    if (exportingPdf) return;
    setExportingPdf(true);
    setError(null);
    try {
      if (activeQuestion && (draftAnswers[activeQuestion.id] || "").trim()) {
        await persistAnswer(activeQuestion);
      }
      const token = getStoredToken();
      const res = await fetch(`${API_BASE}/api/v1/interview/lessons/${lesson.id}/pdf`, {
        headers: token ? { Authorization: `Bearer ${token}` } : undefined,
      });
      if (!res.ok) {
        const body = await res.json().catch(() => null);
        throw new Error(body?.detail || `Failed to export PDF (${res.status})`);
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `reflect_interview_${lesson.id}.pdf`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not export lesson PDF.");
    } finally {
      setExportingPdf(false);
    }
  }

  async function handleAnalyzeAnswer(q: InterviewQuestion) {
    if (!data?.pro_active || analyzingQid) return;
    const savedOk = await persistAnswer(q);
    if (!savedOk) return;
    setAnalyzingQid(q.id);
    setError(null);
    try {
      const res = await apiFetch<{ question_id: string; ai_analysis: AIAnalysis }>(
        `/api/v1/interview/lessons/${lesson.id}/answers/${q.id}/analyze`,
        { method: "POST" },
      );
      setAnalyses((prev) => ({ ...prev, [q.id]: res.ai_analysis }));
      setSavedToast("AI analysis ready");
      window.setTimeout(() => setSavedToast(null), 1800);
    } catch (err) {
      setError(
        err instanceof ApiError ? err.message : "Could not analyze this answer.",
      );
    } finally {
      setAnalyzingQid(null);
    }
  }

  return (
    <div className="flex min-h-screen flex-col text-ink">
      {/* Top Progress Bar Header */}
      <header className="sticky top-0 z-30 border-b border-white/50 glass-nav px-4 py-3.5 sm:px-6">
        <div className="mx-auto flex max-w-3xl items-center gap-4">
          <Link
            href="/interview"
            aria-label="Exit lesson"
            className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-white/70 bg-white/60 text-ink transition-colors hover:bg-white"
          >
            <X className="h-4 w-4" strokeWidth={2} />
          </Link>

          <div className="flex-1">
            <div className="h-3 w-full overflow-hidden rounded-full bg-accent/12">
              <div
                className="h-full rounded-full bg-accent transition-all duration-500 ease-out"
                style={{ width: `${progressPct}%` }}
              />
            </div>
          </div>

          <button
            type="button"
            disabled={exportingPdf}
            onClick={() => void handleExportPdf()}
            className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-white/70 bg-white/70 px-3 py-1.5 text-xs font-medium text-ink transition-colors hover:border-accent/40 hover:text-accent disabled:opacity-50"
          >
            <Download className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">
              {exportingPdf ? "Exporting..." : "Export PDF"}
            </span>
          </button>

          <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-accent-mist/80 px-2.5 py-1 font-mono text-[11px] font-semibold text-accent">
            <Sparkles className="h-3 w-3" />
            +{lesson.xp} XP
          </span>
        </div>
      </header>

      {/* Main Animated Step Body */}
      <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col justify-center px-5 py-8 sm:px-6 sm:py-10">
        {error && (
          <div className="mb-5 rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-700">
            {error}
          </div>
        )}

        {savedToast && (
          <div className="fixed right-5 bottom-24 z-40 inline-flex items-center gap-1.5 rounded-full bg-accent px-4 py-2 text-xs font-medium text-white shadow-lg">
            <Check className="h-3.5 w-3.5" />
            {savedToast}
          </div>
        )}

        {/* STEP 0: Micro-Briefing Card */}
        {stepIndex === 0 && (
          <div key="briefing" className="interview-step-in glass rounded-[1.75rem] p-7 sm:p-9">
            <p className="font-mono text-[11px] font-semibold tracking-[0.14em] text-accent uppercase">
              Unit {unit.number} · {unit.code} · Briefing
            </p>
            <h1 className="mt-2 font-serif text-3xl font-normal tracking-tight text-ink sm:text-4xl">
              {lesson.title}
            </h1>
            <p className="mt-2 text-sm text-muted">{lesson.subtitle}</p>

            <div className="mt-6 grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="rounded-2xl border border-hairline bg-white/65 p-4">
                <p className="text-[11px] font-semibold tracking-[0.1em] text-accent uppercase">
                  What the IO Tests
                </p>
                <p className="mt-1.5 text-sm leading-relaxed text-ink">
                  {lesson.io_focus}
                </p>
              </div>
              <div className="rounded-2xl border border-amber-200 bg-amber-50/70 p-4">
                <p className="inline-flex items-center gap-1 text-[11px] font-semibold tracking-[0.1em] text-amber-800 uppercase">
                  <Lightbulb className="h-3.5 w-3.5" />
                  Key Strategy
                </p>
                <p className="mt-1.5 text-sm leading-relaxed text-ink">
                  {lesson.tip}
                </p>
              </div>
            </div>

            {/* Interactive Weak vs Strong Toggle */}
            <div className="mt-6 rounded-2xl border border-hairline bg-white/60 p-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <p className="text-xs font-semibold text-ink">
                  Compare answer framing
                </p>
                <div className="inline-flex rounded-full bg-subtle p-1">
                  <button
                    type="button"
                    onClick={() => setExampleTab("strong")}
                    className={`rounded-full px-3 py-1 text-xs font-medium transition-colors ${
                      exampleTab === "strong"
                        ? "bg-accent text-white"
                        : "text-muted hover:text-ink"
                    }`}
                  >
                    Grounded Answer
                  </button>
                  <button
                    type="button"
                    onClick={() => setExampleTab("weak")}
                    className={`rounded-full px-3 py-1 text-xs font-medium transition-colors ${
                      exampleTab === "weak"
                        ? "bg-red-700 text-white"
                        : "text-muted hover:text-ink"
                    }`}
                  >
                    Avoid This
                  </button>
                </div>
              </div>

              <p
                className={`mt-3 rounded-xl border-l-4 px-4 py-3 text-sm leading-relaxed ${
                  exampleTab === "strong"
                    ? "border-accent bg-accent-mist/40 text-ink"
                    : "border-red-500 bg-red-50/80 text-red-950"
                }`}
              >
                &ldquo;
                {exampleTab === "strong"
                  ? lesson.strong_example
                  : lesson.weak_example}
                &rdquo;
              </p>
            </div>

            <p className="mt-5 text-xs text-muted">
              Next: Answer {totalQuestions} prompted interview questions in your own words (type, dictate, or upload a note).
            </p>
          </div>
        )}

        {/* STEP 1..N: Question Prompt & Answer Upload */}
        {activeQuestion && (
          <div
            key={activeQuestion.id}
            className="interview-step-in glass rounded-[1.75rem] p-6 sm:p-8"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-mono text-[11px] font-semibold tracking-[0.14em] text-accent uppercase">
                Prompt {stepIndex} of {totalQuestions}
              </span>
              <div className="flex flex-wrap items-center gap-1.5">
                {activeQuestion.audience === "repeater" && (
                  <span className="rounded-full bg-amber-100 px-2.5 py-0.5 text-[10px] font-semibold text-amber-800 uppercase">
                    Repeater + Fresher
                  </span>
                )}
                {activeQuestion.olqs.map((olq) => (
                  <span
                    key={olq}
                    className="rounded-full border border-accent/20 bg-accent-mist/50 px-2.5 py-0.5 text-[10px] font-medium text-accent"
                  >
                    {olq}
                  </span>
                ))}
              </div>
            </div>

            <h2 className="mt-3 font-serif text-2xl font-normal leading-snug tracking-tight text-ink sm:text-[1.75rem]">
              {activeQuestion.prompt}
            </h2>

            {/* Answer Input Toolbar */}
            <div className="mt-5 flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-medium text-muted">
                Your answer ({wordCount(draftAnswers[activeQuestion.id] || "")} words)
              </span>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => toggleVoiceInput(activeQuestion)}
                  className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-medium transition-colors ${
                    listening
                      ? "border-red-400 bg-red-50 text-red-700"
                      : "border-hairline bg-white/70 text-ink hover:border-accent/40"
                  }`}
                >
                  {listening ? (
                    <>
                      <MicOff className="h-3.5 w-3.5" />
                      Stop Mic
                    </>
                  ) : (
                    <>
                      <Mic className="h-3.5 w-3.5 text-accent" />
                      Dictate
                    </>
                  )}
                </button>

                <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-hairline bg-white/70 px-3 py-1.5 text-xs font-medium text-ink transition-colors hover:border-accent/40">
                  <Upload className="h-3.5 w-3.5 text-accent" />
                  Upload Note
                  <input
                    type="file"
                    accept=".txt,.md,text/plain"
                    className="sr-only"
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      if (file) void handleFileUpload(activeQuestion, file);
                      e.target.value = "";
                    }}
                  />
                </label>
              </div>
            </div>

            <textarea
              rows={6}
              value={draftAnswers[activeQuestion.id] || ""}
              onChange={(e) =>
                setDraftAnswers((prev) => ({
                  ...prev,
                  [activeQuestion.id]: e.target.value,
                }))
              }
              placeholder="Write naturally as if speaking to the Interviewing Officer..."
              className="field mt-2.5 text-sm leading-relaxed"
            />

            {/* Self-Check OLQ Rubric */}
            <div className="mt-5 rounded-2xl border border-hairline bg-white/55 p-4">
              <p className="text-[11px] font-semibold tracking-[0.1em] text-muted uppercase">
                Self-Check Before Moving On
              </p>
              <div className="mt-2.5 space-y-2">
                {activeQuestion.checklist.map((item, idx) => {
                  const checked = draftChecks[activeQuestion.id]?.[idx] ?? false;
                  return (
                    <button
                      key={item}
                      type="button"
                      onClick={() => toggleCheck(activeQuestion.id, idx)}
                      className={`flex w-full items-center gap-3 rounded-xl border px-3 py-2 text-left text-xs transition-all duration-150 ${
                        checked
                          ? "border-accent/35 bg-accent-mist/55 text-accent font-medium"
                          : "border-hairline bg-white/70 text-ink hover:border-accent/30"
                      }`}
                    >
                      <span
                        className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full border transition-colors ${
                          checked
                            ? "border-accent bg-accent text-white"
                            : "border-muted/40 bg-white"
                        }`}
                      >
                        {checked && <Check className="h-3 w-3" strokeWidth={2.8} />}
                      </span>
                      <span>{item}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* AI Analysis (Pro Users Only) */}
            <div className="mt-5">
              {data.pro_active ? (
                <div className="rounded-2xl border border-accent/25 bg-accent-mist/25 p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-accent">
                      <Sparkles className="h-3.5 w-3.5" />
                      AI Interview Analysis (Pro)
                    </span>
                    <button
                      type="button"
                      disabled={analyzingQid === activeQuestion.id}
                      onClick={() => void handleAnalyzeAnswer(activeQuestion)}
                      className="inline-flex items-center gap-1.5 rounded-full bg-accent px-3.5 py-1.5 text-xs font-medium text-white transition-colors hover:bg-accent-hover disabled:opacity-50"
                    >
                      <Sparkles className="h-3 w-3" />
                      {analyzingQid === activeQuestion.id
                        ? "Analyzing..."
                        : analyses[activeQuestion.id]
                          ? "Re-analyze"
                          : "Analyze Answer"}
                    </button>
                  </div>

                  {analyses[activeQuestion.id] && (
                    <div className="interview-step-in mt-4 space-y-3 border-t border-accent/15 pt-3.5 text-xs">
                      {analyses[activeQuestion.id]!.olqs.length > 0 && (
                        <div>
                          <p className="font-semibold text-muted uppercase tracking-[0.08em] text-[10px]">
                            OLQs Shown
                          </p>
                          <div className="mt-1.5 flex flex-wrap gap-1.5">
                            {analyses[activeQuestion.id]!.olqs.map((olq) => (
                              <span
                                key={olq}
                                className="rounded-full bg-accent px-2.5 py-0.5 text-[11px] font-medium text-white"
                              >
                                {olq}
                              </span>
                            ))}
                          </div>
                        </div>
                      )}

                      {analyses[activeQuestion.id]!.strengths && (
                        <div>
                          <p className="font-semibold text-accent">What Worked Well</p>
                          <p className="mt-0.5 leading-relaxed text-ink">
                            {analyses[activeQuestion.id]!.strengths}
                          </p>
                        </div>
                      )}

                      {analyses[activeQuestion.id]!.improvements.length > 0 && (
                        <div>
                          <p className="font-semibold text-ink">Improvements</p>
                          <ul className="mt-1 list-disc space-y-1 pl-4 text-ink">
                            {analyses[activeQuestion.id]!.improvements.map((imp) => (
                              <li key={imp}>{imp}</li>
                            ))}
                          </ul>
                        </div>
                      )}

                      {analyses[activeQuestion.id]!.better_wording && (
                        <div className="rounded-xl border border-accent/25 bg-white/80 p-3">
                          <div className="flex items-center justify-between gap-2">
                            <p className="font-semibold text-accent">Better Wording</p>
                            <button
                              type="button"
                              onClick={() => {
                                setDraftAnswers((prev) => ({
                                  ...prev,
                                  [activeQuestion.id]: analyses[activeQuestion.id]!.better_wording,
                                }));
                                setSavedToast("Replaced with refined wording");
                                window.setTimeout(() => setSavedToast(null), 1800);
                              }}
                              className="text-[11px] font-medium text-accent hover:underline"
                            >
                              Use wording
                            </button>
                          </div>
                          <p className="mt-1 leading-relaxed text-ink">
                            &ldquo;{analyses[activeQuestion.id]!.better_wording}&rdquo;
                          </p>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              ) : (
                <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-hairline bg-white/55 px-4 py-3 text-xs">
                  <div className="flex items-center gap-2 text-muted">
                    <Lock className="h-3.5 w-3.5 shrink-0 text-accent" />
                    <span>
                      <strong className="text-ink">AI Analysis is a Pro feature</strong> — OLQ tagging, better wording, and improvement feedback.
                    </span>
                  </div>
                  <Link
                    href="/pricing"
                    className="shrink-0 font-semibold text-accent hover:underline"
                  >
                    Upgrade →
                  </Link>
                </div>
              )}
            </div>

            {/* Expandable IO Follow-up Probe */}
            <div className="mt-4">
              <button
                type="button"
                onClick={() =>
                  setShowFollowUp((prev) => ({
                    ...prev,
                    [activeQuestion.id]: !prev[activeQuestion.id],
                  }))
                }
                className="inline-flex items-center gap-1.5 text-xs font-medium text-accent hover:underline"
              >
                <ChevronDown
                  className={`h-3.5 w-3.5 transition-transform ${
                    showFollowUp[activeQuestion.id] ? "rotate-180" : ""
                  }`}
                />
                {showFollowUp[activeQuestion.id]
                  ? "Hide likely IO follow-up"
                  : "Show likely IO follow-up"}
              </button>
              {showFollowUp[activeQuestion.id] && (
                <p className="mt-2 rounded-xl border border-accent/20 bg-accent-mist/35 px-4 py-2.5 text-xs text-ink">
                  <strong>IO Follow-up:</strong> &ldquo;{activeQuestion.follow_up}&rdquo;
                </p>
              )}
            </div>
          </div>
        )}

        {/* COMPLETE CELEBRATION SCREEN */}
        {isCompleteScreen && (
          <div
            key="complete"
            className="glass relative overflow-hidden rounded-[1.75rem] px-6 py-12 text-center sm:px-10"
          >
            {/* Subtle celebratory confetti */}
            <div aria-hidden="true" className="pointer-events-none absolute inset-x-0 top-0 h-28">
              {CONFETTI_PIECES.map((c, idx) => (
                <span
                  key={idx}
                  style={{
                    left: c.left,
                    backgroundColor: c.color,
                    animationDelay: c.delay,
                  }}
                  className="interview-confetti absolute top-2 h-2.5 w-2.5 rounded-xs"
                />
              ))}
            </div>

            <div className="interview-pop-in mx-auto flex h-20 w-20 items-center justify-center rounded-full bg-accent text-white shadow-lg">
              <Trophy className="h-9 w-9 text-[#d4a024]" strokeWidth={2} />
            </div>

            <h1 className="mt-5 font-serif text-3xl font-normal tracking-tight text-ink sm:text-4xl">
              Lesson Complete!
            </h1>
            <p className="mt-2 text-sm text-muted">
              You saved your answers for{" "}
              <strong className="text-ink">{lesson.title}</strong>.
            </p>

            <div className="mx-auto mt-6 grid max-w-md grid-cols-3 gap-3">
              <div className="rounded-2xl bg-white/70 p-3.5">
                <p className="text-[10px] font-semibold tracking-wider text-muted uppercase">
                  XP Earned
                </p>
                <p className="mt-1 font-mono text-lg font-bold text-accent">
                  +{completeResult?.xp_awarded ?? 0}
                </p>
              </div>
              <div className="rounded-2xl bg-white/70 p-3.5">
                <p className="text-[10px] font-semibold tracking-wider text-muted uppercase">
                  Streak
                </p>
                <p className="mt-1 font-mono text-lg font-bold text-amber-700">
                  {completeResult?.stats.streak_days ?? 1}d
                </p>
              </div>
              <div className="rounded-2xl bg-white/70 p-3.5">
                <p className="text-[10px] font-semibold tracking-wider text-muted uppercase">
                  Done
                </p>
                <p className="mt-1 font-mono text-lg font-bold text-ink">
                  {completeResult?.stats.completed_lessons ?? 1}/
                  {completeResult?.stats.total_lessons ?? 18}
                </p>
              </div>
            </div>

            <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
              <button
                type="button"
                disabled={exportingPdf}
                onClick={() => void handleExportPdf()}
                className="btn-secondary"
              >
                <Download className="h-4 w-4" />
                {exportingPdf ? "Exporting..." : "Export Lesson PDF"}
              </button>
              {data.next_lesson_id ? (
                <button
                  type="button"
                  onClick={() => router.push(`/interview/${data.next_lesson_id}`)}
                  className="btn-primary"
                >
                  Next Lesson
                  <ArrowRight className="h-4 w-4" />
                </button>
              ) : (
                <Link href="/interview" className="btn-primary">
                  <CheckCircle2 className="h-4 w-4" />
                  Finish Course
                </Link>
              )}
              <Link href="/interview" className="btn-secondary">
                Back to Course Path
              </Link>
            </div>
          </div>
        )}
      </main>

      {/* Bottom Action Dock */}
      {!isCompleteScreen && (
        <footer className="sticky bottom-0 z-30 border-t border-white/50 glass-nav px-4 py-3.5 sm:px-6">
          <div className="mx-auto flex max-w-3xl items-center justify-between gap-4">
            <button
              type="button"
              disabled={stepIndex === 0 || saving}
              onClick={handleBack}
              className="btn-secondary disabled:opacity-40"
            >
              <ArrowLeft className="h-4 w-4" />
              Back
            </button>

            <button
              type="button"
              disabled={saving}
              onClick={() => void handleNext()}
              className="btn-primary disabled:opacity-60"
            >
              {saving
                ? "Saving..."
                : stepIndex === 0
                  ? "Start Prompts"
                  : stepIndex < totalQuestions
                    ? "Save & Next"
                    : "Save & Complete Lesson"}
              <ArrowRight className="h-4 w-4" />
            </button>
          </div>
        </footer>
      )}
    </div>
  );
}
