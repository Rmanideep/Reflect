"use client";

import { useEffect, useState } from "react";
import { ArrowRight, Pause, Play } from "lucide-react";
import { AuthModalMode } from "@/components/AuthModal";
import { Reveal } from "@/components/Reveal";

interface Chapter {
  id: string;
  tab: string;
  title: string;
  summary: string;
  happens: string;
  outcome: string;
}

const CHAPTERS: Chapter[] = [
  {
    id: "psych",
    tab: "Psych Tests",
    title: "All four tests read together, the way an assessor actually reads them.",
    summary:
      "You practise TAT, WAT, SRT, and SDT under real timing — typing directly or uploading photos of your handwritten sheets.",
    happens:
      "Fill in your PIQ once, attempt the timed tests, and submit your answers when you are ready.",
    outcome:
      "One honest report connecting the pattern across all four tests, with evidence quoted straight from your own words.",
  },
  {
    id: "lecturette",
    tab: "Lecturette",
    title: "Record a three-minute talk and hear where your delivery slips.",
    summary:
      "Pick from 50 four-topic SSB cards, take three minutes to prepare, and speak naturally into your microphone.",
    happens:
      "Reflect listens to your full talk, notes every pause and filler word, and checks the flow from opening to close.",
    outcome:
      "Clear feedback on structure, pace, clarity, and daily speaking habits — plus a stronger sample opening in your own topic.",
  },
  {
    id: "interview",
    tab: "Interview",
    title: "Practise every question the Interviewing Officer actually asks.",
    summary:
      "Work through guided lessons step by step, plus personal questions drawn directly from the details on your PIQ form.",
    happens:
      "Answer by speaking, typing, or uploading your handwritten notes, then download your complete lesson as a clean PDF.",
    outcome:
      "Honest feedback on what worked, what sounded vague, and a sharper way to say it using only your real experiences.",
  },
  {
    id: "plan",
    tab: "Free vs Pro",
    title: "Practise everything free. One month of Pro is enough to prepare.",
    summary:
      "Free accounts can open every test, every lecturette card, every interview lesson, and download PDFs — only the detailed analysis is part of Pro.",
    happens:
      "Claim your first full psychology evaluation free. Upgrade to the ₹299 one-time pass only when you want analysis on daily practice.",
    outcome:
      "Thirty focused days with three full evaluations and daily feedback is enough to shape your personality, speaking, and clarity before SSB.",
  },
];

const CHAPTER_DURATION_MS = 6000;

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
        const next = prev + (tickMs / CHAPTER_DURATION_MS) * 100;
        if (next >= 100) {
          setActiveIdx((idx) => (idx + 1) % CHAPTERS.length);
          return 0;
        }
        return next;
      });
    }, tickMs);
    return () => window.clearInterval(id);
  }, [playing]);

  function selectChapter(idx: number) {
    setActiveIdx(idx);
    setProgress(0);
  }

  const chapter = CHAPTERS[activeIdx];

  return (
    <section id="product-tour" className="py-20 sm:py-28">
      <div className="section-shell">
        <Reveal>
          <div className="mb-8 flex flex-wrap items-end justify-between gap-4">
            <h2 className="type-section max-w-2xl text-ink">
              How Reflect works, start to finish.
            </h2>

            <button
              type="button"
              onClick={() => setPlaying((p) => !p)}
              aria-label={playing ? "Pause walkthrough" : "Play walkthrough"}
              className="inline-flex min-h-9 items-center gap-2 rounded-full border border-hairline bg-white/80 px-4 text-sm font-medium text-ink transition-colors hover:border-accent/40 hover:text-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2"
            >
              {playing ? (
                <>
                  <Pause className="h-3.5 w-3.5" strokeWidth={2} />
                  Pause
                </>
              ) : (
                <>
                  <Play className="h-3.5 w-3.5" strokeWidth={2} />
                  Play
                </>
              )}
            </button>
          </div>
        </Reveal>

        <Reveal delay={60}>
          <div className="overflow-hidden rounded-2xl border border-[#1f3522] bg-[#162718] text-[#f4f6f2]">
            {/* Chapter tabs with quiet hairline progress */}
            <div
              role="tablist"
              aria-label="Reflect walkthrough chapters"
              className="grid grid-cols-2 border-b border-[#d7e3d0]/15 sm:grid-cols-4"
            >
              {CHAPTERS.map((item, idx) => {
                const isActive = idx === activeIdx;
                return (
                  <button
                    key={item.id}
                    type="button"
                    role="tab"
                    aria-selected={isActive}
                    onClick={() => selectChapter(idx)}
                    className={`relative px-5 py-4 text-left text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#d7e3d0] ${
                      isActive
                        ? "bg-[#1f3522]/80 text-[#f4f6f2]"
                        : "text-[#d7e3d0]/70 hover:text-[#f4f6f2]"
                    }`}
                  >
                    {item.tab}
                    <span
                      aria-hidden="true"
                      className="absolute inset-x-0 bottom-0 h-[2px] bg-[#d7e3d0]/10"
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

            {/* Editorial two-column stage — no nested card boxes */}
            <div
              key={chapter.id}
              className="grid grid-cols-1 gap-10 p-7 sm:p-12 lg:grid-cols-12 lg:items-start lg:gap-12"
            >
              <div className="max-w-[62ch] space-y-5 lg:col-span-7">
                <h3 className="font-serif text-[1.75rem] font-normal leading-[1.15] tracking-[-0.025em] text-[#f4f6f2] sm:text-[2.35rem]">
                  {chapter.title}
                </h3>
                <p className="text-[15px] leading-relaxed text-[#d7e3d0]/85 sm:text-base">
                  {chapter.summary}
                </p>

                <div className="pt-3">
                  {onOpenAuth ? (
                    <button
                      type="button"
                      onClick={() => onOpenAuth("signup")}
                      className="group inline-flex min-h-11 items-center gap-2 rounded-full bg-[#f4f6f2] px-6 py-2.5 text-sm font-medium text-[#162718] transition-colors hover:bg-[#d7e3d0] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#d7e3d0] focus-visible:ring-offset-2 focus-visible:ring-offset-[#162718]"
                    >
                      Start practising free
                      <ArrowRight
                        className="h-4 w-4 transition-transform duration-150 group-hover:translate-x-0.5"
                        strokeWidth={1.75}
                      />
                    </button>
                  ) : (
                    <a
                      href="/signup"
                      className="group inline-flex min-h-11 items-center gap-2 rounded-full bg-[#f4f6f2] px-6 py-2.5 text-sm font-medium text-[#162718] transition-colors hover:bg-[#d7e3d0] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#d7e3d0] focus-visible:ring-offset-2 focus-visible:ring-offset-[#162718]"
                    >
                      Start practising free
                      <ArrowRight
                        className="h-4 w-4 transition-transform duration-150 group-hover:translate-x-0.5"
                        strokeWidth={1.75}
                      />
                    </a>
                  )}
                </div>
              </div>

              <div className="space-y-6 border-t border-[#d7e3d0]/15 pt-6 lg:col-span-5 lg:border-l lg:border-t-0 lg:pl-10 lg:pt-0">
                <div className="space-y-1.5">
                  <p className="text-sm font-medium text-[#f4f6f2]">What happens</p>
                  <p className="text-sm leading-relaxed text-[#d7e3d0]/80">
                    {chapter.happens}
                  </p>
                </div>

                <div className="space-y-1.5 border-t border-[#d7e3d0]/15 pt-5">
                  <p className="text-sm font-medium text-[#f4f6f2]">What you get</p>
                  <p className="text-sm leading-relaxed text-[#d7e3d0]/80">
                    {chapter.outcome}
                  </p>
                </div>
              </div>
            </div>
          </div>
        </Reveal>
      </div>
    </section>
  );
}
