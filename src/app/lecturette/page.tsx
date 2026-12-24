"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  ArrowLeft,
  ArrowRight,
  ChevronDown,
  Clock,
  Download,
  Lock,
  Mic,
  MicOff,
  Play,
  Shuffle,
  Sparkles,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import { WorkspaceShell } from "@/components/WorkspaceShell";
import {
  LecturetteDashboard,
  LecturetteAssessmentPayload,
} from "@/components/LecturetteDashboard";
import { API_BASE, ApiError, apiFetch, downloadPdf, getStoredToken } from "@/lib/api";
import { useAuth } from "@/lib/auth";

interface LecturetteTopic {
  level: string;
  title: string;
}

interface LecturetteCard {
  id: string;
  number: number;
  is_custom?: boolean;
  topics: LecturetteTopic[];
}

interface SpeechMetrics {
  word_count: number;
  wpm: number;
  filler_count: number;
  filler_words: string[];
  pause_count: number;
  avg_db: number;
  peak_db: number;
  min_db: number;
  dynamic_range_db: number;
  modulation_label: string;
}

interface LecturetteAnalysis {
  olqs: string[];
  structure: {
    intro: string;
    body: string;
    conclusion: string;
  };
  delivery?: {
    pacing: string;
    modulation: string;
    fillers: string;
  };
  strengths: string;
  improvements: string[];
  habits?: string[];
  better_opening: string;
}

interface LecturetteAttempt {
  id: string;
  card_id: string;
  topic_title: string;
  topic_level: string;
  prep_notes: string;
  speech_text: string;
  duration_seconds: number;
  status?: string;
  has_audio?: boolean;
  audio_url?: string | null;
  overall_score?: number | null;
  speech_metrics: SpeechMetrics | null;
  ai_analysis: LecturetteAnalysis | null;
  assessment_result?: LecturetteAssessmentPayload | null;
  created_at: string;
}

interface SpeechRecognitionResultEventLike {
  resultIndex: number;
  results: ArrayLike<{
    isFinal: boolean;
    0: { transcript: string };
  }>;
}

interface SpeechRecognitionLike {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((ev: SpeechRecognitionResultEventLike) => void) | null;
  onerror: ((ev: { error?: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

type Stage = "deck" | "prep" | "speak" | "review";

const PREP_SECONDS = 180;
const TALK_SECONDS = 180;
const SESSION_KEY = "reflect_lecturette_active";

interface SavedSession {
  card: LecturetteCard;
  cardIdx: number;
  stage: "deck" | "prep" | "speak";
  selectedTopic: LecturetteTopic | null;
  prepNotes: string;
  speechText: string;
  deadlineMs: number;
  talkStartedAt: number;
  warningBellPlayed: boolean;
}

function readSavedSession(): SavedSession | null {
  try {
    const raw = window.localStorage.getItem(SESSION_KEY);
    if (!raw) return null;
    const saved = JSON.parse(raw) as SavedSession;
    if (!saved.card?.topics?.length || typeof saved.deadlineMs !== "number") return null;
    return saved;
  } catch {
    return null;
  }
}
const CONTROL_PILL =
  "inline-flex h-10 items-center rounded-full border border-white/70 bg-white/62 px-4 text-sm leading-none text-ink shadow-[inset_0_1px_0_rgb(255_255_255_/_0.8)] backdrop-blur-xl";
const FILLER_REGEX = /\b(um|uh|er|ah|like|you know|actually|basically|literally|i mean)\b/gi;

function formatTimer(secs: number): string {
  const safe = Math.max(0, secs);
  const m = Math.floor(safe / 60);
  const s = safe % 60;
  return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}

function playBell(): void {
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "sine";
    osc.frequency.setValueAtTime(880, ctx.currentTime);
    gain.gain.setValueAtTime(0.0001, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.22, ctx.currentTime + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 0.8);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.82);
    window.setTimeout(() => void ctx.close(), 950);
  } catch {
    // Ignore audio errors if blocked
  }
}

function computeSpeechMetrics(
  transcript: string,
  durationSeconds: number,
  dbSamples: number[],
  pauseCount: number,
): SpeechMetrics {
  const cleaned = transcript.trim();
  const words = cleaned ? cleaned.split(/\s+/) : [];
  const wordCount = words.length;
  const mins = Math.max(durationSeconds / 60, 0.25);
  const wpm = wordCount > 0 ? Math.round(wordCount / mins) : 0;

  const matches = cleaned.match(FILLER_REGEX) ?? [];
  const uniqueFillers = Array.from(new Set(matches.map((m) => m.toLowerCase())));

  const speechSamples = dbSamples.filter((d) => d > -55);
  const avgDb =
    speechSamples.length > 0
      ? Math.round(speechSamples.reduce((a, b) => a + b, 0) / speechSamples.length)
      : -40;
  const peakDb = speechSamples.length > 0 ? Math.round(Math.max(...speechSamples)) : -40;
  const minDb = speechSamples.length > 0 ? Math.round(Math.min(...speechSamples)) : -55;
  const rangeDb = Math.max(0, peakDb - minDb);

  let modulationLabel = "Not captured";
  if (speechSamples.length >= 10) {
    modulationLabel =
      rangeDb >= 18
        ? "Expressive"
        : rangeDb >= 10
          ? "Steady"
          : "Flat / Monotone";
  }

  return {
    word_count: wordCount,
    wpm,
    filler_count: matches.length,
    filler_words: uniqueFillers,
    pause_count: pauseCount,
    avg_db: avgDb,
    peak_db: peakDb,
    min_db: minDb,
    dynamic_range_db: rangeDb,
    modulation_label: modulationLabel,
  };
}

export default function LecturettePage() {
  const { user, loading: authLoading } = useAuth();
  const [proActive, setProActive] = useState(false);
  const [cards, setCards] = useState<LecturetteCard[]>([]);
  const [activeCard, setActiveCard] = useState<LecturetteCard | null>(null);
  const [cardRevealed, setCardRevealed] = useState(false);
  const [cardIdx, setCardIdx] = useState(0);
  const [loadingCustom, setLoadingCustom] = useState(false);

  const [attempts, setAttempts] = useState<LecturetteAttempt[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [selectedTopic, setSelectedTopic] = useState<LecturetteTopic | null>(null);
  const [stage, setStage] = useState<Stage>("deck");

  const [secondsLeft, setSecondsLeft] = useState(PREP_SECONDS);
  const [deadlineMs, setDeadlineMs] = useState<number | null>(null);
  const [restoreDone, setRestoreDone] = useState(false);
  const [showEndPrompt, setShowEndPrompt] = useState(false);
  const [prepNotes, setPrepNotes] = useState("");
  const [speechText, setSpeechText] = useState("");
  const [interimText, setInterimText] = useState("");
  const [talkStartedAt, setTalkStartedAt] = useState<number>(0);
  const [warningBellPlayed, setWarningBellPlayed] = useState(false);

  // Live dictation & audio modulation refs
  const [listening, setListening] = useState(false);
  const [micLevel, setMicLevel] = useState(0);
  const shouldListenRef = useRef(false);
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const recordedChunksRef = useRef<Blob[]>([]);
  const recordedBlobRef = useRef<Blob | null>(null);
  const [recordedAudioUrl, setRecordedAudioUrl] = useState<string | null>(null);
  const [editingTranscript, setEditingTranscript] = useState(false);
  const [draftTranscript, setDraftTranscript] = useState("");
  const [savingEdit, setSavingEdit] = useState(false);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const meterTimerRef = useRef<number | null>(null);
  const dbSamplesRef = useRef<number[]>([]);
  const silenceStartRef = useRef<number | null>(null);
  const pauseCountRef = useRef<number>(0);

  useEffect(() => {
    return () => {
      if (recordedAudioUrl) URL.revokeObjectURL(recordedAudioUrl);
    };
  }, [recordedAudioUrl]);

  const [saving, setSaving] = useState(false);
  const [activeAttempt, setActiveAttempt] = useState<LecturetteAttempt | null>(null);
  const [analyzing, setAnalyzing] = useState(false);
  const [exportingId, setExportingId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const stopAudioCapture = useCallback(() => {
    shouldListenRef.current = false;
    setListening(false);
    setInterimText("");
    setMicLevel(0);

    try {
      recognitionRef.current?.stop();
    } catch {
      // ignore
    }
    recognitionRef.current = null;

    if (meterTimerRef.current !== null) {
      window.clearInterval(meterTimerRef.current);
      meterTimerRef.current = null;
    }
    try {
      if (mediaRecorderRef.current && mediaRecorderRef.current.state !== "inactive") {
        mediaRecorderRef.current.stop();
      }
    } catch {
      // ignore
    }
    mediaRecorderRef.current = null;

    if (audioCtxRef.current) {
      void audioCtxRef.current.close().catch(() => {});
      audioCtxRef.current = null;
    }
    if (mediaStreamRef.current) {
      mediaStreamRef.current.getTracks().forEach((t) => t.stop());
      mediaStreamRef.current = null;
    }
  }, []);

  useEffect(() => {
    if (authLoading) return;
    if (!user) {
      setLoading(false);
      return;
    }

    let cancelled = false;
    Promise.all([
      apiFetch<{ pro_active: boolean; cards: LecturetteCard[] }>("/api/v1/lecturette/cards"),
      apiFetch<{ pro_active: boolean; attempts: LecturetteAttempt[] }>("/api/v1/lecturette/attempts"),
    ])
      .then(([cardRes, attRes]) => {
        if (cancelled) return;
        setProActive(cardRes.pro_active);
        setCards(cardRes.cards);
        setActiveCard(cardRes.cards[0] ?? null);
        setAttempts(attRes.attempts);

        const saved = readSavedSession();
        if (saved) {
          setActiveCard(saved.card);
          setCardIdx(saved.cardIdx);
          setSelectedTopic(saved.selectedTopic);
          setPrepNotes(saved.prepNotes);
          setSpeechText(saved.speechText);
          setTalkStartedAt(saved.talkStartedAt);
          setWarningBellPlayed(saved.warningBellPlayed);
          setCardRevealed(true);
          setDeadlineMs(saved.deadlineMs);
          setSecondsLeft(Math.max(0, Math.ceil((saved.deadlineMs - Date.now()) / 1000)));
          setStage(saved.stage);
        }
        setRestoreDone(true);
      })
      .catch((err) => {
        if (!cancelled) {
          setError(err instanceof ApiError ? err.message : "Could not load Lecturette.");
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [authLoading, user]);

  // One continuous clock: prep starts when the card is revealed (topic choice counts
  // against prep, as at SSB) and keeps running into the prep-notes stage.
  const timerActive = stage === "prep" || stage === "speak" || (stage === "deck" && cardRevealed);

  useEffect(() => {
    if (!timerActive || deadlineMs === null) return;
    const tick = () => setSecondsLeft(Math.max(0, Math.ceil((deadlineMs - Date.now()) / 1000)));
    tick();
    const interval = window.setInterval(tick, 500);
    return () => window.clearInterval(interval);
  }, [timerActive, deadlineMs]);

  // The in-progress talk survives a refresh; it is wiped only by End test or on save.
  useEffect(() => {
    if (!restoreDone) return;
    if (!timerActive || !activeCard || deadlineMs === null) {
      window.localStorage.removeItem(SESSION_KEY);
      return;
    }
    const saved: SavedSession = {
      card: activeCard,
      cardIdx,
      stage: stage as SavedSession["stage"],
      selectedTopic,
      prepNotes,
      speechText,
      deadlineMs,
      talkStartedAt,
      warningBellPlayed,
    };
    window.localStorage.setItem(SESSION_KEY, JSON.stringify(saved));
  }, [
    restoreDone,
    timerActive,
    activeCard,
    cardIdx,
    stage,
    selectedTopic,
    prepNotes,
    speechText,
    deadlineMs,
    talkStartedAt,
    warningBellPlayed,
  ]);

  useEffect(() => {
    if (!timerActive) return;
    const handleBeforeUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = "";
    };
    window.history.pushState({ lecturetteLocked: true }, "", window.location.href);
    const handlePopState = () => {
      window.history.pushState({ lecturetteLocked: true }, "", window.location.href);
      setShowEndPrompt(true);
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setShowEndPrompt(true);
    };
    window.addEventListener("beforeunload", handleBeforeUnload);
    window.addEventListener("popstate", handlePopState);
    window.addEventListener("keydown", handleKeyDown);
    return () => {
      window.removeEventListener("beforeunload", handleBeforeUnload);
      window.removeEventListener("popstate", handlePopState);
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [timerActive]);

  useEffect(() => {
    if (stage === "speak" && secondsLeft === 30 && !warningBellPlayed) {
      playBell();
      setWarningBellPlayed(true);
    }
  }, [stage, secondsLeft, warningBellPlayed]);

  const finishTalkRef = useRef<() => Promise<void>>(async () => {});

  useEffect(() => {
    finishTalkRef.current = handleFinishTalk;
  });

  useEffect(() => {
    if (!timerActive || secondsLeft > 0) return;
    if (stage === "deck" || stage === "prep") {
      setSelectedTopic((cur) => cur ?? activeCard?.topics[0] ?? null);
      handleStartSpeak();
    } else if (stage === "speak") {
      playBell();
      void finishTalkRef.current();
    }
  }, [timerActive, secondsLeft, stage]);

  useEffect(() => {
    return () => {
      stopAudioCapture();
    };
  }, [stopAudioCapture]);

  async function startAudioCapture() {
    if (shouldListenRef.current) {
      stopAudioCapture();
      return;
    }
    setError(null);
    const win = window as unknown as {
      SpeechRecognition?: new () => SpeechRecognitionLike;
      webkitSpeechRecognition?: new () => SpeechRecognitionLike;
    };
    const Ctor = win.SpeechRecognition || win.webkitSpeechRecognition;
    if (!Ctor) {
      setError("Live dictation works best in Google Chrome or Edge. You can still type or upload your script below.");
      return;
    }

    // Start Web Audio level/modulation capture
    try {
      if (navigator.mediaDevices?.getUserMedia) {
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        mediaStreamRef.current = stream;

        // Record actual voice alongside live dictation so Pro users can listen back
        // and send both audio + transcript for accurate Gemini transcription & GTO analysis.
        try {
          if (typeof MediaRecorder !== "undefined") {
            const preferredMime = [
              "audio/webm;codecs=opus",
              "audio/webm",
              "audio/mp4",
            ].find((m) => {
              try {
                return MediaRecorder.isTypeSupported(m);
              } catch {
                return false;
              }
            });
            const recorder = preferredMime
              ? new MediaRecorder(stream, { mimeType: preferredMime, audioBitsPerSecond: 32000 })
              : new MediaRecorder(stream);
            recordedChunksRef.current = [];
            recorder.ondataavailable = (ev) => {
              if (ev.data && ev.data.size > 0) {
                recordedChunksRef.current.push(ev.data);
              }
            };
            recorder.onstop = () => {
              const chunks = recordedChunksRef.current;
              if (chunks.length > 0) {
                const mime = recorder.mimeType || preferredMime || "audio/webm";
                const blob = new Blob(chunks, { type: mime });
                recordedBlobRef.current = blob;
                setRecordedAudioUrl((prev) => {
                  if (prev) URL.revokeObjectURL(prev);
                  return URL.createObjectURL(blob);
                });
              }
            };
            recorder.start(1000);
            mediaRecorderRef.current = recorder;
          }
        } catch {
          // Recording is optional; live dictation still works.
        }
        const AudioCtx =
          window.AudioContext ||
          (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        const ctx = new AudioCtx();
        audioCtxRef.current = ctx;
        const source = ctx.createMediaStreamSource(stream);
        const analyser = ctx.createAnalyser();
        analyser.fftSize = 512;
        source.connect(analyser);
        const buffer = new Float32Array(analyser.fftSize);

        meterTimerRef.current = window.setInterval(() => {
          analyser.getFloatTimeDomainData(buffer);
          let sumSq = 0;
          for (let i = 0; i < buffer.length; i += 1) {
            sumSq += buffer[i] * buffer[i];
          }
          const rms = Math.sqrt(sumSq / buffer.length);
          const db = 20 * Math.log10(Math.max(rms, 0.0001));
          dbSamplesRef.current.push(db);
          setMicLevel(Math.max(0, Math.min(100, Math.round(((db + 55) / 45) * 100))));

          if (db < -46) {
            if (silenceStartRef.current === null) {
              silenceStartRef.current = Date.now();
            } else if (Date.now() - silenceStartRef.current >= 2000) {
              pauseCountRef.current += 1;
              silenceStartRef.current = Date.now();
            }
          } else {
            silenceStartRef.current = null;
          }
        }, 120);
      }
    } catch {
      // Allow dictation to still run even if audio meter fails
    }

    shouldListenRef.current = true;
    setListening(true);

    const launchRecognition = () => {
      if (!shouldListenRef.current) return;
      const rec = new Ctor();
      rec.lang = "en-IN";
      rec.continuous = true;
      rec.interimResults = true;

      rec.onresult = (event) => {
        let finalChunk = "";
        let interimChunk = "";
        for (let i = event.resultIndex; i < event.results.length; i += 1) {
          const res = event.results[i];
          const text = res[0]?.transcript || "";
          if (res.isFinal) {
            finalChunk += `${text} `;
          } else {
            interimChunk += text;
          }
        }
        if (finalChunk.trim()) {
          setSpeechText((prev) => `${prev.trim()} ${finalChunk.trim()}`.trim());
        }
        setInterimText(interimChunk.trim());
      };

      rec.onerror = (ev) => {
        if (ev.error === "not-allowed" || ev.error === "service-not-allowed") {
          setError("Microphone permission was denied. Allow mic access in your browser to use dictation.");
          stopAudioCapture();
        }
      };

      rec.onend = () => {
        // Chrome automatically ends SpeechRecognition after brief silences — restart seamlessly
        if (shouldListenRef.current) {
          window.setTimeout(() => {
            if (shouldListenRef.current) launchRecognition();
          }, 150);
        }
      };

      recognitionRef.current = rec;
      try {
        rec.start();
      } catch {
        // ignore double-start errors
      }
    };

    launchRecognition();
  }

  function handleShuffleCard() {
    if (cards.length <= 1) return;
    let next = Math.floor(Math.random() * cards.length);
    if (next === cardIdx) next = (cardIdx + 1) % cards.length;
    setCardIdx(next);
    setActiveCard(cards[next]);
    setSelectedTopic(null);
    setCardRevealed(false);
  }

  async function handleBuildCustomCard() {
    setLoadingCustom(true);
    setError(null);
    try {
      const res = await apiFetch<{ card: LecturetteCard }>("/api/v1/lecturette/cards/custom");
      setActiveCard(res.card);
      setSelectedTopic(null);
      setCardRevealed(false);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not generate a custom card.");
    } finally {
      setLoadingCustom(false);
    }
  }

  function handleRevealCard() {
    setPrepNotes("");
    setSpeechText("");
    setInterimText("");
    dbSamplesRef.current = [];
    pauseCountRef.current = 0;
    silenceStartRef.current = null;
    startClock(PREP_SECONDS);
    setWarningBellPlayed(false);
    setError(null);
    playBell();
    setCardRevealed(true);
  }

  function startClock(seconds: number) {
    setDeadlineMs(Date.now() + seconds * 1000);
    setSecondsLeft(seconds);
  }

  function returnToDeck() {
    stopAudioCapture();
    setShowEndPrompt(false);
    setCardRevealed(false);
    setSelectedTopic(null);
    setDeadlineMs(null);
    setSecondsLeft(PREP_SECONDS);
    setPrepNotes("");
    setSpeechText("");
    setStage("deck");
  }

  function handleStartSpeak() {
    startClock(TALK_SECONDS);
    setTalkStartedAt(Date.now());
    setWarningBellPlayed(false);
    dbSamplesRef.current = [];
    pauseCountRef.current = 0;
    silenceStartRef.current = null;
    playBell();
    setStage("speak");
  }

  async function handleFinishTalk() {
    if (!activeCard || !selectedTopic || saving) return;
    const combinedTranscript = `${speechText.trim()} ${interimText.trim()}`.trim();
    stopAudioCapture();
    setSaving(true);
    setError(null);
    const elapsed = talkStartedAt
      ? Math.min(TALK_SECONDS, Math.max(1, Math.round((Date.now() - talkStartedAt) / 1000)))
      : 0;
    const metrics = computeSpeechMetrics(
      combinedTranscript,
      elapsed,
      dbSamplesRef.current,
      pauseCountRef.current,
    );

    try {
      const created = await apiFetch<LecturetteAttempt>("/api/v1/lecturette/attempts", {
        method: "POST",
        body: JSON.stringify({
          card_id: activeCard.id,
          topic_title: selectedTopic.title,
          topic_level: selectedTopic.level,
          prep_notes: prepNotes,
          speech_text: combinedTranscript,
          duration_seconds: elapsed,
          speech_metrics: metrics,
        }),
      });
      setActiveAttempt(created);
      setAttempts((prev) => [created, ...prev]);
      setCardRevealed(false);
      setDeadlineMs(null);
      setStage("review");
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not save your Lecturette.");
    } finally {
      setSaving(false);
    }
  }

  async function handleSaveTranscriptEdit(att: LecturetteAttempt) {
    if (savingEdit) return;
    setSavingEdit(true);
    setError(null);
    try {
      const updated = await apiFetch<LecturetteAttempt>(
        `/api/v1/lecturette/attempts/${att.id}`,
        {
          method: "PATCH",
          body: JSON.stringify({ speech_text: draftTranscript }),
        },
      );
      setActiveAttempt(updated);
      setAttempts((prev) => prev.map((a) => (a.id === updated.id ? updated : a)));
      setEditingTranscript(false);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not save transcript edits.");
    } finally {
      setSavingEdit(false);
    }
  }

  async function handleAnalyzeAttempt(att: LecturetteAttempt) {
    if (!proActive || analyzing) return;
    setAnalyzing(true);
    setError(null);
    try {
      let updated: LecturetteAttempt;
      const recordedBlob = recordedBlobRef.current;
      if (recordedBlob && recordedBlob.size > 0 && recordedBlob.size <= 10 * 1024 * 1024) {
        const token = getStoredToken();
        const form = new FormData();
        const ext = recordedBlob.type.includes("mp4") ? "m4a" : "webm";
        form.append("audio", recordedBlob, `lecturette.${ext}`);
        form.append(
          "speech_text",
          editingTranscript ? draftTranscript : att.speech_text,
        );
        const res = await fetch(
          `${API_BASE}/api/v1/lecturette/attempts/${att.id}/assess?sync=true`,
          {
            method: "POST",
            headers: token ? { Authorization: `Bearer ${token}` } : {},
            body: form,
          },
        );
        const body = (await res.json().catch(() => ({}))) as LecturetteAttempt & { detail?: string };
        if (!res.ok) {
          throw new ApiError(body.detail || "Could not analyze voice recording.", res.status);
        }
        updated = body;
        setEditingTranscript(false);
      } else {
        if (editingTranscript && draftTranscript.trim() !== att.speech_text) {
          await apiFetch<LecturetteAttempt>(`/api/v1/lecturette/attempts/${att.id}`, {
            method: "PATCH",
            body: JSON.stringify({ speech_text: draftTranscript }),
          });
          setEditingTranscript(false);
        }
        updated = await apiFetch<LecturetteAttempt>(
          `/api/v1/lecturette/attempts/${att.id}/analyze`,
          { method: "POST" },
        );
      }
      setActiveAttempt(updated);
      setAttempts((prev) => prev.map((a) => (a.id === updated.id ? updated : a)));
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not analyze this talk.");
    } finally {
      setAnalyzing(false);
    }
  }

  async function handleDeleteAttempt(id: string) {
    setError(null);
    try {
      await apiFetch<void>(`/api/v1/lecturette/attempts/${id}`, { method: "DELETE" });
      setAttempts((prev) => prev.filter((a) => a.id !== id));
      setConfirmDeleteId(null);
      if (activeAttempt?.id === id) {
        setActiveAttempt(null);
        returnToDeck();
      }
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not delete that talk.");
    }
  }

  async function handleExportPdf(att: LecturetteAttempt) {
    if (exportingId) return;
    setExportingId(att.id);
    setError(null);
    try {
      await downloadPdf(
        `/api/v1/lecturette/attempts/${att.id}/pdf`,
        `reflect_lecturette_${att.id.slice(0, 8)}.pdf`,
        "Export failed",
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not export PDF.");
    } finally {
      setExportingId(null);
    }
  }

  const displayText = `${speechText}${interimText ? ` ${interimText}` : ""}`.trim();
  const wordCount = displayText ? displayText.split(/\s+/).length : 0;

  return (
    <WorkspaceShell
      mainClassName="mx-auto w-full max-w-4xl flex-1 px-5 py-8 sm:px-8 sm:py-10"
      navLocked={timerActive}
      onNavBlocked={() => setShowEndPrompt(true)}
    >
      {showEndPrompt && timerActive && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="End Lecturette confirmation"
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#1c1c1e]/45 px-4 backdrop-blur-sm"
        >
          <div className="glass-modal w-full max-w-sm rounded-[1.75rem] p-6 text-ink shadow-2xl">
            <h3 className="font-serif text-2xl font-normal text-ink">End test?</h3>
            <p className="mt-2 text-sm leading-relaxed text-muted">
              Your Lecturette is still running. Ending now discards this card, your notes, and
              your transcript. Refreshing the page is safe.
            </p>
            <div className="mt-6 flex items-center gap-3">
              <button
                type="button"
                onClick={returnToDeck}
                className="inline-flex min-h-11 flex-1 items-center justify-center rounded-full bg-red-700 px-4 text-sm font-medium text-white transition-colors hover:bg-red-800"
              >
                End test
              </button>
              <button
                type="button"
                autoFocus
                onClick={() => setShowEndPrompt(false)}
                className="btn-secondary flex-1"
              >
                Resume
              </button>
            </div>
          </div>
        </div>
      )}
      <div className="animate-fade-up space-y-8">
        {/* Glass Header */}
        <section className="glass flex flex-col gap-4 rounded-[1.75rem] p-7 sm:flex-row sm:items-center sm:justify-between sm:p-8">
          <div className="max-w-xl">
            <h1 className="type-page text-ink">Lecturette</h1>
            <p className="mt-2 text-[15px] leading-relaxed text-muted">
              50 authentic SSB cards plus custom sets. Reveal your beige card, prepare for 3 minutes, and deliver a 3-minute talk.
            </p>
          </div>
          {timerActive ? (
            <button
              type="button"
              onClick={() => setShowEndPrompt(true)}
              className="inline-flex min-h-11 items-center gap-2 self-start rounded-full border border-red-200 bg-white/70 px-5 text-sm font-medium text-red-700 transition-colors hover:border-red-300 hover:bg-red-50 sm:self-auto"
            >
              <X className="h-4 w-4" />
              End test
            </button>
          ) : (
            stage === "review" && (
              <button
                type="button"
                onClick={returnToDeck}
                className="btn-secondary self-start sm:self-auto"
              >
                <ArrowLeft className="h-4 w-4" />
                Back to cards
              </button>
            )
          )}
        </section>

        {error && (
          <div className="rounded-2xl border border-red-200 bg-red-50 px-5 py-3.5 text-sm text-red-700">
            {error}
          </div>
        )}

        {!authLoading && !user ? (
          <div className="glass rounded-[1.75rem] p-10 text-center">
            <p className="text-[15px] text-ink">
              Sign in to draw Lecturette cards and save your talks.
            </p>
            <div className="mt-5 flex justify-center gap-3">
              <Link href="/login" className="btn-primary">
                Sign in
              </Link>
              <Link href="/signup" className="btn-secondary">
                Create account
              </Link>
            </div>
          </div>
        ) : loading ? (
          <div className="glass rounded-[1.75rem] p-12 text-center text-sm text-muted">
            Loading 50 Lecturette sets...
          </div>
        ) : stage === "deck" && activeCard ? (
          <div className="space-y-8">
            {/* Controls Bar */}
            <div className="mx-auto flex w-full max-w-2xl flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <span className={`${CONTROL_PILL} font-medium tabular-nums`}>
                  {activeCard.is_custom
                    ? "Custom card"
                    : `Set ${String(activeCard.number).padStart(2, "0")} / ${cards.length}`}
                </span>
                <div className="relative">
                  <select
                    aria-label="Jump to lecturette set"
                    disabled={cardRevealed}
                    value={activeCard.is_custom ? "custom" : String(cardIdx)}
                    onChange={(e) => {
                      const idx = Number(e.target.value);
                      if (!Number.isNaN(idx) && cards[idx]) {
                        setCardIdx(idx);
                        setActiveCard(cards[idx]);
                        setSelectedTopic(null);
                        setCardRevealed(false);
                      }
                    }}
                    className={`${CONTROL_PILL} cursor-pointer appearance-none pr-9 transition-colors hover:bg-white/85 focus-visible:ring-2 focus-visible:ring-accent/30 focus:outline-none disabled:cursor-not-allowed disabled:opacity-50`}
                  >
                    {activeCard.is_custom && <option value="custom">Custom set</option>}
                    {cards.map((c, idx) => (
                      <option key={c.id} value={String(idx)}>
                        Set {String(c.number).padStart(2, "0")}
                      </option>
                    ))}
                  </select>
                  <ChevronDown
                    aria-hidden
                    className="pointer-events-none absolute right-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted"
                  />
                </div>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={cardRevealed}
                  onClick={handleShuffleCard}
                  className={`${CONTROL_PILL} gap-2 font-medium transition-colors hover:bg-white/85 disabled:cursor-not-allowed disabled:opacity-50`}
                >
                  <Shuffle className="h-4 w-4" />
                  Shuffle
                </button>
                <button
                  type="button"
                  disabled={loadingCustom || cardRevealed}
                  onClick={() => void handleBuildCustomCard()}
                  className={`${CONTROL_PILL} gap-2 font-medium transition-colors hover:bg-white/85 disabled:cursor-not-allowed disabled:opacity-50`}
                >
                  <Sparkles className="h-4 w-4 text-accent" />
                  {loadingCustom ? "Building..." : "Custom set"}
                </button>
              </div>
            </div>

            {/* Classic Beige SSB Lecturette Card (Face-down -> Reveal) */}
            {!cardRevealed ? (
              <button
                type="button"
                onClick={handleRevealCard}
                className="group relative mx-auto flex min-h-[300px] w-full max-w-2xl flex-col items-center justify-center rounded-[1.5rem] border border-[#d6c7aa] bg-gradient-to-br from-[#f6efe0] via-[#f1e6cf] to-[#e7d9bc] p-10 text-center shadow-[0_18px_40px_rgb(90_70_35_/_0.14)] transition-all duration-300 hover:-translate-y-1 hover:shadow-[0_24px_48px_rgb(90_70_35_/_0.2)]"
              >
                <p className="font-serif text-3xl font-normal tracking-tight text-[#2b2418]">
                  SSB Lecturette Card
                </p>
                <p className="mt-2 text-sm text-[#6b5d44]">
                  {activeCard.is_custom
                    ? "Custom 4-topic mix ready"
                    : `Card No. ${String(activeCard.number).padStart(2, "0")}`}
                </p>
                <span className="mt-7 inline-flex items-center gap-2 rounded-full bg-[#1f3522] px-6 py-2.5 text-sm font-medium text-white transition-transform duration-200 group-hover:scale-105">
                  Tap to reveal topics
                </span>
              </button>
            ) : (
              <section className="interview-step-in mx-auto w-full max-w-2xl rounded-[1.5rem] border border-[#d6c7aa] bg-gradient-to-br from-[#f8f2e4] via-[#f2e8d2] to-[#eadcc0] p-7 text-[#2b2418] shadow-[0_18px_40px_rgb(90_70_35_/_0.14)] sm:p-10">
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#d6c7aa]/80 pb-4">
                  <h2 className="font-serif text-2xl font-normal tracking-tight text-[#2b2418]">
                    {activeCard.is_custom
                      ? "Custom Lecturette Card"
                      : `Lecturette Card ${String(activeCard.number).padStart(2, "0")}`}
                  </h2>
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-[#1f3522] px-3.5 py-1 text-sm font-medium tabular-nums text-white">
                    <Clock className="h-3.5 w-3.5 text-[#d7e3d0]" />
                    Prep {formatTimer(secondsLeft)}
                  </span>
                </div>

                <div className="mt-6 space-y-3">
                  {activeCard.topics.map((topic, idx) => {
                    const active = selectedTopic?.title === topic.title;
                    return (
                      <button
                        key={topic.title}
                        type="button"
                        onClick={() => {
                          setSelectedTopic(topic);
                          setError(null);
                          setStage("prep");
                        }}
                        className={`flex w-full items-baseline rounded-xl border px-5 py-4 text-left transition-all ${
                          active
                            ? "border-[#1f3522] bg-[#1f3522] text-white shadow-sm"
                            : "border-[#d8cbb0] bg-[#fbf7ee]/80 text-[#2b2418] hover:border-[#1f3522]/50 hover:bg-[#fbf7ee]"
                        }`}
                      >
                        <span className="font-serif text-xl font-normal leading-snug">
                          {idx + 1}. {topic.title}
                        </span>
                      </button>
                    );
                  })}
                </div>

                <div className="mt-7 flex flex-wrap items-center justify-between gap-4 border-t border-[#d6c7aa]/80 pt-5">
                  <p className="text-sm text-[#6b5d44]">
                    {selectedTopic
                      ? `Selected: ${selectedTopic.title}`
                      : "Prep clock is running. Pick one topic to start."}
                  </p>
                </div>
              </section>
            )}

            {/* Saved Talks Dashboard */}
            {attempts.length > 0 && !cardRevealed && (
              <section className="glass overflow-hidden rounded-[1.75rem]">
                <div className="border-b border-hairline px-6 py-5 sm:px-7">
                  <h2 className="font-serif text-2xl font-normal text-ink">
                    Your Lecturette talks
                  </h2>
                </div>
                <div className="divide-y divide-hairline">
                  {attempts.map((att) => {
                    const isConfirming = confirmDeleteId === att.id;
                    return (
                      <div
                        key={att.id}
                        className="flex flex-col gap-3 px-6 py-4 sm:flex-row sm:items-center sm:justify-between sm:px-7"
                      >
                        <div>
                          <button
                            type="button"
                            onClick={() => {
                              setActiveAttempt(att);
                              setStage("review");
                            }}
                            className="text-left text-[15px] font-medium text-ink hover:text-accent"
                          >
                            {att.topic_title}
                          </button>
                          <p className="mt-0.5 text-sm tabular-nums text-muted">
                            {formatTimer(att.duration_seconds)} ·{" "}
                            {new Date(att.created_at).toLocaleDateString()}
                          </p>
                        </div>
                        <div className="flex flex-wrap items-center gap-2">
                          <button
                            type="button"
                            onClick={() => {
                              setActiveAttempt(att);
                              setStage("review");
                            }}
                            className="btn-secondary min-h-9 px-3.5 py-1.5 text-sm"
                          >
                            Open
                          </button>
                          <button
                            type="button"
                            disabled={exportingId === att.id}
                            onClick={() => void handleExportPdf(att)}
                            className="btn-secondary min-h-9 px-3.5 py-1.5 text-sm disabled:opacity-50"
                          >
                            <Download className="h-4 w-4" />
                            PDF
                          </button>
                          {isConfirming ? (
                            <button
                              type="button"
                              onClick={() => void handleDeleteAttempt(att.id)}
                              className="inline-flex min-h-9 items-center rounded-full bg-red-700 px-3.5 py-1.5 text-sm font-medium text-white hover:bg-red-800"
                            >
                              Confirm delete
                            </button>
                          ) : (
                            <button
                              type="button"
                              aria-label={`Delete ${att.topic_title}`}
                              onClick={() => setConfirmDeleteId(att.id)}
                              className="inline-flex h-9 w-9 items-center justify-center rounded-full border border-hairline bg-white/60 text-muted transition-colors hover:border-red-300 hover:text-red-700"
                            >
                              <Trash2 className="h-4 w-4" />
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </section>
            )}
          </div>
        ) : stage === "prep" && selectedTopic ? (
          <section className="interview-step-in glass space-y-6 rounded-[1.75rem] p-7 sm:p-10">
            <div className="flex flex-wrap items-center justify-between gap-4 border-b border-hairline pb-5">
              <div>
                <p className="text-sm text-muted">Preparation</p>
                <h2 className="mt-1 font-serif text-3xl font-normal text-ink">
                  {selectedTopic.title}
                </h2>
              </div>
              <span className="inline-flex items-center gap-2 rounded-full bg-white/80 px-4 py-2 text-lg font-semibold tabular-nums text-ink">
                <Clock className="h-4 w-4 text-accent" />
                {formatTimer(secondsLeft)}
              </span>
            </div>

            <div className="grid grid-cols-1 gap-4 text-sm text-muted sm:grid-cols-3">
              <div className="rounded-2xl bg-white/60 p-4">
                <p className="font-medium text-ink">Intro (30–40s)</p>
                <p className="mt-1">Define the topic and why it matters now.</p>
              </div>
              <div className="rounded-2xl bg-white/60 p-4">
                <p className="font-medium text-ink">Body (90–120s)</p>
                <p className="mt-1">Cover 2–3 angles with real examples.</p>
              </div>
              <div className="rounded-2xl bg-white/60 p-4">
                <p className="font-medium text-ink">Way forward (30s)</p>
                <p className="mt-1">Close cleanly with a balanced view.</p>
              </div>
            </div>

            <textarea
              rows={5}
              value={prepNotes}
              onChange={(e) => setPrepNotes(e.target.value)}
              placeholder="Jot quick bullet points for your 3-minute prep..."
              className="field text-[15px] leading-relaxed"
            />

            <div className="flex justify-end">
              <button type="button" onClick={handleStartSpeak} className="btn-primary">
                Start 3-min talk
                <ArrowRight className="h-4 w-4" />
              </button>
            </div>
          </section>
        ) : stage === "speak" && selectedTopic ? (
          <section className="interview-step-in glass space-y-6 rounded-[1.75rem] p-7 sm:p-10">
            <div className="flex flex-wrap items-center justify-between gap-4 border-b border-hairline pb-5">
              <div>
                <p className="text-sm text-muted">
                  Speaking {secondsLeft <= 30 && secondsLeft > 0 ? "· Final 30 seconds" : ""}
                </p>
                <h2 className="mt-1 font-serif text-3xl font-normal text-ink">
                  {selectedTopic.title}
                </h2>
              </div>
              <span
                className={`inline-flex items-center gap-2 rounded-full px-4 py-2 text-lg font-semibold tabular-nums ${
                  secondsLeft <= 30
                    ? "bg-amber-100 text-amber-900"
                    : "bg-accent-mist text-accent"
                }`}
              >
                <Clock className="h-4 w-4" />
                {formatTimer(secondsLeft)}
              </span>
            </div>

            {/* Live Mic Bar + Dictation Toggle */}
            <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl bg-white/65 px-5 py-4">
              <div className="flex flex-1 items-center gap-4 min-w-[200px]">
                <button
                  type="button"
                  onClick={() => void startAudioCapture()}
                  className={
                    listening
                      ? "inline-flex items-center gap-2 rounded-full bg-red-700 px-5 py-2.5 text-sm font-medium text-white shadow-sm hover:bg-red-800"
                      : "btn-primary"
                  }
                >
                  {listening ? (
                    <>
                      <MicOff className="h-4 w-4" />
                      Stop dictation
                    </>
                  ) : (
                    <>
                      <Mic className="h-4 w-4" />
                      Start dictation
                    </>
                  )}
                </button>
                <div className="flex-1">
                  <div className="h-2.5 w-full overflow-hidden rounded-full bg-accent/10">
                    <div
                      className={`h-full rounded-full transition-all duration-100 ${
                        listening ? "bg-accent" : "bg-muted/30"
                      }`}
                      style={{ width: `${listening ? Math.max(4, micLevel) : 0}%` }}
                    />
                  </div>
                  <p className="mt-1 text-xs tabular-nums text-muted">
                    {listening
                      ? `Listening live · ${wordCount} words captured`
                      : `${wordCount} words`}
                  </p>
                </div>
              </div>

              <label className="btn-secondary min-h-9 cursor-pointer px-4 py-1.5 text-sm">
                <Upload className="h-4 w-4 text-accent" />
                Upload note
                <input
                  type="file"
                  accept=".txt,.md,text/plain"
                  className="sr-only"
                  onChange={async (e) => {
                    const file = e.target.files?.[0];
                    if (file) {
                      const txt = await file.text();
                      if (txt.trim()) setSpeechText(txt.slice(0, 7800));
                    }
                    e.target.value = "";
                  }}
                />
              </label>
            </div>

            <textarea
              rows={8}
              value={displayText}
              onChange={(e) => {
                setInterimText("");
                setSpeechText(e.target.value);
              }}
              placeholder="Click Start dictation and speak naturally — every word appears here live..."
              className="field text-[15px] leading-relaxed"
            />

            <div className="flex justify-end">
              <button
                type="button"
                disabled={saving}
                onClick={() => void handleFinishTalk()}
                className="btn-primary disabled:opacity-60"
              >
                {saving ? "Saving..." : "Finish & save talk"}
                <ArrowRight className="h-4 w-4" />
              </button>
            </div>
          </section>
        ) : stage === "review" && activeAttempt ? (
          <section className="interview-step-in glass space-y-7 rounded-[1.75rem] p-7 sm:p-10">
            <div className="flex flex-wrap items-start justify-between gap-4 border-b border-hairline pb-5">
              <div>
                <p className="text-sm tabular-nums text-muted">
                  {activeAttempt.topic_level} · {formatTimer(activeAttempt.duration_seconds)}
                </p>
                <h2 className="mt-1 font-serif text-3xl font-normal text-ink">
                  {activeAttempt.topic_title}
                </h2>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={exportingId === activeAttempt.id}
                  onClick={() => void handleExportPdf(activeAttempt)}
                  className="btn-secondary disabled:opacity-50"
                >
                  <Download className="h-4 w-4" />
                  {exportingId === activeAttempt.id ? "Exporting..." : "Export PDF"}
                </button>
                <button
                  type="button"
                  onClick={() => void handleDeleteAttempt(activeAttempt.id)}
                  className="inline-flex h-11 w-11 items-center justify-center rounded-full border border-hairline bg-white/70 text-muted hover:border-red-300 hover:text-red-700"
                  aria-label="Delete this talk"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            </div>

            {recordedAudioUrl && (
              <div className="space-y-2">
                <p className="text-sm font-medium text-ink">Voice recording</p>
                <audio controls src={recordedAudioUrl} className="w-full" />
              </div>
            )}

            <div className="space-y-2">
              <div className="flex items-center justify-between gap-3">
                <p className="text-sm font-medium text-ink">Your transcript</p>
                {!editingTranscript && (
                  <button
                    type="button"
                    onClick={() => {
                      setDraftTranscript(activeAttempt.speech_text || "");
                      setEditingTranscript(true);
                    }}
                    className="btn-secondary min-h-8 px-3.5 py-1 text-xs"
                  >
                    Edit transcript
                  </button>
                )}
              </div>
              {editingTranscript ? (
                <div className="space-y-3">
                  <textarea
                    rows={7}
                    value={draftTranscript}
                    onChange={(e) => setDraftTranscript(e.target.value)}
                    placeholder="Edit or paste your transcript here before analyzing..."
                    className="field text-[15px] leading-relaxed"
                  />
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      disabled={savingEdit}
                      onClick={() => void handleSaveTranscriptEdit(activeAttempt)}
                      className="btn-primary min-h-9 px-4 py-1.5 text-sm disabled:opacity-50"
                    >
                      {savingEdit ? "Saving..." : "Save changes"}
                    </button>
                    <button
                      type="button"
                      onClick={() => setEditingTranscript(false)}
                      className="btn-secondary min-h-9 px-4 py-1.5 text-sm"
                    >
                      Cancel
                    </button>
                  </div>
                </div>
              ) : (
                <p className="whitespace-pre-wrap rounded-2xl bg-white/70 p-5 text-[15px] leading-relaxed text-ink">
                  {activeAttempt.speech_text || "(No transcript recorded.)"}
                </p>
              )}
            </div>

            {/* Pro-Only Speech & AI Analysis */}
            <div className="border-t border-hairline pt-6">
              {proActive ? (
                <div className="space-y-5">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <span className="inline-flex items-center gap-1.5 text-sm font-medium text-ink">
                      <Sparkles className="h-4 w-4 text-accent" />
                      Speech &amp; GTO AI analysis (Pro)
                    </span>
                    <button
                      type="button"
                      disabled={analyzing}
                      onClick={() => void handleAnalyzeAttempt(activeAttempt)}
                      className="btn-primary min-h-9 px-4 py-1.5 text-sm disabled:opacity-50"
                    >
                      {analyzing
                        ? recordedAudioUrl
                          ? "Transcribing & analyzing..."
                          : "Analyzing..."
                        : activeAttempt.ai_analysis
                          ? "Analyze again"
                          : recordedAudioUrl
                            ? "Analyze voice & talk"
                            : "Analyze talk"}
                    </button>
                  </div>

                  {activeAttempt.assessment_result && (
                    <LecturetteDashboard
                      result={activeAttempt.assessment_result}
                      audioUrl={
                        recordedAudioUrl ||
                        (activeAttempt.audio_url ? `${API_BASE}${activeAttempt.audio_url}` : null)
                      }
                      history={attempts.map((a) => ({
                        id: a.id,
                        topic_title: a.topic_title,
                        overall_score: a.overall_score ?? null,
                        created_at: a.created_at,
                      }))}
                    />
                  )}

                  {!activeAttempt.assessment_result && activeAttempt.speech_metrics && (
                    <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
                      <div className="rounded-2xl bg-white/70 p-4">
                        <p className="text-xs text-muted">Words</p>
                        <p className="mt-1 text-lg font-semibold tabular-nums text-ink">
                          {activeAttempt.speech_metrics.word_count}
                        </p>
                      </div>
                      <div className="rounded-2xl bg-white/70 p-4">
                        <p className="text-xs text-muted">Pace</p>
                        <p className="mt-1 text-lg font-semibold tabular-nums text-ink">
                          {activeAttempt.speech_metrics.wpm} WPM
                        </p>
                      </div>
                      <div className="rounded-2xl bg-white/70 p-4">
                        <p className="text-xs text-muted">Fillers</p>
                        <p className="mt-1 text-lg font-semibold tabular-nums text-ink">
                          {activeAttempt.speech_metrics.filler_count}
                        </p>
                      </div>
                      <div className="rounded-2xl bg-white/70 p-4">
                        <p className="text-xs text-muted">Pauses (&gt;2s)</p>
                        <p className="mt-1 text-lg font-semibold tabular-nums text-ink">
                          {activeAttempt.speech_metrics.pause_count}
                        </p>
                      </div>
                      <div className="rounded-2xl bg-white/70 p-4 col-span-2 sm:col-span-1">
                        <p className="text-xs text-muted">Modulation</p>
                        <p className="mt-1 text-sm font-semibold text-accent">
                          {activeAttempt.speech_metrics.modulation_label}
                        </p>
                      </div>
                    </div>
                  )}

                  {!activeAttempt.assessment_result && activeAttempt.ai_analysis && (
                    <div className="space-y-5 rounded-2xl bg-accent-mist/35 p-6 text-[15px]">
                      {activeAttempt.ai_analysis.olqs.length > 0 && (
                        <div className="flex flex-wrap gap-2">
                          {activeAttempt.ai_analysis.olqs.map((olq) => (
                            <span
                              key={olq}
                              className="rounded-full bg-accent px-3 py-1 text-xs font-medium text-white"
                            >
                              {olq}
                            </span>
                          ))}
                        </div>
                      )}

                      {activeAttempt.ai_analysis.delivery && (
                        <div className="grid grid-cols-1 gap-4 text-sm sm:grid-cols-3">
                          {activeAttempt.ai_analysis.delivery.pacing && (
                            <div>
                              <p className="font-medium text-ink">Pacing</p>
                              <p className="mt-1 text-muted">
                                {activeAttempt.ai_analysis.delivery.pacing}
                              </p>
                            </div>
                          )}
                          {activeAttempt.ai_analysis.delivery.modulation && (
                            <div>
                              <p className="font-medium text-ink">Highs &amp; lows</p>
                              <p className="mt-1 text-muted">
                                {activeAttempt.ai_analysis.delivery.modulation}
                              </p>
                            </div>
                          )}
                          {activeAttempt.ai_analysis.delivery.fillers && (
                            <div>
                              <p className="font-medium text-ink">Filler words</p>
                              <p className="mt-1 text-muted">
                                {activeAttempt.ai_analysis.delivery.fillers}
                              </p>
                            </div>
                          )}
                        </div>
                      )}

                      <div className="grid grid-cols-1 gap-4 border-t border-accent/15 pt-4 text-sm sm:grid-cols-3">
                        {activeAttempt.ai_analysis.structure.intro && (
                          <div>
                            <p className="font-medium text-ink">Intro</p>
                            <p className="mt-1 text-muted">
                              {activeAttempt.ai_analysis.structure.intro}
                            </p>
                          </div>
                        )}
                        {activeAttempt.ai_analysis.structure.body && (
                          <div>
                            <p className="font-medium text-ink">Body</p>
                            <p className="mt-1 text-muted">
                              {activeAttempt.ai_analysis.structure.body}
                            </p>
                          </div>
                        )}
                        {activeAttempt.ai_analysis.structure.conclusion && (
                          <div>
                            <p className="font-medium text-ink">Conclusion</p>
                            <p className="mt-1 text-muted">
                              {activeAttempt.ai_analysis.structure.conclusion}
                            </p>
                          </div>
                        )}
                      </div>

                      {activeAttempt.ai_analysis.strengths && (
                        <p className="leading-relaxed text-ink">
                          <span className="font-medium text-accent">Worked well: </span>
                          {activeAttempt.ai_analysis.strengths}
                        </p>
                      )}

                      {activeAttempt.ai_analysis.improvements.length > 0 && (
                        <div className="space-y-1.5">
                          <p className="text-sm font-medium text-ink">Improvements</p>
                          <ul className="list-disc space-y-1 pl-5 text-sm text-ink">
                            {activeAttempt.ai_analysis.improvements.map((imp) => (
                              <li key={imp}>{imp}</li>
                            ))}
                          </ul>
                        </div>
                      )}

                      {activeAttempt.ai_analysis.habits && activeAttempt.ai_analysis.habits.length > 0 && (
                        <div className="space-y-1.5">
                          <p className="text-sm font-medium text-accent">Daily speaking habits</p>
                          <ul className="list-disc space-y-1 pl-5 text-sm text-ink">
                            {activeAttempt.ai_analysis.habits.map((h) => (
                              <li key={h}>{h}</li>
                            ))}
                          </ul>
                        </div>
                      )}

                      {activeAttempt.ai_analysis.better_opening && (
                        <div className="border-t border-accent/15 pt-4">
                          <p className="text-sm font-medium text-accent">Stronger opening hook</p>
                          <p className="mt-1 leading-relaxed text-ink">
                            &ldquo;{activeAttempt.ai_analysis.better_opening}&rdquo;
                          </p>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              ) : (
                <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-white/60 px-5 py-4 text-sm">
                  <span className="inline-flex items-center gap-2 text-muted">
                    <Lock className="h-4 w-4 shrink-0 text-accent" />
                    Speech modulation, filler words, OLQs, and improvement habits require Pro.
                  </span>
                  <Link href="/pricing" className="font-medium text-accent hover:underline">
                    Upgrade
                  </Link>
                </div>
              )}
            </div>
          </section>
        ) : null}
      </div>
    </WorkspaceShell>
  );
}
