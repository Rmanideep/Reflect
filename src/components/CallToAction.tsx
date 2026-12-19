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
    <section id="get-started" className="pt-4 pb-24 sm:pt-8 sm:pb-32">
      <div className="section-shell">
        <Reveal>
          <div className="glass mx-auto max-w-3xl rounded-3xl px-6 py-14 text-center sm:px-12 sm:py-16">
          <h2 className="type-section mx-auto text-ink">
            Get your psych eval today. Know what you are.
          </h2>
          <p className="type-lede mx-auto">
            Practice across TAT, WAT, SRT, and SDT is free forever, and your first
            Full Psychological Evaluation with PDF report is free.
          </p>
          <div className="mt-8 flex justify-center">
            {onOpenAuth ? (
              <button
                type="button"
                onClick={() => onOpenAuth("signup")}
                className="btn-primary group"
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
