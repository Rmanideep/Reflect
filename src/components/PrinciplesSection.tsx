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
          <div className="grid grid-cols-1 gap-14 lg:grid-cols-12 lg:gap-12">
          <div className="lg:col-span-5">
            <h2 className="font-serif text-3xl leading-[1.08] font-normal tracking-tight text-ink sm:text-[2.75rem]">
              Built for honest self-review, not shortcuts.
            </h2>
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
