"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  ArrowLeft,
  ArrowRight,
  Clock,
  Download,
  Lock,
  Mic,
  MicOff,
  Play,
  Shuffle,
  Sparkles,
  Upload,
} from "lucide-react";
import { WorkspaceShell } from "@/components/WorkspaceShell";
import { API_BASE, ApiError, apiFetch, getStoredToken } from "@/lib/api";
import { useAuth } from "@/lib/auth";

interface LecturetteTopic {
  level: string;
  title: string;
}

interface LecturetteCard {
  id: string;
  number: number;
  topics: LecturetteTopic[];
}

interface LecturetteAnalysis {
  olqs: string[];
  structure: {
    intro: string;
    body: string;
    conclusion: string;
  };
  strengths: string;
  improvements: string[];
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
  ai_analysis: LecturetteAnalysis | null;
  created_at: string;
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

type Stage = "deck" | "prep" | "speak" | "review";

const PREP_SECONDS = 180;
const TALK_SECONDS = 180;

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
    // Ignore audio errors when autoplay is blocked
  }
}

export default function LecturettePage() {
  const { user, loading: authLoading } = useAuth();
  const [proActive, setProActive] = useState(false);
  const [cards, setCards] = useState<LecturetteCard[]>([]);
  const [attempts, setAttempts] = useState<LecturetteAttempt[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [cardIdx, setCardIdx] = useState(0);
  const [selectedTopic, setSelectedTopic] = useState<LecturetteTopic | null>(null);
  const [stage, setStage] = useState<Stage>("deck");

  const [secondsLeft, setSecondsLeft] = useState(PREP_SECONDS);
  const [prepNotes, setPrepNotes] = useState("");
  const [speechText, setSpeechText] = useState("");
  const [talkStartedAt, setTalkStartedAt] = useState<number>(0);
  const [warningBellPlayed, setWarningBellPlayed] = useState(false);

  const [listening, setListening] = useState(false);
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);

  const [saving, setSaving] = useState(false);
  const [activeAttempt, setActiveAttempt] = useState<LecturetteAttempt | null>(null);
  const [analyzing, setAnalyzing] = useState(false);
  const [exportingId, setExportingId] = useState<string | null>(null);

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
        setAttempts(attRes.attempts);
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

  useEffect(() => {
    if (stage !== "prep" && stage !== "speak") return;
    const interval = window.setInterval(() => {
      setSecondsLeft((prev) => {
        if (prev <= 1) {
          playBell();
          if (stage === "prep") {
            setTalkStartedAt(Date.now());
            setWarningBellPlayed(false);
            setStage("speak");
            return TALK_SECONDS;
          }
          return 0;
        }
        if (stage === "speak" && prev === 31 && !warningBellPlayed) {
          playBell();
          setWarningBellPlayed(true);
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(interval);
  }, [stage, warningBellPlayed]);

  useEffect(() => {
    return () => {
      try {
        recognitionRef.current?.stop();
      } catch {
        // Ignore cleanup errors
      }
    };
  }, []);

  const currentCard = cards[cardIdx] ?? null;

  function handleShuffleCard() {
    if (cards.length <= 1) return;
    let next = Math.floor(Math.random() * cards.length);
    if (next === cardIdx) next = (cardIdx + 1) % cards.length;
    setCardIdx(next);
    setSelectedTopic(null);
  }

  function handleStartPrep() {
    if (!selectedTopic) return;
    setPrepNotes("");
    setSpeechText("");
    setSecondsLeft(PREP_SECONDS);
    setWarningBellPlayed(false);
    setError(null);
    playBell();
    setStage("prep");
  }

  function handleStartSpeak() {
    setSecondsLeft(TALK_SECONDS);
    setTalkStartedAt(Date.now());
    setWarningBellPlayed(false);
    playBell();
    setStage("speak");
  }

  function toggleDictation() {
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
      setError("Voice dictation is not supported in this browser.");
      return;
    }
    const rec = new Ctor();
    rec.lang = "en-IN";
    rec.continuous = true;
    rec.interimResults = false;
    rec.onresult = (ev) => {
      let chunk = "";
      for (let i = 0; i < ev.results.length; i += 1) {
        const piece = ev.results[i]?.[0]?.transcript;
        if (piece) chunk += `${piece} `;
      }
      if (chunk.trim()) {
        setSpeechText((prev) => `${prev.trim()} ${chunk.trim()}`.trim());
      }
    };
    rec.onerror = () => setListening(false);
    rec.onend = () => setListening(false);
    recognitionRef.current = rec;
    setListening(true);
    rec.start();
  }

  async function handleFinishTalk() {
    if (!currentCard || !selectedTopic || saving) return;
    if (listening) {
      recognitionRef.current?.stop();
      setListening(false);
    }
    setSaving(true);
    setError(null);
    const elapsed = talkStartedAt
      ? Math.min(TALK_SECONDS, Math.max(1, Math.round((Date.now() - talkStartedAt) / 1000)))
      : 0;
    try {
      const created = await apiFetch<LecturetteAttempt>("/api/v1/lecturette/attempts", {
        method: "POST",
        body: JSON.stringify({
          card_id: currentCard.id,
          topic_title: selectedTopic.title,
          topic_level: selectedTopic.level,
          prep_notes: prepNotes,
          speech_text: speechText,
          duration_seconds: elapsed,
        }),
      });
      setActiveAttempt(created);
      setAttempts((prev) => [created, ...prev]);
      setStage("review");
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not save your Lecturette.");
    } finally {
      setSaving(false);
    }
  }

  async function handleAnalyzeAttempt(att: LecturetteAttempt) {
    if (!proActive || analyzing) return;
    setAnalyzing(true);
    setError(null);
    try {
      const updated = await apiFetch<LecturetteAttempt>(
        `/api/v1/lecturette/attempts/${att.id}/analyze`,
        { method: "POST" },
      );
      setActiveAttempt(updated);
      setAttempts((prev) => prev.map((a) => (a.id === updated.id ? updated : a)));
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not analyze this talk.");
    } finally {
      setAnalyzing(false);
    }
  }

  async function handleExportPdf(att: LecturetteAttempt) {
    if (exportingId) return;
    setExportingId(att.id);
    setError(null);
    try {
      const token = getStoredToken();
      const res = await fetch(`${API_BASE}/api/v1/lecturette/attempts/${att.id}/pdf`, {
        headers: token ? { Authorization: `Bearer ${token}` } : undefined,
      });
      if (!res.ok) {
        const body = await res.json().catch(() => null);
        throw new Error(body?.detail || `Export failed (${res.status})`);
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `reflect_lecturette_${att.id.slice(0, 8)}.pdf`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not export PDF.");
    } finally {
      setExportingId(null);
    }
  }

  const wordCount = speechText.trim() ? speechText.trim().split(/\s+/).length : 0;

  return (
    <WorkspaceShell mainClassName="mx-auto w-full max-w-4xl flex-1 px-5 py-10 sm:px-8 sm:py-12">
      <div className="space-y-10">
        {/* Header */}
        <header className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <div className="max-w-xl">
            <h1 className="type-page text-ink">Lecturette</h1>
            <p className="mt-2.5 text-[15px] leading-relaxed text-muted">
              Draw a 4-topic SSB card, prepare for 3 minutes, and deliver a 3-minute talk. Warning bell rings at 2:30.
            </p>
          </div>
          {stage !== "deck" && (
            <button
              type="button"
              onClick={() => {
                if (listening) {
                  recognitionRef.current?.stop();
                  setListening(false);
                }
                setStage("deck");
              }}
              className="btn-secondary self-start sm:self-auto"
            >
              <ArrowLeft className="h-4 w-4" />
              Back to cards
            </button>
          )}
        </header>

        {error && (
          <div className="rounded-2xl border border-red-200 bg-red-50 px-5 py-3.5 text-sm text-red-700">
            {error}
          </div>
        )}

        {!authLoading && !user ? (
          <div className="rounded-2xl border border-hairline bg-white/80 p-10 text-center">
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
          <p className="py-16 text-center text-sm text-muted">Loading cards...</p>
        ) : stage === "deck" && currentCard ? (
          <div className="space-y-10">
            {/* Tactile SSB 4-Topic Lecturette Card */}
            <section className="rounded-2xl border border-hairline bg-white/90 p-7 sm:p-10">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-hairline pb-5">
                <h2 className="font-serif text-2xl font-normal tracking-tight text-ink tabular-nums">
                  Card {String(currentCard.number).padStart(2, "0")} of {cards.length}
                </h2>
                <button
                  type="button"
                  onClick={handleShuffleCard}
                  className="btn-secondary min-h-9 px-4 py-1.5 text-sm"
                >
                  <Shuffle className="h-4 w-4" />
                  Shuffle card
                </button>
              </div>

              <div className="mt-6 grid grid-cols-1 gap-3 sm:grid-cols-2">
                {currentCard.topics.map((topic, idx) => {
                  const active = selectedTopic?.title === topic.title;
                  return (
                    <button
                      key={topic.title}
                      type="button"
                      onClick={() => setSelectedTopic(topic)}
                      className={`rounded-2xl border p-5 text-left transition-all ${
                        active
                          ? "border-accent bg-accent text-white shadow-sm"
                          : "border-hairline bg-canvas text-ink hover:border-accent/40 hover:bg-white"
                      }`}
                    >
                      <p
                        className={`text-xs font-medium tabular-nums ${
                          active ? "text-accent-mist" : "text-muted"
                        }`}
                      >
                        {idx + 1}. {topic.level}
                      </p>
                      <p className="mt-1.5 font-serif text-xl font-normal leading-snug">
                        {topic.title}
                      </p>
                    </button>
                  );
                })}
              </div>

              <div className="mt-7 flex flex-wrap items-center justify-between gap-4 border-t border-hairline pt-6">
                <p className="text-sm text-muted">
                  {selectedTopic
                    ? `Selected: ${selectedTopic.title}`
                    : "Choose any 1 topic from this card to begin."}
                </p>
                <button
                  type="button"
                  disabled={!selectedTopic}
                  onClick={handleStartPrep}
                  className="btn-primary disabled:opacity-40"
                >
                  <Play className="h-4 w-4 fill-current" />
                  Start Lecturette
                </button>
              </div>
            </section>

            {/* Recent Attempts */}
            {attempts.length > 0 && (
              <section className="space-y-4">
                <h2 className="font-serif text-2xl font-normal text-ink">
                  Saved talks
                </h2>
                <div className="divide-y divide-hairline overflow-hidden rounded-2xl border border-hairline bg-white/80">
                  {attempts.map((att) => (
                    <div
                      key={att.id}
                      className="flex flex-col gap-3 px-6 py-4 sm:flex-row sm:items-center sm:justify-between"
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
                          {att.topic_level} · {formatTimer(att.duration_seconds)} ·{" "}
                          {new Date(att.created_at).toLocaleDateString()}
                        </p>
                      </div>
                      <div className="flex items-center gap-2">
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
                      </div>
                    </div>
                  ))}
                </div>
              </section>
            )}
          </div>
        ) : stage === "prep" && selectedTopic ? (
          <section className="interview-step-in space-y-6 rounded-2xl border border-hairline bg-white/90 p-7 sm:p-10">
            <div className="flex flex-wrap items-center justify-between gap-4 border-b border-hairline pb-5">
              <div>
                <p className="text-sm text-muted">Preparation · {selectedTopic.level}</p>
                <h2 className="mt-1 font-serif text-3xl font-normal text-ink">
                  {selectedTopic.title}
                </h2>
              </div>
              <span className="inline-flex items-center gap-2 rounded-full bg-subtle px-4 py-2 text-lg font-medium tabular-nums text-ink">
                <Clock className="h-4 w-4 text-accent" />
                {formatTimer(secondsLeft)}
              </span>
            </div>

            <div className="grid grid-cols-1 gap-4 text-sm text-muted sm:grid-cols-3">
              <div className="rounded-xl bg-canvas p-4">
                <p className="font-medium text-ink">Intro (30–40s)</p>
                <p className="mt-1">Define the topic clearly and why it matters now.</p>
              </div>
              <div className="rounded-xl bg-canvas p-4">
                <p className="font-medium text-ink">Body (90–120s)</p>
                <p className="mt-1">Cover 2–3 angles with a brief real example each.</p>
              </div>
              <div className="rounded-xl bg-canvas p-4">
                <p className="font-medium text-ink">Way forward (30s)</p>
                <p className="mt-1">Close cleanly with a balanced, constructive point.</p>
              </div>
            </div>

            <textarea
              rows={5}
              value={prepNotes}
              onChange={(e) => setPrepNotes(e.target.value)}
              placeholder="Optional rough bullet points for your 3-minute preparation..."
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
          <section className="interview-step-in space-y-6 rounded-2xl border border-hairline bg-white/90 p-7 sm:p-10">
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
                className={`inline-flex items-center gap-2 rounded-full px-4 py-2 text-lg font-medium tabular-nums ${
                  secondsLeft <= 30
                    ? "bg-amber-100 text-amber-900"
                    : "bg-accent-mist text-accent"
                }`}
              >
                <Clock className="h-4 w-4" />
                {formatTimer(secondsLeft)}
              </span>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-sm tabular-nums text-muted">
                {wordCount} words (aim ~350–420 words for 3 minutes)
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={toggleDictation}
                  className={`inline-flex items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-sm font-medium transition-colors ${
                    listening
                      ? "border-red-300 bg-red-50 text-red-700"
                      : "border-hairline bg-white text-ink hover:border-accent/40"
                  }`}
                >
                  {listening ? (
                    <>
                      <MicOff className="h-4 w-4" />
                      Stop mic
                    </>
                  ) : (
                    <>
                      <Mic className="h-4 w-4 text-accent" />
                      Dictate
                    </>
                  )}
                </button>
                <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-hairline bg-white px-3.5 py-1.5 text-sm font-medium text-ink hover:border-accent/40">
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
            </div>

            <textarea
              rows={8}
              value={speechText}
              onChange={(e) => setSpeechText(e.target.value)}
              placeholder="Dictate live or type the transcript of your 3-minute talk..."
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
          <section className="interview-step-in space-y-7 rounded-2xl border border-hairline bg-white/90 p-7 sm:p-10">
            <div className="flex flex-wrap items-start justify-between gap-4 border-b border-hairline pb-5">
              <div>
                <p className="text-sm tabular-nums text-muted">
                  {activeAttempt.topic_level} · {formatTimer(activeAttempt.duration_seconds)}
                </p>
                <h2 className="mt-1 font-serif text-3xl font-normal text-ink">
                  {activeAttempt.topic_title}
                </h2>
              </div>
              <button
                type="button"
                disabled={exportingId === activeAttempt.id}
                onClick={() => void handleExportPdf(activeAttempt)}
                className="btn-secondary disabled:opacity-50"
              >
                <Download className="h-4 w-4" />
                {exportingId === activeAttempt.id ? "Exporting..." : "Export PDF"}
              </button>
            </div>

            <div className="space-y-2">
              <p className="text-sm font-medium text-ink">Your talk</p>
              <p className="whitespace-pre-wrap rounded-2xl bg-canvas p-5 text-[15px] leading-relaxed text-ink">
                {activeAttempt.speech_text || "(No transcript recorded.)"}
              </p>
            </div>

            <div className="border-t border-hairline pt-6">
              {proActive ? (
                <div className="space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <span className="inline-flex items-center gap-1.5 text-sm font-medium text-ink">
                      <Sparkles className="h-4 w-4 text-accent" />
                      GTO AI analysis
                    </span>
                    <button
                      type="button"
                      disabled={analyzing}
                      onClick={() => void handleAnalyzeAttempt(activeAttempt)}
                      className="btn-primary min-h-9 px-4 py-1.5 text-sm disabled:opacity-50"
                    >
                      {analyzing
                        ? "Analyzing..."
                        : activeAttempt.ai_analysis
                          ? "Analyze again"
                          : "Analyze talk"}
                    </button>
                  </div>

                  {activeAttempt.ai_analysis && (
                    <div className="space-y-4 rounded-2xl bg-accent-mist/30 p-5 text-[15px]">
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

                      <div className="grid grid-cols-1 gap-3 text-sm sm:grid-cols-3">
                        {activeAttempt.ai_analysis.structure.intro && (
                          <div>
                            <p className="font-medium text-ink">Intro</p>
                            <p className="mt-0.5 text-muted">
                              {activeAttempt.ai_analysis.structure.intro}
                            </p>
                          </div>
                        )}
                        {activeAttempt.ai_analysis.structure.body && (
                          <div>
                            <p className="font-medium text-ink">Body</p>
                            <p className="mt-0.5 text-muted">
                              {activeAttempt.ai_analysis.structure.body}
                            </p>
                          </div>
                        )}
                        {activeAttempt.ai_analysis.structure.conclusion && (
                          <div>
                            <p className="font-medium text-ink">Conclusion</p>
                            <p className="mt-0.5 text-muted">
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
                        <ul className="list-disc space-y-1.5 pl-5 text-sm text-ink">
                          {activeAttempt.ai_analysis.improvements.map((imp) => (
                            <li key={imp}>{imp}</li>
                          ))}
                        </ul>
                      )}

                      {activeAttempt.ai_analysis.better_opening && (
                        <div className="border-t border-accent/15 pt-4">
                          <p className="text-sm font-medium text-accent">
                            Stronger opening hook
                          </p>
                          <p className="mt-1 leading-relaxed text-ink">
                            &ldquo;{activeAttempt.ai_analysis.better_opening}&rdquo;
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
                    AI structure review, OLQ tagging, and opening hooks require Pro.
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
