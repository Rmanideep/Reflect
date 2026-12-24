import { Reveal } from "@/components/Reveal";

const steps = [
  {
    step: "01",
    title: "Complete the battery",
    detail:
      "Take a fullscreen Evaluation with authentic SSB bell cues and 15-second page-turn intervals, then upload your handwritten PDF booklet for live extraction or type directly.",
  },
  {
    step: "02",
    title: "Cross-test & PIQ synthesis",
    detail:
      "Instead of judging one test in isolation, Reflect cross-checks TAT, WAT, SRT, SDT, and your PIQ profile, separating observed evidence from interpretation.",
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
    <section id="how-it-works" className="py-16 sm:py-20 lg:py-24">
      <div className="section-shell">
        <Reveal>
          <div className="max-w-xl">
            <h2 className="type-section text-ink">
              From written response to clear reflection.
            </h2>
          </div>
        </Reveal>

        <Reveal delay={100}>
          <div className="mt-12 grid grid-cols-1 gap-8 md:grid-cols-3 md:gap-8">
            {steps.map((item) => (
              <div
                key={item.step}
                className="glass group relative rounded-[1.75rem] p-7 transition-all duration-300 hover:-translate-y-1 hover:shadow-md"
              >
                <span className="inline-flex h-8 w-8 items-center justify-center rounded-full border border-accent/25 bg-accent/5 font-mono text-xs font-semibold text-accent transition-colors duration-200 group-hover:bg-accent group-hover:text-white">
                  {item.step}
                </span>
                <h3 className="type-card mt-5 text-ink">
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
