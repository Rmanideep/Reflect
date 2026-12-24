"use client";

import Link from "next/link";
import { ArrowRight, Check, Lock } from "lucide-react";
import { AuthModalMode } from "@/components/AuthModal";
import { Reveal } from "@/components/Reveal";
import { DEFAULT_PRICES, EVALUATION_FEATURES, FREE_EXCLUDED, FREE_INCLUDED, PRO_GROUPS } from "@/lib/plans";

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
              Practise every SSB test, interview and lecturette free. Go Pro for AI
              analysis on everything you practise, or buy single full evaluations
              after your free one.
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
                  Free practice across SSB tests, interview, and GTO.
                </p>

                <ul className="mt-6 space-y-3 border-t border-hairline pt-6 text-sm text-ink">
                  {FREE_INCLUDED.map((item) => (
                    <li key={item} className="flex items-start gap-2.5">
                      <Check
                        className="mt-0.5 h-4 w-4 shrink-0 text-accent"
                        strokeWidth={2}
                      />
                      <span className="text-muted">{item}</span>
                    </li>
                  ))}
                </ul>

                <p className="mt-6 text-[11px] font-medium uppercase tracking-[0.12em] text-muted">
                  Not included
                </p>
                <ul className="mt-3 space-y-2.5 text-sm">
                  {FREE_EXCLUDED.map((item) => (
                    <li key={item} className="flex items-start gap-2.5 text-muted">
                      <Lock className="mt-0.5 h-3.5 w-3.5 shrink-0 text-muted" strokeWidth={2} />
                      <span>{item}</span>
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
                    <span className="type-price text-ink">₹{DEFAULT_PRICES.pro}</span>
                    <p className="mt-1 text-xs tracking-tight text-muted">
                      {DEFAULT_PRICES.proDays} days · one-time
                    </p>
                  </div>
                </div>
                <p className="mt-2 text-sm text-muted">AI analysis on everything you practise.</p>

                <div className="mt-6 rounded-2xl bg-accent/10 px-4 py-3 text-sm text-ink">
                  <span className="font-semibold">{DEFAULT_PRICES.proEvaluations} full evaluations</span> included
                  in your {DEFAULT_PRICES.proDays}-day pass (worth ₹{DEFAULT_PRICES.proEvaluations * DEFAULT_PRICES.evaluation})
                </div>

                <p className="mt-6 text-[11px] font-medium uppercase tracking-[0.12em] text-muted">
                  Everything in Practice, plus
                </p>
                <div className="mt-3 space-y-4">
                  {PRO_GROUPS.map((group) => {
                    const Icon = group.icon;
                    return (
                      <div key={group.title}>
                        <p className="inline-flex items-center gap-2 text-sm font-medium text-ink">
                          <Icon className="h-4 w-4 text-accent" strokeWidth={1.85} />
                          {group.title}
                        </p>
                        <ul className="mt-2 space-y-2 text-sm">
                          {group.items.map((item) => (
                            <li key={item} className="flex items-start gap-2.5">
                              <Check className="mt-0.5 h-4 w-4 shrink-0 text-accent" strokeWidth={2} />
                              <span className="text-muted">{item}</span>
                            </li>
                          ))}
                        </ul>
                      </div>
                    );
                  })}
                </div>
              </div>

              <div className="mt-8">
                {onOpenAuth ? (
                  <button
                    type="button"
                    onClick={() => onOpenAuth("signup")}
                    className="btn-primary w-full"
                  >
                    Get Pro
                  </button>
                ) : (
                  <Link href="/signup" className="btn-primary w-full">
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
                      then ₹{DEFAULT_PRICES.evaluation} / eval
                    </p>
                  </div>
                </div>
                <p className="mt-2 text-sm text-white/80">
                  Complete 4-test battery evaluation anchored in your own booklet and PIQ.
                </p>

                <ul className="mt-6 space-y-3 border-t border-white/15 pt-6 text-sm">
                  {EVALUATION_FEATURES.map((item) => (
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

