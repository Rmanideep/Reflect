"use client";

import { useState } from "react";
import Link from "next/link";
import { ArrowRight, Clock, Sparkles, Timer, Zap } from "lucide-react";
import { WorkspaceShell } from "@/components/WorkspaceShell";

interface PracticeTest {
  code: string;
  slug: string;
  title: string;
  description: string;
  timedFormat: string;
  untimedFormat: string;
  itemsBadge: string;
}

const practiceTests: PracticeTest[] = [
  {
    code: "TAT",
    slug: "tat",
    title: "Thematic Apperception Test",
    description:
      "Write structured stories in response to visual cues and examine recurring themes, initiative, and outcomes.",
    timedFormat: "30s picture · 4 min story",
    untimedFormat: "Self-paced visual prompt",
    itemsBadge: "12 Visual Prompts",
  },
  {
    code: "WAT",
    slug: "wat",
    title: "Word Association Test",
    description:
      "Write immediate, natural sentences to word stimuli and review thought framing across sets.",
    timedFormat: "15 sec per word",
    untimedFormat: "Self-paced word prompt",
    itemsBadge: "60 Word Cues",
  },
  {
    code: "SRT",
    slug: "srt",
    title: "Situation Reaction Test",
    description:
      "Record practical reactions to everyday dilemmas across 2 pages (30 per page) and evaluate consistency.",
    timedFormat: "2 pages (30/page) · 30 min total",
    untimedFormat: "2 pages (30/page) · Self-paced",
    itemsBadge: "60 Dilemmas",
  },
  {
    code: "SDT",
    slug: "sdt",
    title: "Self Description Test",
    description:
      "Articulate self-reflections across 5 perspectives to compare self-view with written patterns.",
    timedFormat: "5 questions · 15 min total",
    untimedFormat: "5 questions · Self-paced",
    itemsBadge: "5 Perspectives",
  },
];

export default function PracticePage() {
  const [isTimed, setIsTimed] = useState(true);
  const [activeIdx, setActiveIdx] = useState(0);
  const activeTest = practiceTests[activeIdx];

  return (
    <WorkspaceShell mainClassName="mx-auto w-full max-w-6xl flex-1 px-6 py-8 sm:px-8">
      <div className="animate-fade-up space-y-6">
        <div className="flex flex-col gap-6 rounded-xl border border-hairline bg-canvas p-6 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h1 className="font-serif text-3xl font-normal tracking-tight text-ink sm:text-4xl">
              Independent Test Practice
            </h1>
          </div>

          {/* Timed vs Untimed Toggle */}
          <div
            role="group"
            aria-label="Practice timing mode"
            className="inline-flex shrink-0 self-start rounded-lg border border-hairline bg-subtle p-1 sm:self-auto"
          >
            <button
              type="button"
              onClick={() => setIsTimed(true)}
              className={`inline-flex items-center gap-1.5 rounded-md px-3.5 py-1.5 text-xs font-medium transition-all ${isTimed
                ? "bg-[#1f3522] text-white shadow-xs"
                : "text-muted hover:text-ink"
                }`}
            >
              <Timer className="h-3.5 w-3.5" />
              Timed
            </button>
            <button
              type="button"
              onClick={() => setIsTimed(false)}
              className={`inline-flex items-center gap-1.5 rounded-md px-3.5 py-1.5 text-xs font-medium transition-all ${!isTimed
                ? "bg-[#1f3522] text-white shadow-xs"
                : "text-muted hover:text-ink"
                }`}
            >
              <Sparkles className="h-3.5 w-3.5" />
              Untimed
            </button>
          </div>
        </div>

        {/* Slideable Test Selector Bar */}
        <div
          role="tablist"
          aria-label="Select psychology test"
          className="relative grid grid-cols-4 rounded-xl border border-hairline bg-canvas p-1.5"
        >
          <div
            aria-hidden="true"
            className="pointer-events-none absolute top-1.5 bottom-1.5 left-1.5 w-[calc((100%-0.75rem)/4)] rounded-lg bg-[#1f3522] transition-transform duration-300 ease-out"
            style={{ transform: `translateX(${activeIdx * 100}%)` }}
          />
          {practiceTests.map((test, idx) => {
            const selected = idx === activeIdx;
            return (
              <button
                key={test.code}
                role="tab"
                type="button"
                aria-selected={selected}
                onClick={() => setActiveIdx(idx)}
                className={`relative z-10 flex flex-col items-center justify-center rounded-lg px-3 py-2.5 text-center transition-colors duration-200 ${selected ? "text-white" : "text-muted hover:text-ink"
                  }`}
              >
                <span className="font-mono text-xs font-semibold tracking-wider">
                  {test.code}
                </span>
                <span
                  className={`mt-0.5 hidden text-[11px] sm:block ${selected ? "text-white/80" : "text-muted"
                    }`}
                >
                  {test.itemsBadge}
                </span>
              </button>
            );
          })}
        </div>

        {/* Focused Selected Test Card */}
        <section
          key={activeTest.code}
          role="tabpanel"
          className="animate-fade-up flex flex-col justify-between gap-8 rounded-xl border border-hairline bg-canvas p-8 sm:flex-row sm:items-center sm:p-10"
        >
          <div className="max-w-2xl">
            <div className="flex flex-wrap items-center gap-3 font-mono text-xs text-muted">
              <span className="font-semibold text-accent">{activeTest.code}</span>
              <span>·</span>
              <span>{activeTest.itemsBadge}</span>
              <span>·</span>
              <span className="inline-flex items-center gap-1 text-ink">
                <Zap className="h-3 w-3 text-accent" strokeWidth={1.75} />
                {isTimed ? activeTest.timedFormat : activeTest.untimedFormat}
              </span>
            </div>

            <h2 className="mt-3 font-serif text-3xl font-normal tracking-tight text-ink">
              {activeTest.title}
            </h2>
            <p className="mt-2.5 text-sm leading-relaxed text-muted">
              {activeTest.description}
            </p>
          </div>

          <div className="shrink-0">
            <Link
              href={`/tests/${activeTest.slug}?mode=practice&timed=${isTimed}`}
              className="inline-flex items-center gap-2 rounded-md bg-[#1f3522] px-5 py-3 text-xs font-medium text-white transition-all duration-150 hover:bg-[#162718] active:scale-[0.985]"
            >
              Start {activeTest.code} Practice
              <ArrowRight className="h-3.5 w-3.5" strokeWidth={1.75} />
            </Link>
          </div>
        </section>
      </div>
    </WorkspaceShell>
  );
}
