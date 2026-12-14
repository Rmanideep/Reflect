"use client";

import { useState } from "react";
import { ArrowUpRight } from "lucide-react";
import { Reveal } from "@/components/Reveal";

interface PsychologyTest {
  code: string;
  name: string;
  format: string;
  description: string;
  focus: string;
  signalExample: string;
  connectsWith: { code: string; reason: string }[];
}

const psychologyTests: PsychologyTest[] = [
  {
    code: "TAT",
    name: "Thematic Apperception Test",
    format: "Visual story prompts · 4 min each",
    description:
      "Write structured stories from visual cues and examine recurring themes and outcomes.",
    focus:
      "Looks at how you frame the situation, initiate practical action, and resolve obstacles without unrealistic shortcuts.",
    signalExample: "“Broke the overdue task into three parts and assigned owners.”",
    connectsWith: [
      { code: "SRT", reason: "practical execution" },
      { code: "SDT", reason: "stated strengths" },
    ],
  },
  {
    code: "WAT",
    name: "Word Association Test",
    format: "Timed words · 15 sec each",
    description:
      "Respond to timed word sequences and review clarity and framing across sets.",
    focus:
      "Examines natural expression, active agency vs. passive phrasing, and flags short lines where context is limited.",
    signalExample: "“DELAY — Early planning prevents last-minute delays.”",
    connectsWith: [
      { code: "TAT", reason: "recurring agency" },
      { code: "SRT", reason: "response speed & tone" },
    ],
  },
  {
    code: "SRT",
    name: "Situation Reaction Test",
    format: "Practical dilemmas · 30 sec each",
    description:
      "Articulate practical responses to everyday dilemmas and evaluate consistency.",
    focus:
      "Reviews prioritisation under constraint, feasibility of steps taken, and responsibility in decision-making.",
    signalExample: "“Arranged local transport and updated the coordinator early.”",
    connectsWith: [
      { code: "TAT", reason: "problem framing" },
      { code: "WAT", reason: "action verbs" },
    ],
  },
  {
    code: "SDT",
    name: "Self Description Test",
    format: "5 structured perspectives · 15 min",
    description:
      "Reflect across personal perspectives to compare self-view with response patterns.",
    focus:
      "Compares internal consistency across views from parents, teachers, peers, self, and future goals.",
    signalExample: "“Peers rely on me to stay calm during tight deadlines.”",
    connectsWith: [
      { code: "TAT", reason: "hero behaviour" },
      { code: "WAT", reason: "self-image alignment" },
    ],
  },
];

export function TestsSection() {
  const [selectedCode, setSelectedCode] = useState<string>("TAT");
  const activeTest =
    psychologyTests.find((t) => t.code === selectedCode) || psychologyTests[0];

  return (
    <section
      id="about"
      className="border-t border-hairline bg-canvas py-16 sm:py-24"
    >
      <div className="mx-auto max-w-6xl px-6 sm:px-8">
        <Reveal>
          <div className="max-w-2xl">
            <h2 className="font-serif text-3xl leading-[1.12] font-normal tracking-tight text-ink sm:text-[2.5rem]">
              Four tests, analysed together—never in isolation.
            </h2>
            <p className="mt-3 text-base leading-relaxed text-muted">
              Each test captures a different angle of how you think. Reflect connects
              recurring habits across all four so your evaluation reflects the real
              pattern, not a one-off guess.
            </p>
          </div>
        </Reveal>

        <Reveal delay={100}>
          <div className="mt-12 grid grid-cols-1 border border-hairline lg:grid-cols-12">
            <div className="divide-y divide-hairline lg:col-span-7 lg:border-r lg:border-hairline">
              {psychologyTests.map((test) => {
                const isSelected = test.code === selectedCode;
                return (
                  <button
                    key={test.code}
                    type="button"
                    onClick={() => setSelectedCode(test.code)}
                    className={`flex w-full items-start justify-between gap-4 border-l-2 p-6 text-left transition-all duration-150 sm:px-8 ${
                      isSelected
                        ? "border-l-accent bg-subtle"
                        : "border-l-transparent bg-canvas hover:bg-subtle/60"
                    }`}
                  >
                    <div>
                      <div className="flex items-baseline gap-3">
                        <span className="text-xs font-semibold tracking-[0.14em] text-accent uppercase">
                          {test.code}
                        </span>
                        <h3 className="text-base font-medium text-ink sm:text-lg">
                          {test.name}
                        </h3>
                      </div>
                      <p className="mt-1.5 text-sm leading-relaxed text-muted">
                        {test.description}
                      </p>
                    </div>
                  </button>
                );
              })}
            </div>

            <div
              key={activeTest.code}
              className="animate-fade-up flex flex-col justify-between bg-subtle/50 p-8 lg:col-span-5"
            >
              <div>
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold tracking-[0.14em] text-accent uppercase">
                    {activeTest.code} Focus
                  </span>
                  <span className="text-xs text-muted">{activeTest.format}</span>
                </div>

                <h3 className="mt-4 font-serif text-2xl font-normal tracking-tight text-ink">
                  {activeTest.name}
                </h3>

                <p className="mt-3 text-sm leading-relaxed text-muted">
                  {activeTest.focus}
                </p>

                <div className="mt-5 border-l-2 border-accent/40 bg-canvas px-4 py-3">
                  <p className="text-[11px] font-medium tracking-[0.1em] text-muted uppercase">
                    Captured Signal
                  </p>
                  <p className="mt-1 text-xs leading-relaxed text-ink">
                    {activeTest.signalExample}
                  </p>
                </div>
              </div>

              <div className="mt-8 border-t border-hairline pt-5">
                <p className="text-[11px] font-medium tracking-[0.1em] text-muted uppercase">
                  Cross-links with
                </p>
                <div className="mt-2.5 flex flex-wrap gap-2">
                  {activeTest.connectsWith.map((link) => (
                    <button
                      key={link.code}
                      type="button"
                      onClick={() => setSelectedCode(link.code)}
                      className="inline-flex items-center gap-1 border border-hairline bg-canvas px-2.5 py-1 text-xs text-ink transition-colors hover:border-accent hover:text-accent"
                    >
                      <span className="font-semibold text-accent">{link.code}</span>
                      <span className="text-muted">· {link.reason}</span>
                      <ArrowUpRight className="h-3 w-3 text-muted" />
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </Reveal>
      </div>
    </section>
  );
}
