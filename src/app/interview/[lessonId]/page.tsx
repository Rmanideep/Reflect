"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import {
  ArrowLeft,
  Check,
  CheckCircle2,
  ChevronDown,
  Download,
  Lock,
  Mic,
  MicOff,
  RefreshCw,
  Sparkles,
  Trophy,
  Upload,
  Volume2,
  X,
} from "lucide-react";
import { API_BASE, ApiError, apiFetch, downloadPdf, getStoredToken } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { speakOfficerQuestion, stopOfficerSpeech } from "@/lib/officer-voice";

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
  { left: "14%", color: "#1f3522", delay: "0ms" },
  { left: "26%", color: "#d4a024", delay: "80ms" },
  { left: "40%", color: "#4f7a53", delay: "130ms" },
  { left: "54%", color: "#d4a024", delay: "40ms" },
  { left: "68%", color: "#1f3522", delay: "110ms" },
  { left: "82%", color: "#6e9e71", delay: "60ms" },
];

export default function InterviewLessonPage() {
  const params = useParams<{ lessonId: string }>();
  const router = useRouter();
  const { user, loading: authLoading } = useAuth();

  const [data, setData] = useState<LessonDetailResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [stepIndex, setStepIndex] = useState(0);
  const [exampleTab, setExampleTab] = useState<"strong" | "weak">("strong");
  const [draftAnswers, setDraftAnswers] = useState<Record<string, string>>({});
  const [draftChecks, setDraftChecks] = useState<Record<string, boolean[]>>({});
  const [analyses, setAnalyses] = useState<Record<string, AIAnalysis | null>>({});
  const [analyzingQid, setAnalyzingQid] = useState<string | null>(null);
  const [exportingPdf, setExportingPdf] = useState(false);
  const [regeneratingPiq, setRegeneratingPiq] = useState(false);
  const [showFollowUp, setShowFollowUp] = useState<Record<string, boolean>>({});
  const [saving, setSaving] = useState(false);
  const [savedToast, setSavedToast] = useState<string | null>(null);
  const [completeResult, setCompleteResult] = useState<CompleteResponse | null>(null);
  const [loadErrorStatus, setLoadErrorStatus] = useState<number | null>(null);
  const [listening, setListening] = useState(false);
  const [transcribing, setTranscribing] = useState(false);
  const [extractingNote, setExtractingNote] = useState(false);
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const baseDraftRef = useRef<string>("");
  const officerAudioRef = useRef<HTMLAudioElement | null>(null);
  const [speakingQuestion, setSpeakingQuestion] = useState(false);

  function hydrateLesson(res: LessonDetailResponse) {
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
    if (res.completed && res.lesson.questions.length > 0) {
      setStepIndex(res.lesson.questions.length + 1);
    }
  }

  useEffect(() => {
    if (authLoading) return;
    if (!user) {
      setLoading(false);
      return;
    }
    if (!params.lessonId) return;

    let cancelled = false;
    setLoading(true);
    setError(null);
    setLoadErrorStatus(null);
    apiFetch<LessonDetailResponse>(`/api/v1/interview/lessons/${params.lessonId}`)
      .then((res) => {
        if (!cancelled) hydrateLesson(res);
      })
      .catch((err) => {
        if (!cancelled) {
          setError(
            err instanceof ApiError ? err.message : "Could not load this lesson.",
          );
          setLoadErrorStatus(err instanceof ApiError ? err.status : null);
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
      stopOfficerSpeech(officerAudioRef.current);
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
        <p className="text-[15px] text-ink">Sign in to open this interview lesson.</p>
        <div className="mt-5 flex gap-3">
          <Link href="/login" className="btn-primary">
            Sign in
          </Link>
          <Link href="/interview" className="btn-secondary">
            Back to course
          </Link>
        </div>
      </div>
    );
  }

  if (!data) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center px-6 text-center">
        <p className="max-w-md text-[15px] text-ink">
          {error || "This lesson could not be loaded."}
        </p>
        <div className="mt-5 flex gap-3">
          {loadErrorStatus === 402 && (
            <Link href="/pricing" className="btn-primary">
              View Pro plan
            </Link>
          )}
          <Link
            href="/interview"
            className={loadErrorStatus === 402 ? "btn-secondary" : "btn-primary"}
          >
            Back to course
          </Link>
        </div>
      </div>
    );
  }

  const { lesson, unit } = data;
  const isPiqLesson = lesson.id === "piq-personal";
  const totalQuestions = lesson.questions.length;
  const totalSteps = totalQuestions + 1;
  const isCompleteScreen = totalQuestions > 0 && stepIndex > totalQuestions;
  const activeQuestion: InterviewQuestion | null =
    stepIndex >= 1 && stepIndex <= totalQuestions
      ? lesson.questions[stepIndex - 1]
      : null;

  const activeAnswerEmpty =
    activeQuestion !== null && !(draftAnswers[activeQuestion.id] ?? "").trim();

  const progressPct = isCompleteScreen
    ? 100
    : Math.round((stepIndex / totalSteps) * 100);

  function wordCount(text: string): number {
    return text.trim() ? text.trim().split(/\s+/).length : 0;
  }

  function showToast(msg: string) {
    setSavedToast(msg);
    window.setTimeout(() => setSavedToast(null), 1800);
  }

  function stopQuestionSpeech() {
    stopOfficerSpeech(officerAudioRef.current);
    officerAudioRef.current = null;
    setSpeakingQuestion(false);
  }

  function hearQuestion(prompt: string) {
    setSpeakingQuestion(true);
    void speakOfficerQuestion(prompt, officerAudioRef, () => setSpeakingQuestion(false));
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
      showToast("Saved");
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

  async function handleRegeneratePiq() {
    if (regeneratingPiq) return;
    setRegeneratingPiq(true);
    setError(null);
    try {
      await apiFetch("/api/v1/interview/piq-lesson/generate", { method: "POST" });
      const refreshed = await apiFetch<LessonDetailResponse>(
        "/api/v1/interview/lessons/piq-personal",
      );
      hydrateLesson(refreshed);
      setStepIndex(0);
      showToast("Updated from your PIQ");
    } catch (err) {
      setError(
        err instanceof ApiError
          ? err.message
          : "Could not refresh questions from your PIQ.",
      );
    } finally {
      setRegeneratingPiq(false);
    }
  }

  async function handleNext() {
    if (listening) {
      recognitionRef.current?.stop();
      setListening(false);
    }
    stopQuestionSpeech();
    if (stepIndex === 0) {
      if (totalQuestions === 0) {
        await handleRegeneratePiq();
        return;
      }
      setStepIndex(1);
      hearQuestion(lesson.questions[0].prompt);
      return;
    }
    if (!activeQuestion) return;

    const ok = await persistAnswer(activeQuestion);
    if (!ok) return;

    if (stepIndex < totalQuestions) {
      const nextQuestion = lesson.questions[stepIndex];
      setStepIndex(stepIndex + 1);
      if (nextQuestion) hearQuestion(nextQuestion.prompt);
      return;
    }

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
        err instanceof ApiError ? err.message : "Could not complete lesson.",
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
    setError(null);
    const lowerName = file.name.toLowerCase();
    const isBinaryDoc =
      lowerName.endsWith(".pdf") ||
      lowerName.endsWith(".jpg") ||
      lowerName.endsWith(".jpeg") ||
      lowerName.endsWith(".png") ||
      lowerName.endsWith(".webp") ||
      file.type === "application/pdf" ||
      file.type.startsWith("image/");

    if (isBinaryDoc) {
      if (file.size > 10 * 1024 * 1024) {
        setError("File exceeds the 10 MB limit. Please upload a smaller image or PDF.");
        return;
      }
      setExtractingNote(true);
      try {
        const token = getStoredToken();
        const form = new FormData();
        form.append("file", file, file.name);
        const res = await fetch(`${API_BASE}/api/v1/ocr/extract`, {
          method: "POST",
          headers: token ? { Authorization: `Bearer ${token}` } : {},
          body: form,
        });
        const body = (await res.json().catch(() => ({}))) as {
          extracted_text?: string;
          detail?: string;
        };
        if (!res.ok) {
          throw new ApiError(body.detail || "Could not extract text from that file.", res.status);
        }
        const extracted = (body.extracted_text || "").trim();
        if (!extracted) {
          setError("No readable text was found in that file.");
          return;
        }
        const clipped = extracted.slice(0, 5800);
        setDraftAnswers((prev) => ({
          ...prev,
          [q.id]: clipped,
        }));
        // Persist extracted text so it is ready immediately for Qwen 35B analysis.
        try {
          await apiFetch(`/api/v1/interview/lessons/${lesson.id}/answers/${q.id}`, {
            method: "PUT",
            body: JSON.stringify({
              answer_text: clipped,
              checklist_state: draftChecks[q.id] ?? q.checklist.map(() => false),
            }),
          });
        } catch {
          // Keep extracted text in the draft box even if background save fails.
        }
        showToast(`Extracted ${file.name}`);
      } catch (err) {
        setError(
          err instanceof ApiError
            ? err.message
            : "Could not extract text from that photo or PDF.",
        );
      } finally {
        setExtractingNote(false);
      }
      return;
    }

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
      showToast(`Loaded ${file.name}`);
    } catch {
      setError("Could not read that file. Upload a .txt, .md, .pdf, or photo (JPG/PNG/WEBP).");
    }
  }

  async function transcribeRecordedAnswer(q: InterviewQuestion, blob: Blob, basePrefix: string) {
    if (blob.size < 200 || blob.size > 10 * 1024 * 1024) return;
    setTranscribing(true);
    try {
      const token = getStoredToken();
      const form = new FormData();
      const ext = blob.type.includes("mp4") ? "m4a" : "webm";
      form.append("audio", blob, `interview.${ext}`);
      const res = await fetch(`${API_BASE}/api/v1/interview/transcribe`, {
        method: "POST",
        headers: token ? { Authorization: `Bearer ${token}` } : {},
        body: form,
      });
      const body = (await res.json().catch(() => ({}))) as { text?: string };
      const refined = (body.text || "").trim();
      if (res.ok && refined) {
        const merged = basePrefix ? `${basePrefix} ${refined}`.trim() : refined;
        setDraftAnswers((prev) => ({
          ...prev,
          [q.id]: merged.slice(0, 5800),
        }));
        showToast("Refined with Whisper");
      }
    } catch {
      // Keep live browser dictation text if Whisper transcription fails.
    } finally {
      setTranscribing(false);
    }
  }

  function toggleVoiceInput(q: InterviewQuestion) {
    if (listening) {
      recognitionRef.current?.stop();
      if (mediaRecorderRef.current && mediaRecorderRef.current.state !== "inactive") {
        mediaRecorderRef.current.stop();
      }
      setListening(false);
      return;
    }
    const win = window as unknown as {
      SpeechRecognition?: new () => SpeechRecognitionLike;
      webkitSpeechRecognition?: new () => SpeechRecognitionLike;
    };
    const Ctor = win.SpeechRecognition || win.webkitSpeechRecognition;
    if (!Ctor) {
      setError("Voice dictation is not supported in this browser.");
      return;
    }
    baseDraftRef.current = (draftAnswers[q.id] || "").trim();
    audioChunksRef.current = [];

    if (typeof navigator !== "undefined" && navigator.mediaDevices?.getUserMedia && typeof MediaRecorder !== "undefined") {
      navigator.mediaDevices
        .getUserMedia({ audio: true })
        .then((stream) => {
          const recorder = new MediaRecorder(stream);
          recorder.ondataavailable = (ev) => {
            if (ev.data && ev.data.size > 0) audioChunksRef.current.push(ev.data);
          };
          recorder.onstop = () => {
            stream.getTracks().forEach((t) => t.stop());
            const blob = new Blob(audioChunksRef.current, {
              type: recorder.mimeType || "audio/webm",
            });
            audioChunksRef.current = [];
            void transcribeRecordedAnswer(q, blob, baseDraftRef.current);
          };
          mediaRecorderRef.current = recorder;
          recorder.start();
        })
        .catch(() => {
          // Continue with browser live dictation if MediaRecorder mic stream is unavailable.
        });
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
          [q.id]: `${baseDraftRef.current} ${cleaned}`.trim().slice(0, 5800),
        }));
      }
    };
    rec.onerror = () => {
      setListening(false);
      if (mediaRecorderRef.current && mediaRecorderRef.current.state !== "inactive") {
        mediaRecorderRef.current.stop();
      }
    };
    rec.onend = () => {
      setListening(false);
      if (mediaRecorderRef.current && mediaRecorderRef.current.state !== "inactive") {
        mediaRecorderRef.current.stop();
      }
    };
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
      await downloadPdf(
        `/api/v1/interview/lessons/${lesson.id}/pdf`,
        `reflect_interview_${lesson.id}.pdf`,
        "Failed to export PDF",
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not export PDF.");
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
      showToast("Analysis ready");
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
      {/* Top Progress Header */}
      <header className="sticky top-0 z-30 border-b border-hairline bg-canvas/85 px-4 py-3.5 backdrop-blur-md sm:px-6">
        <div className="mx-auto flex max-w-3xl items-center gap-4">
          <Link
            href="/interview"
            aria-label="Exit lesson"
            className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-hairline bg-white text-ink transition-colors hover:bg-subtle"
          >
            <X className="h-4 w-4" strokeWidth={2} />
          </Link>

          <div className="flex-1">
            <div className="h-2.5 w-full overflow-hidden rounded-full bg-accent/12">
              <div
                className="h-full rounded-full bg-accent transition-all duration-500 ease-out"
                style={{ width: `${progressPct}%` }}
              />
            </div>
          </div>
        </div>
      </header>

      {/* Main Step Area */}
      <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col justify-center px-5 py-10 sm:px-6 sm:py-12">
        {error && (
          <div className="mb-6 rounded-2xl border border-red-200 bg-red-50 px-5 py-3.5 text-sm text-red-700">
            {error}
          </div>
        )}

        {savedToast && (
          <div className="fixed right-5 bottom-24 z-40 inline-flex items-center gap-1.5 rounded-full bg-accent px-4 py-2 text-sm font-medium text-white shadow-lg">
            <Check className="h-4 w-4" />
            {savedToast}
          </div>
        )}

        {/* Briefing Step */}
        {stepIndex === 0 && (
          <div key="briefing" className="interview-step-in space-y-8 rounded-2xl border border-hairline bg-white/85 p-7 sm:p-10">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div>
                <h1 className="type-page text-ink">{lesson.title}</h1>
                <p className="mt-2.5 max-w-[60ch] text-[15px] leading-relaxed text-muted">
                  {lesson.subtitle}
                </p>
              </div>
              {isPiqLesson && (
                <button
                  type="button"
                  disabled={regeneratingPiq}
                  onClick={() => void handleRegeneratePiq()}
                  className="inline-flex items-center gap-1.5 rounded-full border border-hairline bg-subtle px-3.5 py-1.5 text-sm font-medium text-ink transition-colors hover:border-accent/40 disabled:opacity-50"
                >
                  <RefreshCw className={`h-3.5 w-3.5 ${regeneratingPiq ? "animate-spin" : ""}`} />
                  {regeneratingPiq ? "Refreshing..." : "Refresh from PIQ"}
                </button>
              )}
            </div>

            <div className="grid grid-cols-1 gap-6 border-y border-hairline py-6 sm:grid-cols-2">
              <div>
                <p className="text-sm font-medium text-accent">What the IO checks</p>
                <p className="mt-1.5 text-[15px] leading-relaxed text-ink">
                  {lesson.io_focus}
                </p>
              </div>
              <div>
                <p className="text-sm font-medium text-ink">Approach</p>
                <p className="mt-1.5 text-[15px] leading-relaxed text-muted">
                  {lesson.tip}
                </p>
              </div>
            </div>

            {/* Weak vs Strong Framing */}
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <p className="text-sm font-medium text-ink">Example framing</p>
                <div className="inline-flex rounded-full bg-subtle p-1">
                  <button
                    type="button"
                    onClick={() => setExampleTab("strong")}
                    className={`rounded-full px-3.5 py-1 text-sm font-medium transition-colors ${
                      exampleTab === "strong"
                        ? "bg-accent text-white"
                        : "text-muted hover:text-ink"
                    }`}
                  >
                    Grounded
                  </button>
                  <button
                    type="button"
                    onClick={() => setExampleTab("weak")}
                    className={`rounded-full px-3.5 py-1 text-sm font-medium transition-colors ${
                      exampleTab === "weak"
                        ? "bg-red-700 text-white"
                        : "text-muted hover:text-ink"
                    }`}
                  >
                    Avoid
                  </button>
                </div>
              </div>

              <p
                className={`rounded-2xl px-5 py-4 text-[15px] leading-relaxed ${
                  exampleTab === "strong"
                    ? "bg-accent-mist/45 text-ink"
                    : "bg-red-50 text-red-950"
                }`}
              >
                &ldquo;
                {exampleTab === "strong"
                  ? lesson.strong_example
                  : lesson.weak_example}
                &rdquo;
              </p>
            </div>

            <p className="text-sm tabular-nums text-muted">
              {totalQuestions > 0
                ? `${totalQuestions} prompts · ${lesson.estimated_minutes} min`
                : "Generate questions from your PIQ to start."}
            </p>
          </div>
        )}

        {/* Question Step */}
        {activeQuestion && (
          <div
            key={activeQuestion.id}
            className="interview-step-in space-y-6 rounded-2xl border border-hairline bg-white/85 p-7 sm:p-10"
          >
            <div className="flex flex-wrap items-center justify-between gap-2 text-sm text-muted">
              <span className="tabular-nums">
                {unit.code} · Question {stepIndex} of {totalQuestions}
              </span>
              {activeQuestion.audience === "repeater" && (
                <span className="rounded-full bg-amber-100 px-2.5 py-0.5 text-xs font-medium text-amber-800">
                  Fresher &amp; Repeater
                </span>
              )}
            </div>

            <h2 className="font-serif text-[1.75rem] font-normal leading-[1.22] tracking-tight text-ink sm:text-[2.1rem]">
              {activeQuestion.prompt}
            </h2>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() =>
                  speakingQuestion
                    ? stopQuestionSpeech()
                    : hearQuestion(activeQuestion.prompt)
                }
                className="inline-flex items-center gap-1.5 rounded-full border border-hairline bg-white px-3.5 py-1.5 text-sm font-medium text-ink hover:border-accent/40"
              >
                <Volume2 className="h-4 w-4 text-accent" />
                {speakingQuestion ? "Stop officer voice" : "Hear officer question"}
              </button>
              <span className="text-xs text-muted">Spoken in one Indian officer voice.</span>
            </div>

            {/* Toolbar */}
            <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
              <span className="text-sm tabular-nums text-muted">
                {wordCount(draftAnswers[activeQuestion.id] || "")} words
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => toggleVoiceInput(activeQuestion)}
                  className={`inline-flex items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-sm font-medium transition-colors ${
                    listening
                      ? "border-red-300 bg-red-50 text-red-700"
                      : "border-hairline bg-white text-ink hover:border-accent/40"
                  }`}
                >
                  {listening ? (
                    <>
                      <MicOff className="h-4 w-4" />
                      Stop
                    </>
                  ) : transcribing ? (
                    <>
                      <Mic className="h-4 w-4 text-accent" />
                      Transcribing...
                    </>
                  ) : (
                    <>
                      <Mic className="h-4 w-4 text-accent" />
                      Dictate
                    </>
                  )}
                </button>

                <label
                  className={`inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-hairline bg-white px-3.5 py-1.5 text-sm font-medium text-ink transition-colors hover:border-accent/40 ${
                    extractingNote ? "pointer-events-none opacity-60" : ""
                  }`}
                >
                  <Upload className="h-4 w-4 text-accent" />
                  {extractingNote ? "Extracting..." : "Upload note"}
                  <input
                    type="file"
                    accept=".txt,.md,.pdf,.jpg,.jpeg,.png,.webp,text/plain,application/pdf,image/jpeg,image/png,image/webp"
                    disabled={extractingNote}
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
              placeholder="Write your answer naturally, as you would say it to the IO..."
              className="field text-[15px] leading-relaxed"
            />

            {/* Pro AI Analysis */}
            <div className="border-t border-hairline pt-6">
              {data.pro_active ? (
                <div className="space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <span className="inline-flex items-center gap-1.5 text-sm font-medium text-ink">
                      <Sparkles className="h-4 w-4 text-accent" />
                      AI feedback
                    </span>
                    <button
                      type="button"
                      disabled={analyzingQid === activeQuestion.id}
                      onClick={() => void handleAnalyzeAnswer(activeQuestion)}
                      className="btn-secondary min-h-9 px-4 py-1.5 text-sm disabled:opacity-50"
                    >
                      {analyzingQid === activeQuestion.id
                        ? "Analyzing..."
                        : analyses[activeQuestion.id]
                          ? "Analyze again"
                          : "Analyze answer"}
                    </button>
                  </div>

                  {analyses[activeQuestion.id] && (
                    <div className="interview-step-in space-y-4 rounded-2xl bg-accent-mist/30 p-5 text-[15px]">
                      {analyses[activeQuestion.id]!.olqs.length > 0 && (
                        <div className="flex flex-wrap gap-2">
                          {analyses[activeQuestion.id]!.olqs.map((olq) => (
                            <span
                              key={olq}
                              className="rounded-full bg-accent px-3 py-1 text-xs font-medium text-white"
                            >
                              {olq}
                            </span>
                          ))}
                        </div>
                      )}

                      {analyses[activeQuestion.id]!.strengths && (
                        <p className="leading-relaxed text-ink">
                          <span className="font-medium text-accent">Worked well: </span>
                          {analyses[activeQuestion.id]!.strengths}
                        </p>
                      )}

                      {analyses[activeQuestion.id]!.improvements.length > 0 && (
                        <ul className="list-disc space-y-1.5 pl-5 text-sm leading-relaxed text-ink">
                          {analyses[activeQuestion.id]!.improvements.map((imp) => (
                            <li key={imp}>{imp}</li>
                          ))}
                        </ul>
                      )}

                      {analyses[activeQuestion.id]!.better_wording && (
                        <div className="space-y-2 border-t border-accent/15 pt-4">
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-sm font-medium text-accent">
                              Better wording
                            </span>
                            <button
                              type="button"
                              onClick={() => {
                                setDraftAnswers((prev) => ({
                                  ...prev,
                                  [activeQuestion.id]:
                                    analyses[activeQuestion.id]!.better_wording,
                                }));
                                showToast("Wording applied");
                              }}
                              className="text-sm font-medium text-accent hover:underline"
                            >
                              Use this
                            </button>
                          </div>
                          <p className="leading-relaxed text-ink">
                            &ldquo;{analyses[activeQuestion.id]!.better_wording}&rdquo;
                          </p>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              ) : (
                <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-subtle px-4 py-3 text-sm">
                  <span className="inline-flex items-center gap-2 text-muted">
                    <Lock className="h-4 w-4 shrink-0 text-accent" />
                    OLQ tagging, better wording, and AI feedback require Pro.
                  </span>
                  <Link href="/pricing" className="font-medium text-accent hover:underline">
                    Upgrade
                  </Link>
                </div>
              )}
            </div>

            {/* Self-Check List */}
            <div className="space-y-2.5 border-t border-hairline pt-6">
              <p className="text-sm font-medium text-ink">Self-check</p>
              <div className="space-y-2">
                {activeQuestion.checklist.map((item, idx) => {
                  const checked = draftChecks[activeQuestion.id]?.[idx] ?? false;
                  return (
                    <button
                      key={item}
                      type="button"
                      onClick={() => toggleCheck(activeQuestion.id, idx)}
                      className={`flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left text-sm transition-colors ${
                        checked
                          ? "bg-accent-mist/45 text-accent"
                          : "text-ink hover:bg-subtle"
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

            {/* IO Follow-up: opens once the candidate has started answering */}
            <div className="pt-1">
              {(() => {
                const answered = Boolean((draftAnswers[activeQuestion.id] || "").trim());
                const open =
                  activeQuestion.id in showFollowUp
                    ? Boolean(showFollowUp[activeQuestion.id])
                    : answered;
                return (
                  <>
                    <button
                      type="button"
                      onClick={() =>
                        setShowFollowUp((prev) => ({
                          ...prev,
                          [activeQuestion.id]: !open,
                        }))
                      }
                      className="inline-flex items-center gap-1.5 text-sm font-medium text-muted hover:text-ink"
                    >
                      <ChevronDown
                        className={`h-4 w-4 transition-transform ${open ? "rotate-180" : ""}`}
                      />
                      {open ? "Hide follow-up question" : "Show likely follow-up"}
                    </button>
                    {open && (
                      <div className="mt-2.5 space-y-2 rounded-xl bg-subtle px-4 py-3">
                        <p className="text-sm leading-relaxed text-ink">
                          &ldquo;{activeQuestion.follow_up}&rdquo;
                        </p>
                        <p className="text-xs text-muted">
                          Answer this follow-up out loud, the way you would after the IO probes.
                        </p>
                      </div>
                    )}
                  </>
                );
              })()}
            </div>
          </div>
        )}

        {/* Complete / Report & Analysis Screen */}
        {isCompleteScreen && (
          <div key="complete" className="space-y-6">
            <div className="relative overflow-hidden rounded-2xl border border-hairline bg-white/85 px-6 py-10 text-center sm:px-10">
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

              <div className="interview-pop-in mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-accent text-white shadow-sm">
                <Trophy className="h-7 w-7 text-[#d4a024]" strokeWidth={1.85} />
              </div>

              <h1 className="type-page mt-5 text-ink">{lesson.title}</h1>

              {completeResult && (
                <div className="mx-auto mt-6 flex max-w-md justify-center gap-8 border-y border-hairline py-4 text-sm tabular-nums">
                  <div>
                    <p className="text-muted">XP earned</p>
                    <p className="mt-0.5 text-lg font-medium text-accent">
                      +{completeResult.xp_awarded}
                    </p>
                  </div>
                  <div>
                    <p className="text-muted">Streak</p>
                    <p className="mt-0.5 text-lg font-medium text-ink">
                      {completeResult.stats.streak_days} days
                    </p>
                  </div>
                  <div>
                    <p className="text-muted">Completed</p>
                    <p className="mt-0.5 text-lg font-medium text-ink">
                      {completeResult.stats.completed_lessons}/
                      {completeResult.stats.total_lessons}
                    </p>
                  </div>
                </div>
              )}

              <div className="mt-7 flex flex-wrap items-center justify-center gap-3">
                <button
                  type="button"
                  onClick={() => setStepIndex(1)}
                  className="btn-secondary"
                >
                  Reattempt
                </button>
                <button
                  type="button"
                  disabled={exportingPdf}
                  onClick={() => void handleExportPdf()}
                  className="btn-secondary"
                >
                  <Download className="h-4 w-4" />
                  {exportingPdf ? "Exporting..." : "Export PDF"}
                </button>
                {data.next_lesson_id ? (
                  <button
                    type="button"
                    onClick={() => router.push(`/interview/${data.next_lesson_id}`)}
                    className="btn-primary"
                  >
                    Next lesson
                  </button>
                ) : (
                  <Link href="/interview" className="btn-primary">
                    <CheckCircle2 className="h-4 w-4" />
                    Back to course
                  </Link>
                )}
              </div>
            </div>

            {/* Per-question Answers & AI Analysis */}
            <div className="space-y-4">
              {lesson.questions.map((q, idx) => {
                const ans = (draftAnswers[q.id] ?? "").trim();
                const analysis = analyses[q.id];
                const isAnalyzing = analyzingQid === q.id;
                return (
                  <section
                    key={q.id}
                    className="space-y-4 rounded-2xl border border-hairline bg-white/90 p-6 sm:p-7"
                  >
                    <div>
                      <p className="text-xs font-semibold text-accent tabular-nums">
                        Question {idx + 1}
                      </p>
                      <h2 className="mt-1 text-base font-medium leading-snug text-ink">
                        {q.prompt}
                      </h2>
                    </div>

                    <div className="rounded-xl border border-hairline bg-subtle/50 p-4">
                      <p className="text-[11px] font-semibold uppercase tracking-[0.06em] text-muted">
                        Your Answer
                      </p>
                      <p className="mt-1.5 whitespace-pre-wrap text-sm leading-relaxed text-ink">
                        {ans || "No answer recorded."}
                      </p>
                    </div>

                    {analysis ? (
                      <div className="space-y-4 border-t border-hairline pt-4">
                        {analysis.olqs && analysis.olqs.length > 0 && (
                          <div className="space-y-2">
                            <h3 className="text-[11px] font-semibold uppercase tracking-[0.06em] text-muted">
                              OLQs Demonstrated
                            </h3>
                            <div className="flex flex-wrap gap-2">
                              {analysis.olqs.map((olq, oi) => (
                                <span
                                  key={oi}
                                  className="rounded-full border border-emerald-200 bg-emerald-50 px-3 py-1 text-xs font-medium text-emerald-900"
                                >
                                  {olq}
                                </span>
                              ))}
                            </div>
                          </div>
                        )}
                        {analysis.strengths && (
                          <div className="space-y-1">
                            <h3 className="text-[11px] font-semibold uppercase tracking-[0.06em] text-muted">
                              Strengths
                            </h3>
                            <p className="text-sm leading-relaxed text-ink">
                              {analysis.strengths}
                            </p>
                          </div>
                        )}
                        {analysis.improvements && analysis.improvements.length > 0 && (
                          <div className="space-y-1.5">
                            <h3 className="text-[11px] font-semibold uppercase tracking-[0.06em] text-muted">
                              Improvements
                            </h3>
                            <ul className="list-disc space-y-1 pl-5 text-sm leading-relaxed text-ink">
                              {analysis.improvements.map((imp, ii) => (
                                <li key={ii}>{imp}</li>
                              ))}
                            </ul>
                          </div>
                        )}
                        {analysis.better_wording && (
                          <div className="space-y-1.5">
                            <h3 className="text-[11px] font-semibold uppercase tracking-[0.06em] text-muted">
                              Better Wording
                            </h3>
                            <p className="whitespace-pre-wrap rounded-xl border border-emerald-200/80 bg-emerald-50/50 px-4 py-3 text-sm leading-relaxed text-ink">
                              {analysis.better_wording}
                            </p>
                          </div>
                        )}
                      </div>
                    ) : data.pro_active && ans ? (
                      <div className="border-t border-hairline pt-4">
                        <button
                          type="button"
                          disabled={isAnalyzing}
                          onClick={() => void handleAnalyzeAnswer(q)}
                          className="btn-secondary text-xs disabled:opacity-60"
                        >
                          {isAnalyzing ? "Analyzing..." : "Analyze answer"}
                        </button>
                      </div>
                    ) : null}
                  </section>
                );
              })}
            </div>
          </div>
        )}
      </main>

      {/* Bottom Action Bar */}
      {!isCompleteScreen && (
        <footer className="sticky bottom-0 z-30 border-t border-hairline bg-canvas/90 px-4 py-3.5 backdrop-blur-md sm:px-6">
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
              disabled={saving || regeneratingPiq || activeAnswerEmpty}
              title={activeAnswerEmpty ? "Write or dictate an answer to continue" : undefined}
              onClick={() => void handleNext()}
              className="btn-primary disabled:opacity-60"
            >
              {saving
                ? "Continuing..."
                : stepIndex === 0
                  ? totalQuestions === 0
                    ? "Generate questions"
                    : "Start lesson"
                  : stepIndex < totalQuestions
                    ? "Next"
                    : "Finish lesson"}
            </button>
          </div>
        </footer>
      )}
    </div>
  );
}
