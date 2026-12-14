"use client";

import Link from "next/link";
import { ArrowRight, Check } from "lucide-react";
import { AuthModalMode } from "@/components/AuthModal";
import { Reveal } from "@/components/Reveal";

export function PricingSection({
  onOpenAuth,
}: {
  onOpenAuth?: (mode: AuthModalMode) => void;
}) {
  return (
    <section
      id="pricing"
      className="border-t border-hairline bg-subtle py-16 sm:py-24"
    >
      <div className="mx-auto max-w-7xl px-6 sm:px-10">
        <Reveal>
          <div className="max-w-2xl">
            <h2 className="font-serif text-3xl leading-[1.08] font-normal tracking-tight text-ink sm:text-[2.75rem]">
              Simple pricing. First evaluation is free.
            </h2>
            <p className="mt-4 text-base leading-relaxed text-muted sm:text-[1.0625rem]">
              Practise every SSB psychology test free without limits. Pay only when
              you want additional full cross-battery evaluations after your first
              free report.
            </p>
          </div>
        </Reveal>

        <Reveal delay={100}>
          <div className="mt-12 grid grid-cols-1 gap-6 lg:grid-cols-2">
            {/* Free Practice Plan */}
            <div className="flex flex-col justify-between border border-hairline bg-canvas p-8 transition-all duration-300 hover:-translate-y-1 hover:shadow-sm">
              <div>
                <div className="flex items-baseline justify-between gap-4">
                  <h3 className="font-serif text-2xl font-normal text-ink">
                    Practice Workspace
                  </h3>
                  <span className="font-mono text-2xl font-semibold text-ink">
                    ₹0
                  </span>
                </div>
                <p className="mt-2 text-sm text-muted">
                  Unlimited timed and untimed SSB practice across all 4 tests.
                </p>

                <ul className="mt-6 space-y-3 border-t border-hairline pt-6 text-sm text-ink">
                  {[
                    "52 TAT visual prompts + blank slide",
                    "300+ WAT words & 300+ SRT situations",
                    "Authentic SSB bell chimes & 15s page-turn gaps",
                    "Timed & untimed practice modes",
                  ].map((item) => (
                    <li key={item} className="flex items-start gap-2.5">
                      <Check
                        className="mt-0.5 h-4 w-4 shrink-0 text-accent"
                        strokeWidth={2}
                      />
                      <span className="text-muted">{item}</span>
                    </li>
                  ))}
                </ul>
              </div>

              <div className="mt-8">
                {onOpenAuth ? (
                  <button
                    type="button"
                    onClick={() => onOpenAuth("signup")}
                    className="inline-flex w-full items-center justify-center rounded-sm border border-hairline bg-canvas px-4 py-2.5 text-sm font-medium text-ink transition-colors hover:border-ink/30"
                  >
                    Start practising free
                  </button>
                ) : (
                  <Link
                    href="/signup"
                    className="inline-flex w-full items-center justify-center rounded-sm border border-hairline bg-canvas px-4 py-2.5 text-sm font-medium text-ink transition-colors hover:border-ink/30"
                  >
                    Start practising free
                  </Link>
                )}
              </div>
            </div>

            {/* Full Evaluation Plan */}
            <div className="flex flex-col justify-between border border-[#1f3522] bg-[#1f3522] p-8 text-white transition-all duration-300 hover:-translate-y-1 hover:shadow-md">
              <div>
                <div className="flex items-baseline justify-between gap-4">
                  <h3 className="font-serif text-2xl font-normal text-white">
                    Full Psych Evaluation
                  </h3>
                  <div className="text-right">
                    <span className="font-mono text-2xl font-semibold text-white">
                      1st Free
                    </span>
                    <p className="font-mono text-xs text-white/70">
                      then ₹199 / eval
                    </p>
                  </div>
                </div>
                <p className="mt-2 text-sm text-white/80">
                  Complete 4-test battery evaluation anchored in your own booklet and PIQ.
                </p>

                <ul className="mt-6 space-y-3 border-t border-white/15 pt-6 text-sm">
                  {[
                    "Live handwritten PDF booklet OCR extraction",
                    "Cross-test synthesis across TAT, WAT, SRT, SDT & PIQ",
                    "15-OLQ spider profile & 4-factor breakdown",
                    "Line-by-line Red / Amber / Green review + PDF report",
                  ].map((item) => (
                    <li key={item} className="flex items-start gap-2.5">
                      <Check
                        className="mt-0.5 h-4 w-4 shrink-0 text-emerald-300"
                        strokeWidth={2}
                      />
                      <span className="text-white/95">{item}</span>
                    </li>
                  ))}
                </ul>
              </div>

              <div className="mt-8">
                {onOpenAuth ? (
                  <button
                    type="button"
                    onClick={() => onOpenAuth("signup")}
                    className="group inline-flex w-full items-center justify-center gap-2 rounded-sm bg-white px-4 py-2.5 text-sm font-medium text-[#1f3522] transition-colors hover:bg-white/90"
                  >
                    Claim your free evaluation
                    <ArrowRight
                      className="h-4 w-4 transition-transform duration-150 group-hover:translate-x-0.5"
                      strokeWidth={1.75}
                    />
                  </button>
                ) : (
                  <Link
                    href="/signup"
                    className="group inline-flex w-full items-center justify-center gap-2 rounded-sm bg-white px-4 py-2.5 text-sm font-medium text-[#1f3522] transition-colors hover:bg-white/90"
                  >
                    Claim your free evaluation
                    <ArrowRight
                      className="h-4 w-4 transition-transform duration-150 group-hover:translate-x-0.5"
                      strokeWidth={1.75}
                    />
                  </Link>
                )}
              </div>
            </div>
          </div>
        </Reveal>
      </div>
    </section>
  );
}

