"use client";

import { useEffect, useState } from "react";
import { ArrowRight, Check, FileText, Mic, Pause, Play, Sparkles } from "lucide-react";
import { AuthModalMode } from "@/components/AuthModal";
import { Reveal } from "@/components/Reveal";

interface IntroScene {
  id: string;
  step: string;
  tab: string;
  eyebrow: string;
  title: string;
  body: string;
  points: string[];
  badge: string;
  statLabel: string;
  statValue: string;
}

const SCENES: IntroScene[] = [
  {
    id: "psych",
    step: "01",
    tab: "Psych Battery",
    eyebrow: "Full 4-test assessment",
    title: "Your TAT, WAT, SRT & SDT read together — not in isolation.",
    body: "An SSB psychologist never judges you from one story. Reflect cross-checks all four tests against your PIQ to surface consistent patterns in your own words.",
    points: [
      "Upload handwritten booklet photos or type directly",
      "Cross-test consistency across 15 official OLQs",
      "Evidence quoted straight from your responses",
    ],
    badge: "First evaluation free",
    statLabel: "Full battery",
    statValue: "4 tests · 1 report",
  },
  {
    id: "lecturette",
    step: "02",
    tab: "Voice Lecturette",
    eyebrow: "GTO speaking coach",
    title: "Record a 3-minute talk. Hear exactly how you delivered it.",
    body: "Live dictation captures your words while Whisper V3 Turbo transcribes Indian English accurately. Acoustic metrics measure pace, pauses, fillers, and modulation.",
    points: [
      "50 authentic 4-topic SSB Lecturette cards",
      "100-mark practice rubric with radar chart",
      "Speech & silence timeline with filler breakdown",
    ],
    badge: "Voice + Transcript",
    statLabel: "Ideal pace band",
    statValue: "120–150 WPM",
  },
  {
    id: "interview",
    step: "03",
    tab: "Personal Interview",
    eyebrow: "IO question practice",
    title: "Speak, type, or snap a photo of your notes. Get honest IO coaching.",
    body: "18 guided lessons plus personalized questions generated directly from your PIQ form. Every answer gets OLQ tags, specific improvements, and sharper phrasing.",
    points: [
      "Live dictation refined by Whisper V3 Turbo",
      "Upload .txt, PDF, or handwritten note photos via OCR",
      "Export a clean PDF at the end of every lesson",
    ],
    badge: "PIQ-grounded",
    statLabel: "Guided curriculum",
    statValue: "18 lessons + PIQ",
  },
  {
    id: "report",
    step: "04",
    tab: "Honest Feedback",
    eyebrow: "Why Reflect matters",
    title: "No fake praise. No robotic templates. Clear habits you can fix today.",
    body: "Coaching institutes give generic advice once a week. Reflect gives repeatable, evidence-backed practice every single day — at a fraction of coaching fees.",
    points: [
      "See where you hesitate, rush, or repeat yourself",
      "Track score progress across every attempt",
      "Export clean PDFs to review with mentors",
    ],
    badge: "Built for aspirants",
    statLabel: "Pro 30-day pass",
    statValue: "₹299 one-time",
  },
];

const SCENE_DURATION_MS = 5500;

export function ProductIntro({
  onOpenAuth,
}: {
  onOpenAuth?: (mode: AuthModalMode) => void;
}) {
  const [activeIdx, setActiveIdx] = useState(0);
  const [playing, setPlaying] = useState(true);
  const [progress, setProgress] = useState(0);

  useEffect(() => {
    if (!playing) return;
    if (
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches
    ) {
      return;
    }

    const tickMs = 100;
    const id = window.setInterval(() => {
      setProgress((prev) => {
        const next = prev + (tickMs / SCENE_DURATION_MS) * 100;
        if (next >= 100) {
          setActiveIdx((idx) => (idx + 1) % SCENES.length);
          return 0;
        }
        return next;
      });
    }, tickMs);
    return () => window.clearInterval(id);
  }, [playing]);

  function selectScene(idx: number) {
    setActiveIdx(idx);
    setProgress(0);
  }

  const scene = SCENES[activeIdx];
  const SceneIcon =
    scene.id === "lecturette"
      ? Mic
      : scene.id === "interview"
        ? FileText
        : Sparkles;

  return (
    <section id="product-tour" className="py-16 sm:py-24">
      <div className="section-shell">
        <Reveal>
          <div className="mb-8 flex flex-wrap items-end justify-between gap-4">
            <div className="max-w-xl">
              <p className="text-xs font-semibold uppercase tracking-[0.14em] text-accent">
                60-Second Walkthrough
              </p>
              <h2 className="type-section mt-2 text-ink">
                See what Reflect actually does for your SSB prep.
              </h2>
            </div>

            <button
              type="button"
              onClick={() => setPlaying((p) => !p)}
              aria-label={playing ? "Pause walkthrough" : "Play walkthrough"}
              className="inline-flex items-center gap-2 rounded-full border border-hairline bg-white/80 px-4 py-2 text-xs font-medium text-ink transition-colors hover:border-accent/40 hover:text-accent"
            >
              {playing ? (
                <>
                  <Pause className="h-3.5 w-3.5" /> Pause
                </>
              ) : (
                <>
                  <Play className="h-3.5 w-3.5" /> Play
                </>
              )}
            </button>
          </div>
        </Reveal>

        <Reveal delay={80}>
          <div className="overflow-hidden rounded-[2rem] border border-accent/15 bg-[#162718] text-white shadow-xl">
            {/* Top scene selector bar (looks like crisp video chapters) */}
            <div className="grid grid-cols-2 border-b border-white/10 sm:grid-cols-4">
              {SCENES.map((s, idx) => {
                const isActive = idx === activeIdx;
                return (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => selectScene(idx)}
                    className={`relative px-4 py-3.5 text-left transition-colors ${
                      isActive ? "bg-white/10 text-white" : "text-white/60 hover:text-white/90"
                    }`}
                  >
                    <span className="font-mono text-[10px] tracking-wider opacity-75">
                      {s.step}
                    </span>
                    <p className="mt-0.5 text-xs font-medium sm:text-sm">{s.tab}</p>
                    <span
                      aria-hidden="true"
                      className="absolute inset-x-0 bottom-0 h-0.5 bg-white/10"
                    >
                      <span
                        className="block h-full bg-[#d7e3d0] transition-[width] duration-100 ease-linear"
                        style={{
                          width: isActive ? `${progress}%` : idx < activeIdx ? "100%" : "0%",
                        }}
                      />
                    </span>
                  </button>
                );
              })}
            </div>

            {/* Active stage */}
            <div className="grid grid-cols-1 gap-8 p-7 sm:p-10 lg:grid-cols-12 lg:items-center lg:gap-12">
              <div key={scene.id} className="space-y-5 lg:col-span-7">
                <span className="inline-flex items-center gap-1.5 rounded-full bg-white/10 px-3 py-1 text-[11px] font-medium text-[#d7e3d0]">
                  <SceneIcon className="h-3.5 w-3.5" />
                  {scene.eyebrow}
                </span>

                <h3 className="font-serif text-2xl font-normal leading-tight tracking-[-0.025em] text-white sm:text-4xl">
                  {scene.title}
                </h3>

                <p className="max-w-xl text-sm leading-relaxed text-white/80 sm:text-base">
                  {scene.body}
                </p>

                <ul className="space-y-2.5 pt-1 text-sm text-white/90">
                  {scene.points.map((pt) => (
                    <li key={pt} className="flex items-start gap-2.5">
                      <Check className="mt-0.5 h-4 w-4 shrink-0 text-[#d7e3d0]" strokeWidth={2.2} />
                      <span>{pt}</span>
                    </li>
                  ))}
                </ul>
              </div>

              {/* Right visual callout card */}
              <div className="lg:col-span-5">
                <div className="rounded-3xl border border-white/15 bg-white/10 p-6 backdrop-blur-md">
                  <div className="flex items-center justify-between gap-3">
                    <span className="rounded-full bg-[#d7e3d0] px-3 py-1 text-[11px] font-semibold text-[#162718]">
                      {scene.badge}
                    </span>
                    <span className="font-mono text-xs text-white/60">
                      {scene.step} / 0{SCENES.length}
                    </span>
                  </div>

                  <div className="mt-8 border-t border-white/15 pt-6">
                    <p className="text-xs uppercase tracking-[0.12em] text-white/60">
                      {scene.statLabel}
                    </p>
                    <p className="mt-1 font-serif text-3xl text-white sm:text-4xl">
                      {scene.statValue}
                    </p>
                  </div>

                  <div className="mt-8">
                    {onOpenAuth ? (
                      <button
                        type="button"
                        onClick={() => onOpenAuth("signup")}
                        className="group inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-full bg-white px-5 py-2.5 text-sm font-medium text-[#162718] transition-colors hover:bg-[#d7e3d0]"
                      >
                        Try Reflect free
                        <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" />
                      </button>
                    ) : (
                      <a
                        href="/signup"
                        className="group inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-full bg-white px-5 py-2.5 text-sm font-medium text-[#162718] transition-colors hover:bg-[#d7e3d0]"
                      >
                        Try Reflect free
                        <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" />
                      </a>
                    )}
                  </div>
                </div>
              </div>
            </div>
          </div>
        </Reveal>
      </div>
    </section>
  );
}
