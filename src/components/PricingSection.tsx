"use client";

import Link from "next/link";
import { Check } from "lucide-react";
import { AuthModalMode } from "@/components/AuthModal";
import { PricingCompareTable } from "@/components/PricingCompareTable";
import { Reveal } from "@/components/Reveal";
import { DEFAULT_PRICES, EVALUATION_FEATURES, FREE_INCLUDED, PRO_GROUPS } from "@/lib/plans";

export function PricingSection({
  onOpenAuth,
}: {
  onOpenAuth?: (mode: AuthModalMode) => void;
}) {
  const startFree = onOpenAuth ? (
    <button
      type="button"
      onClick={() => onOpenAuth("signup")}
      className="btn-secondary w-full border-ink/15 bg-white/80 hover:border-ink/30"
    >
      Start free
    </button>
  ) : (
    <Link
      href="/signup"
      className="btn-secondary w-full border-ink/15 bg-white/80 hover:border-ink/30"
    >
      Start free
    </Link>
  );

  const getPro = onOpenAuth ? (
    <button type="button" onClick={() => onOpenAuth("signup")} className="btn-primary w-full">
      Get Pro
    </button>
  ) : (
    <Link href="/signup" className="btn-primary w-full">
      Get Pro
    </Link>
  );

  const getEvaluation = onOpenAuth ? (
    <button
      type="button"
      onClick={() => onOpenAuth("signup")}
      className="btn-secondary w-full border-ink/15 bg-white/80 hover:border-ink/30"
    >
      Claim your first evaluation
    </button>
  ) : (
    <Link
      href="/signup"
      className="btn-secondary w-full border-ink/15 bg-white/80 hover:border-ink/30"
    >
      Claim your first evaluation
    </Link>
  );

  return (
    <section id="pricing" className="scroll-mt-24 py-16 sm:py-20 lg:py-24">
      <div className="section-shell">
        <Reveal>
          <div className="max-w-2xl">
            <h2 className="type-section text-ink">
              Practice is free. Analysis is Pro.
            </h2>
            <p className="type-lede">
              Practice, interview, lecturette, and your first evaluation are free.
            </p>
          </div>
        </Reveal>

        <Reveal delay={100}>
          <div className="mt-10 grid grid-cols-1 items-stretch gap-6 lg:grid-cols-2">
            <div className="glass flex flex-col justify-between rounded-[1.75rem] p-8">
              <div>
                <div className="flex items-baseline justify-between gap-4">
                  <h3 className="type-card text-ink">Free</h3>
                  <span className="type-price text-ink">₹0</span>
                </div>
                <p className="mt-2 text-sm leading-relaxed text-muted">
                  Everything is free, including 1 evaluation. Take Pro only if you need feedback.
                </p>

                <ul className="mt-6 space-y-3 border-t border-hairline pt-6 text-sm text-ink">
                  {FREE_INCLUDED.map((item) => (
                    <li key={item} className="flex items-start gap-2.5">
                      <Check
                        className="mt-0.5 h-4 w-4 shrink-0 text-accent"
                        strokeWidth={2}
                      />
                      <span>{item}</span>
                    </li>
                  ))}
                </ul>
              </div>

              <div className="mt-8">{startFree}</div>
            </div>

            <div className="glass relative flex flex-col justify-between rounded-[1.75rem] border border-accent/30 p-8">
              <div>
                <div className="flex items-baseline justify-between gap-4">
                  <h3 className="type-card text-ink">Pro</h3>
                  <div className="text-right">
                    <span className="type-price text-ink">₹{DEFAULT_PRICES.pro}</span>
                    <p className="mt-1 text-xs tracking-tight text-muted">
                      {DEFAULT_PRICES.proDays} days
                    </p>
                  </div>
                </div>
                <p className="mt-2 text-sm leading-relaxed text-muted">
                  Feedback on practice, interview, and lecturette.
                </p>

                <p className="mt-6 rounded-2xl bg-accent/10 px-4 py-3 text-sm leading-relaxed text-ink">
                  {DEFAULT_PRICES.proEvaluations} full evaluations included. Extra evaluations
                  are ₹{DEFAULT_PRICES.proExtraEvaluation} each, only if you have Pro.
                </p>

                <div className="mt-6 space-y-4">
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

              <div className="mt-8">{getPro}</div>
            </div>
          </div>

          <div className="mt-6 rounded-[1.75rem] border border-hairline bg-white/70 p-6 sm:p-8">
            <div className="flex flex-col gap-5 lg:flex-row lg:items-start lg:justify-between lg:gap-8">
              <div className="min-w-0 max-w-xl">
                <div className="flex items-baseline justify-between gap-4 lg:block">
                  <h3 className="font-serif text-xl font-normal text-ink">
                    Need another evaluation?
                  </h3>
                  <span className="type-price shrink-0 text-ink lg:hidden">
                    ₹{DEFAULT_PRICES.evaluation}
                  </span>
                </div>
                <p className="mt-1.5 text-sm leading-relaxed text-muted">
                  Your first evaluation is free. After that, 1 evaluation is ₹{DEFAULT_PRICES.evaluation}.
                  With Pro, extra evaluations are ₹{DEFAULT_PRICES.proExtraEvaluation} each.
                </p>
                <ul className="mt-3 space-y-1.5 text-sm text-muted">
                  {EVALUATION_FEATURES.map((item) => (
                    <li key={item} className="flex items-start gap-2">
                      <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-accent" strokeWidth={2} />
                      <span>{item}</span>
                    </li>
                  ))}
                </ul>
              </div>
              <div className="flex w-full shrink-0 flex-col gap-3 lg:w-64 lg:items-end">
                <span className="type-price hidden text-ink lg:block">
                  ₹{DEFAULT_PRICES.evaluation}
                </span>
                {getEvaluation}
              </div>
            </div>
          </div>

          <div className="mt-10">
            <h3 className="font-serif text-2xl font-normal text-ink">Compare in detail</h3>
            <p className="mt-1.5 mb-5 text-sm text-muted">
              Check means included. Dash means not in that plan. Limits and prices are written in the cell.
            </p>
            <PricingCompareTable />
          </div>
        </Reveal>
      </div>
    </section>
  );
}
