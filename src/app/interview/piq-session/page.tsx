"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { Mic, MicOff, Shuffle, Upload, Volume2 } from "lucide-react";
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
  attempt_id?: string;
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
  attempt_id?: string;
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

const AUTHORITATIVE_VOICE_HINTS = [
  "prabhat",
  "ryan",
  "george",
  "daniel",
  "oliver",
  "arthur",
  "guy",
  "andrew",
  "brian",
  "william",
  "thomas",
  "rishi",
  "alex",
  "aaron",
  "google uk english male",
  "microsoft ryan",
  "microsoft prabhat",
  "microsoft george",
  "microsoft guy",
];

function scoreVoice(v: SpeechSynthesisVoice): number {
  const name = v.name.toLowerCase();
  const lang = v.lang.toLowerCase();
  if (!lang.startsWith("en")) return -100;
  let score = 0;
  if (ROBOTIC_VOICE_HINTS.some((bad) => name.includes(bad))) score -= 80;
  if (name.includes("natural") || name.includes("neural")) score += 65;
  if (name.includes("enhanced") || name.includes("premium") || name.includes("siri")) score += 45;
  if (name.includes("online")) score += 35;
  if (AUTHORITATIVE_VOICE_HINTS.some((good) => name.includes(good))) score += 32;
  if (lang === "en-in") score += 14;
  else if (lang === "en-gb") score += 12;
  else if (lang === "en-us") score += 6;
  if (!v.localService) score += 8;
  return score;
}

let lockedAuthoritativeVoice: SpeechSynthesisVoice | null = null;

function pickAuthoritativeVoice(): SpeechSynthesisVoice | null {
  if (lockedAuthoritativeVoice) return lockedAuthoritativeVoice;
  if (typeof window === "undefined" || !("speechSynthesis" in window)) return null;
  const voices = window.speechSynthesis.getVoices();
  if (!voices.length) return null;
  const ranked = [...voices].sort((a, b) => scoreVoice(b) - scoreVoice(a));
  lockedAuthoritativeVoice = ranked[0] || null;
  return lockedAuthoritativeVoice;
}

const OFFICER_PROFILE = { baseRate: 1.08, basePitch: 0.9, endPauseMs: 560 };

function cleanQuestionText(raw: string): string {
  return raw
    .trim()
    .replace(/^(?:q(?:uestion)?\s*\d+\s*[:.)\-]\s*|\d+\s*[.)\-:]\s*)/i, "")
    .replace(/^[A-Za-z][A-Za-z\s&/]{1,28}:\s+(?=[A-Z0-9"'])/, "")
    .trim();
}

function splitIntoSpokenChunks(text: string): Array<{ text: string; pauseMs: number; role: "lead" | "mid" | "ask" | "close" }> {
  const cleaned = cleanQuestionText(text);
  const rawParts = cleaned
    .split(/(?<=[.?!;—–])\s+|,\s+(?=(?:what|why|how|when|where|who|which|do|did|does|can|could|would|should|tell|walk|name|explain|describe|list|state|and\s+(?:what|why|how|when|where))\b)/i)
    .map((p) => p.trim())
    .filter(Boolean);

  const parts = rawParts.length ? rawParts : [cleaned];
  return parts.map((rawPart, idx) => {
    const isLast = idx === parts.length - 1;
    const part = rawPart.replace(/\s*[—–]\s*$/, "").trim();
    const isQuestion = part.endsWith("?");
    const role = isQuestion ? "ask" : isLast ? "close" : idx === 0 ? "lead" : "mid";
    const pauseMs = isLast
      ? 0
      : /[.?!]$/.test(rawPart)
        ? 300
        : /[:;—–]$/.test(rawPart)
          ? 270
          : 190;
    return { text: part, pauseMs, role };
  });
}

function requestFullscreenSafe() {
  if (typeof document !== "undefined" && !document.fullscreenElement && document.documentElement.requestFullscreen) {
    void document.documentElement.requestFullscreen().catch(() => {});
  }
}

function exitFullscreenSafe() {
  if (typeof document !== "undefined" && document.fullscreenElement && document.exitFullscreen) {
    void document.exitFullscreen().catch(() => {});
  }
}

function OfficerPortrait({ speaking }: { speaking: boolean }) {
  return (
    <div className="relative flex flex-col items-center gap-5">
      <div className="relative">
        {speaking && (
          <>
            <span
              aria-hidden="true"
              className="pointer-events-none absolute -inset-2.5 animate-pulse rounded-full border border-[#162718]/22"
            />
            <span
              aria-hidden="true"
              className="pointer-events-none absolute -inset-5 animate-ping rounded-full border border-[#162718]/10 [animation-duration:2.6s]"
            />
          </>
        )}
        <div
          className={`relative h-56 w-56 overflow-hidden rounded-full border border-[#162718]/15 bg-[#E6DAC5] shadow-[0_24px_60px_-24px_rgba(22,39,24,0.38)] transition-transform duration-700 ease-in-out sm:h-64 sm:w-64 lg:h-72 lg:w-72 ${
            speaking ? "scale-[1.02]" : "scale-100"
          }`}
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src="/images/interviewing-officer.webp"
            alt="Interviewing Officer"
            className="h-full w-full object-cover object-[50%_22%]"
            draggable={false}
          />
        </div>
      </div>
      {/* Quiet speaking wave indicator */}
      <div className="flex h-4 items-center justify-center gap-1.5" aria-hidden="true">
        {[0, 1, 2].map((i) => (
          <span
            key={i}
            className={`w-1 rounded-full bg-[#162718] transition-all duration-300 ${
              speaking ? "animate-pulse opacity-70" : "h-1 opacity-20"
            }`}
            style={{
              height: speaking ? (i === 1 ? "14px" : "8px") : "4px",
              animationDelay: `${i * 180}ms`,
            }}
          />
        ))}
      </div>
    </div>
  );
}

function InterviewStage({
  counter,
  progressPct,
  speaking,
  onEnd,
  children,
}: {
  counter: string;
  progressPct: number;
  speaking: boolean;
  onEnd: () => void;
  children: React.ReactNode;
}) {
  return (
    <div className="fixed inset-0 z-50 flex h-dvh w-screen flex-col bg-[radial-gradient(ellipse_at_top_left,_#FAF6EE_0%,_#F2EADF_55%,_#E8DCC8_100%)] text-[#162718]">
      {/* Minimal top bar */}
      <div className="flex items-center justify-between px-6 py-5 sm:px-10">
        <span className="font-mono text-xs tracking-wider text-[#162718]/55 tabular-nums">
          {counter}
        </span>
        <button
          type="button"
          onClick={onEnd}
          className="rounded-full border border-[#9B2C2C]/25 bg-white/65 px-4 py-1.5 text-xs font-medium text-[#9B2C2C] transition hover:bg-red-50"
        >
          End test
        </button>
      </div>

      {/* Full-screen split stage: Officer on left, subtitles / composer on right */}
      <div className="mx-auto grid w-full max-w-6xl flex-1 grid-cols-1 items-center gap-10 overflow-y-auto px-6 pb-10 sm:px-12 md:grid-cols-12">
        <div className="flex items-center justify-center md:col-span-4 lg:col-span-5">
          <OfficerPortrait speaking={speaking} />
        </div>
        <div className="flex flex-col justify-center md:col-span-8 lg:col-span-7 md:pl-4">
          {children}
        </div>
      </div>

      {/* Bottom progress bar */}
      <div className="h-1 w-full bg-[#162718]/10">
        <div
          className="h-full bg-[#162718] transition-all duration-500"
          style={{ width: `${Math.min(100, Math.max(0, progressPct))}%` }}
        />
      </div>
    </div>
  );
}

export default function PiqSessionPage() {
  const [mode, setMode] = useState<Mode>("choose");
  const [needsPro, setNeedsPro] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  // Random mode state
  const [randomTurns, setRandomTurns] = useState<RandomTurn[]>([]);
  const [randomPhase, setRandomPhase] = useState<"ready" | "loading" | "dictating" | "answering" | "evaluated">("ready");
  const [randomAudioReady, setRandomAudioReady] = useState(false);
  const [randomReplaysUsed, setRandomReplaysUsed] = useState(0);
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
  const [ciqAudioReady, setCiqAudioReady] = useState(false);
  const [uploadingNote, setUploadingNote] = useState(false);
  const [transcribingAudio, setTranscribingAudio] = useState(false);
  const [showEscPrompt, setShowEscPrompt] = useState(false);
  const dictationRunRef = useRef<number>(0);
  const dictationTimerRef = useRef<number | null>(null);
  const audioElRef = useRef<HTMLAudioElement | null>(null);
  const ttsCacheRef = useRef<Map<string, string>>(new Map());
  const ttsInflightRef = useRef<Map<string, Promise<string | null>>>(new Map());
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);

  // Dictation (Speech-to-Text) state
  const [listening, setListening] = useState(false);
  const recognitionRef = useRef<SpeechRecognitionInstance | null>(null);

  const stopSpeaking = useCallback(() => {
    dictationRunRef.current += 1;
    if (dictationTimerRef.current !== null) {
      window.clearTimeout(dictationTimerRef.current);
      dictationTimerRef.current = null;
    }
    if (audioElRef.current) {
      try {
        audioElRef.current.pause();
        audioElRef.current.src = "";
      } catch {
        // ignore audio stop errors
      }
      audioElRef.current = null;
    }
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
      ttsCacheRef.current.forEach((url) => URL.revokeObjectURL(url));
      ttsCacheRef.current.clear();
      ttsInflightRef.current.clear();
    };
  }, [stopSpeaking, stopListening]);

  async function handleNoteUpload(file: File | undefined, target: "random" | "ciq") {
    if (!file) return;
    const appendAnswer = target === "random" ? setDraftAnswer : setCiqAnswer;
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
        appendAnswer((prev) => `${prev}${prev ? "\n" : ""}${text}`);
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
      appendAnswer((prev) => `${prev}${prev ? "\n" : ""}${extracted}`);
    } catch (err) {
      handleError(err, "Could not read that uploaded note.");
    } finally {
      setUploadingNote(false);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  }

  async function toggleAudioRecording(target: "random" | "ciq") {
    if (listening) {
      stopListening();
      return;
    }
    const appendAnswer = target === "random" ? setDraftAnswer : setCiqAnswer;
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
            form.append("audio", blob, `${target}-answer.webm`);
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
              appendAnswer((prev) => `${prev}${prev ? " " : ""}${transcript}`);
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
    toggleListening(target);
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
    setShowEscPrompt(false);
    exitFullscreenSafe();
    setMode("choose");
    setError(null);
    setRandomTurns([]);
    setRandomPhase("ready");
    setRandomAudioReady(false);
    setRandomReplaysUsed(0);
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

  function scheduleDictation(runId: number, fn: () => void, ms: number) {
    if (dictationTimerRef.current !== null) window.clearTimeout(dictationTimerRef.current);
    dictationTimerRef.current = window.setTimeout(() => {
      dictationTimerRef.current = null;
      if (dictationRunRef.current !== runId) return;
      fn();
    }, ms);
  }

  function speakQuestionChunks(
    runId: number,
    voice: SpeechSynthesisVoice | null,
    questionText: string,
    _profileIdx: number,
    onDone: () => void,
    pauseAfterEnd: boolean,
  ) {
    const profile = OFFICER_PROFILE;
    const chunks = splitIntoSpokenChunks(questionText);

    const speakChunk = (ci: number) => {
      if (dictationRunRef.current !== runId) return;
      if (ci >= chunks.length) {
        if (pauseAfterEnd) scheduleDictation(runId, onDone, profile.endPauseMs);
        else onDone();
        return;
      }
      const chunk = chunks[ci];
      const utterance = new SpeechSynthesisUtterance(chunk.text);
      if (voice) utterance.voice = voice;

      const isWhQuestion = /^(what|why|how|when|where|who|which)\b/i.test(chunk.text);
      if (chunk.role === "lead") {
        utterance.pitch = Math.max(0.82, profile.basePitch - 0.02);
        utterance.rate = profile.baseRate + 0.03;
      } else if (chunk.role === "mid") {
        utterance.pitch = profile.basePitch + 0.03;
        utterance.rate = profile.baseRate + 0.05;
      } else if (chunk.role === "ask") {
        utterance.pitch = isWhQuestion
          ? Math.max(0.82, profile.basePitch - 0.01)
          : Math.min(1.06, profile.basePitch + 0.09);
        utterance.rate = Math.max(0.86, profile.baseRate - 0.05);
      } else {
        utterance.pitch = Math.max(0.82, profile.basePitch - 0.03);
        utterance.rate = Math.max(0.88, profile.baseRate - 0.03);
      }
      utterance.volume = 1.0;

      const after = () => {
        if (dictationRunRef.current !== runId) return;
        if (ci + 1 < chunks.length) {
          scheduleDictation(runId, () => speakChunk(ci + 1), chunk.pauseMs);
        } else if (pauseAfterEnd) {
          scheduleDictation(runId, onDone, profile.endPauseMs);
        } else {
          onDone();
        }
      };
      utterance.onend = after;
      utterance.onerror = after;
      window.speechSynthesis.speak(utterance);
    };

    speakChunk(0);
  }

  const OFFICER_VOICE = "en-IN-PrabhatNeural";
  const OFFICER_PITCH = "-8Hz";
  const OFFICER_RATE = "+8%";

  function fetchOfficerAudioUrl(rawText: string): Promise<string | null> {
    const cleaned = cleanQuestionText(rawText);
    if (!cleaned) return Promise.resolve(null);
    const cached = ttsCacheRef.current.get(cleaned);
    if (cached) return Promise.resolve(cached);
    const inflight = ttsInflightRef.current.get(cleaned);
    if (inflight) return inflight;

    const promise = (async (): Promise<string | null> => {
      try {
        const token = getStoredToken();
        for (let attempt = 0; attempt < 2; attempt += 1) {
          try {
            const res = await fetch(`${API_BASE}/api/v1/interview/tts`, {
              method: "POST",
              headers: {
                "Content-Type": "application/json",
                ...(token ? { Authorization: `Bearer ${token}` } : {}),
              },
              body: JSON.stringify({
                text: cleaned,
                voice: OFFICER_VOICE,
                pitch: OFFICER_PITCH,
                rate: OFFICER_RATE,
              }),
            });
            if (!res.ok) continue;
            const blob = await res.blob();
            if (!blob.size) continue;
            const url = URL.createObjectURL(blob);
            ttsCacheRef.current.set(cleaned, url);
            return url;
          } catch {
            // Retry once so a brief TTS miss does not switch to a different voice.
          }
        }
        return null;
      } finally {
        ttsInflightRef.current.delete(cleaned);
      }
    })();

    ttsInflightRef.current.set(cleaned, promise);
    return promise;
  }

  function playOfficerAudio(
    runId: number,
    questionText: string,
    fallbackProfileIdx: number,
    onDone: () => void,
    pauseAfterEnd: boolean,
  ) {
    const profile = OFFICER_PROFILE;
    const finish = () => {
      if (dictationRunRef.current !== runId) return;
      if (pauseAfterEnd) scheduleDictation(runId, onDone, profile.endPauseMs);
      else onDone();
    };
    const fallbackBrowserSpeech = () => {
      if (dictationRunRef.current !== runId) return;
      if (typeof window === "undefined" || !("speechSynthesis" in window)) {
        finish();
        return;
      }
      const voice = pickAuthoritativeVoice();
      speakQuestionChunks(runId, voice, questionText, fallbackProfileIdx, onDone, pauseAfterEnd);
    };

    void fetchOfficerAudioUrl(questionText).then((url) => {
      if (dictationRunRef.current !== runId) return;
      if (!url) {
        fallbackBrowserSpeech();
        return;
      }
      const audio = new Audio(url);
      audioElRef.current = audio;
      audio.onended = () => {
        if (audioElRef.current === audio) audioElRef.current = null;
        finish();
      };
      audio.onerror = () => {
        if (audioElRef.current === audio) audioElRef.current = null;
        fallbackBrowserSpeech();
      };
      void audio.play().catch(() => {
        if (audioElRef.current === audio) audioElRef.current = null;
        fallbackBrowserSpeech();
      });
    });
  }

  function dictateRandomQuestion(questionText: string, turnIdx: number) {
    if (!questionText.trim()) {
      setRandomPhase("answering");
      return;
    }
    requestFullscreenSafe();
    stopSpeaking();
    const runId = dictationRunRef.current;
    setError(null);
    // Wait briefly for TTS audio so text and voice begin together with zero silent lag.
    setRandomPhase("loading");
    const audioReady = Promise.race([
      fetchOfficerAudioUrl(questionText),
      new Promise<null>((resolve) => window.setTimeout(() => resolve(null), 6000)),
    ]);
    void audioReady.then(() => {
      if (dictationRunRef.current !== runId) return;
      setRandomPhase("dictating");
      playOfficerAudio(
        runId,
        questionText,
        turnIdx,
        () => {
          setRandomPhase("answering");
        },
        false,
      );
    });
  }

  function replayRandomQuestion() {
    if (randomReplaysUsed >= 1 || !currentQuestion) return;
    setRandomReplaysUsed((n) => n + 1);
    dictateRandomQuestion(currentQuestion, randomTurns.length);
  }

  const RANDOM_SEEN_KEY = "reflect_piq_random_seen_v1";

  function readSeenRandom(): { questions: string[]; stages: string[] } {
    if (typeof window === "undefined") return { questions: [], stages: [] };
    try {
      const raw = window.localStorage.getItem(RANDOM_SEEN_KEY);
      if (!raw) return { questions: [], stages: [] };
      const parsed = JSON.parse(raw) as { questions?: unknown; stages?: unknown };
      return {
        questions: Array.isArray(parsed.questions)
          ? parsed.questions.filter((x): x is string => typeof x === "string")
          : [],
        stages: Array.isArray(parsed.stages)
          ? parsed.stages.filter((x): x is string => typeof x === "string")
          : [],
      };
    } catch {
      return { questions: [], stages: [] };
    }
  }

  function recordSeenRandom(question: string, stage?: string) {
    if (typeof window === "undefined") return;
    try {
      const cur = readSeenRandom();
      const q = question.trim();
      if (q) {
        cur.questions = [q, ...cur.questions.filter((x) => x !== q)].slice(0, 30);
      }
      if (stage && stage.trim() && !stage.startsWith("Follow-up")) {
        const st = stage.trim();
        cur.stages = [st, ...cur.stages.filter((x) => x !== st)].slice(0, 11);
      }
      window.localStorage.setItem(RANDOM_SEEN_KEY, JSON.stringify(cur));
    } catch {
      // ignore storage quota errors
    }
  }

  // ---- Random Questionnaire Flow ----
  async function startRandom() {
    stopSpeaking();
    stopListening();
    setShowEscPrompt(false);
    setMode("random");
    setRandomPhase("ready");
    setRandomAudioReady(false);
    setRandomReplaysUsed(0);
    setBusy(true);
    setError(null);
    setRandomTurns([]);
    setRandomEval(null);
    setCurrentQuestion("");
    setDraftAnswer("");
    setCurrentProbe("");
    const seen = readSeenRandom();
    try {
      const data = await apiFetch<{ prompt: string; stage: string }>(
        "/api/v1/interview/piq-session/random/start",
        {
          method: "POST",
          body: JSON.stringify({
            exclude_questions: seen.questions,
            exclude_stages: seen.stages,
          }),
        },
      );
      recordSeenRandom(data.prompt, data.stage);
      setCurrentQuestion(data.prompt);
      setCurrentStage(data.stage || "Personal Interview");
      // Preload officer TTS audio before enabling Start so Turn 1 speaks with zero lag.
      await Promise.race([
        fetchOfficerAudioUrl(data.prompt),
        new Promise<null>((resolve) => window.setTimeout(() => resolve(null), 6000)),
      ]);
      setRandomAudioReady(true);
    } catch (err) {
      setMode("choose");
      handleError(err, "Could not start the random questionnaire.");
    } finally {
      setBusy(false);
    }
  }

  function beginRandomInterview() {
    if (!currentQuestion) return;
    requestFullscreenSafe();
    stopSpeaking();
    const runId = dictationRunRef.current;
    setError(null);
    setRandomPhase("dictating");
    playOfficerAudio(
      runId,
      currentQuestion,
      0,
      () => {
        setRandomPhase("answering");
      },
      false,
    );
  }

  async function submitRandomTurn() {
    const answer = draftAnswer.trim();
    if (answer.split(/\s+/).length < 3) {
      setError("Please give a slightly fuller answer before continuing.");
      return;
    }
    stopListening();
    stopSpeaking();
    setBusy(true);
    setRandomPhase("loading");
    setError(null);
    const prevTurns = randomTurns;
    const updatedTurns: RandomTurn[] = [
      ...randomTurns,
      { question: currentQuestion, answer, stage: currentStage, probe_reason: currentProbe },
    ];
    setRandomTurns(updatedTurns);
    setDraftAnswer("");

    try {
      if (updatedTurns.length < 4) {
        const seen = readSeenRandom();
        const next = await apiFetch<{ prompt: string; probe_reason: string }>(
          "/api/v1/interview/piq-session/random/followup",
          {
            method: "POST",
            body: JSON.stringify({
              turns: updatedTurns.map((t) => ({
                question: t.question,
                answer: t.answer,
                stage: t.stage || "",
              })),
              exclude_questions: seen.questions,
            }),
          },
        );
        recordSeenRandom(next.prompt);
        setCurrentQuestion(next.prompt);
        setCurrentProbe(next.probe_reason || "");
        setCurrentStage(`Follow-up ${updatedTurns.length} of 3`);
        setRandomReplaysUsed(0);
        setBusy(false);
        dictateRandomQuestion(next.prompt, updatedTurns.length);
      } else {
        const evaluation = await apiFetch<RandomEvaluation>(
          "/api/v1/interview/piq-session/random/evaluate",
          {
            method: "POST",
            body: JSON.stringify({
              turns: updatedTurns.map((t) => ({
                question: t.question,
                answer: t.answer,
                stage: t.stage || "",
              })),
            }),
          },
        );
        setRandomEval(evaluation);
        setRandomPhase("evaluated");
        setCurrentQuestion("");
        setBusy(false);
      }
    } catch (err) {
      setBusy(false);
      setRandomTurns(prevTurns);
      setDraftAnswer(answer);
      setRandomPhase("answering");
      handleError(err, "Could not continue the interview.");
    }
  }

  // ---- CIQ Flow ----
  async function startCiq() {
    stopSpeaking();
    stopListening();
    setShowEscPrompt(false);
    setMode("ciq");
    setBusy(true);
    setError(null);
    setCiqSeq(null);
    setCiqPhase("ready");
    setCiqAudioReady(false);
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
      // Prefetch every CIQ question in the same officer voice before dictation starts.
      const questions = data.questions || [];
      for (const question of questions.slice(1)) {
        if (question.text) void fetchOfficerAudioUrl(question.text);
      }
      if (questions[0]?.text) {
        void fetchOfficerAudioUrl(questions[0].text).finally(() => setCiqAudioReady(true));
      } else {
        setCiqAudioReady(true);
      }
    } catch (err) {
      handleError(err, "Could not generate the CIQ sequence.");
    } finally {
      setBusy(false);
    }
  }

  function dictateCiq() {
    if (!ciqSeq || !ciqSeq.questions.length) return;
    requestFullscreenSafe();
    stopSpeaking();
    const runId = dictationRunRef.current;
    setError(null);
    setCiqPhase("dictating");

    const questions = ciqSeq.questions;

    const speakAt = (idx: number) => {
      if (dictationRunRef.current !== runId) return;
      if (idx >= questions.length) {
        setActiveCiqIdx(-1);
        setCiqPhase("answering");
        return;
      }
      setActiveCiqIdx(idx);
      if (idx + 1 < questions.length) {
        void fetchOfficerAudioUrl(questions[idx + 1].text);
      }
      playOfficerAudio(
        runId,
        questions[idx].text,
        idx,
        () => speakAt(idx + 1),
        true,
      );
    };

    speakAt(0);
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

  const testActive =
    !needsPro &&
    ((mode === "random" && !randomEval && randomPhase !== "ready") ||
      (mode === "ciq" && (ciqPhase === "dictating" || ciqPhase === "answering")));

  // Lock browser Back, tab unload, and fullscreen exit while a PIQ test is active until user clicks End test.
  useEffect(() => {
    if (!testActive) {
      exitFullscreenSafe();
      setShowEscPrompt(false);
      return;
    }
    window.history.pushState({ piqLock: true }, "", window.location.href);
    const onPopState = () => {
      window.history.pushState({ piqLock: true }, "", window.location.href);
    };
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = "";
    };
    const onFs = () => {
      if (!document.fullscreenElement) setShowEscPrompt(true);
    };
    window.addEventListener("popstate", onPopState);
    window.addEventListener("beforeunload", onBeforeUnload);
    document.addEventListener("fullscreenchange", onFs);
    return () => {
      window.removeEventListener("popstate", onPopState);
      window.removeEventListener("beforeunload", onBeforeUnload);
      document.removeEventListener("fullscreenchange", onFs);
    };
  }, [testActive]);

  const escModal = showEscPrompt ? (
    <div className="fixed inset-0 z-[70] flex items-center justify-center bg-black/65 p-4">
      <div className="w-full max-w-sm rounded-2xl border border-hairline bg-white p-6 text-ink shadow-2xl">
        <h3 className="font-serif text-xl font-normal">Resume full screen?</h3>
        <p className="mt-2 text-xs text-muted">
          You exited full screen. Resume to continue the test, or end it now.
        </p>
        <div className="mt-5 flex justify-end gap-2.5">
          <button
            type="button"
            onClick={() => {
              setShowEscPrompt(false);
              requestFullscreenSafe();
            }}
            className="rounded-full border border-hairline px-4 py-1.5 text-xs font-medium text-ink hover:bg-subtle"
          >
            Resume
          </button>
          <button
            type="button"
            onClick={resetToChoose}
            className="rounded-full bg-[#162718] px-4 py-1.5 text-xs font-medium text-white hover:opacity-90"
          >
            End test
          </button>
        </div>
      </div>
    </div>
  ) : null;

  // Render active Random interview outside WorkspaceShell/animate-fade-up so fixed fullscreen fills 100% of the viewport.
  if (mode === "random" && !needsPro && !randomEval && randomPhase !== "ready") {
    const stepNum = Math.min(
      4,
      randomTurns.length + (randomPhase === "loading" && randomTurns.length >= 4 ? 0 : 1),
    );
    return (
      <>
        <InterviewStage
          counter={`${stepNum} / 4`}
          progressPct={(stepNum / 4) * 100}
          speaking={randomPhase === "dictating"}
          onEnd={resetToChoose}
        >
          {error && (
            <div className="mb-4 rounded-2xl border border-[#9B2C2C]/25 bg-red-50/90 px-4 py-2.5 text-xs text-[#9B2C2C]">
              {error}
            </div>
          )}

          {randomPhase === "loading" && (
            <p className="font-serif text-2xl font-normal text-[#162718]/65">
              {randomTurns.length >= 4 ? "Preparing your analysis..." : "Preparing question..."}
            </p>
          )}

          {randomPhase === "dictating" && currentQuestion && (
            <p
              key={`rand-${randomTurns.length}`}
              className="font-serif text-2xl leading-[1.38] tracking-tight text-[#162718] transition-opacity duration-300 sm:text-3xl lg:text-[2.3rem]"
            >
              {cleanQuestionText(currentQuestion)}
            </p>
          )}

          {randomPhase === "answering" && (
            <div className="w-full space-y-4">
              <div className="flex items-center justify-between gap-2">
                <p className="font-serif text-xl font-normal text-[#162718]">
                  Your answer
                </p>
                {randomReplaysUsed < 1 && (
                  <button
                    type="button"
                    onClick={replayRandomQuestion}
                    className="inline-flex items-center gap-1.5 rounded-full border border-[#162718]/15 bg-white/70 px-3.5 py-1 text-xs font-medium text-[#162718]/80 transition hover:bg-white"
                  >
                    <Volume2 className="h-3 w-3" />
                    Replay once
                  </button>
                )}
              </div>

              <input
                ref={fileInputRef}
                type="file"
                accept="image/*,.pdf,.txt,text/plain"
                className="hidden"
                onChange={(e) => void handleNoteUpload(e.target.files?.[0], "random")}
              />
              <textarea
                value={draftAnswer}
                onChange={(e) => setDraftAnswer(e.target.value)}
                rows={6}
                placeholder="Speak, upload notes, or type your answer..."
                className="w-full rounded-2xl border border-[#162718]/15 bg-[#FCF9F4] p-4 text-sm leading-relaxed text-[#162718] placeholder:text-[#162718]/40 shadow-sm outline-none focus:border-[#162718]"
              />

              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={transcribingAudio}
                    onClick={() => void toggleAudioRecording("random")}
                    className={`inline-flex items-center gap-2 rounded-full px-4 py-2 text-xs font-medium transition ${
                      listening
                        ? "bg-red-600 text-white"
                        : "border border-[#162718]/15 bg-white/75 text-[#162718] hover:bg-white"
                    } disabled:opacity-60`}
                  >
                    {listening ? <MicOff className="h-3.5 w-3.5" /> : <Mic className="h-3.5 w-3.5" />}
                    {listening
                      ? "Stop & convert"
                      : transcribingAudio
                        ? "Converting..."
                        : "Record answer"}
                  </button>
                  <button
                    type="button"
                    disabled={uploadingNote}
                    onClick={() => fileInputRef.current?.click()}
                    className="inline-flex items-center gap-2 rounded-full border border-[#162718]/15 bg-white/75 px-4 py-2 text-xs font-medium text-[#162718] transition hover:bg-white disabled:opacity-60"
                  >
                    <Upload className="h-3.5 w-3.5" />
                    {uploadingNote ? "Reading note..." : "Upload note"}
                  </button>
                </div>

                <button
                  type="button"
                  disabled={busy || transcribingAudio || uploadingNote}
                  onClick={submitRandomTurn}
                  className="rounded-full bg-[#162718] px-6 py-2 text-xs font-medium text-[#FAF6EE] transition hover:opacity-90 disabled:opacity-60"
                >
                  {randomTurns.length === 3 ? "Evaluate session" : "Submit"}
                </button>
              </div>
            </div>
          )}
        </InterviewStage>
        {escModal}
      </>
    );
  }

  // Render active CIQ dictation/answering outside WorkspaceShell/animate-fade-up so fixed fullscreen fills 100% of the viewport.
  if (mode === "ciq" && !needsPro && ciqSeq && (ciqPhase === "dictating" || ciqPhase === "answering")) {
    return (
      <>
        {ciqPhase === "dictating" ? (
          <InterviewStage
            counter={`${activeCiqIdx >= 0 ? activeCiqIdx + 1 : 1} / ${ciqSeq.questions.length}`}
            progressPct={((activeCiqIdx >= 0 ? activeCiqIdx + 1 : 0) / ciqSeq.questions.length) * 100}
            speaking
            onEnd={resetToChoose}
          >
            <div className="flex flex-col justify-center space-y-6">
              {activeCiqIdx >= 0 && activeCiqIdx < ciqSeq.questions.length && (
                <p
                  key={activeCiqIdx}
                  className="font-serif text-2xl leading-[1.38] tracking-tight text-[#162718] transition-opacity duration-300 sm:text-3xl lg:text-[2.3rem]"
                >
                  {cleanQuestionText(ciqSeq.questions[activeCiqIdx].text)}
                </p>
              )}

              {activeCiqIdx >= 0 && activeCiqIdx + 1 < ciqSeq.questions.length && (
                <p className="font-serif text-lg leading-[1.45] text-[#162718]/30 transition-opacity duration-500 sm:text-xl lg:text-2xl">
                  {cleanQuestionText(ciqSeq.questions[activeCiqIdx + 1].text)}
                </p>
              )}
            </div>
          </InterviewStage>
        ) : (
          <InterviewStage
            counter={`${ciqSeq.questions.length} / ${ciqSeq.questions.length}`}
            progressPct={100}
            speaking={false}
            onEnd={resetToChoose}
          >
            <div className="w-full space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="font-serif text-2xl font-normal text-[#162718]">
                  Answer in order
                </h2>
                {replaysUsed < 1 && (
                  <button
                    type="button"
                    onClick={replayDictation}
                    className="inline-flex items-center gap-1.5 rounded-full border border-[#162718]/15 bg-white/70 px-3.5 py-1 text-xs font-medium text-[#162718]/80 transition hover:bg-white"
                  >
                    <Volume2 className="h-3 w-3" />
                    Replay once
                  </button>
                )}
              </div>

              {error && (
                <div className="rounded-2xl border border-[#9B2C2C]/25 bg-red-50/90 px-4 py-2.5 text-xs text-[#9B2C2C]">
                  {error}
                </div>
              )}

              <input
                ref={fileInputRef}
                type="file"
                accept="image/*,.pdf,.txt,text/plain"
                className="hidden"
                onChange={(e) => void handleNoteUpload(e.target.files?.[0], "ciq")}
              />
              <textarea
                value={ciqAnswer}
                onChange={(e) => setCiqAnswer(e.target.value)}
                rows={8}
                placeholder="Speak, upload notes, or type your answer in order..."
                className="w-full rounded-2xl border border-[#162718]/15 bg-[#FCF9F4] p-4 text-sm leading-relaxed text-[#162718] placeholder:text-[#162718]/40 shadow-sm outline-none focus:border-[#162718]"
              />
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={transcribingAudio}
                    onClick={() => void toggleAudioRecording("ciq")}
                    className={`inline-flex items-center gap-2 rounded-full px-4 py-2 text-xs font-medium transition ${
                      listening
                        ? "bg-red-600 text-white"
                        : "border border-[#162718]/15 bg-white/75 text-[#162718] hover:bg-white"
                    } disabled:opacity-60`}
                  >
                    {listening ? <MicOff className="h-3.5 w-3.5" /> : <Mic className="h-3.5 w-3.5" />}
                    {listening
                      ? "Stop & convert"
                      : transcribingAudio
                        ? "Converting..."
                        : "Record answer"}
                  </button>
                  <button
                    type="button"
                    disabled={uploadingNote}
                    onClick={() => fileInputRef.current?.click()}
                    className="inline-flex items-center gap-2 rounded-full border border-[#162718]/15 bg-white/75 px-4 py-2 text-xs font-medium text-[#162718] transition hover:bg-white disabled:opacity-60"
                  >
                    <Upload className="h-3.5 w-3.5" />
                    {uploadingNote ? "Reading note..." : "Upload note"}
                  </button>
                </div>
                <button
                  type="button"
                  disabled={busy || transcribingAudio || uploadingNote}
                  onClick={evaluateCiq}
                  className="rounded-full bg-[#162718] px-6 py-2 text-xs font-medium text-[#FAF6EE] transition hover:opacity-90 disabled:opacity-60"
                >
                  {busy ? "Evaluating..." : "Submit for evaluation"}
                </button>
              </div>
            </div>
          </InterviewStage>
        )}
        {escModal}
      </>
    );
  }

  return (
    <WorkspaceShell
      navLocked={testActive}
      mainClassName="mx-auto w-full max-w-5xl flex-1 px-5 pt-8 pb-24 sm:px-8 sm:pt-10 lg:pb-10"
    >
      <div className="animate-fade-up space-y-8">
        <section className="glass flex flex-wrap items-center justify-between gap-4 rounded-[1.75rem] p-7 sm:p-9">
          <h1 className="type-page text-ink">PIQ Questionnaire</h1>
        </section>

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
          <section className="grid grid-cols-1 gap-6 md:grid-cols-2">
            <div className="glass flex flex-col justify-between rounded-[1.75rem] p-7 transition-all duration-200 hover:-translate-y-0.5 hover:shadow-md">
              <div>
                <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-accent text-white">
                  <Shuffle className="h-5 w-5" strokeWidth={1.75} />
                </span>
                <h2 className="mt-5 font-serif text-2xl font-normal tracking-tight text-ink">
                  Random Questionnaire
                </h2>
                <p className="mt-2.5 text-sm leading-relaxed text-muted">
                  4 adaptive PIQ turns with live follow-ups.
                </p>
              </div>
              <div className="mt-7">
                <button
                  type="button"
                  onClick={startRandom}
                  className="btn-primary w-full"
                >
                  Start random session
                </button>
              </div>
            </div>

            <div className="glass flex flex-col justify-between rounded-[1.75rem] p-7 transition-all duration-200 hover:-translate-y-0.5 hover:shadow-md">
              <div>
                <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-accent text-white">
                  <Volume2 className="h-5 w-5" strokeWidth={1.75} />
                </span>
                <h2 className="mt-5 font-serif text-2xl font-normal tracking-tight text-ink">
                  CIQ-Style Questionnaire
                </h2>
                <p className="mt-2.5 text-sm leading-relaxed text-muted">
                  10–15 dictated questions, checked for order and recall.
                </p>
              </div>
              <div className="mt-7">
                <button
                  type="button"
                  onClick={startCiq}
                  className="btn-primary w-full"
                >
                  Start CIQ session
                </button>
              </div>
            </div>
          </section>
        )}

        {/* Random Adaptive Mode ready & evaluation */}
        {mode === "random" && !needsPro && randomPhase === "ready" && (
          <div className="space-y-5">
            {busy && !currentQuestion ? (
              <div className="glass rounded-[1.75rem] p-6 text-sm text-muted">
                Preparing your opening question and voice...
              </div>
            ) : currentQuestion ? (
              <div className="glass rounded-[1.75rem] p-8 text-center space-y-5">
                <p className="text-sm text-muted">
                  4 adaptive questions with live voice. Listen closely and speak, type, or upload your answer.
                </p>
                <button
                  type="button"
                  disabled={!randomAudioReady}
                  onClick={beginRandomInterview}
                  className="inline-flex items-center gap-2 rounded-full bg-[#162718] px-7 py-3 text-sm font-medium text-white transition hover:opacity-90 disabled:opacity-65"
                >
                  <Volume2 className="h-4 w-4" />
                  {randomAudioReady ? "Start interview" : "Preparing audio..."}
                </button>
              </div>
            ) : null}
          </div>
        )}

        {mode === "random" && !needsPro && randomEval && (
          <div className="space-y-5">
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
                  {randomEval.attempt_id && (
                    <Link
                      href={`/reports/attempts/piq_random/${randomEval.attempt_id}`}
                      className="rounded-full bg-[#162718] px-5 py-2 text-xs font-medium text-white hover:opacity-90"
                    >
                      View in Reports
                    </Link>
                  )}
                  <button
                    type="button"
                    onClick={startRandom}
                    className={
                      randomEval.attempt_id
                        ? "rounded-full border border-black/10 bg-white/80 px-5 py-2 text-xs font-medium text-ink"
                        : "rounded-full bg-[#162718] px-5 py-2 text-xs font-medium text-white hover:opacity-90"
                    }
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
              <div className="glass rounded-[1.75rem] p-8 text-center space-y-5">
                <p className="text-sm text-muted">
                  {ciqSeq.questions.length} questions will be read aloud once. Listen closely and answer them in order.
                </p>
                <button
                  type="button"
                  disabled={!ciqAudioReady}
                  onClick={dictateCiq}
                  className="inline-flex items-center gap-2 rounded-full bg-[#162718] px-7 py-3 text-sm font-medium text-white transition hover:opacity-90 disabled:opacity-65"
                >
                  <Volume2 className="h-4 w-4" />
                  {ciqAudioReady ? "Start dictation" : "Preparing audio..."}
                </button>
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
                  {ciqEval.attempt_id && (
                    <Link
                      href={`/reports/attempts/piq_ciq/${ciqEval.attempt_id}`}
                      className="rounded-full bg-[#162718] px-5 py-2 text-xs font-medium text-white hover:opacity-90"
                    >
                      View in Reports
                    </Link>
                  )}
                  <button
                    type="button"
                    onClick={startCiq}
                    className={
                      ciqEval.attempt_id
                        ? "rounded-full border border-black/10 bg-white/80 px-5 py-2 text-xs font-medium text-ink"
                        : "rounded-full bg-[#162718] px-5 py-2 text-xs font-medium text-white hover:opacity-90"
                    }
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
        {escModal}
      </div>
    </WorkspaceShell>
  );
}
