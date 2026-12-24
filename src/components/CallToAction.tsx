import Link from "next/link";
import { AuthModalMode } from "@/components/AuthModal";
import { Reveal } from "@/components/Reveal";

export function CallToAction({
  onOpenAuth,
}: {
  onOpenAuth?: (mode: AuthModalMode) => void;
}) {
  return (
    <section id="get-started" className="py-16 sm:py-20 lg:py-24">
      <div className="section-shell">
        <Reveal>
          <div className="glass mx-auto max-w-3xl rounded-[2rem] px-6 py-12 text-center sm:px-12 sm:py-14">
          <h2 className="type-section text-ink">
            Start your first evaluation free.
          </h2>
          <p className="type-lede mx-auto">
            Practise TAT, WAT, SRT, SDT, GTO, and Personal Interview free. Claim
            your first full psychology evaluation with a downloadable PDF report.
          </p>
          <div className="mt-8 flex justify-center">
            {onOpenAuth ? (
              <button
                type="button"
                onClick={() => onOpenAuth("signup")}
                className="btn-primary min-h-12 px-7 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
              >
                Start free evaluation
              </button>
            ) : (
              <Link
                href="/signup"
                className="btn-primary min-h-12 px-7"
              >
                Start free evaluation
              </Link>
            )}
          </div>
        </div>
        </Reveal>
      </div>
    </section>
  );
}
