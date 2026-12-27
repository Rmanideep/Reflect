"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { WorkspaceShell } from "@/components/WorkspaceShell";
import { ProUpgradeCard } from "@/components/ProUpgradeCard";
import { ApiError, apiFetch } from "@/lib/api";
import { useAuth } from "@/lib/auth";

type Phase = "intro" | "viewing" | "marking" | "writing" | "done";

interface PpdtPicture {
  picture_id: string;
  media_url: string;
  category: string;
  gender: "male" | "female";
}

interface PpdtEvaluation {
  summary: string;
  box_alignment: string;
  story_structure: string;
  olqs: string[];
  strengths: string;
  improvements: string[];
  narration_tips: string[];
  word_count: number;
}

const VIEW_SECONDS = 30;
const MARK_SECONDS = 60;
const WRITE_SECONDS = 240;

export default function ScreeningPpdtPage() {
  const { user } = useAuth();
  const [phase, setPhase] = useState<Phase>("intro");
  const [gender, setGender] = useState<"male" | "female">("male");
  const [picture, setPicture] = useState<PpdtPicture | null>(null);
  const [secondsLeft, setSecondsLeft] = useState(0);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Box marking state
  const [mainSex, setMainSex] = useState<"M" | "F">("M");
  const [mainAge, setMainAge] = useState("22");
  const [mainMood, setMainMood] = useState<"+" | "-" | "0">("+");
  const [boxAction, setBoxAction] = useState("");
  const [storyText, setStoryText] = useState("");

  // Evaluation state (Pro only)
  const [evaluating, setEvaluating] = useState(false);
  const [evaluation, setEvaluation] = useState<PpdtEvaluation | null>(null);
  const [needsPro, setNeedsPro] = useState(false);

  useEffect(() => {
    const g = (user as { gender?: string } | null)?.gender?.toLowerCase();
    if (g === "female") {
      setGender("female");
      setMainSex("F");
    } else if (g === "male") {
      setGender("male");
      setMainSex("M");
    }
  }, [user]);

  useEffect(() => {
    if (phase !== "viewing" && phase !== "marking" && phase !== "writing") return;
    const id = window.setInterval(() => {
      setSecondsLeft((prev) => {
        if (prev <= 1) {
          if (phase === "viewing") {
            setPhase("marking");
            return MARK_SECONDS;
          }
          if (phase === "marking") {
            setPhase("writing");
            return WRITE_SECONDS;
          }
          setPhase("done");
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(id);
  }, [phase]);

  async function startRandomPpdt() {
    setLoading(true);
    setError(null);
    setEvaluation(null);
    setNeedsPro(false);
    setBoxAction("");
    setStoryText("");
    try {
      const pic = await apiFetch<PpdtPicture>(
        `/api/v1/screening/ppdt/random?gender=${encodeURIComponent(gender)}`,
      );
      setPicture(pic);
      setPhase("viewing");
      setSecondsLeft(VIEW_SECONDS);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not load a random PPDT picture.");
    } finally {
      setLoading(false);
    }
  }

  async function runEvaluation() {
    if (!picture) return;
    setEvaluating(true);
    setError(null);
    setNeedsPro(false);
    try {
      const res = await apiFetch<PpdtEvaluation>("/api/v1/screening/ppdt/evaluate", {
        method: "POST",
        body: JSON.stringify({
          picture_category: picture.category,
          gender: picture.gender,
          box_action: boxAction,
          main_character: { sex: mainSex, age: mainAge, mood: mainMood },
          story_text: storyText,
        }),
      });
      setEvaluation(res);
    } catch (err) {
      if (err instanceof ApiError && err.status === 402) {
        setNeedsPro(true);
      } else {
        setError(err instanceof ApiError ? err.message : "Could not evaluate your PPDT story.");
      }
    } finally {
      setEvaluating(false);
    }
  }

  const mm = String(Math.floor(secondsLeft / 60)).padStart(2, "0");
  const ss = String(secondsLeft % 60).padStart(2, "0");
  const words = storyText.trim() ? storyText.trim().split(/\s+/).length : 0;

  return (
    <WorkspaceShell>
      <div className="mx-auto max-w-3xl space-y-6 py-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-[11px] font-medium uppercase tracking-[0.18em] text-muted">
              Screening · Stage 1
            </p>
            <h1 className="font-serif text-3xl font-normal text-ink">PPDT</h1>
          </div>
          <Link
            href="/screening"
            className="rounded-full border border-black/10 bg-white/70 px-4 py-1.5 text-xs font-medium text-muted hover:text-ink"
          >
            Back to Screening
          </Link>
        </div>

        {error && (
          <div className="rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
            {error}
          </div>
        )}

        {phase === "intro" && (
          <div className="space-y-5">
            {/* Sample PPDT Booklet reference */}
            <div className="glass rounded-[1.75rem] p-6 space-y-4">
              <h2 className="font-serif text-xl font-normal text-ink">
                Sample PPDT sheet &amp; instructions
              </h2>
              <p className="text-sm leading-relaxed text-muted">
                Every start picks one random picture from the selected bank. Follow the real Stage-1 timing:
              </p>
              <div className="grid gap-3 sm:grid-cols-3">
                <div className="rounded-2xl bg-black/[0.03] p-4">
                  <p className="font-mono text-xs font-semibold text-[#162718]">30 sec</p>
                  <p className="mt-1 text-xs text-muted">Observe picture, characters, mood, and setting.</p>
                </div>
                <div className="rounded-2xl bg-black/[0.03] p-4">
                  <p className="font-mono text-xs font-semibold text-[#162718]">1 min</p>
                  <p className="mt-1 text-xs text-muted">Mark sex (M/F), age, mood (+/-/0), and action line.</p>
                </div>
                <div className="rounded-2xl bg-black/[0.03] p-4">
                  <p className="font-mono text-xs font-semibold text-[#162718]">4 min</p>
                  <p className="mt-1 text-xs text-muted">Write a grounded 100–120 word story (20–60–20).</p>
                </div>
              </div>

              <div className="rounded-2xl border border-black/10 bg-white/70 p-4 space-y-2">
                <p className="text-xs font-medium text-ink">Sample box marking</p>
                <p className="font-mono text-xs text-[#162718]">
                  Main character: M · 22 · + &nbsp;|&nbsp; Action: Coordinating flood relief supplies with volunteers
                </p>
                <p className="text-xs text-muted">
                  Keep the mood symbol (+ positive, - negative, 0 neutral), sex, age, and action line consistent with the protagonist in your story.
                </p>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-4 pt-2">
                <div className="flex items-center gap-2">
                  <span className="text-xs text-muted">Picture bank:</span>
                  {(["male", "female"] as const).map((g) => (
                    <button
                      key={g}
                      type="button"
                      onClick={() => {
                        setGender(g);
                        setMainSex(g === "female" ? "F" : "M");
                      }}
                      className={`rounded-full px-4 py-1.5 text-xs font-medium capitalize transition ${
                        gender === g
                          ? "bg-[#162718] text-white"
                          : "border border-black/10 bg-white/80 text-ink hover:bg-white"
                      }`}
                    >
                      {g}
                    </button>
                  ))}
                </div>
                <button
                  type="button"
                  disabled={loading}
                  onClick={startRandomPpdt}
                  className="rounded-full bg-[#162718] px-7 py-2.5 text-xs font-medium text-white transition hover:opacity-90 disabled:opacity-60"
                >
                  {loading ? "Loading picture..." : "Start PPDT"}
                </button>
              </div>
            </div>
          </div>
        )}

        {phase === "viewing" && picture && (
          <div className="glass rounded-[1.75rem] p-6 space-y-4">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-ink">Observe the picture</span>
              <span className="rounded-full bg-[#162718] px-3 py-1 font-mono text-xs text-white">
                {mm}:{ss}
              </span>
            </div>
            <div className="overflow-hidden rounded-2xl bg-black/5">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={picture.media_url}
                alt="PPDT stimulus"
                className="mx-auto max-h-[420px] w-full object-contain"
              />
            </div>
            <div className="flex justify-end">
              <button
                type="button"
                onClick={() => {
                  setPhase("marking");
                  setSecondsLeft(MARK_SECONDS);
                }}
                className="rounded-full border border-black/10 bg-white/80 px-5 py-2 text-xs font-medium text-ink"
              >
                Skip to box marking
              </button>
            </div>
          </div>
        )}

        {phase === "marking" && (
          <div className="glass rounded-[1.75rem] p-6 space-y-5">
            <div className="flex items-center justify-between">
              <h2 className="font-serif text-xl font-normal text-ink">Mark main character &amp; action</h2>
              <span className="rounded-full bg-[#162718] px-3 py-1 font-mono text-xs text-white">
                {mm}:{ss}
              </span>
            </div>
            <div className="grid gap-4 sm:grid-cols-3">
              <div>
                <label className="text-xs text-muted">Sex</label>
                <div className="mt-1.5 flex gap-2">
                  {(["M", "F"] as const).map((s) => (
                    <button
                      key={s}
                      type="button"
                      onClick={() => setMainSex(s)}
                      className={`rounded-full px-4 py-1.5 text-xs font-medium ${
                        mainSex === s ? "bg-[#162718] text-white" : "border border-black/10 bg-white"
                      }`}
                    >
                      {s}
                    </button>
                  ))}
                </div>
              </div>
              <div>
                <label className="text-xs text-muted">Approx. age</label>
                <input
                  type="number"
                  min={8}
                  max={80}
                  value={mainAge}
                  onChange={(e) => setMainAge(e.target.value)}
                  className="mt-1.5 w-full rounded-xl border border-black/10 bg-white/80 px-3 py-1.5 text-sm outline-none focus:border-[#162718]"
                />
              </div>
              <div>
                <label className="text-xs text-muted">Mood</label>
                <div className="mt-1.5 flex gap-2">
                  {(["+", "-", "0"] as const).map((m) => (
                    <button
                      key={m}
                      type="button"
                      onClick={() => setMainMood(m)}
                      className={`rounded-full px-4 py-1.5 text-xs font-semibold ${
                        mainMood === m ? "bg-[#162718] text-white" : "border border-black/10 bg-white"
                      }`}
                    >
                      {m}
                    </button>
                  ))}
                </div>
              </div>
            </div>
            <div>
              <label className="text-xs text-muted">Action of your story (one line)</label>
              <input
                type="text"
                value={boxAction}
                onChange={(e) => setBoxAction(e.target.value)}
                placeholder="e.g., Organising teammates to finish a delayed college project"
                className="mt-1.5 w-full rounded-xl border border-black/10 bg-white/80 px-4 py-2.5 text-sm outline-none focus:border-[#162718]"
              />
            </div>
            <div className="flex justify-end">
              <button
                type="button"
                onClick={() => {
                  setPhase("writing");
                  setSecondsLeft(WRITE_SECONDS);
                }}
                className="rounded-full bg-[#162718] px-6 py-2 text-xs font-medium text-white hover:opacity-90"
              >
                Continue to story
              </button>
            </div>
          </div>
        )}

        {phase === "writing" && (
          <div className="glass rounded-[1.75rem] p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="font-serif text-xl font-normal text-ink">Write your story</h2>
              <div className="flex items-center gap-3">
                <span className="font-mono text-xs text-muted">{words} words</span>
                <span className="rounded-full bg-[#162718] px-3 py-1 font-mono text-xs text-white">
                  {mm}:{ss}
                </span>
              </div>
            </div>
            <p className="text-xs text-muted">
              Target 100–120 words. Past trigger (20%) → Present concrete action (60%) → Realistic outcome (20%).
            </p>
            <textarea
              rows={9}
              value={storyText}
              onChange={(e) => setStoryText(e.target.value)}
              placeholder="Write your PPDT story here..."
              className="w-full rounded-2xl border border-black/10 bg-white/80 p-4 text-sm leading-relaxed text-ink outline-none focus:border-[#162718]"
            />
            <div className="flex justify-end">
              <button
                type="button"
                onClick={() => setPhase("done")}
                className="rounded-full bg-[#162718] px-6 py-2 text-xs font-medium text-white hover:opacity-90"
              >
                Finish story
              </button>
            </div>
          </div>
        )}

        {phase === "done" && (
          <div className="space-y-5">
            <div className="glass rounded-[1.75rem] p-6 space-y-4">
              <h2 className="font-serif text-2xl font-normal text-ink">Story completed</h2>
              <p className="font-mono text-xs text-[#162718]">
                Box: {mainSex} · {mainAge} · {mainMood} &nbsp;|&nbsp; Action: {boxAction || "—"} &nbsp;|&nbsp; {words} words
              </p>
              <p className="whitespace-pre-line rounded-2xl bg-black/[0.03] p-4 text-sm leading-relaxed text-ink">
                {storyText || "(No story written)"}
              </p>
              <div className="flex flex-wrap gap-3">
                <button
                  type="button"
                  disabled={evaluating}
                  onClick={runEvaluation}
                  className="rounded-full bg-[#162718] px-6 py-2 text-xs font-medium text-white hover:opacity-90 disabled:opacity-60"
                >
                  {evaluating ? "Evaluating..." : "Evaluate PPDT (Pro)"}
                </button>
                <button
                  type="button"
                  onClick={startRandomPpdt}
                  className="rounded-full border border-black/10 bg-white/80 px-5 py-2 text-xs font-medium text-ink"
                >
                  New random picture
                </button>
              </div>
            </div>

            {needsPro && (
              <ProUpgradeCard
                title="AI PPDT evaluation is part of Pro. Taking PPDT is always free."
                onActivated={() => {
                  setNeedsPro(false);
                  void runEvaluation();
                }}
              />
            )}

            {evaluation && (
              <div className="glass rounded-[1.75rem] p-6 space-y-4">
                <h3 className="font-serif text-2xl font-normal text-ink">PPDT Assessment</h3>
                <p className="text-sm leading-relaxed text-ink">{evaluation.summary}</p>
                {evaluation.box_alignment && (
                  <div>
                    <p className="text-xs font-medium text-ink">Box marking vs. story</p>
                    <p className="mt-1 text-sm text-muted">{evaluation.box_alignment}</p>
                  </div>
                )}
                {evaluation.story_structure && (
                  <div>
                    <p className="text-xs font-medium text-ink">Structure &amp; pacing</p>
                    <p className="mt-1 text-sm text-muted">{evaluation.story_structure}</p>
                  </div>
                )}
                {evaluation.olqs.length > 0 && (
                  <div>
                    <p className="text-xs font-medium text-ink">OLQs observed</p>
                    <p className="mt-1 text-sm text-[#162718]">{evaluation.olqs.join(" · ")}</p>
                  </div>
                )}
                {evaluation.strengths && (
                  <div>
                    <p className="text-xs font-medium text-ink">Strengths</p>
                    <p className="mt-1 text-sm text-muted">{evaluation.strengths}</p>
                  </div>
                )}
                {evaluation.improvements.length > 0 && (
                  <div>
                    <p className="text-xs font-medium text-ink">How to improve</p>
                    <ul className="mt-1 list-disc space-y-1 pl-5 text-sm text-muted">
                      {evaluation.improvements.map((x, i) => (
                        <li key={i}>{x}</li>
                      ))}
                    </ul>
                  </div>
                )}
                {evaluation.narration_tips.length > 0 && (
                  <div>
                    <p className="text-xs font-medium text-ink">1-minute narration tips</p>
                    <ul className="mt-1 list-disc space-y-1 pl-5 text-sm text-muted">
                      {evaluation.narration_tips.map((x, i) => (
                        <li key={i}>{x}</li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>
            )}
          </div>
        )}
      </div>
    </WorkspaceShell>
  );
}
