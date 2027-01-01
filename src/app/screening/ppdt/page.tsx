"use client";

import { useEffect, useRef, useState } from "react";
import { Printer, Upload } from "lucide-react";
import { ProfileDetailsForm, isProfileComplete } from "@/components/ProfileDetailsForm";
import { ProUpgradeCard } from "@/components/ProUpgradeCard";
import { WorkspaceShell } from "@/components/WorkspaceShell";
import { API_BASE, ApiError, apiFetch, getStoredToken } from "@/lib/api";
import { useAuth } from "@/lib/auth";

type Phase = "intro" | "viewing" | "writing_paper" | "upload";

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
const PAPER_SECONDS = 270; // 4 min 30 sec on physical sheet

const SAMPLE_STORY =
  "Arjun, a 22-year-old final-year engineering student, noticed waterlogging blocking the main approach road to his college after heavy overnight rain, delaying students arriving for morning exams. He checked the clogged storm drain near the gate with two classmates, alerted the campus maintenance supervisor, and organized five volunteers to clear plastic debris and set up warning cones around the open culvert. Within ninety minutes the water receded steadily, traffic resumed safely, and every student reached the examination hall on time.";

function SamplePpdtSheet({
  mode,
  isFemale,
}: {
  mode: "sample" | "blank";
  isFemale: boolean;
}) {
  const filled = mode === "sample";
  const heroSex = isFemale ? "F" : "M";
  const sampleStory = isFemale
    ? SAMPLE_STORY.replace("Arjun", "Meera").replace("his", "her").replace("He checked", "She checked")
    : SAMPLE_STORY;

  return (
    <div className="mx-auto w-full max-w-[210mm] rounded-xl border border-neutral-300 bg-white p-8 text-[#171717] sm:p-12 print:max-w-none print:rounded-none print:border-0 print:p-[14mm]">
      {/* Header row 1 & 2 — exact official SSB PPDT layout */}
      <div className="grid grid-cols-3 gap-x-6 gap-y-5 text-xs font-medium tracking-[0.04em] text-neutral-800 uppercase">
        <div className="flex items-baseline gap-1.5">
          <span className="shrink-0">Chest No.:</span>
          <span className="min-w-0 flex-1 border-b border-transparent pb-0.5 font-normal normal-case tabular-nums text-neutral-700">
            {filled ? "18" : ""}
          </span>
        </div>
        <div className="flex items-baseline gap-1.5">
          <span className="shrink-0">Batch No.:</span>
          <span className="min-w-0 flex-1 border-b border-transparent pb-0.5 font-normal normal-case tabular-nums text-neutral-700">
            {filled ? "B-104" : ""}
          </span>
        </div>
        <div className="flex items-baseline gap-1.5">
          <span className="shrink-0">SSB Place:</span>
          <span className="min-w-0 flex-1 border-b border-transparent pb-0.5 font-normal normal-case text-neutral-700">
            {filled ? "Bangalore" : ""}
          </span>
        </div>

        <div className="flex items-baseline gap-1.5">
          <span className="shrink-0">Entry:</span>
          <span className="min-w-0 flex-1 border-b border-transparent pb-0.5 font-normal normal-case text-neutral-700">
            {filled ? "CDS" : ""}
          </span>
        </div>
        <div className="flex items-baseline gap-1.5">
          <span className="shrink-0">Day:</span>
          <span className="min-w-0 flex-1 border-b border-transparent pb-0.5 font-normal normal-case text-neutral-700">
            {filled ? "Day 1" : ""}
          </span>
        </div>
        <div className="flex items-baseline gap-1.5">
          <span className="shrink-0">Date:</span>
          <span className="min-w-0 flex-1 border-b border-transparent pb-0.5 font-normal normal-case tabular-nums text-neutral-700">
            {filled ? "27 Dec 2026" : ""}
          </span>
        </div>
      </div>

      {/* Box (left) + ACTION (right) */}
      <div className="mt-8 grid grid-cols-1 gap-8 sm:grid-cols-12 sm:items-start">
        <div className="sm:col-span-6">
          <div className="relative aspect-square w-full max-w-[260px] border border-neutral-800 bg-white">
            {filled && (
              <>
                <div className="absolute left-[22%] top-[36%] flex h-11 w-11 items-center justify-center rounded-full border-2 border-neutral-900 text-xs font-semibold leading-none text-neutral-900">
                  {heroSex}22+
                </div>
                <span className="absolute left-[64%] top-[28%] text-xs font-medium text-neutral-800">
                  {heroSex}21+
                </span>
                <span className="absolute left-[68%] top-[64%] text-xs font-medium text-neutral-800">
                  M450
                </span>
              </>
            )}
          </div>
        </div>

        <div className="sm:col-span-6 sm:pt-1">
          <p className="text-sm font-semibold tracking-[0.06em] text-neutral-800 uppercase">
            Action
          </p>
          {filled ? (
            <p className="mt-4 max-w-[40ch] text-sm leading-relaxed text-neutral-800">
              Clearing waterlogging on the college approach road before morning exams.
            </p>
          ) : (
            <div className="mt-4 min-h-[120px]" />
          )}
        </div>
      </div>

      {/* STORY */}
      <div className="mt-8">
        <p className="text-sm font-semibold tracking-[0.06em] text-neutral-800 uppercase">
          Story
        </p>
        {filled ? (
          <p className="mt-4 max-w-[68ch] text-sm leading-7 text-neutral-800">
            {sampleStory}
          </p>
        ) : (
          <div className="mt-4 min-h-[260px]" />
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
  const [showEscPrompt, setShowEscPrompt] = useState(false);

  // Upload state (paper-first)
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [uploading, setUploading] = useState(false);
  const [uploadedFileName, setUploadedFileName] = useState<string>("");
  const [storyText, setStoryText] = useState("");

  // Evaluation state (Pro only)
  const [evaluating, setEvaluating] = useState(false);
  const [evaluation, setEvaluation] = useState<PpdtEvaluation | null>(null);
  const [needsPro, setNeedsPro] = useState(false);

  const exitFullscreenSafe = () => {
    if (typeof document !== "undefined" && document.fullscreenElement) {
      void document.exitFullscreen().catch(() => {});
    }
  };

  const endAndDiscardPpdt = () => {
    setShowEscPrompt(false);
    exitFullscreenSafe();
    setPicture(null);
    setStoryText("");
    setUploadedFileName("");
    setEvaluation(null);
    setNeedsPro(false);
    setError(null);
    setSecondsLeft(0);
    setPhase("intro");
  };

  useEffect(() => {
    if (phase !== "viewing" && phase !== "writing_paper") return;
    // Block browser Back, trackpad swipe-back, overscroll pull, and tab unload during active PPDT.
    const prevHtmlOverscroll = document.documentElement.style.overscrollBehavior;
    const prevBodyOverscroll = document.body.style.overscrollBehavior;
    document.documentElement.style.overscrollBehavior = "none";
    document.body.style.overscrollBehavior = "none";

    window.history.pushState({ ppdtLock: true }, "", window.location.href);
    const handlePopState = () => {
      window.history.pushState({ ppdtLock: true }, "", window.location.href);
    };
    const handleWheel = (e: WheelEvent) => {
      if (Math.abs(e.deltaX) > Math.abs(e.deltaY) || e.deltaY < 0) {
        e.preventDefault();
      }
    };
    const handleTouchMove = (e: TouchEvent) => {
      e.preventDefault();
    };
    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = "";
    };
    const handleFsChange = () => {
      if (!document.fullscreenElement) {
        setShowEscPrompt(true);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setShowEscPrompt(true);
      }
    };

    window.addEventListener("popstate", handlePopState);
    window.addEventListener("wheel", handleWheel, { passive: false });
    window.addEventListener("touchmove", handleTouchMove, { passive: false });
    window.addEventListener("beforeunload", handleBeforeUnload);
    document.addEventListener("fullscreenchange", handleFsChange);
    window.addEventListener("keydown", handleKeyDown);
    return () => {
      document.documentElement.style.overscrollBehavior = prevHtmlOverscroll;
      document.body.style.overscrollBehavior = prevBodyOverscroll;
      window.removeEventListener("popstate", handlePopState);
      window.removeEventListener("wheel", handleWheel);
      window.removeEventListener("touchmove", handleTouchMove);
      window.removeEventListener("beforeunload", handleBeforeUnload);
      document.removeEventListener("fullscreenchange", handleFsChange);
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [phase]);

  useEffect(() => {
    if (phase !== "viewing" && phase !== "writing_paper") return;
    const id = window.setInterval(() => {
      setSecondsLeft((prev) => {
        if (prev <= 1) {
          if (phase === "viewing") {
            setPhase("writing_paper");
            return PAPER_SECONDS;
          }
          setShowEscPrompt(false);
          exitFullscreenSafe();
          setPhase("upload");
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
    setStoryText("");
    setUploadedFileName("");
    setShowEscPrompt(false);
    if (typeof document !== "undefined" && document.documentElement.requestFullscreen) {
      void document.documentElement.requestFullscreen().catch(() => {});
    }
    try {
      const pic = await apiFetch<PpdtPicture>("/api/v1/screening/ppdt/random");
      setPicture(pic);
      setPhase("viewing");
      setSecondsLeft(VIEW_SECONDS);
    } catch (err) {
      exitFullscreenSafe();
      setError(err instanceof ApiError ? err.message : "Could not load a random PPDT picture.");
    } finally {
      setLoading(false);
    }
  }

  async function handleSheetUpload(file: File | undefined) {
    if (!file) return;
    setUploading(true);
    setError(null);
    try {
      const name = file.name.toLowerCase();
      if (name.endsWith(".txt") || file.type === "text/plain") {
        const text = (await file.text()).trim();
        if (!text) {
          setError("That text file is empty.");
          return;
        }
        setStoryText(text);
        setUploadedFileName(file.name);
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
        throw new ApiError(body.detail || "Could not read your PPDT sheet.", res.status);
      }
      const extracted = (body.extracted_text || "").trim();
      if (!extracted) {
        setError("No readable text found. Upload a clearer photo or PDF.");
        return;
      }
      setStoryText(extracted);
      setUploadedFileName(file.name);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not upload your sheet.");
    } finally {
      setUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  }

  async function runEvaluation() {
    if (!picture) return;
    if (storyText.trim().split(/\s+/).length < 15) {
      setError("Upload your PPDT sheet before running evaluation.");
      return;
    }
    setEvaluating(true);
    setError(null);
    setNeedsPro(false);
    try {
      const res = await apiFetch<PpdtEvaluation>("/api/v1/screening/ppdt/evaluate", {
        method: "POST",
        body: JSON.stringify({
          picture_category: picture.category,
          box_action: "Included in uploaded sheet",
          main_character: {},
          story_text: storyText,
        }),
      });
      setEvaluation(res);
    } catch (err) {
      if (err instanceof ApiError && err.status === 402) {
        setNeedsPro(true);
      } else {
        setError(err instanceof ApiError ? err.message : "Could not evaluate your PPDT sheet.");
      }
    } finally {
      setEvaluating(false);
    }
  }

  const mm = String(Math.floor(secondsLeft / 60)).padStart(2, "0");
  const ss = String(secondsLeft % 60).padStart(2, "0");

  const escModal = showEscPrompt ? (
    <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/75 p-4">
      <div className="w-full max-w-sm rounded-2xl border border-white/15 bg-[#161a16] p-6 text-white shadow-2xl">
        <h3 className="font-serif text-xl font-normal">End test?</h3>
        <p className="mt-2 text-xs text-white/70">
          You exited full screen. Resume to keep the timer running, or end to discard this test.
        </p>
        <div className="mt-5 flex justify-end gap-2.5">
          <button
            type="button"
            onClick={() => {
              setShowEscPrompt(false);
              if (typeof document !== "undefined" && document.documentElement.requestFullscreen) {
                void document.documentElement.requestFullscreen().catch(() => {});
              }
            }}
            className="rounded-full border border-white/25 px-4 py-1.5 text-xs font-medium text-white hover:bg-white/10"
          >
            Resume
          </button>
          <button
            type="button"
            onClick={endAndDiscardPpdt}
            className="rounded-full bg-white px-4 py-1.5 text-xs font-medium text-black hover:bg-white/90"
          >
            End test
          </button>
        </div>
      </div>
    </div>
  ) : null;

  // Full-screen viewing & paper writing modes: pure black screen with timer and End button
  if (phase === "viewing" && picture) {
    return (
      <div className="fixed inset-0 z-50 flex flex-col bg-black text-white overscroll-none touch-none select-none">
        <div className="flex items-center justify-between p-5">
          <span className="rounded-full bg-white/15 px-4 py-1.5 text-sm font-semibold tabular-nums text-white">
            {mm}:{ss}
          </span>
          <button
            type="button"
            onClick={endAndDiscardPpdt}
            className="rounded-full border border-white/25 px-5 py-1.5 text-xs font-medium text-white transition hover:bg-white/15"
          >
            End
          </button>
        </div>
        <div className="flex flex-1 items-center justify-center p-4 sm:p-8">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={picture.media_url}
            alt="PPDT stimulus"
            className="max-h-[84vh] max-w-full object-contain"
          />
        </div>
        {escModal}
      </div>
    );
  }

  if (phase === "writing_paper") {
    return (
      <div className="fixed inset-0 z-50 flex flex-col bg-black text-white overscroll-none touch-none select-none">
        <div className="flex justify-end p-5">
          <button
            type="button"
            onClick={endAndDiscardPpdt}
            className="rounded-full border border-white/25 px-5 py-1.5 text-xs font-medium text-white transition hover:bg-white/15"
          >
            End
          </button>
        </div>
        <div className="flex flex-1 items-center justify-center">
          <p className="font-serif text-7xl font-normal tracking-tight tabular-nums text-white/90 sm:text-8xl">
            {mm}:{ss}
          </p>
        </div>
        {escModal}
      </div>
    );
  }

  return (
    <WorkspaceShell mainClassName="mx-auto w-full max-w-5xl flex-1 px-5 pt-8 pb-24 sm:px-8 sm:pt-10 lg:pb-10">
      <div className="animate-fade-up space-y-8">
        <section className="glass rounded-[1.75rem] p-7 sm:p-9 print:hidden">
          <h1 className="type-page text-ink">PPDT</h1>
          <p className="mt-2.5 max-w-xl text-[15px] leading-relaxed text-muted">
            Full-screen picture view, write on paper, then upload your sheet.
          </p>
        </section>

        {error && (
          <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800 print:hidden">
            {error}
          </div>
        )}

        {!authLoading && user && !profileComplete && <ProfileDetailsForm />}

        {!authLoading && user && profileComplete && phase === "intro" && (
          <div className="space-y-8">
            <section className="glass divide-y divide-hairline rounded-2xl print:hidden">
              <div className="grid gap-6 px-6 py-6 sm:grid-cols-3 sm:divide-x sm:divide-hairline sm:px-8">
                <div>
                  <p className="text-sm font-semibold text-accent tabular-nums">30 sec</p>
                  <p className="mt-1.5 text-sm font-medium text-ink">View picture</p>
                  <p className="mt-1 text-xs leading-relaxed text-muted">
                    Shown full-screen with a live countdown.
                  </p>
                </div>
                <div className="sm:pl-6">
                  <p className="text-sm font-semibold text-accent tabular-nums">4 min 30 sec</p>
                  <p className="mt-1.5 text-sm font-medium text-ink">Write on paper</p>
                  <p className="mt-1 text-xs leading-relaxed text-muted">
                    Box marking and story writing on your sheet.
                  </p>
                </div>
                <div className="sm:pl-6">
                  <p className="text-sm font-semibold text-accent">Upload</p>
                  <p className="mt-1.5 text-sm font-medium text-ink">Photo or PDF</p>
                  <p className="mt-1 text-xs leading-relaxed text-muted">
                    Upload your sheet for instant text reading &amp; Pro review.
                  </p>
                </div>
              </div>

              <div className="flex items-center justify-end px-6 py-5 sm:px-8">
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
                isFemale={profileGender === "female"}
              />
            </section>
          </div>
        )}

        {phase === "upload" && (
          <div className="space-y-6">
            <section className="glass rounded-2xl p-6 space-y-5 sm:p-8">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="font-serif text-2xl font-normal text-ink">
                    Upload your PPDT sheet
                  </h2>
                  <p className="mt-1 text-sm text-muted">
                    Upload a clear photo, PDF, or text file of your completed box marking and story.
                  </p>
                </div>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/*,.pdf,.txt,text/plain"
                  className="hidden"
                  onChange={(e) => void handleSheetUpload(e.target.files?.[0])}
                />
                <button
                  type="button"
                  disabled={uploading}
                  onClick={() => fileInputRef.current?.click()}
                  className="inline-flex items-center gap-2 rounded-full bg-accent px-5 py-2.5 text-xs font-medium text-white transition hover:bg-accent-hover disabled:opacity-60"
                >
                  <Upload className="h-3.5 w-3.5" />
                  {uploading ? "Reading sheet..." : uploadedFileName ? "Replace upload" : "Upload sheet"}
                </button>
              </div>

              {uploadedFileName && (
                <p className="text-xs text-accent">Uploaded: {uploadedFileName}</p>
              )}

              {storyText && (
                <div className="space-y-2 border-t border-hairline pt-4">
                  <p className="text-xs font-medium text-ink">Extracted text (you can fix OCR typos)</p>
                  <textarea
                    rows={8}
                    value={storyText}
                    onChange={(e) => setStoryText(e.target.value)}
                    className="w-full rounded-xl border border-hairline bg-white p-4 text-sm leading-relaxed text-ink outline-none focus:border-accent"
                  />
                </div>
              )}

              {storyText && (
                <div className="flex flex-wrap gap-3 pt-1">
                  <button
                    type="button"
                    disabled={evaluating}
                    onClick={runEvaluation}
                    className="rounded-full bg-accent px-6 py-2.5 text-xs font-medium text-white transition hover:bg-accent-hover disabled:opacity-60"
                  >
                    {evaluating ? "Evaluating..." : "Evaluate PPDT (Pro)"}
                  </button>
                </div>
              )}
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
                    <p className="mt-1.5 text-sm leading-relaxed text-muted">{evaluation.box_alignment}</p>
                  </div>
                )}
                {evaluation.story_structure && (
                  <div className="px-6 py-5 sm:px-8">
                    <p className="text-xs font-medium text-ink">Structure &amp; pacing</p>
                    <p className="mt-1.5 text-sm leading-relaxed text-muted">{evaluation.story_structure}</p>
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
                    <p className="mt-1.5 text-sm leading-relaxed text-muted">{evaluation.strengths}</p>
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
                <div className="px-6 py-5 sm:px-8">
                  <p className="text-xs font-medium text-ink">Rewrite the story</p>
                  <p className="mt-1.5 text-sm leading-relaxed text-muted">
                    Use the improvements above, edit the story, then evaluate the rewritten version.
                  </p>
                  <textarea
                    rows={7}
                    value={storyText}
                    onChange={(e) => setStoryText(e.target.value)}
                    className="mt-3 w-full rounded-xl border border-hairline bg-white p-4 text-sm leading-relaxed text-ink outline-none focus:border-accent"
                  />
                  <button
                    type="button"
                    disabled={evaluating}
                    onClick={runEvaluation}
                    className="mt-3 rounded-full bg-accent px-6 py-2.5 text-xs font-medium text-white transition hover:bg-accent-hover disabled:opacity-60"
                  >
                    {evaluating ? "Evaluating..." : "Evaluate rewritten story"}
                  </button>
                </div>
              </section>
            )}
          </div>
        )}
      </div>
    </WorkspaceShell>
  );
}
