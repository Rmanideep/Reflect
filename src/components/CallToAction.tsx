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
    <section
      id="get-started"
      className="border-t border-hairline bg-subtle py-16 sm:py-24"
    >
      <div className="mx-auto max-w-6xl px-6 sm:px-8">
        <Reveal>
          <div className="mx-auto max-w-2xl text-center">
          <h2 className="font-serif text-3xl leading-[1.12] font-normal tracking-tight text-ink sm:text-[2.5rem]">
            Get your psych eval today. Know what you are.
          </h2>
          <p className="mt-4 text-base leading-relaxed text-muted">
            Skip isolated single-test quizzes and overpriced coaching reviews.
            Complete your battery and receive an evidence-backed report anchored in
            your own words.
          </p>
          <div className="mt-8 flex justify-center">
            {onOpenAuth ? (
              <button
                type="button"
                onClick={() => onOpenAuth("signup")}
                className="group inline-flex items-center gap-2 rounded-sm bg-accent px-5 py-3 text-sm font-medium text-white transition-all duration-150 hover:bg-accent-hover active:scale-[0.985] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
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
                className="group inline-flex items-center gap-2 rounded-sm bg-accent px-5 py-3 text-sm font-medium text-white transition-all duration-150 hover:bg-accent-hover active:scale-[0.985]"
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
