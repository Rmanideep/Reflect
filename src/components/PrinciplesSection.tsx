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

export function PrinciplesSection() {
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

              {/* Clean 4-Factor OLQ Profile SVG Diagram */}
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
                    aria-label="Four factor OLQ radar diagram"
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

                    {/* Candidate profile polygon */}
                    <polygon
                      points="90,34 146,90 90,136 44,90"
                      fill="#1f3522"
                      fillOpacity="0.14"
                      stroke="#1f3522"
                      strokeWidth={2}
                    />
                    {[
                      [90, 34],
                      [146, 90],
                      [90, 136],
                      [44, 90],
                    ].map(([cx, cy], idx) => (
                      <circle
                        key={idx}
                        cx={cx}
                        cy={cy}
                        r={3.5}
                        fill="#1f3522"
                      />
                    ))}

                    <text x="90" y="14" textAnchor="middle" fontSize="9" fontFamily="var(--font-mono)" fill="#171717">
                      Planning
                    </text>
                    <text x="164" y="93" textAnchor="start" fontSize="9" fontFamily="var(--font-mono)" fill="#171717">
                      Social
                    </text>
                    <text x="90" y="172" textAnchor="middle" fontSize="9" fontFamily="var(--font-mono)" fill="#171717">
                      Effective
                    </text>
                    <text x="16" y="93" textAnchor="end" fontSize="9" fontFamily="var(--font-mono)" fill="#171717">
                      Dynamic
                    </text>
                  </svg>

                  <div className="w-full space-y-3 text-xs">
                    {[
                      { label: "Planning & Org.", width: "w-4/5", val: "Strong" },
                      { label: "Social Adjustment", width: "w-3/4", val: "Clear" },
                      { label: "Social Effectiveness", width: "w-2/3", val: "Steady" },
                      { label: "Dynamic", width: "w-3/5", val: "Develop" },
                    ].map((row) => (
                      <div key={row.label}>
                        <div className="flex justify-between">
                          <span className="text-ink">{row.label}</span>
                          <span className="font-mono text-[11px] text-muted">
                            {row.val}
                          </span>
                        </div>
                        <div className="mt-1 h-1.5 w-full bg-canvas">
                          <div className={`h-full bg-accent ${row.width}`} />
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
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
