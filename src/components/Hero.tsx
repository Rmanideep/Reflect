"use client";

import Link from "next/link";
import { AlertCircle, ArrowRight, Check } from "lucide-react";
import { AuthModalMode } from "@/components/AuthModal";

export function Hero({
  onOpenAuth,
}: {
  onOpenAuth?: (mode: AuthModalMode) => void;
}) {
  return (
    <section className="mx-auto max-w-6xl px-6 pt-12 pb-20 sm:px-8 sm:pt-16 sm:pb-24">
      <div className="grid grid-cols-1 items-center gap-12 lg:grid-cols-12 lg:gap-12">
        {/* Left: Original Content */}
        <div className="animate-fade-up lg:col-span-6">
          <h1 className="font-serif text-4xl leading-[1.06] font-normal tracking-tight text-ink sm:text-[3.5rem]">
            You are what you think you are.
          </h1>

          <p className="mt-5 max-w-xl text-base leading-relaxed text-muted sm:text-lg">
            A single test in isolation never tells the full story. Reflect
            runs evidence-based analysis{" "}
            <span className="font-medium text-ink">across</span> TAT, WAT, SRT,
            and SDT together—giving you deep psychological clarity without
            expensive coaching fees.
          </p>

          <div className="mt-8 flex flex-wrap items-center gap-3.5 sm:mt-10">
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

            <a
              href="#why-reflect"
              className="text-sm font-medium text-ink underline decoration-hairline underline-offset-4 transition-colors hover:text-accent hover:decoration-accent"
            >
              Why single tests fall short
            </a>
          </div>

          <p className="mt-4 text-xs text-muted">
            Full 4-test battery synthesis · Know what you are, backed by your own words.
          </p>
        </div>

        {/* Right: Clean Visual Booklet + Checked Answer Composition */}
        <div className="animate-fade-up relative lg:col-span-6">
          <div className="relative rounded-sm border border-hairline bg-subtle p-6 sm:p-8">
            {/* Subtle TAT Slide Card */}
            <div className="mb-4 flex items-center justify-between border border-hairline bg-canvas px-4 py-2.5">
              <div className="flex items-center gap-3">
                <div className="flex h-9 w-12 items-center justify-center border border-hairline bg-subtle">
                  <div className="flex items-end gap-1">
                    <span className="h-4 w-1.5 rounded-t-full bg-ink/25" />
                    <span className="h-5 w-1.5 rounded-t-full bg-ink/35" />
                  </div>
                </div>
                <div>
                  <p className="font-mono text-[10px] tracking-[0.12em] text-muted uppercase">
                    TAT · Slide 04
                  </p>
                  <p className="text-xs text-ink">
                    Two teammates reviewing an overdue plan
                  </p>
                </div>
              </div>
              <span className="font-mono text-[11px] font-medium text-accent">
                Checked
              </span>
            </div>

            {/* Main Booklet Story Card */}
            <div className="border border-hairline bg-canvas p-5 shadow-[0_2px_8px_rgba(0,0,0,0.04)] sm:p-6">
              <div className="flex items-center justify-between border-b border-hairline pb-3">
                <span className="font-mono text-[10px] tracking-[0.12em] text-muted uppercase">
                  Your Story · Booklet OCR
                </span>
                <span className="font-mono text-[10px] text-muted">
                  4m 00s
                </span>
              </div>

              <div className="mt-4 space-y-2 text-sm leading-relaxed text-ink">
                <p>
                  Asha noticed her teammate was overwhelmed before the deadline.{" "}
                  <span className="bg-accent/10 px-1 underline decoration-accent/60 underline-offset-4">
                    She broke the pending work into three sections, took the
                    data charts
                  </span>
                  , and coordinated the final review.{" "}
                  <span className="bg-amber-500/10 px-1 underline decoration-amber-600/60 underline-offset-4">
                    She hoped the panel would like it.
                  </span>
                </p>
                <p className="font-mono text-[11px] text-amber-800">
                  ↑ End with the action she takes to verify quality, not passive hope.
                </p>
              </div>

              {/* Minimal OLQ Indicators */}
              <div className="mt-5 flex flex-wrap items-center gap-2 border-t border-hairline pt-4 text-xs">
                <span className="inline-flex items-center gap-1 border border-accent/25 bg-accent/5 px-2.5 py-1 font-medium text-accent">
                  <Check className="h-3 w-3" strokeWidth={2.2} />
                  Initiative
                </span>
                <span className="inline-flex items-center gap-1 border border-accent/25 bg-accent/5 px-2.5 py-1 font-medium text-accent">
                  <Check className="h-3 w-3" strokeWidth={2.2} />
                  Cooperation
                </span>
                <span className="inline-flex items-center gap-1 border border-amber-600/30 bg-amber-500/10 px-2.5 py-1 font-medium text-amber-900">
                  <AlertCircle className="h-3 w-3" strokeWidth={2} />
                  Determination
                </span>
              </div>
            </div>

            {/* Clean Bottom Breakdown Card */}
            <div className="mt-4 border border-hairline bg-canvas p-4">
              <p className="font-mono text-[10px] tracking-[0.12em] text-muted uppercase">
                This Response
              </p>
              <div className="mt-3 space-y-2.5 text-xs">
                <div className="flex items-center gap-3">
                  <span className="w-24 text-ink">Initiative</span>
                  <div className="h-1.5 flex-1 bg-subtle">
                    <div className="h-full w-4/5 bg-accent" />
                  </div>
                  <span className="w-14 text-right font-mono text-[11px] text-accent">
                    Clear
                  </span>
                </div>
                <div className="flex items-center gap-3">
                  <span className="w-24 text-ink">Cooperation</span>
                  <div className="h-1.5 flex-1 bg-subtle">
                    <div className="h-full w-3/5 bg-accent" />
                  </div>
                  <span className="w-14 text-right font-mono text-[11px] text-ink">
                    Steady
                  </span>
                </div>
                <div className="flex items-center gap-3">
                  <span className="w-24 text-amber-900">Determination</span>
                  <div className="h-1.5 flex-1 bg-subtle">
                    <div className="h-full w-2/5 bg-amber-600" />
                  </div>
                  <span className="w-14 text-right font-mono text-[11px] text-amber-800">
                    Improve
                  </span>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
