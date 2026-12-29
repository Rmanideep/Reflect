"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { Mic, MicOff, Square, Upload, UserRound, Volume2 } from "lucide-react";
import { WorkspaceShell } from "@/components/WorkspaceShell";
import { ProUpgradeCard } from "@/components/ProUpgradeCard";
import { API_BASE, ApiError, apiFetch, getStoredToken } from "@/lib/api";

type Mode = "choose" | "random" | "ciq";

interface RandomTurn {
  question: string;
  answer: string;
  stage?: string;
  probe_reason?: string;
}

interface RandomEvaluation {
  summary: string;
  olqs: string[];
  strengths: string;
  red_flags: string[];
  improvements: string[];
  better_wording: string;
}

interface CiqQuestion {
  index: number;
  topic: string;
  text: string;
}

interface CiqSequence {
  title: string;
  questions: CiqQuestion[];
  dictation_script: string;
}

interface CiqFollowup {
  index: number;
  based_on: string;
  prompt: string;
}

interface CiqEvaluation {
  order_status: string;
  order_feedback: string;
  answered_indices: number[];
  missed_questions: CiqQuestion[];
  summary: string;
  olqs: string[];
  strengths: string;
  improvements: string[];
  followups: CiqFollowup[];
}

interface SpeechRecognitionInstance {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  onresult: ((event: { resultIndex: number; results: ArrayLike<{ isFinal: boolean; 0: { transcript: string } }> }) => void) | null;
  onerror: ((event: { error?: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

type SpeechRecognitionCtor = new () => SpeechRecognitionInstance;

const ROBOTIC_VOICE_HINTS = [
  "compact",
  "fred",
  "albert",
  "bad news",
  "bahh",
  "bells",
  "boing",
  "bubbles",
  "cellos",
  "deranged",
  "good news",
  "hysterical",
  "pipe organ",
  "trinoids",
  "whisper",
  "zarvox",
  "espeak",
  "junior",
  "ralph",
  "kathy",
  "superstar",
  "wobble",
];

function scoreVoice(v: SpeechSynthesisVoice): number {
  const name = v.name.toLowerCase();
  const lang = v.lang.toLowerCase();
  if (!lang.startsWith("en")) return -100;
  let score = 0;
  if (ROBOTIC_VOICE_HINTS.some((bad) => name.includes(bad))) score -= 50;
  if (name.includes("natural") || name.includes("neural")) score += 60;
  if (name.includes("enhanced") || name.includes("premium") || name.includes("siri")) score += 45;
  if (name.includes("online")) score += 35;
  if (name.includes("google uk english male") || name.includes("google us english")) score += 40;
  if (
    name.includes("prabhat") ||
    name.includes("ryan") ||
    name.includes("libby") ||
    name.includes("guy") ||
    name.includes("aria") ||
    name.includes("ava") ||
    name.includes("samantha") ||
    name.includes("oliver") ||
    name.includes("serena") ||
    name.includes("daniel") ||
    name.includes("rishi")
  ) {
    score += 20;
  }
  if (lang === "en-in") score += 12;
  else if (lang === "en-gb") score += 10;
  else if (lang === "en-us") score += 6;
  if (!v.localService) score += 8;
  return score;
}

function pickLivelyVoice(): SpeechSynthesisVoice | null {
  if (typeof window === "undefined" || !("speechSynthesis" in window)) return null;
  const voices = window.speechSynthesis.getVoices();
  if (!voices.length) return null;
  const ranked = [...voices].sort((a, b) => scoreVoice(b) - scoreVoice(a));
  return ranked[0] || null;
}

const PROSODY_VARIANTS: Array<{ rate: number; pitch: number; pauseMs: number }> = [
  { rate: 0.99, pitch: 1.03, pauseMs: 520 },
  { rate: 0.95, pitch: 0.98, pauseMs: 600 },
  { rate: 1.04, pitch: 1.06, pauseMs: 460 },
  { rate: 0.97, pitch: 1.01, pauseMs: 560 },
  { rate: 1.02, pitch: 1.08, pauseMs: 490 },
];

export default function PiqSessionPage() {
  const [mode, setMode] = useState<Mode>("choose");
  const [needsPro, setNeedsPro] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  // Random mode state
  const [randomTurns, setRandomTurns] = useState<RandomTurn[]>([]);
  const [currentQuestion, setCurrentQuestion] = useState<string>("");
  const [currentStage, setCurrentStage] = useState<string>("");
  const [currentProbe, setCurrentProbe] = useState<string>("");
  const [draftAnswer, setDraftAnswer] = useState<string>("");
  const [randomEval, setRandomEval] = useState<RandomEvaluation | null>(null);

  // CIQ mode state
  const [ciqSeq, setCiqSeq] = useState<CiqSequence | null>(null);
  const [ciqPhase, setCiqPhase] = useState<"ready" | "dictating" | "answering" | "evaluated">("ready");
  const [ciqAnswer, setCiqAnswer] = useState<string>("");
  const [ciqEval, setCiqEval] = useState<CiqEvaluation | null>(null);
  const [followupDrafts, setFollowupDrafts] = useState<Record<number, string>>({});
  const [replaysUsed, setReplaysUsed] = useState(0);
  const [activeCiqIdx, setActiveCiqIdx] = useState<number>(-1);
  const [uploadingNote, setUploadingNote] = useState(false);
  const [transcribingAudio, setTranscribingAudio] = useState(false);
  const dictationRunRef = useRef<number>(0);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);

  // Dictation (Speech-to-Text) state
  const [listening, setListening] = useState(false);
  const recognitionRef = useRef<SpeechRecognitionInstance | null>(null);

  const stopSpeaking = useCallback(() => {
    dictationRunRef.current += 1;
    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      window.speechSynthesis.cancel();
    }
    setActiveCiqIdx(-1);
  }, []);

  const stopListening = useCallback(() => {
    if (recognitionRef.current) {
      try {
        recognitionRef.current.stop();
      } catch {
        // ignore stop errors
      }
      recognitionRef.current = null;
    }
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== "inactive") {
      try {
        mediaRecorderRef.current.stop();
      } catch {
        // ignore stop errors
      }
    }
    setListening(false);
  }, []);

  useEffect(() => {
    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      window.speechSynthesis.getVoices();
      window.speechSynthesis.onvoiceschanged = () => {
        window.speechSynthesis.getVoices();
      };
    }
    return () => {
      stopSpeaking();
      stopListening();
    };
  }, [stopSpeaking, stopListening]);

  async function handleNoteUpload(file: File | undefined) {
    if (!file) return;
    setUploadingNote(true);
    setError(null);
    try {
      const name = file.name.toLowerCase();
      if (name.endsWith(".txt") || file.type === "text/plain") {
        const text = (await file.text()).trim();
        if (!text) {
          setError("That text file is empty.");
          return;
        }
        setCiqAnswer((prev) => `${prev}${prev ? "\n" : ""}${text}`);
        return;
      }
      const form = new FormData();
      form.append("file", file);
      const token = getStoredToken();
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
      setCiqAnswer((prev) => `${prev}${prev ? "\n" : ""}${extracted}`);
    } catch (err) {
      handleError(err, "Could not read that uploaded note.");
    } finally {
      setUploadingNote(false);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  }

  async function toggleCiqRecording() {
    if (listening) {
      stopListening();
      return;
    }
    setError(null);
    if (typeof navigator !== "undefined" && navigator.mediaDevices?.getUserMedia && typeof MediaRecorder !== "undefined") {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        audioChunksRef.current = [];
        const recorder = new MediaRecorder(stream);
        recorder.ondataavailable = (ev) => {
          if (ev.data && ev.data.size > 0) audioChunksRef.current.push(ev.data);
        };
        recorder.onstop = async () => {
          stream.getTracks().forEach((track) => track.stop());
          const blob = new Blob(audioChunksRef.current, { type: recorder.mimeType || "audio/webm" });
          audioChunksRef.current = [];
          mediaRecorderRef.current = null;
          if (!blob.size) return;
          setTranscribingAudio(true);
          try {
            const form = new FormData();
            form.append("audio", blob, "ciq-answer.webm");
            const token = getStoredToken();
            const res = await fetch(`${API_BASE}/api/v1/interview/transcribe`, {
              method: "POST",
              headers: token ? { Authorization: `Bearer ${token}` } : {},
              body: form,
            });
            const body = (await res.json().catch(() => ({}))) as { text?: string; detail?: string };
            if (!res.ok) {
              throw new ApiError(body.detail || "Could not transcribe recording.", res.status);
            }
            const transcript = (body.text || "").trim();
            if (transcript) {
              setCiqAnswer((prev) => `${prev}${prev ? " " : ""}${transcript}`);
            }
          } catch (err) {
            handleError(err, "Could not transcribe your recording.");
          } finally {
            setTranscribingAudio(false);
          }
        };
        mediaRecorderRef.current = recorder;
        recorder.start();
        setListening(true);
        return;
      } catch {
        // Fall back to browser speech recognition if mic recorder is unavailable
      }
    }
    toggleListening("ciq");
  }

  function toggleListening(target: "random" | "ciq") {
    if (listening) {
      stopListening();
      return;
    }
    const win = window as unknown as {
      SpeechRecognition?: SpeechRecognitionCtor;
      webkitSpeechRecognition?: SpeechRecognitionCtor;
    };
    const Ctor = win.SpeechRecognition || win.webkitSpeechRecognition;
    if (!Ctor) {
      setError("Voice dictation is not supported in this browser. You can type your answer instead.");
      return;
    }
    setError(null);
    const rec = new Ctor();
    rec.continuous = true;
    rec.interimResults = false;
    rec.lang = "en-IN";
    rec.onresult = (event) => {
      let chunk = "";
      for (let i = event.resultIndex; i < event.results.length; i += 1) {
        if (event.results[i].isFinal) {
          chunk += event.results[i][0].transcript + " ";
        }
      }
      if (!chunk.trim()) return;
      if (target === "random") {
        setDraftAnswer((prev) => `${prev}${prev ? " " : ""}${chunk.trim()}`);
      } else {
        setCiqAnswer((prev) => `${prev}${prev ? " " : ""}${chunk.trim()}`);
      }
    };
    rec.onerror = () => {
      setListening(false);
      recognitionRef.current = null;
    };
    rec.onend = () => {
      setListening(false);
      recognitionRef.current = null;
    };
    recognitionRef.current = rec;
    setListening(true);
    rec.start();
  }

  function handleError(err: unknown, fallback: string) {
    if (err instanceof ApiError && err.status === 402) {
      setNeedsPro(true);
      setError(null);
      return;
    }
    setError(err instanceof ApiError ? err.message : fallback);
  }

  function resetToChoose() {
    stopSpeaking();
    stopListening();
    setMode("choose");
    setError(null);
    setRandomTurns([]);
    setCurrentQuestion("");
    setCurrentStage("");
    setCurrentProbe("");
    setDraftAnswer("");
    setRandomEval(null);
    setCiqSeq(null);
    setCiqPhase("ready");
    setCiqAnswer("");
    setCiqEval(null);
    setFollowupDrafts({});
    setReplaysUsed(0);
  }

  // ---- Random Questionnaire Flow ----
  async function startRandom() {
    stopSpeaking();
    stopListening();
    setMode("random");
    setBusy(true);
    setError(null);
    setRandomTurns([]);
    setRandomEval(null);
    setDraftAnswer("");
    setCurrentProbe("");
    try {
      const data = await apiFetch<{ prompt: string; stage: string }>(
        "/api/v1/interview/piq-session/random/start",
        { method: "POST" },
      );
      setCurrentQuestion(data.prompt);
      setCurrentStage(data.stage || "Personal Interview");
    } catch (err) {
      handleError(err, "Could not start the random questionnaire.");
    } finally {
      setBusy(false);
    }
  }

  async function submitRandomTurn() {
    const answer = draftAnswer.trim();
    if (answer.split(/\s+/).length < 3) {
      setError("Please give a slightly fuller answer before continuing.");
      return;
    }
    stopListening();
    setBusy(true);
    setError(null);
    const updatedTurns: RandomTurn[] = [
      ...randomTurns,
      { question: currentQuestion, answer, stage: currentStage, probe_reason: currentProbe },
    ];
    setRandomTurns(updatedTurns);
    setDraftAnswer("");

    try {
      if (updatedTurns.length < 4) {
        const next = await apiFetch<{ prompt: string; probe_reason: string }>(
          "/api/v1/interview/piq-session/random/followup",
          {
            method: "POST",
            body: JSON.stringify({
              turns: updatedTurns.map((t) => ({ question: t.question, answer: t.answer })),
            }),
          },
        );
        setCurrentQuestion(next.prompt);
        setCurrentProbe(next.probe_reason || "");
        setCurrentStage(`Follow-up ${updatedTurns.length} of 3`);
      } else {
        const evaluation = await apiFetch<RandomEvaluation>(
          "/api/v1/interview/piq-session/random/evaluate",
          {
            method: "POST",
            body: JSON.stringify({
              turns: updatedTurns.map((t) => ({ question: t.question, answer: t.answer })),
            }),
          },
        );
        setRandomEval(evaluation);
        setCurrentQuestion("");
      }
    } catch (err) {
      handleError(err, "Could not continue the interview.");
    } finally {
      setBusy(false);
    }
  }

  // ---- CIQ Flow ----
  async function startCiq() {
    stopSpeaking();
    stopListening();
    setMode("ciq");
    setBusy(true);
    setError(null);
    setCiqSeq(null);
    setCiqPhase("ready");
    setCiqAnswer("");
    setCiqEval(null);
    setFollowupDrafts({});
    setReplaysUsed(0);
    try {
      const data = await apiFetch<CiqSequence>(
        "/api/v1/interview/piq-session/ciq/start",
        { method: "POST" },
      );
      setCiqSeq(data);
    } catch (err) {
      handleError(err, "Could not generate the CIQ sequence.");
    } finally {
      setBusy(false);
    }
  }

  function dictateCiq() {
    if (!ciqSeq || !ciqSeq.questions.length) return;
    if (typeof window === "undefined" || !("speechSynthesis" in window)) {
      setError("Audio dictation is unavailable in this browser.");
      setCiqPhase("answering");
      return;
    }
    stopSpeaking();
    const runId = dictationRunRef.current;
    setError(null);
    setCiqPhase("dictating");

    const voice = pickLivelyVoice();
    const questions = ciqSeq.questions;

    const speakAt = (idx: number) => {
      if (dictationRunRef.current !== runId) return;
      if (idx >= questions.length) {
        setActiveCiqIdx(-1);
        setCiqPhase("answering");
        return;
      }
      setActiveCiqIdx(idx);
      const text = questions[idx].text.trim();
      const variant = PROSODY_VARIANTS[idx % PROSODY_VARIANTS.length];
      const utterance = new SpeechSynthesisUtterance(text);
      if (voice) utterance.voice = voice;
      utterance.pitch = text.endsWith("?") ? Math.min(1.12, variant.pitch + 0.04) : variant.pitch;
      utterance.rate = idx === 0 ? 0.96 : variant.rate;
      utterance.volume = 1.0;
      utterance.onend = () => {
        if (dictationRunRef.current !== runId) return;
        window.setTimeout(() => speakAt(idx + 1), variant.pauseMs);
      };
      utterance.onerror = () => {
        if (dictationRunRef.current !== runId) return;
        window.setTimeout(() => speakAt(idx + 1), 320);
      };
      window.speechSynthesis.speak(utterance);
    };

    speakAt(0);
  }

  function skipDictationToAnswer() {
    stopSpeaking();
    setCiqPhase("answering");
  }

  function replayDictation() {
    if (replaysUsed >= 1) return;
    setReplaysUsed((n) => n + 1);
    dictateCiq();
  }

  async function evaluateCiq() {
    if (!ciqSeq) return;
    const cleaned = ciqAnswer.trim();
    if (cleaned.split(/\s+/).length < 4) {
      setError("Write or dictate your response before evaluating.");
      return;
    }
    stopListening();
    setBusy(true);
    setError(null);
    try {
      const evaluation = await apiFetch<CiqEvaluation>(
        "/api/v1/interview/piq-session/ciq/evaluate",
        {
          method: "POST",
          body: JSON.stringify({
            questions: ciqSeq.questions,
            answer_text: cleaned,
          }),
        },
      );
      setCiqEval(evaluation);
      setCiqPhase("evaluated");
    } catch (err) {
      handleError(err, "Could not evaluate your CIQ response.");
    } finally {
      setBusy(false);
    }
  }

  const orderLabel =
    ciqEval?.order_status === "in_order"
      ? "In order"
      : ciqEval?.order_status === "out_of_order"
        ? "Out of order"
        : "Mostly in order";

  const testActive = mode !== "choose" && !randomEval && ciqPhase !== "evaluated";

  // Lock browser Back and tab unload while a PIQ test is active until user clicks End test.
  useEffect(() => {
    if (!testActive) return;
    window.history.pushState({ piqLock: true }, "", window.location.href);
    const onPopState = () => {
      window.history.pushState({ piqLock: true }, "", window.location.href);
    };
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("popstate", onPopState);
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => {
      window.removeEventListener("popstate", onPopState);
      window.removeEventListener("beforeunload", onBeforeUnload);
    };
  }, [testActive]);

  return (
    <WorkspaceShell navLocked={testActive}>
      <div className="mx-auto max-w-3xl space-y-6 py-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-[11px] font-medium uppercase tracking-[0.18em] text-muted">
              Personal Interview
            </p>
            <h1 className="font-serif text-3xl font-normal text-ink">
              PIQ Questionnaire
            </h1>
          </div>
          <div className="flex items-center gap-2">
            {testActive ? (
              <button
                type="button"
                onClick={resetToChoose}
                className="rounded-full border border-red-200 bg-red-50 px-4 py-1.5 text-xs font-medium text-red-700 transition hover:bg-red-100"
              >
                End test
              </button>
            ) : (
              <Link
                href="/interview"
                className="rounded-full border border-black/10 bg-white/70 px-4 py-1.5 text-xs font-medium text-muted transition hover:text-ink"
              >
                Back to Interview
              </Link>
            )}
          </div>
        </div>

        {needsPro && (
          <ProUpgradeCard
            title="Live PIQ interview sessions are part of Pro."
            onActivated={() => setNeedsPro(false)}
          />
        )}

        {error && (
          <div className="rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
            {error}
          </div>
        )}

        {/* Mode Selection */}
        {mode === "choose" && !needsPro && (
          <div className="grid gap-5 md:grid-cols-2">
            <button
              type="button"
              onClick={startRandom}
              className="glass group flex flex-col items-start rounded-[1.75rem] p-7 text-left transition hover:border-[#162718]/30 hover:bg-white/90"
            >
              <span className="rounded-full bg-[#162718]/8 px-3 py-1 text-[11px] font-medium text-[#162718]">
                Adaptive · 4 turns
              </span>
              <h2 className="mt-4 font-serif text-2xl font-normal text-ink">
                Random Questionnaire
              </h2>
              <p className="mt-2 text-sm leading-relaxed text-muted">
                Starts with a PIQ-based question and asks 3 live follow-up questions on the spot based directly on your answers.
              </p>
              <span className="mt-6 rounded-full bg-[#162718] px-5 py-2 text-xs font-medium text-white transition group-hover:opacity-90">
                Start random session
              </span>
            </button>

            <button
              type="button"
              onClick={startCiq}
              className="glass group flex flex-col items-start rounded-[1.75rem] p-7 text-left transition hover:border-[#162718]/30 hover:bg-white/90"
            >
              <span className="rounded-full bg-[#162718]/8 px-3 py-1 text-[11px] font-medium text-[#162718]">
                Dictated · 10–15 questions
              </span>
              <h2 className="mt-4 font-serif text-2xl font-normal text-ink">
                CIQ-Style Questionnaire
              </h2>
              <p className="mt-2 text-sm leading-relaxed text-muted">
                A rapid-fire sequence dictated aloud in an authoritative voice with questions hidden from screen. Checked for order, missed points, and 5 targeted follow-ups.
              </p>
              <span className="mt-6 rounded-full bg-[#162718] px-5 py-2 text-xs font-medium text-white transition group-hover:opacity-90">
                Start CIQ session
              </span>
            </button>
          </div>
        )}

        {/* Random Adaptive Mode (ephemeral live practice — no stored history) */}
        {mode === "random" && !needsPro && (
          <div className="space-y-5">
            {busy && !randomEval && (
              <div className="glass rounded-[1.5rem] p-6 text-sm text-muted">
                {randomTurns.length === 0
                  ? "Preparing your PIQ question..."
                  : randomTurns.length >= 4
                    ? "Evaluating your interview sequence..."
                    : "Listening to your answer and preparing the next follow-up..."}
              </div>
            )}

            {!busy && currentQuestion && !randomEval && (
              <div className="glass rounded-[1.75rem] p-6 space-y-4">
                <div className="flex items-center justify-between gap-2">
                  <span className="rounded-full bg-[#162718]/8 px-3 py-1 text-[11px] font-medium text-[#162718]">
                    {currentStage}
                  </span>
                  <span className="font-mono text-xs text-muted">
                    Turn {randomTurns.length + 1} / 4
                  </span>
                </div>
                <p className="font-serif text-xl leading-snug text-ink">
                  {currentQuestion}
                </p>
                <textarea
                  value={draftAnswer}
                  onChange={(e) => setDraftAnswer(e.target.value)}
                  rows={5}
                  placeholder="Speak or type your answer naturally..."
                  className="w-full rounded-2xl border border-black/10 bg-white/80 p-4 text-sm text-ink outline-none focus:border-[#162718]"
                />
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <button
                    type="button"
                    onClick={() => toggleListening("random")}
                    className={`inline-flex items-center gap-2 rounded-full px-4 py-2 text-xs font-medium transition ${
                      listening
                        ? "bg-red-600 text-white"
                        : "border border-black/10 bg-white/80 text-ink hover:bg-white"
                    }`}
                  >
                    {listening ? <MicOff className="h-3.5 w-3.5" /> : <Mic className="h-3.5 w-3.5" />}
                    {listening ? "Stop dictation" : "Dictate answer"}
                  </button>
                  <button
                    type="button"
                    onClick={submitRandomTurn}
                    className="rounded-full bg-[#162718] px-6 py-2 text-xs font-medium text-white transition hover:opacity-90"
                  >
                    {randomTurns.length === 3 ? "Evaluate session" : "Submit & next follow-up"}
                  </button>
                </div>
              </div>
            )}

            {randomEval && (
              <div className="glass rounded-[1.75rem] p-6 space-y-5">
                <h2 className="font-serif text-2xl font-normal text-ink">
                  Interview Review
                </h2>
                <p className="text-sm leading-relaxed text-ink">{randomEval.summary}</p>
                {randomEval.olqs.length > 0 && (
                  <div>
                    <p className="text-xs font-medium text-ink">OLQs observed</p>
                    <p className="mt-1 text-sm text-[#162718]">{randomEval.olqs.join(" · ")}</p>
                  </div>
                )}
                {randomEval.strengths && (
                  <div>
                    <p className="text-xs font-medium text-ink">Strengths</p>
                    <p className="mt-1 text-sm leading-relaxed text-muted">{randomEval.strengths}</p>
                  </div>
                )}
                {randomEval.red_flags.length > 0 && (
                  <div>
                    <p className="text-xs font-medium text-red-700">Points to watch</p>
                    <ul className="mt-1 list-disc space-y-1 pl-5 text-sm text-red-800">
                      {randomEval.red_flags.map((f, i) => (
                        <li key={i}>{f}</li>
                      ))}
                    </ul>
                  </div>
                )}
                {randomEval.improvements.length > 0 && (
                  <div>
                    <p className="text-xs font-medium text-ink">How to improve</p>
                    <ul className="mt-1 list-disc space-y-1 pl-5 text-sm text-muted">
                      {randomEval.improvements.map((imp, i) => (
                        <li key={i}>{imp}</li>
                      ))}
                    </ul>
                  </div>
                )}
                {randomEval.better_wording && (
                  <div className="rounded-2xl bg-[#162718]/5 p-4">
                    <p className="text-xs font-medium text-[#162718]">Tighter phrasing</p>
                    <p className="mt-1 text-sm italic text-ink">&ldquo;{randomEval.better_wording}&rdquo;</p>
                  </div>
                )}
                <div className="flex flex-wrap gap-3 pt-2">
                  <button
                    type="button"
                    onClick={startRandom}
                    className="rounded-full bg-[#162718] px-5 py-2 text-xs font-medium text-white hover:opacity-90"
                  >
                    New random session
                  </button>
                  <button
                    type="button"
                    onClick={resetToChoose}
                    className="rounded-full border border-black/10 bg-white/80 px-5 py-2 text-xs font-medium text-ink"
                  >
                    Choose mode
                  </button>
                </div>
              </div>
            )}
          </div>
        )}

        {/* CIQ Rapid-Fire Mode */}
        {mode === "ciq" && !needsPro && (
          <div className="space-y-5">
            {busy && !ciqSeq && (
              <div className="glass rounded-[1.75rem] p-6 text-sm text-muted">
                Preparing your CIQ rapid-fire sequence...
              </div>
            )}

            {ciqSeq && ciqPhase === "ready" && (
              <div className="glass rounded-[1.75rem] p-8 text-center space-y-4">
                <span className="inline-block rounded-full bg-[#162718]/8 px-3 py-1 text-[11px] font-medium text-[#162718]">
                  {ciqSeq.questions.length} linked questions
                </span>
                <h2 className="font-serif text-2xl font-normal text-ink">
                  {ciqSeq.title}
                </h2>
                <p className="mx-auto max-w-md text-sm leading-relaxed text-muted">
                  The questions will be read aloud once by the Interviewing Officer and will not be shown on screen. Listen closely and answer them in order.
                </p>
                <div className="pt-2">
                  <button
                    type="button"
                    onClick={dictateCiq}
                    className="inline-flex items-center gap-2 rounded-full bg-[#162718] px-7 py-3 text-sm font-medium text-white transition hover:opacity-90"
                  >
                    <Volume2 className="h-4 w-4" />
                    Start officer dictation
                  </button>
                </div>
              </div>
            )}

            {ciqSeq && ciqPhase === "dictating" && (
              <div className="fixed inset-0 z-50 flex flex-col bg-[#0f1a11] text-white">
                {/* Top bar */}
                <div className="flex items-center justify-between px-6 py-5 sm:px-10">
                  <div>
                    <p className="text-[11px] font-medium uppercase tracking-[0.2em] text-white/50">
                      Rapid-Fire CIQ
                    </p>
                    <p className="mt-0.5 text-sm text-white/80">
                      {activeCiqIdx >= 0 ? activeCiqIdx + 1 : 1} of {ciqSeq.questions.length}
                    </p>
                  </div>
                  <div className="flex items-center gap-2.5">
                    <button
                      type="button"
                      onClick={skipDictationToAnswer}
                      className="inline-flex items-center gap-2 rounded-full border border-white/20 bg-white/10 px-5 py-2 text-xs font-medium text-white transition hover:bg-white/20"
                    >
                      <Square className="h-3 w-3" />
                      Stop &amp; answer
                    </button>
                    <button
                      type="button"
                      onClick={resetToChoose}
                      className="rounded-full border border-red-400/40 bg-red-500/20 px-4 py-2 text-xs font-medium text-red-100 transition hover:bg-red-500/35"
                    >
                      End test
                    </button>
                  </div>
                </div>

                {/* Full-screen split layout */}
                <div className="grid flex-1 grid-cols-1 items-center gap-10 px-6 pb-10 sm:px-12 md:grid-cols-12">
                  {/* Left: Interviewing Officer silhouette */}
                  <div className="flex flex-col items-center justify-center md:col-span-5">
                    <div className="relative flex h-44 w-44 items-center justify-center sm:h-56 sm:w-56">
                      <span className="absolute inset-0 animate-ping rounded-full bg-emerald-400/15 [animation-duration:2.6s]" />
                      <span className="absolute inset-3 rounded-full border border-white/15 bg-white/5" />
                      <div className="relative flex h-32 w-32 items-center justify-center rounded-full bg-[#1a2e1d] shadow-2xl ring-1 ring-white/20 sm:h-40 sm:w-40">
                        <UserRound className="h-16 w-16 text-white/90 sm:h-20 sm:w-20" strokeWidth={1.4} />
                      </div>
                    </div>
                    <p className="mt-6 font-serif text-xl font-normal text-white">
                      Interviewing Officer
                    </p>
                    <p className="mt-1 text-xs tracking-wide text-emerald-300/80">
                      Speaking live · Listen closely
                    </p>
                  </div>

                  {/* Right: Spotify-lyrics style live prompt line (past questions removed) */}
                  <div className="flex flex-col justify-center space-y-6 md:col-span-7 md:pr-8">
                    {activeCiqIdx >= 0 && activeCiqIdx < ciqSeq.questions.length && (
                      <p
                        key={activeCiqIdx}
                        className="font-serif text-3xl leading-snug tracking-tight text-white transition-all duration-500 sm:text-4xl lg:text-5xl"
                      >
                        {ciqSeq.questions[activeCiqIdx].text}
                      </p>
                    )}

                    {activeCiqIdx >= 0 && activeCiqIdx + 1 < ciqSeq.questions.length && (
                      <p className="font-serif text-xl leading-snug text-white/25 blur-[0.4px] transition-all duration-500 sm:text-2xl">
                        {ciqSeq.questions[activeCiqIdx + 1].text}
                      </p>
                    )}
                  </div>
                </div>

                {/* Progress bar */}
                <div className="h-1 w-full bg-white/10">
                  <div
                    className="h-full bg-emerald-400/80 transition-all duration-500"
                    style={{
                      width: `${Math.min(
                        100,
                        ((activeCiqIdx >= 0 ? activeCiqIdx + 1 : 0) / ciqSeq.questions.length) * 100,
                      )}%`,
                    }}
                  />
                </div>
              </div>
            )}

            {ciqSeq && ciqPhase === "answering" && (
              <div className="glass rounded-[1.75rem] p-6 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h2 className="font-serif text-xl font-normal text-ink">
                    Answer in order
                  </h2>
                  {replaysUsed < 1 && (
                    <button
                      type="button"
                      onClick={replayDictation}
                      className="inline-flex items-center gap-1.5 rounded-full border border-black/10 bg-white/70 px-3.5 py-1 text-xs font-medium text-muted hover:text-ink"
                    >
                      <Volume2 className="h-3 w-3" />
                      Replay once
                    </button>
                  )}
                </div>
                <p className="text-xs text-muted">
                  Questions remain hidden until you submit. Type your answer, upload notes (photo/PDF/TXT), or record speech to convert into text. Audio is discarded immediately after transcription.
                </p>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/*,.pdf,.txt,text/plain"
                  className="hidden"
                  onChange={(e) => void handleNoteUpload(e.target.files?.[0])}
                />
                <textarea
                  value={ciqAnswer}
                  onChange={(e) => setCiqAnswer(e.target.value)}
                  rows={8}
                  placeholder="Speak, upload notes, or type your complete CIQ answer in order..."
                  className="w-full rounded-2xl border border-black/10 bg-white/80 p-4 text-sm leading-relaxed text-ink outline-none focus:border-[#162718]"
                />
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      disabled={transcribingAudio}
                      onClick={() => void toggleCiqRecording()}
                      className={`inline-flex items-center gap-2 rounded-full px-4 py-2 text-xs font-medium transition ${
                        listening
                          ? "bg-red-600 text-white"
                          : "border border-black/10 bg-white/80 text-ink hover:bg-white"
                      } disabled:opacity-60`}
                    >
                      {listening ? <MicOff className="h-3.5 w-3.5" /> : <Mic className="h-3.5 w-3.5" />}
                      {listening
                        ? "Stop & convert to text"
                        : transcribingAudio
                          ? "Converting audio..."
                          : "Record answer"}
                    </button>
                    <button
                      type="button"
                      disabled={uploadingNote}
                      onClick={() => fileInputRef.current?.click()}
                      className="inline-flex items-center gap-2 rounded-full border border-black/10 bg-white/80 px-4 py-2 text-xs font-medium text-ink transition hover:bg-white disabled:opacity-60"
                    >
                      <Upload className="h-3.5 w-3.5" />
                      {uploadingNote ? "Reading note..." : "Upload note"}
                    </button>
                  </div>
                  <button
                    type="button"
                    disabled={busy || transcribingAudio || uploadingNote}
                    onClick={evaluateCiq}
                    className="rounded-full bg-[#162718] px-6 py-2 text-xs font-medium text-white transition hover:opacity-90 disabled:opacity-60"
                  >
                    {busy ? "Evaluating..." : "Submit for evaluation"}
                  </button>
                </div>
              </div>
            )}

            {ciqSeq && ciqPhase === "evaluated" && ciqEval && (
              <div className="space-y-5">
                <div className="glass rounded-[1.75rem] p-6 space-y-5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h2 className="font-serif text-2xl font-normal text-ink">
                      CIQ Evaluation
                    </h2>
                    <span className="rounded-full bg-[#162718]/8 px-3 py-1 text-xs font-medium text-[#162718]">
                      {orderLabel}
                    </span>
                  </div>
                  <p className="text-sm leading-relaxed text-ink">{ciqEval.summary}</p>
                  {ciqEval.order_feedback && (
                    <div>
                      <p className="text-xs font-medium text-ink">Order &amp; structure</p>
                      <p className="mt-1 text-sm text-muted">{ciqEval.order_feedback}</p>
                    </div>
                  )}
                  <div className="grid gap-4 sm:grid-cols-2">
                    <div className="rounded-2xl bg-emerald-50/70 p-4">
                      <p className="text-xs font-medium text-emerald-900">Answered</p>
                      <p className="mt-1 text-sm text-emerald-800">
                        {ciqEval.answered_indices.length} of {ciqSeq.questions.length} questions
                      </p>
                    </div>
                    <div className="rounded-2xl bg-amber-50/70 p-4">
                      <p className="text-xs font-medium text-amber-900">Missed / omitted</p>
                      <p className="mt-1 text-sm text-amber-800">
                        {ciqEval.missed_questions.length} questions
                      </p>
                    </div>
                  </div>
                  {ciqEval.missed_questions.length > 0 && (
                    <div>
                      <p className="text-xs font-medium text-ink">Questions you missed</p>
                      <ul className="mt-2 space-y-1.5 text-sm text-muted">
                        {ciqEval.missed_questions.map((q) => (
                          <li key={q.index}>
                            <span className="font-mono text-xs text-amber-700">Q{q.index}</span>{" "}
                            {q.text}
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                  {ciqAnswer.trim() && (
                    <div className="rounded-2xl bg-black/[0.03] p-4">
                      <p className="text-xs font-medium text-ink">Your answer (text only)</p>
                      <p className="mt-1.5 whitespace-pre-line text-sm leading-relaxed text-muted">
                        {ciqAnswer.trim()}
                      </p>
                    </div>
                  )}
                  {ciqEval.olqs.length > 0 && (
                    <div>
                      <p className="text-xs font-medium text-ink">OLQs observed</p>
                      <p className="mt-1 text-sm text-[#162718]">{ciqEval.olqs.join(" · ")}</p>
                    </div>
                  )}
                  {ciqEval.strengths && (
                    <div>
                      <p className="text-xs font-medium text-ink">Strengths</p>
                      <p className="mt-1 text-sm text-muted">{ciqEval.strengths}</p>
                    </div>
                  )}
                  {ciqEval.improvements.length > 0 && (
                    <div>
                      <p className="text-xs font-medium text-ink">How to improve</p>
                      <ul className="mt-1 list-disc space-y-1 pl-5 text-sm text-muted">
                        {ciqEval.improvements.map((imp, i) => (
                          <li key={i}>{imp}</li>
                        ))}
                      </ul>
                    </div>
                  )}
                </div>

                {ciqEval.followups.length > 0 && (
                  <div className="glass rounded-[1.75rem] p-6 space-y-4">
                    <h3 className="font-serif text-xl font-normal text-ink">
                      5 follow-up questions
                    </h3>
                    <p className="text-xs text-muted">
                      Based on the points you missed or left brief. Practise answering each directly.
                    </p>
                    <ol className="space-y-4">
                      {ciqEval.followups.map((f) => (
                        <li key={f.index} className="space-y-2 border-t border-black/5 pt-4 first:border-t-0 first:pt-0">
                          <div className="flex flex-wrap items-baseline gap-2">
                            <span className="font-mono text-xs font-semibold text-[#162718]">
                              {f.index}.
                            </span>
                            <p className="text-sm font-medium text-ink">{f.prompt}</p>
                          </div>
                          <p className="text-[11px] text-muted">{f.based_on}</p>
                          <textarea
                            rows={2}
                            value={followupDrafts[f.index] || ""}
                            onChange={(e) =>
                              setFollowupDrafts((prev) => ({ ...prev, [f.index]: e.target.value }))
                            }
                            placeholder="Write your short follow-up answer..."
                            className="w-full rounded-xl border border-black/10 bg-white/80 p-3 text-sm text-ink outline-none focus:border-[#162718]"
                          />
                        </li>
                      ))}
                    </ol>
                  </div>
                )}

                <div className="flex flex-wrap gap-3">
                  <button
                    type="button"
                    onClick={startCiq}
                    className="rounded-full bg-[#162718] px-5 py-2 text-xs font-medium text-white hover:opacity-90"
                  >
                    New CIQ sequence
                  </button>
                  <button
                    type="button"
                    onClick={resetToChoose}
                    className="rounded-full border border-black/10 bg-white/80 px-5 py-2 text-xs font-medium text-ink"
                  >
                    Choose mode
                  </button>
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </WorkspaceShell>
  );
}
