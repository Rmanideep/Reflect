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
      <svg
        aria-hidden="true"
        viewBox="0 0 1440 260"
        preserveAspectRatio="xMidYMax slice"
        className="pointer-events-none absolute right-0 bottom-0 left-0 h-36 w-full sm:h-48"
      >
        <path
          d="M0,260 L0,214 L150,196 L280,208 L430,178 L590,194 L760,158 L940,176 L1120,132 L1290,148 L1440,108 L1440,260 Z"
          fill="#1f3522"
          fillOpacity="0.05"
        />
        <path
          d="M0,260 L0,232 L130,214 L230,222 L360,196 L470,206 L610,172 L730,184 L890,142 L1010,156 L1170,104 L1290,118 L1440,68 L1440,260 Z"
          fill="#1f3522"
          fillOpacity="0.09"
        />
        <path
          id="ascent-ridge"
          d="M8,230 L130,212 L230,220 L360,194 L470,204 L610,170 L730,182 L890,140 L1010,154 L1170,102 L1290,116 L1432,66"
          fill="none"
        />
        <g className="ridge-climber" fill="none" stroke="#1f3522" strokeLinecap="round" strokeLinejoin="round">
          <animateMotion dur="22s" repeatCount="indefinite" rotate="0" calcMode="linear">
            <mpath href="#ascent-ridge" />
          </animateMotion>
          <animate
            attributeName="opacity"
            values="0;1;1;0"
            keyTimes="0;0.05;0.92;1"
            dur="22s"
            repeatCount="indefinite"
          />
          <circle cx="1" cy="-27" r="3.4" fill="#1f3522" stroke="none" />
          <path d="M-4,-22 L-1,-18 L-1,-24 Z" fill="#1f3522" stroke="none" />
          <path d="M0,-23 L0,-14" strokeWidth="2.1" />
          <path d="M0,-20 L-6,-17" strokeWidth="1.7" />
          <path d="M0,-19 L5,-24" strokeWidth="1.7" />
          <path d="M5,-24 L6,-31" strokeWidth="1.4" />
          <path d="M0,-14 L-5,-7" strokeWidth="1.9" />
          <path d="M-5,-7 L-3,0" strokeWidth="1.9" />
          <path d="M0,-14 L4,-7" strokeWidth="1.9" />
          <path d="M4,-7 L6,-1" strokeWidth="1.9" />
        </g>
      </svg>

      <div className="section-shell relative pt-12 pb-20 sm:pt-16 sm:pb-24">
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
