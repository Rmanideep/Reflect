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
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 bottom-0 z-0 h-44 [mask-image:linear-gradient(to_bottom,black_0%,black_78%,transparent_100%)] [-webkit-mask-image:linear-gradient(to_bottom,black_0%,black_78%,transparent_100%)] sm:h-56"
      >
        <svg viewBox="0 0 1440 200" preserveAspectRatio="none" className="h-full w-full">
          <path
            d="M0,200 C220,192 420,176 640,156 C860,136 1040,118 1220,92 C1340,74 1400,68 1440,52 L1440,200 Z"
            fill="#1f3522"
            fillOpacity="0.07"
          />
          <path
            d="M0,200 C200,194 420,184 640,168 C860,150 1040,132 1220,108 C1340,90 1400,84 1440,70 L1440,200 Z"
            fill="#1f3522"
            fillOpacity="0.12"
          />
        </svg>
        <div className="ridge-climber absolute h-14 w-8 -translate-x-1/2">
          <svg viewBox="0 0 40 78" className="climber-figure h-full w-full overflow-visible">
            <path d="M10 18 h8 a2 2 0 0 1 2 2 v9 a2 2 0 0 1 -2 2 h-8 a2 2 0 0 1 -2 -2 v-9 a2 2 0 0 1 2 -2 z" fill="#1f3522" />
            <path d="M14 16 C11 17 10 24 11 34 C12 37 22 37 23 34 C24 24 22 17 18 16 Z" fill="#1f3522" />
            <circle cx="18" cy="11" r="4.4" fill="#1f3522" />
            <path d="M14.2 9.2 a4 4 0 0 1 7.6 0" fill="none" stroke="#1f3522" strokeWidth="1.6" strokeLinecap="round" />
            <g transform="translate(18 20)" fill="none" stroke="#1f3522" strokeWidth="3.4" strokeLinecap="round" strokeLinejoin="round">
              <g>
                <animateTransform attributeName="transform" type="rotate" values="22;-32;22" dur="1.8s" repeatCount="indefinite" calcMode="spline" keySplines="0.45 0 0.55 1; 0.45 0 0.55 1" />
                <path d="M0 0 L7 -2 L9 -13" />
              </g>
            </g>
            <g transform="translate(17 22)" fill="none" stroke="#1f3522" strokeWidth="3.2" strokeLinecap="round">
              <g>
                <animateTransform attributeName="transform" type="rotate" values="-24;18;-24" dur="1.8s" repeatCount="indefinite" calcMode="spline" keySplines="0.45 0 0.55 1; 0.45 0 0.55 1" />
                <path d="M0 0 L-7 8" />
              </g>
            </g>
            <g transform="translate(18 36)" fill="none" stroke="#1f3522" strokeWidth="3.6" strokeLinecap="round">
              <g>
                <animateTransform attributeName="transform" type="rotate" values="28;-18;2;28" keyTimes="0;0.5;0.75;1" dur="1.8s" repeatCount="indefinite" calcMode="spline" keySplines="0.42 0 0.58 1; 0.35 0 0.65 1; 0.42 0 0.2 1" />
                <path d="M0 0 L0 13" />
                <g transform="translate(0 13)">
                  <g>
                    <animateTransform attributeName="transform" type="rotate" values="4;8;46;4" keyTimes="0;0.5;0.75;1" dur="1.8s" repeatCount="indefinite" calcMode="spline" keySplines="0.42 0 0.58 1; 0.3 0 0.7 1; 0.45 0 0.2 1" />
                    <path d="M0 0 L0 16" />
                    <path d="M0 16 L5 17" strokeWidth="3.2" />
                  </g>
                </g>
              </g>
            </g>
            <g transform="translate(18 36)" fill="none" stroke="#1f3522" strokeWidth="3.6" strokeLinecap="round">
              <g>
                <animateTransform attributeName="transform" type="rotate" values="-18;2;28;-18" keyTimes="0;0.25;0.5;1" dur="1.8s" repeatCount="indefinite" calcMode="spline" keySplines="0.35 0 0.65 1; 0.42 0 0.2 1; 0.42 0 0.58 1" />
                <path d="M0 0 L0 13" />
                <g transform="translate(0 13)">
                  <g>
                    <animateTransform attributeName="transform" type="rotate" values="8;46;4;8" keyTimes="0;0.25;0.5;1" dur="1.8s" repeatCount="indefinite" calcMode="spline" keySplines="0.3 0 0.7 1; 0.45 0 0.2 1; 0.42 0 0.58 1" />
                    <path d="M0 0 L0 16" />
                    <path d="M0 16 L5 17" strokeWidth="3.2" />
                  </g>
                </g>
              </g>
            </g>
          </svg>
        </div>
      </div>

      <div className="section-shell relative z-10 pt-12 pb-20 sm:pt-16 sm:pb-24">
        <div className="grid grid-cols-1 items-center gap-12 lg:grid-cols-12 lg:gap-12">
          <div className="animate-fade-up lg:col-span-6">
            <h1 className="font-serif text-4xl leading-[1.03] font-normal tracking-tight text-ink sm:text-[3.75rem] lg:text-[4.15rem]">
              You are what you think you are.
            </h1>

            <p className="mt-6 max-w-xl text-base leading-relaxed text-muted sm:text-[1.125rem]">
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
                  className="btn-primary group"
                >
                  Get your psych eval today
                  <ArrowRight
                    className="h-4 w-4 transition-transform duration-150 group-hover:translate-x-0.5"
                    strokeWidth={1.75}
                  />
                </button>
              ) : (
                <Link href="/signup" className="btn-primary group">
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
                    className={`rounded-md px-1 underline decoration-accent/60 underline-offset-4 transition-colors duration-200 ${
                      hoveredQuality === "initiative" || hoveredQuality === "cooperation"
                        ? "bg-accent/20 text-ink"
                        : "bg-accent/10"
                    }`}
                  >
                    She broke the pending work into three sections, took the data
                    charts
                  </span>
                  , and coordinated the final review.{" "}
                  <span
                    className={`border-b transition-colors duration-200 ${
                      hoveredQuality === "determination"
                        ? "border-ink bg-subtle px-1 text-ink"
                        : "border-ink/30 text-muted"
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
                    className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1 font-medium transition-all duration-150 ${
                      hoveredQuality === "initiative"
                        ? "border-accent bg-accent text-white"
                        : "border-accent/25 bg-accent/5 text-accent hover:border-accent"
                    }`}
                  >
                    <Check className="h-3 w-3" strokeWidth={2.2} />
                    Initiative
                  </button>
                  <button
                    type="button"
                    onMouseEnter={() => setHoveredQuality("cooperation")}
                    onMouseLeave={() => setHoveredQuality(null)}
                    className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1 font-medium transition-all duration-150 ${
                      hoveredQuality === "cooperation"
                        ? "border-accent bg-accent text-white"
                        : "border-accent/25 bg-accent/5 text-accent hover:border-accent"
                    }`}
                  >
                    <Check className="h-3 w-3" strokeWidth={2.2} />
                    Cooperation
                  </button>
                  <button
                    type="button"
                    onMouseEnter={() => setHoveredQuality("determination")}
                    onMouseLeave={() => setHoveredQuality(null)}
                    className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1 font-medium transition-all duration-150 ${
                      hoveredQuality === "determination"
                        ? "border-ink bg-ink text-white"
                        : "border-hairline bg-white/50 text-muted hover:border-ink/40 hover:text-ink"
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
                        hoveredQuality === "initiative" ? "font-medium text-accent" : "text-ink"
                      }`}
                    >
                      Initiative
                    </span>
                    <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-white/70">
                      <div
                        className={`h-full rounded-full bg-accent transition-all duration-300 ${
                          hoveredQuality === "initiative" ? "w-5/6" : "w-4/5"
                        }`}
                      />
                    </div>
                    <span className="w-14 text-right font-mono text-[11px] text-accent">
                      Clear
                    </span>
                  </div>
                  <div className="flex items-center gap-3">
                    <span
                      className={`w-24 transition-colors ${
                        hoveredQuality === "cooperation" ? "font-medium text-accent" : "text-ink"
                      }`}
                    >
                      Cooperation
                    </span>
                    <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-white/70">
                      <div
                        className={`h-full rounded-full bg-accent transition-all duration-300 ${
                          hoveredQuality === "cooperation" ? "w-4/5" : "w-3/5"
                        }`}
                      />
                    </div>
                    <span className="w-14 text-right font-mono text-[11px] text-ink">
                      Steady
                    </span>
                  </div>
                  <div className="flex items-center gap-3">
                    <span
                      className={`w-24 transition-colors ${
                        hoveredQuality === "determination" ? "font-medium text-ink" : "text-muted"
                      }`}
                    >
                      Determination
                    </span>
                    <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-white/70">
                      <div
                        className={`h-full rounded-full bg-ink/35 transition-all duration-300 ${
                          hoveredQuality === "determination" ? "w-1/2 bg-ink/60" : "w-2/5"
                        }`}
                      />
                    </div>
                    <span className="w-14 text-right font-mono text-[11px] text-muted">
                      Thin
                    </span>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
