import { Check, Minus } from "lucide-react";
import { Reveal } from "@/components/Reveal";

interface ComparisonColumn {
  name: string;
  tag: string;
  summary: string;
  highlighted?: boolean;
  points: string[];
}

const columns: ComparisonColumn[] = [
  {
    name: "Generic Prep Websites",
    tag: "Single-test silos",
    summary:
      "Treat TAT, WAT, SRT, and SDT as isolated quizzes with memorised sample answers.",
    points: [
      "Evaluates one test separately—misses patterns across your battery",
      "Generic model stories that encourage faking rather than clarity",
      "Surface-level tips without linking back to your own sentences",
    ],
  },
  {
    name: "Coaching Institutes",
    tag: "High-cost evaluations",
    summary:
      "Charge steep fees for a single psychological review with slow turnaround.",
    points: [
      "Expensive per-evaluation pricing for one-off feedback",
      "Subjective impressions that vary by instructor",
      "Hard to revisit or compare across repeated practice sessions",
    ],
  },
  {
    name: "Reflect",
    tag: "Cross-battery evidence",
    highlighted: true,
    summary:
      "Analyses your handwritten or typed responses across all four tests and your PIQ together.",
    points: [
      "Live handwritten booklet OCR + timed SSB projector battery",
      "Cross-references TAT, WAT, SRT, SDT & PIQ into 15 OLQs",
      "Downloadable PDF report with line-by-line Red/Amber/Green review",
    ],
  },
];

export function ComparisonSection() {
  return (
    <section
      id="why-reflect"
      className="border-t border-hairline bg-subtle py-16 sm:py-24"
    >
      <div className="mx-auto max-w-6xl px-6 sm:px-8">
        <Reveal>
          <div className="max-w-2xl">
            <h2 className="font-serif text-3xl leading-[1.12] font-normal tracking-tight text-ink sm:text-[2.5rem]">
              One test never tells the whole story. Knowing yourself shouldn’t cost a fortune.
            </h2>
            <p className="mt-4 text-base leading-relaxed text-muted">
              In SSB psychology, assessors never judge you from a single isolated
              story or word. Neither should your preparation.
            </p>
          </div>
        </Reveal>

        <Reveal delay={100}>
          <div className="mt-12 grid grid-cols-1 gap-6 lg:grid-cols-3">
            {columns.map((col) => (
              <div
                key={col.name}
                className={`flex flex-col justify-between border p-7 transition-all duration-200 ${
                  col.highlighted
                    ? "border-[#1f3522] bg-[#1f3522] text-white shadow-sm"
                    : "border-hairline bg-canvas/70 hover:border-ink/20 hover:bg-canvas"
                }`}
              >
              <div>
                <div className="flex items-center justify-between gap-2">
                  <span
                    className={`font-mono text-[11px] font-semibold tracking-[0.12em] uppercase ${
                      col.highlighted ? "text-white/75" : "text-muted"
                    }`}
                  >
                    {col.tag}
                  </span>
                </div>

                <h3
                  className={`mt-3 font-serif text-2xl font-normal tracking-tight ${
                    col.highlighted ? "text-white" : "text-ink"
                  }`}
                >
                  {col.name}
                </h3>

                <p
                  className={`mt-2.5 text-sm leading-relaxed ${
                    col.highlighted ? "text-white/80" : "text-muted"
                  }`}
                >
                  {col.summary}
                </p>

                <ul
                  className={`mt-6 space-y-3 border-t pt-6 ${
                    col.highlighted ? "border-white/15" : "border-hairline"
                  }`}
                >
                  {col.points.map((point) => (
                    <li
                      key={point}
                      className="flex items-start gap-2.5 text-sm leading-relaxed"
                    >
                      {col.highlighted ? (
                        <Check
                          className="mt-1 h-4 w-4 shrink-0 text-emerald-300"
                          strokeWidth={2}
                        />
                      ) : (
                        <Minus
                          className="mt-1 h-4 w-4 shrink-0 text-muted"
                          strokeWidth={1.75}
                        />
                      )}
                      <span className={col.highlighted ? "text-white/95" : "text-muted"}>
                        {point}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            </div>
            ))}
          </div>
        </Reveal>
      </div>
    </section>
  );
}
