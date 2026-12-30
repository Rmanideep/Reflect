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
      "One test at a time, so the pattern never shows up",
      "Model stories that reward faking",
      "Tips that never quote your own sentences",
    ],
  },
  {
    name: "Coaching Institutes",
    tag: "High-cost evaluations",
    summary:
      "Charge steep fees for a single psychological review with slow turnaround.",
    points: [
      "One expensive sitting, then you wait",
      "Impressions that change with the instructor",
      "Hard to compare what you wrote last week with this week",
    ],
  },
  {
    name: "Reflect",
    tag: "Cross-battery evidence",
    highlighted: true,
    summary:
      "Your booklet and PIQ are read together. You keep every attempt.",
    points: [
      "Hall timing, including handwritten sheets",
      "Feedback tied to lines you actually wrote",
      "Practice, interview, and lecturette without changing tools",
    ],
  },
];

export function ComparisonSection() {
  return (
    <section id="why-reflect" className="py-16 sm:py-20 lg:py-24">
      <div className="section-shell">
        <Reveal>
          <div className="max-w-2xl">
            <h2 className="type-section text-ink">
              One test never tells the whole story.
            </h2>
            <p className="type-lede">
              In SSB psychology, assessors never judge you from a single story or
              word. Knowing your real pattern shouldn’t cost a fortune either.
            </p>
          </div>
        </Reveal>

        <Reveal delay={100}>
          <div className="mt-10 grid grid-cols-1 gap-6 lg:grid-cols-3">
            {columns.map((col) => (
              <div
                key={col.name}
                className={`flex flex-col justify-between rounded-[1.75rem] p-7 transition-all duration-300 hover:-translate-y-1 ${
                  col.highlighted
                    ? "glass-tint text-white"
                    : "glass hover:shadow-md"
                }`}
              >
              <div>
                <h3
                  className={`type-card ${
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
                          className="mt-1 h-4 w-4 shrink-0 text-accent-mist"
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
