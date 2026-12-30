"use client";

import Link from "next/link";
import { Check, Lock, Sparkles } from "lucide-react";
import { AuthModalMode } from "@/components/AuthModal";
import { PricingCompareTable } from "@/components/PricingCompareTable";
import { Reveal } from "@/components/Reveal";
import { DEFAULT_PRICES, EVALUATION_FEATURES, FREE_EXCLUDED, FREE_INCLUDED, PRO_GROUPS } from "@/lib/plans";

export function PricingSection({
  onOpenAuth,
}: {
  onOpenAuth?: (mode: AuthModalMode) => void;
}) {
  return (
    <section id="pricing" className="scroll-mt-24 py-16 sm:py-20 lg:py-24">
      <div className="section-shell">
        <Reveal>
          <div className="max-w-2xl">
            <h2 className="type-section text-ink">
              Practice is free. Analysis is Pro.
            </h2>
            <p className="type-lede">
              Sit the tests, interview, and lecturette without paying. Upgrade when
              you want the reading — or take the first full evaluation on us.
            </p>
          </div>
        </Reveal>

        <Reveal delay={100}>
          <div className="mt-10 grid grid-cols-1 items-stretch gap-6 lg:grid-cols-2">
            <div className="glass flex flex-col justify-between rounded-[1.75rem] p-8 transition-all duration-300 hover:-translate-y-1 hover:shadow-md">
              <div>
                <div className="flex items-baseline justify-between gap-4">
                  <h3 className="type-card text-ink">Practice</h3>
                  <span className="type-price text-ink">₹0</span>
                </div>
                <p className="mt-2 text-sm text-muted">
                  Hall practice, screening, interview, and lecturette — always free.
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
                    className="btn-secondary w-full border-ink/15 bg-white/80 hover:border-ink/30"
                  >
                    Start practising free
                  </button>
                ) : (
                  <Link
                    href="/signup"
                    className="btn-secondary w-full border-ink/15 bg-white/80 hover:border-ink/30"
                  >
                    Start practising free
                  </Link>
                )}
              </div>
            </div>

            <div className="glass relative flex flex-col justify-between rounded-[1.75rem] border-2 border-[#d4a024]/70 p-8 shadow-[0_24px_60px_rgb(31_53_34_/_0.16)] transition-all duration-300 hover:-translate-y-1">
              <span className="absolute -top-3 left-8 inline-flex items-center gap-1.5 rounded-full bg-[#d4a024] px-3 py-1 text-[11px] font-semibold text-[#121f14]">
                <Sparkles className="h-3 w-3" strokeWidth={2.25} />
                Recommended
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
                <p className="mt-2 text-sm text-muted">
                  Line-by-line feedback on psych, interview, and lecturette.
                </p>

                <div className="mt-6 rounded-2xl bg-[#d4a024]/12 px-4 py-3 text-sm text-ink">
                  <span className="font-semibold">
                    {DEFAULT_PRICES.proEvaluations} full evaluations
                  </span>{" "}
                  in {DEFAULT_PRICES.proDays} days. Further reports:{" "}
                  <span className="font-semibold">₹{DEFAULT_PRICES.proExtraEvaluation}</span>{" "}
                  each, only while Pro is active.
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
                <p className="mt-2.5 text-center text-[11px] text-muted">
                  One-time payment. No auto-renewal.
                </p>
              </div>
            </div>
          </div>

          <div className="mt-6 flex flex-col gap-4 rounded-[1.75rem] border border-hairline bg-white/70 p-6 sm:flex-row sm:items-center sm:justify-between sm:p-7">
            <div className="max-w-xl">
              <h3 className="font-serif text-xl font-normal text-ink">
                Need another full evaluation?
              </h3>
              <p className="mt-1.5 text-sm leading-relaxed text-muted">
                First report is free. After that, ₹{DEFAULT_PRICES.evaluation} without Pro,
                or ₹{DEFAULT_PRICES.proExtraEvaluation} while Pro is active. One credit is
                one sitting: booklet, PIQ, colour-coded PDF.
              </p>
              <ul className="mt-3 hidden space-y-1.5 text-sm text-muted sm:block">
                {EVALUATION_FEATURES.map((item) => (
                  <li key={item} className="flex items-start gap-2">
                    <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-accent" strokeWidth={2} />
                    <span>{item}</span>
                  </li>
                ))}
              </ul>
            </div>
            <div className="w-full shrink-0 sm:w-56">
              {onOpenAuth ? (
                <button
                  type="button"
                  onClick={() => onOpenAuth("signup")}
                  className="btn-secondary w-full border-ink/15 bg-white/80 hover:border-ink/30"
                >
                  Claim your free evaluation
                </button>
              ) : (
                <Link
                  href="/signup"
                  className="btn-secondary w-full border-ink/15 bg-white/80 hover:border-ink/30"
                >
                  Claim your free evaluation
                </Link>
              )}
            </div>
          </div>

          <div className="mt-10">
            <h3 className="font-serif text-2xl font-normal text-ink">Compare in detail</h3>
            <p className="mt-1.5 mb-5 text-sm text-muted">
              Check means included. Dash means not in that option. Limits and add-on
              prices are written in the cell.
            </p>
            <PricingCompareTable />
          </div>
        </Reveal>
      </div>
    </section>
  );
}
