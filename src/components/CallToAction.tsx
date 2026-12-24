import Link from "next/link";
import { AuthModalMode } from "@/components/AuthModal";
import { Reveal } from "@/components/Reveal";

export function CallToAction({
  onOpenAuth,
}: {
  onOpenAuth?: (mode: AuthModalMode) => void;
}) {
  return (
    <section id="get-started" className="py-20 sm:py-28">
      <div className="section-shell">
        <Reveal>
          <div className="glass mx-auto max-w-3xl rounded-[2rem] px-6 py-12 text-center sm:px-12">
          <h2 className="type-section text-ink">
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
                className="btn-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
              >
                Get your psych eval today
              </button>
            ) : (
              <Link
                href="/signup"
                className="btn-primary"
              >
                Get your psych eval today
              </Link>
            )}
          </div>
        </div>
        </Reveal>
      </div>
    </section>
  );
}
