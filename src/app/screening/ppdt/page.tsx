"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Printer } from "lucide-react";
import { ProfileDetailsForm, isProfileComplete } from "@/components/ProfileDetailsForm";
import { ProUpgradeCard } from "@/components/ProUpgradeCard";
import { WorkspaceShell } from "@/components/WorkspaceShell";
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

const SAMPLE_STORY =
  "Arjun, a 22-year-old final-year engineering student, noticed waterlogging blocking the main approach road to his college after heavy overnight rain, delaying students arriving for morning exams. He checked the clogged storm drain near the gate with two classmates, alerted the campus maintenance supervisor, and organized five volunteers to clear plastic debris and set up warning cones around the open culvert. Within ninety minutes the water receded steadily, traffic resumed safely, and every student reached the examination hall on time.";

function SamplePpdtSheet({
  mode,
  candidateName,
  isFemale,
}: {
  mode: "sample" | "blank";
  candidateName: string;
  isFemale: boolean;
}) {
  const filled = mode === "sample";
  const heroSex = isFemale ? "F" : "M";
  const heroName = isFemale ? "Meera" : "Arjun";
  const sampleStory = isFemale
    ? SAMPLE_STORY.replace("Arjun", "Meera").replace("his", "her").replace("He checked", "She checked")
    : SAMPLE_STORY;
  const sampleWordCount = sampleStory.trim().split(/\s+/).length;

  return (
    <div className="overflow-hidden rounded-2xl border border-neutral-300 bg-white text-[#171717]">
      {/* Header Particulars */}
      <div className="border-b border-neutral-300 px-6 py-4 text-center">
        <h3 className="text-xs font-semibold tracking-[0.14em] text-neutral-900 uppercase">
          Picture Perception &amp; Discussion Test (PPDT)
        </h3>
        <p className="mt-1 text-[11px] text-neutral-500">
          Stage-I Screening · Sample Response Sheet Format
        </p>
      </div>

      <div className="grid grid-cols-2 gap-x-6 gap-y-2.5 border-b border-neutral-300 px-6 py-4 text-xs sm:grid-cols-5">
        <div className="flex items-baseline gap-1.5">
          <span className="font-semibold text-neutral-700">Batch:</span>
          <span className="flex-1 border-b border-neutral-300 pb-0.5 tabular-nums text-neutral-800">
            {filled ? "B-104" : "\u00A0"}
          </span>
        </div>
        <div className="flex items-baseline gap-1.5">
          <span className="font-semibold text-neutral-700">Chest No:</span>
          <span className="flex-1 border-b border-neutral-300 pb-0.5 tabular-nums text-neutral-800">
            {filled ? "18" : "\u00A0"}
          </span>
        </div>
        <div className="col-span-2 flex items-baseline gap-1.5 sm:col-span-2">
          <span className="font-semibold text-neutral-700">Name:</span>
          <span className="flex-1 truncate border-b border-neutral-300 pb-0.5 text-neutral-800">
            {filled ? candidateName || heroName : "\u00A0"}
          </span>
        </div>
        <div className="flex items-baseline gap-1.5">
          <span className="font-semibold text-neutral-700">Age:</span>
          <span className="flex-1 border-b border-neutral-300 pb-0.5 tabular-nums text-neutral-800">
            {filled ? "22" : "\u00A0"}
          </span>
        </div>
      </div>

      {/* Box Marking + Character Grid */}
      <div className="grid gap-6 border-b border-neutral-300 px-6 py-5 sm:grid-cols-12">
        {/* Left: Official Spatial Marking Box */}
        <div className="sm:col-span-4">
          <p className="mb-2 text-[11px] font-semibold tracking-[0.06em] text-neutral-700 uppercase">
            Box Marking (1 Min)
          </p>
          <div className="relative h-36 w-full border border-neutral-800 bg-neutral-50/40">
            {filled && (
              <>
                <div className="absolute left-[22%] top-[34%] flex flex-col items-center">
                  <span className="flex h-10 w-10 items-center justify-center rounded-full border-2 border-neutral-900 bg-white text-[10px] font-semibold leading-none text-neutral-900">
                    {heroSex}22+
                  </span>
                  <span className="mt-1 text-[9px] text-neutral-600">Main</span>
                </div>
                <div className="absolute left-[62%] top-[24%] flex flex-col items-center">
                  <span className="text-[10px] font-medium text-neutral-800">
                    {heroSex}21+
                  </span>
                </div>
                <div className="absolute left-[68%] top-[62%] flex flex-col items-center">
                  <span className="text-[10px] font-medium text-neutral-800">
                    M450
                  </span>
                </div>
              </>
            )}
          </div>
          <p className="mt-2 text-[11px] leading-snug text-neutral-500">
            Circle your main character. Write sex (M/F), age, and mood (+ positive, − negative, 0 neutral).
          </p>
        </div>

        {/* Right: Structured Character Table */}
        <div className="sm:col-span-8">
          <p className="mb-2 text-[11px] font-semibold tracking-[0.06em] text-neutral-700 uppercase">
            Character Details
          </p>
          <table className="w-full border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-neutral-400 bg-neutral-100/70 text-[11px] font-semibold text-neutral-700">
                <th className="border border-neutral-300 px-2.5 py-2">No.</th>
                <th className="border border-neutral-300 px-2.5 py-2">Sex</th>
                <th className="border border-neutral-300 px-2.5 py-2">Age</th>
                <th className="border border-neutral-300 px-2.5 py-2">Mood</th>
                <th className="border border-neutral-300 px-2.5 py-2">Role / Activity</th>
              </tr>
            </thead>
            <tbody className="text-neutral-800">
              {[
                filled ? ["1 (Main)", heroSex, "22", "+", "Clearing blocked drain"] : ["1", "", "", "", ""],
                filled ? ["2", heroSex, "21", "+", "Helping coordinate"] : ["2", "", "", "", ""],
                filled ? ["3", "M", "45", "0", "Maintenance staff"] : ["3", "", "", "", ""],
              ].map((row, idx) => (
                <tr key={idx}>
                  {row.map((cell, ci) => (
                    <td
                      key={ci}
                      className={`h-8 border border-neutral-300 px-2.5 py-1.5 ${
                        ci === 2 ? "tabular-nums" : ""
                      }`}
                    >
                      {cell}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>

          <div className="mt-4 flex flex-wrap items-baseline gap-2 border border-neutral-300 bg-neutral-50/50 px-3 py-2 text-xs">
            <span className="font-semibold text-neutral-900 uppercase">Action:</span>
            <span className="text-neutral-800">
              {filled
                ? "Clearing waterlogging on the college road before morning exams"
                : "\u00A0"}
            </span>
          </div>
        </div>
      </div>

      {/* Story Area */}
      <div className="px-6 py-5">
        <div className="mb-3 flex items-baseline justify-between gap-2">
          <p className="text-[11px] font-semibold tracking-[0.06em] text-neutral-700 uppercase">
            Story (4 Min · Approx. 100–120 words)
          </p>
          {filled && (
            <span className="text-[11px] tabular-nums text-neutral-500">
              {sampleWordCount} words sample
            </span>
          )}
        </div>
        {filled ? (
          <p className="max-w-[70ch] text-sm leading-7 text-neutral-800 underline decoration-neutral-200 underline-offset-8">
            {sampleStory}
          </p>
        ) : (
          <div className="space-y-6 py-2">
            {Array.from({ length: 7 }).map((_, i) => (
              <div key={i} className="border-b border-neutral-300" />
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

export default function ScreeningPpdtPage() {
  const { user, loading: authLoading } = useAuth();
  const profileComplete = isProfileComplete(user);
  const profileGender: "male" | "female" =
    (user?.gender || "").trim().toLowerCase() === "female" ? "female" : "male";

  const [phase, setPhase] = useState<Phase>("intro");
  const [sheetMode, setSheetMode] = useState<"sample" | "blank">("sample");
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
    setMainSex(profileGender === "female" ? "F" : "M");
  }, [profileGender]);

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
      const pic = await apiFetch<PpdtPicture>("/api/v1/screening/ppdt/random");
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
      <div className="mx-auto max-w-4xl space-y-6 py-4">
        <div className="flex flex-wrap items-center justify-between gap-4 print:hidden">
          <div className="space-y-1">
            <h1 className="font-serif text-3xl font-normal tracking-tight text-ink">
              PPDT
            </h1>
            <p className="max-w-[65ch] text-sm text-muted">
              Picture Perception &amp; Discussion Test using a random slide from your profile&rsquo;s picture bank.
            </p>
          </div>
          <Link
            href="/screening"
            className="rounded-full border border-hairline bg-white/80 px-4 py-1.5 text-xs font-medium text-ink transition hover:bg-white"
          >
            Back to Screening
          </Link>
        </div>

        {error && (
          <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800 print:hidden">
            {error}
          </div>
        )}

        {!authLoading && user && !profileComplete && (
          <ProfileDetailsForm />
        )}

        {!authLoading && user && profileComplete && phase === "intro" && (
          <div className="space-y-8">
            {/* Timing & Start panel — single surface, hairline divisions, zero nested card clutter */}
            <section className="glass divide-y divide-hairline rounded-2xl print:hidden">
              <div className="grid gap-6 px-6 py-6 sm:grid-cols-3 sm:divide-x sm:divide-hairline sm:px-8">
                <div>
                  <p className="text-sm font-semibold text-accent tabular-nums">30 sec</p>
                  <p className="mt-1.5 text-sm font-medium text-ink">Observe picture</p>
                  <p className="mt-1 text-xs leading-relaxed text-muted">
                    Note characters, age, gender, mood, and setting.
                  </p>
                </div>
                <div className="sm:pl-6">
                  <p className="text-sm font-semibold text-accent tabular-nums">1 min</p>
                  <p className="mt-1.5 text-sm font-medium text-ink">Box marking</p>
                  <p className="mt-1 text-xs leading-relaxed text-muted">
                    Mark sex (M/F), age, mood (+ / − / 0), and action line.
                  </p>
                </div>
                <div className="sm:pl-6">
                  <p className="text-sm font-semibold text-accent tabular-nums">4 min</p>
                  <p className="mt-1.5 text-sm font-medium text-ink">Write story</p>
                  <p className="mt-1 text-xs leading-relaxed text-muted">
                    Keep it grounded in 100–120 words (20–60–20 pacing).
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-4 px-6 py-5 sm:px-8">
                <p className="text-xs text-muted">
                  Picture bank:{" "}
                  <span className="font-medium capitalize text-ink">{profileGender}</span>{" "}
                  (taken from your{" "}
                  <Link href="/profile" className="underline underline-offset-4 hover:text-ink">
                    profile
                  </Link>
                  )
                </p>
                <button
                  type="button"
                  disabled={loading}
                  onClick={startRandomPpdt}
                  className="rounded-full bg-accent px-7 py-2.5 text-sm font-medium text-white transition hover:bg-accent-hover disabled:opacity-60"
                >
                  {loading ? "Loading picture..." : "Start PPDT"}
                </button>
              </div>
            </section>

            {/* Sample PPDT Response Sheet (Printable A4 format) */}
            <section className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3 print:hidden">
                <h2 className="font-serif text-xl font-normal text-ink">
                  Sample PPDT sheet
                </h2>
                <div className="flex items-center gap-2">
                  <div className="inline-flex rounded-full border border-hairline bg-white/80 p-0.5 text-xs">
                    <button
                      type="button"
                      onClick={() => setSheetMode("sample")}
                      className={`rounded-full px-3.5 py-1 font-medium transition ${
                        sheetMode === "sample"
                          ? "bg-accent text-white"
                          : "text-muted hover:text-ink"
                      }`}
                    >
                      Sample
                    </button>
                    <button
                      type="button"
                      onClick={() => setSheetMode("blank")}
                      className={`rounded-full px-3.5 py-1 font-medium transition ${
                        sheetMode === "blank"
                          ? "bg-accent text-white"
                          : "text-muted hover:text-ink"
                      }`}
                    >
                      Blank
                    </button>
                  </div>
                  <button
                    type="button"
                    onClick={() => window.print()}
                    className="inline-flex items-center gap-1.5 rounded-full border border-hairline bg-white/80 px-3.5 py-1.5 text-xs font-medium text-ink transition hover:bg-white"
                  >
                    <Printer className="h-3.5 w-3.5" />
                    Print
                  </button>
                </div>
              </div>

              <SamplePpdtSheet
                mode={sheetMode}
                candidateName={user.full_name || ""}
                isFemale={profileGender === "female"}
              />
            </section>
          </div>
        )}

        {phase === "viewing" && picture && (
          <section className="glass rounded-2xl p-6 space-y-5 sm:p-8">
            <div className="flex items-center justify-between gap-3">
              <h2 className="font-serif text-xl font-normal text-ink">Observe the picture</h2>
              <span className="rounded-full bg-accent px-3.5 py-1 text-xs font-medium text-white tabular-nums">
                {mm}:{ss}
              </span>
            </div>
            <div className="overflow-hidden rounded-xl border border-hairline bg-neutral-100">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={picture.media_url}
                alt="PPDT stimulus"
                className="mx-auto max-h-[440px] w-full object-contain"
              />
            </div>
            <div className="flex justify-end">
              <button
                type="button"
                onClick={() => {
                  setPhase("marking");
                  setSecondsLeft(MARK_SECONDS);
                }}
                className="rounded-full border border-hairline bg-white px-5 py-2 text-xs font-medium text-ink transition hover:bg-subtle"
              >
                Continue to box marking
              </button>
            </div>
          </section>
        )}

        {phase === "marking" && (
          <section className="glass rounded-2xl p-6 space-y-6 sm:p-8">
            <div className="flex items-center justify-between gap-3">
              <h2 className="font-serif text-xl font-normal text-ink">
                Mark main character &amp; action
              </h2>
              <span className="rounded-full bg-accent px-3.5 py-1 text-xs font-medium text-white tabular-nums">
                {mm}:{ss}
              </span>
            </div>

            <div className="grid gap-5 sm:grid-cols-3">
              <div>
                <label className="text-xs font-medium text-ink">Sex</label>
                <div className="mt-2 flex gap-2">
                  {(["M", "F"] as const).map((s) => (
                    <button
                      key={s}
                      type="button"
                      onClick={() => setMainSex(s)}
                      className={`rounded-full px-4 py-1.5 text-xs font-medium transition ${
                        mainSex === s
                          ? "bg-accent text-white"
                          : "border border-hairline bg-white text-ink hover:bg-subtle"
                      }`}
                    >
                      {s}
                    </button>
                  ))}
                </div>
              </div>
              <div>
                <label className="text-xs font-medium text-ink">Approx. age</label>
                <input
                  type="number"
                  min={8}
                  max={80}
                  value={mainAge}
                  onChange={(e) => setMainAge(e.target.value)}
                  className="field mt-2 tabular-nums"
                />
              </div>
              <div>
                <label className="text-xs font-medium text-ink">Mood</label>
                <div className="mt-2 flex gap-2">
                  {(["+", "-", "0"] as const).map((m) => (
                    <button
                      key={m}
                      type="button"
                      onClick={() => setMainMood(m)}
                      className={`rounded-full px-4 py-1.5 text-xs font-semibold transition ${
                        mainMood === m
                          ? "bg-accent text-white"
                          : "border border-hairline bg-white text-ink hover:bg-subtle"
                      }`}
                    >
                      {m}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <div>
              <label className="text-xs font-medium text-ink">
                Action of your story (one line)
              </label>
              <input
                type="text"
                value={boxAction}
                onChange={(e) => setBoxAction(e.target.value)}
                placeholder="Organising teammates to finish a delayed college project"
                className="field mt-2"
              />
            </div>

            <div className="flex justify-end">
              <button
                type="button"
                onClick={() => {
                  setPhase("writing");
                  setSecondsLeft(WRITE_SECONDS);
                }}
                className="rounded-full bg-accent px-6 py-2.5 text-xs font-medium text-white transition hover:bg-accent-hover"
              >
                Continue to story
              </button>
            </div>
          </section>
        )}

        {phase === "writing" && (
          <section className="glass rounded-2xl p-6 space-y-4 sm:p-8">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="font-serif text-xl font-normal text-ink">Write your story</h2>
              <div className="flex items-center gap-3">
                <span className="text-xs text-muted tabular-nums">{words} words</span>
                <span className="rounded-full bg-accent px-3.5 py-1 text-xs font-medium text-white tabular-nums">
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
              className="w-full rounded-xl border border-hairline bg-white p-4 text-sm leading-relaxed text-ink outline-none focus:border-accent"
            />
            <div className="flex justify-end">
              <button
                type="button"
                onClick={() => setPhase("done")}
                className="rounded-full bg-accent px-6 py-2.5 text-xs font-medium text-white transition hover:bg-accent-hover"
              >
                Finish story
              </button>
            </div>
          </section>
        )}

        {phase === "done" && (
          <div className="space-y-6">
            <section className="glass rounded-2xl p-6 space-y-5 sm:p-8">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <h2 className="font-serif text-2xl font-normal text-ink">Story completed</h2>
                <span className="text-xs text-muted tabular-nums">
                  {mainSex} · {mainAge} · {mainMood} · {words} words
                </span>
              </div>
              {boxAction && (
                <p className="text-xs text-muted">
                  <span className="font-medium text-ink">Action:</span> {boxAction}
                </p>
              )}
              <p className="whitespace-pre-line border-t border-hairline pt-4 text-sm leading-relaxed text-ink">
                {storyText || "(No story written)"}
              </p>
              <div className="flex flex-wrap gap-3 pt-1">
                <button
                  type="button"
                  disabled={evaluating}
                  onClick={runEvaluation}
                  className="rounded-full bg-accent px-6 py-2.5 text-xs font-medium text-white transition hover:bg-accent-hover disabled:opacity-60"
                >
                  {evaluating ? "Evaluating..." : "Evaluate PPDT (Pro)"}
                </button>
                <button
                  type="button"
                  onClick={startRandomPpdt}
                  className="rounded-full border border-hairline bg-white px-5 py-2.5 text-xs font-medium text-ink transition hover:bg-subtle"
                >
                  New random picture
                </button>
              </div>
            </section>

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
              <section className="glass divide-y divide-hairline rounded-2xl">
                <div className="px-6 py-6 sm:px-8">
                  <h3 className="font-serif text-2xl font-normal text-ink">PPDT Assessment</h3>
                  <p className="mt-2 max-w-[68ch] text-sm leading-relaxed text-ink">
                    {evaluation.summary}
                  </p>
                </div>
                {evaluation.box_alignment && (
                  <div className="px-6 py-5 sm:px-8">
                    <p className="text-xs font-medium text-ink">Box marking vs. story</p>
                    <p className="mt-1.5 text-sm leading-relaxed text-muted">
                      {evaluation.box_alignment}
                    </p>
                  </div>
                )}
                {evaluation.story_structure && (
                  <div className="px-6 py-5 sm:px-8">
                    <p className="text-xs font-medium text-ink">Structure &amp; pacing</p>
                    <p className="mt-1.5 text-sm leading-relaxed text-muted">
                      {evaluation.story_structure}
                    </p>
                  </div>
                )}
                {evaluation.olqs.length > 0 && (
                  <div className="px-6 py-5 sm:px-8">
                    <p className="text-xs font-medium text-ink">OLQs observed</p>
                    <p className="mt-1.5 text-sm text-accent">{evaluation.olqs.join(" · ")}</p>
                  </div>
                )}
                {evaluation.strengths && (
                  <div className="px-6 py-5 sm:px-8">
                    <p className="text-xs font-medium text-ink">Strengths</p>
                    <p className="mt-1.5 text-sm leading-relaxed text-muted">
                      {evaluation.strengths}
                    </p>
                  </div>
                )}
                {evaluation.improvements.length > 0 && (
                  <div className="px-6 py-5 sm:px-8">
                    <p className="text-xs font-medium text-ink">How to improve</p>
                    <ul className="mt-2 list-disc space-y-1.5 pl-5 text-sm text-muted">
                      {evaluation.improvements.map((x, i) => (
                        <li key={i}>{x}</li>
                      ))}
                    </ul>
                  </div>
                )}
                {evaluation.narration_tips.length > 0 && (
                  <div className="px-6 py-5 sm:px-8">
                    <p className="text-xs font-medium text-ink">1-minute narration tips</p>
                    <ul className="mt-2 list-disc space-y-1.5 pl-5 text-sm text-muted">
                      {evaluation.narration_tips.map((x, i) => (
                        <li key={i}>{x}</li>
                      ))}
                    </ul>
                  </div>
                )}
              </section>
            )}
          </div>
        )}
      </div>
    </WorkspaceShell>
  );
}
