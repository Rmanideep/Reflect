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
    <section id="pricing" className="py-20 sm:py-28">
      <div className="section-shell">
        <Reveal>
          <div className="max-w-2xl">
            <h2 className="type-section text-ink">
              Simple pricing. First evaluation is free.
            </h2>
            <p className="type-lede">
              Practise every SSB psychology test free without limits. Pay only when
              you want additional full cross-battery evaluations after your first
              free report.
            </p>
          </div>
        </Reveal>

        <Reveal delay={100}>
          <div className="mt-12 grid grid-cols-1 gap-6 lg:grid-cols-3">
            {/* Free Practice Plan */}
            <div className="glass flex flex-col justify-between rounded-[1.75rem] p-8 transition-all duration-300 hover:-translate-y-1 hover:shadow-md">
              <div>
                <div className="flex items-baseline justify-between gap-4">
                  <h3 className="type-card text-ink">
                    Practice Workspace
                  </h3>
                  <span className="type-price text-ink">
                    ₹0
                  </span>
                </div>
                <p className="mt-2 text-sm text-muted">
                  Unlimited timed and untimed SSB practice across all 4 tests.
                </p>

                <ul className="mt-6 space-y-3 border-t border-hairline pt-6 text-sm text-ink">
                  {[
                    "Fixed practice sets, matched to your gender",
                    "Each set balanced like the real test",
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
                    className="btn-secondary w-full"
                  >
                    Start practising free
                  </button>
                ) : (
                  <Link
                    href="/signup"
                    className="btn-secondary w-full"
                  >
                    Start practising free
                  </Link>
                )}
              </div>
            </div>

            {/* Pro Plan */}
            <div className="glass relative flex flex-col justify-between rounded-[1.75rem] border border-accent/30 p-8 transition-all duration-300 hover:-translate-y-1 hover:shadow-md">
              <span className="absolute -top-3 left-8 rounded-full bg-accent px-3 py-1 text-[11px] font-medium text-white">
                Best value
              </span>
              <div>
                <div className="flex items-baseline justify-between gap-4">
                  <h3 className="type-card text-ink">Pro</h3>
                  <div className="text-right">
                    <span className="type-price text-ink">₹249</span>
                    <p className="mt-1 text-xs tracking-tight text-muted">per month</p>
                  </div>
                </div>
                <p className="mt-2 text-sm text-muted">
                  Every practice set marked the same way as the full evaluation.
                </p>

                <ul className="mt-6 space-y-3 border-t border-hairline pt-6 text-sm text-ink">
                  {[
                    "Unlimited practice set analysis",
                    "Highlights, flags and how to improve",
                    "OLQ recurrence and a dashboard per test",
                    "3 full evaluations every month",
                  ].map((item) => (
                    <li key={item} className="flex items-start gap-2.5">
                      <Check className="mt-0.5 h-4 w-4 shrink-0 text-accent" strokeWidth={2} />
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
                    className="btn-secondary w-full"
                  >
                    Get Pro
                  </button>
                ) : (
                  <Link href="/signup" className="btn-secondary w-full">
                    Get Pro
                  </Link>
                )}
              </div>
            </div>

            {/* Full Evaluation Plan */}
            <div className="glass-tint flex flex-col justify-between rounded-[1.75rem] p-8 text-white transition-all duration-300 hover:-translate-y-1">
              <div>
                <div className="flex items-baseline justify-between gap-4">
                  <h3 className="type-card text-white">
                    Full Psych Evaluation
                  </h3>
                  <div className="text-right">
                    <span className="type-price text-white">
                      1st Free
                    </span>
                    <p className="mt-1 text-xs tracking-tight text-white/70">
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
                        className="mt-0.5 h-4 w-4 shrink-0 text-accent-mist"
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
                    className="group inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-full bg-white px-4 py-2.5 text-sm font-medium text-accent transition-colors hover:bg-white/90"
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
                    className="group inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-full bg-white px-4 py-2.5 text-sm font-medium text-accent transition-colors hover:bg-white/90"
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

