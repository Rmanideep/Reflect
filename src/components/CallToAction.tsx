import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { AuthModalMode } from "@/components/AuthModal";
import { Reveal } from "@/components/Reveal";

export function CallToAction({
  onOpenAuth,
}: {
  onOpenAuth?: (mode: AuthModalMode) => void;
}) {
  return (
    <section id="get-started" className="py-16 sm:py-24">
      <div className="section-shell">
        <Reveal>
          <div className="glass mx-auto max-w-3xl rounded-[2rem] px-6 py-12 text-center sm:px-12">
          <h2 className="font-serif text-3xl leading-[1.08] font-normal tracking-tight text-ink sm:text-[2.75rem]">
            Get your psych eval today. Know what you are.
          </h2>
          <p className="mt-4 text-base leading-relaxed text-muted sm:text-[1.0625rem]">
            Practice across TAT, WAT, SRT, and SDT is free forever, and your first
            Full Psychological Evaluation with PDF report is free.
          </p>
          <div className="mt-8 flex justify-center">
            {onOpenAuth ? (
              <button
                type="button"
                onClick={() => onOpenAuth("signup")}
                className="btn-primary group focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
              >
                Get your psych eval today
                <ArrowRight
                  className="h-4 w-4 transition-transform duration-150 group-hover:translate-x-0.5"
                  strokeWidth={1.75}
                />
              </button>
            ) : (
              <Link
                href="/signup"
                className="btn-primary group"
              >
                Get your psych eval today
                <ArrowRight
                  className="h-4 w-4 transition-transform duration-150 group-hover:translate-x-0.5"
                  strokeWidth={1.75}
                />
              </Link>
            )}
          </div>
        </div>
        </Reveal>
      </div>
    </section>
  );
}
