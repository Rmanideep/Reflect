"use client";

import { useState } from "react";
import Link from "next/link";
import { ArrowUpRight } from "lucide-react";
import { Reveal } from "@/components/Reveal";

interface PsychologyTest {
  code: string;
  name: string;
  description: string;
  focus: string;
  signalExample: string;
  connectsWith: { code: string; reason: string }[];
  href: string;
}

const psychologyTests: PsychologyTest[] = [
  {
    code: "TAT",
    name: "Thematic Apperception Test",
    description:
      "Write structured stories from gender-specific visual cues and examine recurring themes and outcomes.",
    focus:
      "Includes separate male and female picture sets matched to your profile. Looks at how you frame the situation, initiate practical action, and resolve obstacles without unrealistic shortcuts.",
    signalExample: "“Broke the overdue task into three parts and assigned owners.”",
    connectsWith: [
      { code: "SRT", reason: "practical execution" },
      { code: "SDT", reason: "stated strengths" },
    ],
    href: "/tat-practice",
  },
  {
    code: "WAT",
    name: "Word Association Test",
    description:
      "Respond to timed word sequences and review clarity and framing across sets.",
    focus:
      "Examines natural expression, active agency vs. passive phrasing, and flags short lines where context is limited.",
    signalExample: "“DELAY — Early planning prevents last-minute delays.”",
    connectsWith: [
      { code: "TAT", reason: "recurring agency" },
      { code: "SRT", reason: "response speed & tone" },
    ],
    href: "/wat-practice",
  },
  {
    code: "SRT",
    name: "Situation Reaction Test",
    description:
      "Articulate practical responses to everyday dilemmas and evaluate consistency.",
    focus:
      "Reviews prioritisation under constraint, feasibility of steps taken, and responsibility in decision-making.",
    signalExample: "“Arranged local transport and updated the coordinator early.”",
    connectsWith: [
      { code: "TAT", reason: "problem framing" },
      { code: "WAT", reason: "action verbs" },
    ],
    href: "/srt-practice",
  },
  {
    code: "SDT",
    name: "Self Description Test",
    description:
      "Reflect across personal perspectives to compare self-view with response patterns.",
    focus:
      "Compares internal consistency across views from parents, teachers, peers, self, and future goals.",
    signalExample: "“Peers rely on me to stay calm during tight deadlines.”",
    connectsWith: [
      { code: "TAT", reason: "hero behaviour" },
      { code: "WAT", reason: "self-image alignment" },
    ],
    href: "/sdt-practice",
  },
];

export function TestsSection() {
  const [selectedCode, setSelectedCode] = useState<string>("TAT");
  const activeTest =
    psychologyTests.find((t) => t.code === selectedCode) || psychologyTests[0];

  return (
    <section id="about" className="py-16 sm:py-20 lg:py-24">
      <div className="section-shell">
        <Reveal>
          <div className="max-w-2xl">
            <h2 className="type-section text-ink">
              What each psych test is for.
            </h2>
            <p className="type-lede">
              Open a test to see what it surfaces — and which other test it is
              checked against.
            </p>
          </div>
        </Reveal>

        <Reveal delay={100}>
          <div className="glass mt-10 grid grid-cols-1 overflow-hidden rounded-[1.75rem] lg:grid-cols-12">
            <div className="divide-y divide-hairline lg:col-span-7 lg:border-r lg:border-white/40">
              {psychologyTests.map((test) => {
                const isSelected = test.code === selectedCode;
                return (
                  <button
                    key={test.code}
                    type="button"
                    onClick={() => setSelectedCode(test.code)}
                    className={`flex w-full items-start justify-between gap-4 border-l-2 p-6 text-left transition-all duration-150 sm:px-8 ${
                      isSelected
                        ? "border-l-accent bg-white/45"
                        : "border-l-transparent hover:bg-white/30"
                    }`}
                  >
                    <div>
                      <div className="flex items-baseline gap-3">
                        <span className="type-kicker text-accent">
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
              className="animate-fade-up flex flex-col justify-between bg-white/25 p-8 lg:col-span-5"
            >
              <div>
                <h3 className="font-serif text-2xl font-normal tracking-tight text-ink">
                  {activeTest.name}
                </h3>

                <p className="mt-3 text-sm leading-relaxed text-muted">
                  {activeTest.focus}
                </p>
                <Link
                  href={activeTest.href}
                  className="mt-4 inline-flex text-sm font-medium text-accent underline-offset-4 hover:underline"
                >
                  Read the {activeTest.code} practice guide
                </Link>

                <div className="mt-5 rounded-xl border border-hairline bg-white/60 px-4 py-3">
                  <p className="text-xs leading-relaxed text-ink">
                    {activeTest.signalExample}
                  </p>
                </div>
              </div>

              <div className="mt-8 border-t border-hairline pt-5">
                {/* Interactive Cross-Test Convergence Diagram */}
                <svg
                  viewBox="0 0 320 92"
                  className="mb-4 w-full"
                  role="img"
                  aria-label="Cross-test convergence diagram"
                >
                  {(
                    [
                      { code: "TAT", x: 34, y: 18 },
                      { code: "WAT", x: 34, y: 74 },
                      { code: "SRT", x: 286, y: 18 },
                      { code: "SDT", x: 286, y: 74 },
                    ] as const
                  ).map((node) => {
                    const isActive = activeTest.code === node.code;
                    const isLinked = activeTest.connectsWith.some(
                      (c) => c.code === node.code
                    );
                    const highlighted = isActive || isLinked;
                    return (
                      <g key={node.code}>
                        <line
                          x1={node.x}
                          y1={node.y}
                          x2={160}
                          y2={46}
                          stroke={highlighted ? "#1f3522" : "#e5e5e5"}
                          strokeWidth={isActive ? 2 : isLinked ? 1.5 : 1}
                          strokeDasharray={isLinked ? "4 3" : undefined}
                          className="transition-all duration-300"
                        />
                        <g
                          onClick={() => setSelectedCode(node.code)}
                          className="cursor-pointer"
                        >
                          <rect
                            x={node.x - 24}
                            y={node.y - 12}
                            width={48}
                            height={24}
                            rx={8}
                            fill={isActive ? "#1f3522" : "#ffffff"}
                            stroke={highlighted ? "#1f3522" : "#e5e5e5"}
                            strokeWidth={1.25}
                            className="transition-all duration-200"
                          />
                          <text
                            x={node.x}
                            y={node.y + 4}
                            textAnchor="middle"
                            fontSize={10}
                            fontFamily="var(--font-mono)"
                            fontWeight={600}
                            fill={isActive ? "#ffffff" : highlighted ? "#1f3522" : "#666666"}
                          >
                            {node.code}
                          </text>
                        </g>
                      </g>
                    );
                  })}
                  <rect
                    x={116}
                    y={30}
                    width={88}
                    height={32}
                    rx={8}
                    fill="#1f3522"
                  />
                  <text
                    x={160}
                    y={49}
                    textAnchor="middle"
                    fontSize={10}
                    fontFamily="var(--font-mono)"
                    fontWeight={600}
                    fill="#ffffff"
                  >
                    15 OLQs
                  </text>
                </svg>

                <div className="flex flex-wrap gap-2">
                  {activeTest.connectsWith.map((link) => (
                    <button
                      key={link.code}
                      type="button"
                      onClick={() => setSelectedCode(link.code)}
                      className="inline-flex items-center gap-1 rounded-full border border-white/70 bg-white/55 px-2.5 py-1 text-xs text-ink transition-colors hover:border-accent hover:text-accent"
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
