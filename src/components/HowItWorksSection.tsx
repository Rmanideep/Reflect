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
      <div className="mx-auto max-w-6xl px-6 sm:px-8">
        <Reveal>
          <div className="max-w-xl">
            <h2 className="font-serif text-3xl leading-[1.12] font-normal tracking-tight text-ink sm:text-[2.5rem]">
              From written response to clear reflection.
            </h2>
          </div>
        </Reveal>

        <Reveal delay={100}>
          <div className="mt-12 grid grid-cols-1 gap-8 border-t border-hairline pt-10 md:grid-cols-3 md:gap-10">
            {steps.map((item) => (
              <div
                key={item.step}
                className="group border-l border-hairline pl-6 transition-colors duration-200 hover:border-l-accent"
              >
                <span className="font-mono text-xs font-semibold text-accent">
                  {item.step}
                </span>
                <h3 className="mt-3 font-serif text-xl font-normal tracking-tight text-ink">
                  {item.title}
                </h3>
                <p className="mt-2.5 text-sm leading-relaxed text-muted">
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
