"use client";

import { useState } from "react";
import { Reveal } from "@/components/Reveal";

interface Stage {
  step: string;
  title: string;
  description: string;
  detail: string;
  chips: string[];
}

const stages: Stage[] = [
  {
    step: "01",
    title: "Complete the battery",
    description: "Write your responses across TAT, WAT, SRT, and SDT.",
    detail:
      "Take a full Evaluation across all four tests in sequence—or practise individual tests—under realistic SSB timing.",
    chips: ["TAT · 4m/story", "WAT · 15s/word", "SRT · 30s/situation", "SDT · 5 views"],
  },
  {
    step: "02",
    title: "Cross-test synthesis",
    description:
      "Evidence-based analysis links patterns across every test.",
    detail:
      "Instead of judging a single test in isolation, Reflect connects exact sentences across TAT, WAT, SRT, and SDT, separating Observation from Interpretation.",
    chips: ["Exact sentence quotes", "Observation vs. Interpretation", "Alternative views"],
  },
  {
    step: "03",
    title: "Know what you are",
    description: "See your real thinking patterns without coaching markups.",
    detail:
      "Inspect where your responses converge, where evidence is mixed or thin, and what to reflect on next—at a fraction of institute evaluation fees.",
    chips: ["Cross-test convergence", "Mixed-evidence flags", "Reflection prompts"],
  },
];

export function HowItWorksSection() {
  const [activeStep, setActiveStep] = useState("01");
  const activeStage = stages.find((s) => s.step === activeStep) || stages[0];

  return (
    <section
      id="how-it-works"
      className="border-t border-hairline bg-subtle py-16 sm:py-24"
    >
      <div className="mx-auto max-w-6xl px-6 sm:px-8">
        <Reveal>
          <div className="max-w-xl">
            <h2 className="font-serif text-3xl leading-[1.12] font-normal tracking-tight text-ink sm:text-[2.5rem]">
              From written response to clear reflection.
            </h2>
          </div>
        </Reveal>

        <Reveal delay={100}>
          <div className="mt-12 grid grid-cols-1 gap-10 lg:grid-cols-12">
            {/* Left: Vertical numbered step selector (varied layout, no repeated card grid) */}
            <div className="divide-y divide-hairline border-y border-hairline lg:col-span-5">
              {stages.map((stage) => {
                const isActive = stage.step === activeStep;
                return (
                  <button
                    key={stage.step}
                    type="button"
                    onClick={() => setActiveStep(stage.step)}
                    className={`flex w-full items-start gap-5 py-5 pr-4 text-left transition-colors duration-150 ${
                      isActive
                        ? "border-l-2 border-l-accent bg-canvas pl-4"
                        : "border-l-2 border-l-transparent pl-4 hover:bg-canvas/60"
                    }`}
                  >
                    <span className="mt-0.5 font-mono text-xs font-semibold text-accent">
                      {stage.step}
                    </span>
                    <div>
                      <h3 className="text-lg font-medium text-ink">
                        {stage.title}
                      </h3>
                      <p className="mt-1 text-sm leading-relaxed text-muted">
                        {stage.description}
                      </p>
                    </div>
                  </button>
                );
              })}
            </div>

            {/* Right: Active stage specification panel */}
            <div
              key={activeStage.step}
              className="animate-fade-up flex flex-col justify-between border border-hairline bg-canvas p-8 lg:col-span-7"
            >
              <div>
                <span className="font-mono text-xs font-semibold text-accent">
                  STAGE {activeStage.step}
                </span>
                <h3 className="mt-2 font-serif text-2xl font-normal tracking-tight text-ink">
                  {activeStage.title}
                </h3>
                <p className="mt-3 text-sm leading-relaxed text-muted">
                  {activeStage.detail}
                </p>
              </div>

              <div className="mt-8 border-t border-hairline pt-4 font-mono text-xs text-muted">
                {activeStage.chips.join("  ·  ")}
              </div>
            </div>
          </div>
        </Reveal>
      </div>
    </section>
  );
}
