"use client";

import { useState } from "react";
import { Reveal } from "@/components/Reveal";

interface Principle {
  title: string;
  description: string;
}

const principles: Principle[] = [
  {
    title: "Cross-test evidence, not single-test guesses",
    description:
      "A single test separately can’t give enough insight to do well. Every pattern is checked across your battery and linked back to your exact words.",
  },
  {
    title: "Reflection, not coaching to fake",
    description:
      "No memorised answers or overpriced coaching scripts—built for clarity, self-awareness, and honest self-review.",
  },
  {
    title: "No false precision",
    description:
      "No arbitrary OLQ scores, personality labels, or unsupported numerical ratings.",
  },
  {
    title: "Uncertainty is acceptable",
    description:
      "Clear separation between observed content, cross-test patterns, and alternative explanations.",
  },
];

type FactorKey = "planning" | "social" | "effective" | "dynamic";

const FACTORS: {
  key: FactorKey;
  shortLabel: string;
  label: string;
  val: string;
  width: string;
  olqs: string;
  x: number;
  y: number;
  labelX: number;
  labelY: number;
  anchor: "middle" | "start" | "end";
}[] = [
  {
    key: "planning",
    shortLabel: "Planning",
    label: "Planning & Org.",
    val: "Strong",
    width: "w-4/5",
    olqs: "Effective Intelligence · Reasoning · Organising · Expression",
    x: 90,
    y: 34,
    labelX: 90,
    labelY: 14,
    anchor: "middle",
  },
  {
    key: "social",
    shortLabel: "Social",
    label: "Social Adjustment",
    val: "Clear",
    width: "w-3/4",
    olqs: "Social Adaptability · Cooperation · Sense of Responsibility",
    x: 146,
    y: 90,
    labelX: 164,
    labelY: 93,
    anchor: "start",
  },
  {
    key: "effective",
    shortLabel: "Effective",
    label: "Social Effectiveness",
    val: "Steady",
    width: "w-2/3",
    olqs: "Initiative · Self-Confidence · Speed of Decision · Liveliness",
    x: 90,
    y: 136,
    labelX: 90,
    labelY: 172,
    anchor: "middle",
  },
  {
    key: "dynamic",
    shortLabel: "Dynamic",
    label: "Dynamic",
    val: "Develop",
    width: "w-3/5",
    olqs: "Determination · Courage · Stamina",
    x: 44,
    y: 90,
    labelX: 16,
    labelY: 93,
    anchor: "end",
  },
];

export function PrinciplesSection() {
  const [activeFactor, setActiveFactor] = useState<FactorKey | null>(null);
  const selected = FACTORS.find((f) => f.key === activeFactor) || FACTORS[0];

  return (
    <section
      id="principles"
      className="border-t border-hairline bg-canvas py-16 sm:py-24"
    >
      <div className="mx-auto max-w-7xl px-6 sm:px-10">
        <Reveal>
          <div className="grid grid-cols-1 items-start gap-14 lg:grid-cols-12 lg:gap-12">
            <div className="lg:col-span-5">
              <h2 className="font-serif text-3xl leading-[1.08] font-normal tracking-tight text-ink sm:text-[2.75rem]">
                Built for honest self-review, not shortcuts.
              </h2>

              {/* Interactive 4-Factor OLQ Profile SVG Diagram */}
              <div className="mt-8 border border-hairline bg-subtle p-6">
                <div className="flex items-center justify-between border-b border-hairline pb-3">
                  <span className="font-mono text-[11px] font-medium text-ink">
                    4-Factor OLQ Profile
                  </span>
                  <span className="font-mono text-[11px] text-accent">
                    Sample Report
                  </span>
                </div>

                <div className="mt-4 flex flex-col items-center gap-6 sm:flex-row">
                  <svg
                    viewBox="0 0 180 180"
                    className="h-44 w-44 shrink-0"
                    role="img"
                    aria-label="Interactive four factor OLQ radar diagram"
                  >
                    {/* Concentric reference rings */}
                    {[24, 46, 68].map((r) => (
                      <polygon
                        key={r}
                        points={`90,${90 - r} ${90 + r},90 90,${90 + r} ${90 - r},90`}
                        fill="none"
                        stroke="#e5e5e5"
                        strokeWidth={1}
                      />
                    ))}
                    {/* Axes */}
                    <line x1="90" y1="22" x2="90" y2="158" stroke="#e5e5e5" strokeWidth={1} />
                    <line x1="22" y1="90" x2="158" y2="90" stroke="#e5e5e5" strokeWidth={1} />

                    {/* Highlighted axis line on hover/select */}
                    {activeFactor && (
                      <line
                        x1="90"
                        y1="90"
                        x2={selected.x}
                        y2={selected.y}
                        stroke="#1f3522"
                        strokeWidth={2}
                      />
                    )}

                    {/* Candidate profile polygon */}
                    <polygon
                      points="90,34 146,90 90,136 44,90"
                      fill="#1f3522"
                      fillOpacity={activeFactor ? 0.2 : 0.14}
                      stroke="#1f3522"
                      strokeWidth={2}
                      className="transition-all duration-200"
                    />

                    {FACTORS.map((f) => {
                      const isActive = activeFactor === f.key;
                      return (
                        <g
                          key={f.key}
                          onMouseEnter={() => setActiveFactor(f.key)}
                          onMouseLeave={() => setActiveFactor(null)}
                          onClick={() =>
                            setActiveFactor((prev) => (prev === f.key ? null : f.key))
                          }
                          className="cursor-pointer"
                        >
                          <circle
                            cx={f.x}
                            cy={f.y}
                            r={isActive ? 5.5 : 3.5}
                            fill={isActive ? "#1f3522" : "#1f3522"}
                            stroke="#ffffff"
                            strokeWidth={isActive ? 1.5 : 0}
                            className="transition-all duration-150"
                          />
                          <text
                            x={f.labelX}
                            y={f.labelY}
                            textAnchor={f.anchor}
                            fontSize="9"
                            fontFamily="var(--font-mono)"
                            fontWeight={isActive ? 700 : 500}
                            fill={isActive ? "#1f3522" : "#171717"}
                          >
                            {f.shortLabel}
                          </text>
                        </g>
                      );
                    })}
                  </svg>

                  <div className="w-full space-y-2.5 text-xs">
                    {FACTORS.map((row) => {
                      const isActive = activeFactor === row.key;
                      return (
                        <button
                          key={row.key}
                          type="button"
                          onMouseEnter={() => setActiveFactor(row.key)}
                          onMouseLeave={() => setActiveFactor(null)}
                          onClick={() =>
                            setActiveFactor((prev) => (prev === row.key ? null : row.key))
                          }
                          className={`block w-full rounded-sm p-1.5 text-left transition-colors ${
                            isActive ? "bg-canvas" : "hover:bg-canvas/60"
                          }`}
                        >
                          <div className="flex justify-between">
                            <span className={isActive ? "font-medium text-accent" : "text-ink"}>
                              {row.label}
                            </span>
                            <span className="font-mono text-[11px] text-muted">
                              {row.val}
                            </span>
                          </div>
                          <div className="mt-1 h-1.5 w-full bg-canvas">
                            <div
                              className={`h-full bg-accent transition-all duration-200 ${row.width}`}
                            />
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <p className="mt-4 border-t border-hairline pt-3 text-xs text-muted">
                  <span className="font-medium text-ink">{selected.label}:</span>{" "}
                  {selected.olqs}
                </p>
              </div>
            </div>

            <div className="border-t border-hairline lg:col-span-7">
              {principles.map((item) => (
                <div
                  key={item.title}
                  className="border-b border-hairline py-6 transition-colors duration-150 hover:bg-subtle/50 sm:px-3"
                >
                  <h3 className="text-base font-medium text-ink">{item.title}</h3>
                  <p className="mt-1.5 text-base leading-relaxed text-muted">
                    {item.description}
                  </p>
                </div>
              ))}
            </div>
          </div>
        </Reveal>
      </div>
    </section>
  );
}
