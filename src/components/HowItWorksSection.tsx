import { ArrowRight } from "lucide-react";
import { Reveal } from "@/components/Reveal";

const steps = [
  {
    step: "01",
    title: "Complete the battery",
    detail:
      "Take a fullscreen Evaluation with authentic SSB bell cues and 15-second page-turn intervals—then upload your handwritten PDF booklet for live OCR extraction, or type directly.",
  },
  {
    step: "02",
    title: "Cross-test & PIQ synthesis",
    detail:
      "Instead of judging one test in isolation, Reflect cross-checks TAT, WAT, SRT, SDT, and your PIQ profile—separating observed evidence from interpretation.",
  },
  {
    step: "03",
    title: "15-OLQ report & progress",
    detail:
      "Download a structured PDF report with your 15-OLQ spider graph, 4-factor breakdown, and line-by-line review, and track every attempt on your Dashboard.",
  },
];

export function HowItWorksSection() {
  return (
    <section
      id="how-it-works"
      className="border-t border-hairline bg-subtle py-16 sm:py-24"
    >
      <div className="mx-auto max-w-7xl px-6 sm:px-10">
        <Reveal>
          <div className="max-w-xl">
            <h2 className="font-serif text-3xl leading-[1.08] font-normal tracking-tight text-ink sm:text-[2.75rem]">
              From written response to clear reflection.
            </h2>
          </div>
        </Reveal>

        <Reveal delay={100}>
          <div className="mt-12 grid grid-cols-1 gap-8 md:grid-cols-3 md:gap-8">
            {steps.map((item, idx) => (
              <div
                key={item.step}
                className="group relative border border-hairline bg-canvas p-7 transition-all duration-300 hover:-translate-y-1 hover:border-accent/40 hover:shadow-sm"
              >
                <div className="flex items-center justify-between">
                  <span className="inline-flex h-8 w-8 items-center justify-center border border-accent/25 bg-accent/5 font-mono text-xs font-semibold text-accent transition-colors duration-200 group-hover:bg-accent group-hover:text-white">
                    {item.step}
                  </span>
                  {idx < steps.length - 1 && (
                    <ArrowRight
                      className="hidden h-4 w-4 text-muted/60 transition-transform duration-200 group-hover:translate-x-1 group-hover:text-accent md:block"
                      strokeWidth={1.75}
                    />
                  )}
                </div>
                <h3 className="mt-5 font-serif text-2xl font-normal tracking-tight text-ink">
                  {item.title}
                </h3>
                <p className="mt-3 text-[15px] leading-relaxed text-muted">
                  {item.detail}
                </p>
              </div>
            ))}
          </div>
        </Reveal>
      </div>
    </section>
  );
}
