"use client";

import { useState } from "react";
import Link from "next/link";
import { AlertCircle, ArrowRight, Check } from "lucide-react";
import { AuthModalMode } from "@/components/AuthModal";

type FocusQuality = "initiative" | "cooperation" | "determination" | null;

export function Hero({
  onOpenAuth,
}: {
  onOpenAuth?: (mode: AuthModalMode) => void;
}) {
  const [hoveredQuality, setHoveredQuality] = useState<FocusQuality>(null);

  return (
    <section className="relative overflow-hidden">
      <div aria-hidden="true" className="pointer-events-none absolute inset-x-0 bottom-0 z-0 h-44 sm:h-56">
        <svg viewBox="0 0 1440 200" preserveAspectRatio="none" className="h-full w-full">
          <defs>
            <linearGradient id="ridge-far" gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="0" y2="200">
              <stop offset="0%" stopColor="#1f3522" stopOpacity="0.13" />
              <stop offset="78%" stopColor="#1f3522" stopOpacity="0.08" />
              <stop offset="94%" stopColor="#1f3522" stopOpacity="0.02" />
              <stop offset="100%" stopColor="#1f3522" stopOpacity="0" />
            </linearGradient>
            <linearGradient id="ridge-near" gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="0" y2="200">
              <stop offset="0%" stopColor="#1f3522" stopOpacity="0.2" />
              <stop offset="76%" stopColor="#1f3522" stopOpacity="0.11" />
              <stop offset="94%" stopColor="#1f3522" stopOpacity="0.03" />
              <stop offset="100%" stopColor="#1f3522" stopOpacity="0" />
            </linearGradient>
          </defs>
          <path
            d="M0,176 L140,148 L240,162 L420,124 L530,140 L720,92 L830,110 L1040,54 L1150,72 L1360,22 L1440,8 L1440,200 L0,200 Z"
            fill="url(#ridge-far)"
          />
          <path
            d="M0,190 L180,166 L290,178 L470,144 L570,158 L770,112 L870,128 L1090,74 L1190,90 L1390,40 L1440,26 L1440,200 L0,200 Z"
            fill="url(#ridge-near)"
          />
        </svg>
        <div className="ridge-climber absolute h-12 w-7 -translate-x-1/2">
          <svg viewBox="0 0 40 78" className="climber-figure h-full w-full overflow-visible">
            <path d="M10 18 h8 a2 2 0 0 1 2 2 v9 a2 2 0 0 1 -2 2 h-8 a2 2 0 0 1 -2 -2 v-9 a2 2 0 0 1 2 -2 z" fill="#1f3522" />
            <path d="M14 16 C11 17 10 24 11 34 C12 37 22 37 23 34 C24 24 22 17 18 16 Z" fill="#1f3522" />
            <circle cx="18" cy="11" r="4.4" fill="#1f3522" />
            <path d="M14.2 9.2 a4 4 0 0 1 7.6 0" fill="none" stroke="#1f3522" strokeWidth="1.6" strokeLinecap="round" />
            <g transform="translate(20 21)" fill="none" stroke="#1f3522" strokeLinecap="round" strokeLinejoin="round">
              <g>
                <animateTransform attributeName="transform" type="rotate" values="24;34;24" dur="2.4s" repeatCount="indefinite" calcMode="spline" keySplines="0.4 0 0.6 1; 0.4 0 0.6 1" />
                <path d="M0 0 L10 10" strokeWidth="3.2" />
                <g transform="translate(10 10)">
                  <g>
                    <animateTransform attributeName="transform" type="rotate" values="4;22;4" dur="2.4s" repeatCount="indefinite" calcMode="spline" keySplines="0.35 0 0.2 1; 0.2 0 0.55 1" />
                    <path d="M0 -6 L11 44" stroke="#121f14" strokeWidth="2.6" />
                    <circle cx="0" cy="-6" r="1.8" fill="#121f14" stroke="none" />
                    <circle cx="0" cy="0" r="1.7" fill="#1f3522" stroke="none" />
                  </g>
                </g>
              </g>
            </g>
            <g transform="translate(15 22)" fill="none" stroke="#1f3522" strokeWidth="3.1" strokeLinecap="round">
              <g>
                <animateTransform attributeName="transform" type="rotate" values="26;-22;26" dur="2.4s" repeatCount="indefinite" calcMode="spline" keySplines="0.42 0 0.58 1; 0.42 0 0.58 1" />
                <path d="M0 0 L-8 10" />
              </g>
            </g>
            <g transform="translate(18 36)" fill="none" stroke="#1f3522" strokeWidth="3.5" strokeLinecap="round">
              <g>
                <animateTransform attributeName="transform" type="rotate" values="22;-16;22" dur="2.4s" repeatCount="indefinite" calcMode="spline" keySplines="0.4 0 0.6 1; 0.4 0 0.6 1" />
                <path d="M0 0 L0 13" />
                <g transform="translate(0 13)">
                  <g>
                    <animateTransform attributeName="transform" type="rotate" values="6;16;6" dur="2.4s" repeatCount="indefinite" calcMode="spline" keySplines="0.4 0 0.6 1; 0.4 0 0.6 1" />
                    <path d="M0 0 L0 15" />
                    <path d="M0 15 L6 16.2" strokeWidth="3.2" />
                  </g>
                </g>
              </g>
            </g>
            <g transform="translate(18 36)" fill="none" stroke="#1f3522" strokeWidth="3.5" strokeLinecap="round">
              <g>
                <animateTransform attributeName="transform" type="rotate" values="-16;22;-16" dur="2.4s" repeatCount="indefinite" calcMode="spline" keySplines="0.4 0 0.6 1; 0.4 0 0.6 1" />
                <path d="M0 0 L0 13" />
                <g transform="translate(0 13)">
                  <g>
                    <animateTransform attributeName="transform" type="rotate" values="14;6;14" dur="2.4s" repeatCount="indefinite" calcMode="spline" keySplines="0.4 0 0.6 1; 0.4 0 0.6 1" />
                    <path d="M0 0 L0 15" />
                    <path d="M0 15 L6 16.2" strokeWidth="3.2" />
                  </g>
                </g>
              </g>
            </g>
          </svg>
        </div>
      </div>

      <div className="section-shell relative z-10 pt-16 pb-24 sm:pt-20 sm:pb-28">
        <div className="grid grid-cols-1 items-center gap-12 lg:grid-cols-12 lg:gap-12">
          <div className="animate-fade-up lg:col-span-6">
            <h1 className="type-display text-ink">
              You are what you think you are.
            </h1>

            <p className="type-lede max-w-xl">
              One test never tells you the full story. Reflect reads your TAT,
              WAT, SRT, and SDT together, and pairs them with voice-based
              Lecturette and Personal Interview practice. Your first evaluation
              is free.
            </p>

            <div className="mt-8 flex flex-wrap items-center gap-3.5 sm:mt-10">
              {onOpenAuth ? (
                <button
                  type="button"
                  onClick={() => onOpenAuth("signup")}
                  className="btn-primary group"
                >
                  Start your free evaluation
                  <ArrowRight
                    className="h-4 w-4 transition-transform duration-150 group-hover:translate-x-0.5"
                    strokeWidth={1.75}
                  />
                </button>
              ) : (
                <Link href="/signup" className="btn-primary group">
                  Start your free evaluation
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
                See how the tests connect
              </a>
            </div>
          </div>

          <div className="animate-fade-up relative lg:col-span-6">
            <div className="glass relative rounded-[1.75rem] p-5 sm:p-7">
              <div className="glass-strong mb-4 flex items-center gap-3 rounded-[1.25rem] px-4 py-3 transition-transform duration-300 hover:-translate-y-0.5">
                <div className="flex h-9 w-12 shrink-0 items-center justify-center rounded-xl border border-white/70 bg-white/50">
                  <div className="flex items-end gap-1">
                    <span className="h-4 w-1.5 rounded-t-full bg-ink/25" />
                    <span className="h-5 w-1.5 rounded-t-full bg-ink/35" />
                  </div>
                </div>
                <div>
                  <p className="font-mono text-[11px] font-medium tracking-tight text-accent">
                    TAT · Slide 04
                  </p>
                  <p className="text-xs text-muted">
                    Two teammates reviewing an overdue plan
                  </p>
                </div>
              </div>

              <div className="glass-strong rounded-[1.35rem] p-5 sm:p-6">
                <p className="text-sm leading-relaxed text-ink">
                  Asha noticed her teammate was overwhelmed before the deadline.{" "}
                  <span
                    className={`rounded-md px-1 underline decoration-emerald-600/60 underline-offset-4 transition-colors duration-200 ${
                      hoveredQuality === "initiative"
                        ? "bg-emerald-300/80 text-ink"
                        : "bg-[#c8efd4] text-ink"
                    }`}
                  >
                    She broke the pending work into three sections, took the data
                    charts
                  </span>
                  ,{" "}
                  <span
                    className={`rounded-md px-1 underline decoration-amber-500/70 underline-offset-4 transition-colors duration-200 ${
                      hoveredQuality === "cooperation"
                        ? "bg-amber-300/80 text-ink"
                        : "bg-[#f8e7a0] text-ink"
                    }`}
                  >
                    and coordinated the final review.
                  </span>{" "}
                  <span
                    className={`rounded-md px-1 underline decoration-red-500/70 underline-offset-4 transition-colors duration-200 ${
                      hoveredQuality === "determination"
                        ? "bg-red-300/80 text-ink"
                        : "bg-[#f6cccc] text-ink"
                    }`}
                  >
                    She hoped the panel would like it.
                  </span>
                </p>

                <div className="mt-5 flex flex-wrap items-center gap-2 border-t border-hairline pt-4 text-xs">
                  <button
                    type="button"
                    onMouseEnter={() => setHoveredQuality("initiative")}
                    onMouseLeave={() => setHoveredQuality(null)}
                    onFocus={() => setHoveredQuality("initiative")}
                    onBlur={() => setHoveredQuality(null)}
                    onClick={() =>
                      setHoveredQuality((q) => (q === "initiative" ? null : "initiative"))
                    }
                    className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1 font-medium transition-all duration-150 ${
                      hoveredQuality === "initiative"
                        ? "border-emerald-700 bg-emerald-600 text-white"
                        : "border-emerald-600/30 bg-[#c8efd4]/55 text-emerald-900 hover:border-emerald-600"
                    }`}
                  >
                    <Check className="h-3 w-3" strokeWidth={2.2} />
                    Initiative
                  </button>
                  <button
                    type="button"
                    onMouseEnter={() => setHoveredQuality("cooperation")}
                    onMouseLeave={() => setHoveredQuality(null)}
                    onFocus={() => setHoveredQuality("cooperation")}
                    onBlur={() => setHoveredQuality(null)}
                    onClick={() =>
                      setHoveredQuality((q) => (q === "cooperation" ? null : "cooperation"))
                    }
                    className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1 font-medium transition-all duration-150 ${
                      hoveredQuality === "cooperation"
                        ? "border-amber-600 bg-amber-500 text-white"
                        : "border-amber-500/40 bg-[#f8e7a0]/65 text-amber-950 hover:border-amber-600"
                    }`}
                  >
                    <Check className="h-3 w-3" strokeWidth={2.2} />
                    Cooperation
                  </button>
                  <button
                    type="button"
                    onMouseEnter={() => setHoveredQuality("determination")}
                    onMouseLeave={() => setHoveredQuality(null)}
                    onFocus={() => setHoveredQuality("determination")}
                    onBlur={() => setHoveredQuality(null)}
                    onClick={() =>
                      setHoveredQuality((q) =>
                        q === "determination" ? null : "determination",
                      )
                    }
                    className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1 font-medium transition-all duration-150 ${
                      hoveredQuality === "determination"
                        ? "border-red-700 bg-red-600 text-white"
                        : "border-red-500/35 bg-[#f6cccc]/65 text-red-900 hover:border-red-600"
                    }`}
                  >
                    <AlertCircle className="h-3 w-3" strokeWidth={2} />
                    Determination
                  </button>
                </div>
              </div>

              <div className="glass-strong mt-4 rounded-[1.35rem] p-5">
                <div className="space-y-3 text-xs">
                  <div className="flex items-center gap-3">
                    <span
                      className={`w-24 transition-colors ${
                        hoveredQuality === "initiative" ? "font-medium text-emerald-800" : "text-ink"
                      }`}
                    >
                      Initiative
                    </span>
                    <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-white/70">
                      <div
                        className={`h-full rounded-full bg-emerald-600 transition-all duration-300 ${
                          hoveredQuality === "initiative" ? "w-5/6" : "w-4/5"
                        }`}
                      />
                    </div>
                    <span className="w-14 text-right font-mono text-[11px] text-emerald-700">
                      Clear
                    </span>
                  </div>
                  <div className="flex items-center gap-3">
                    <span
                      className={`w-24 transition-colors ${
                        hoveredQuality === "cooperation" ? "font-medium text-amber-800" : "text-ink"
                      }`}
                    >
                      Cooperation
                    </span>
                    <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-white/70">
                      <div
                        className={`h-full rounded-full bg-amber-500 transition-all duration-300 ${
                          hoveredQuality === "cooperation" ? "w-4/5" : "w-3/5"
                        }`}
                      />
                    </div>
                    <span className="w-14 text-right font-mono text-[11px] text-amber-700">
                      Steady
                    </span>
                  </div>
                  <div className="flex items-center gap-3">
                    <span
                      className={`w-24 transition-colors ${
                        hoveredQuality === "determination" ? "font-medium text-red-800" : "text-ink"
                      }`}
                    >
                      Determination
                    </span>
                    <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-white/70">
                      <div
                        className={`h-full rounded-full bg-red-600 transition-all duration-300 ${
                          hoveredQuality === "determination" ? "w-1/2" : "w-2/5"
                        }`}
                      />
                    </div>
                    <span className="w-14 text-right font-mono text-[11px] text-red-700">
                      Thin
                    </span>
                  </div>
                </div>
                <div className="mt-4 flex flex-wrap items-center gap-4 border-t border-hairline pt-3 text-[11px] text-muted">
                  <span className="inline-flex items-center gap-1.5">
                    <span className="h-2 w-2 rounded-full bg-emerald-600" />
                    Practical
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="h-2 w-2 rounded-full bg-amber-500" />
                    Ordinary
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="h-2 w-2 rounded-full bg-red-600" />
                    Needs work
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
