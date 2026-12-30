"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { AuthModalMode } from "@/components/AuthModal";
import { WeatherMode } from "@/components/WeatherAtmosphere";

type FocusQuality = "green" | "yellow" | "red";

const HERO_DEMO: Record<
  FocusQuality,
  { label: string; quality: string; note: string; linked: string }
> = {
  green: {
    label: "Practical",
    quality: "Initiative & Organising Ability",
    note: "Concrete first step under pressure: split the load, took ownership of the hardest part, and set a check-in.",
    linked: "Matches your SRT #14 and WAT \"PLAN\"",
  },
  yellow: {
    label: "Ordinary",
    quality: "Cooperation",
    note: "Reasonable teamwork, but generic. Name who reviewed what and how you resolved the bottleneck.",
    linked: "Consistent with your SDT peer note",
  },
  red: {
    label: "Needs work",
    quality: "Determination",
    note: "Passive closing wish. End with what actually happened and what you improved afterwards.",
    linked: "Flagged across 3 TAT endings",
  },
};

export function Hero({
  onOpenAuth,
  weather = "sunny",
}: {
  onOpenAuth?: (mode: AuthModalMode) => void;
  weather?: WeatherMode;
}) {
  const [selected, setSelected] = useState<FocusQuality>("green");
  const [userInteracted, setUserInteracted] = useState(false);
  const active = HERO_DEMO[selected];
  const showSun = weather === "sunny" || weather === "sunset";
  const isNight = weather === "night";

  useEffect(() => {
    if (userInteracted) return;
    const order: FocusQuality[] = ["green", "yellow", "red"];
    const id = window.setInterval(() => {
      setSelected((prev) => order[(order.indexOf(prev) + 1) % order.length]);
    }, 4500);
    return () => window.clearInterval(id);
  }, [userInteracted]);

  function pickQuality(next: FocusQuality) {
    setUserInteracted(true);
    setSelected(next);
  }

  return (
    <>
    <section className="relative overflow-x-clip">
      {/* Bright, radiant full moon with natural concentric moonlight aura (no spotlight beam) */}
      {isNight && (
        <div aria-hidden="true" className="pointer-events-none absolute inset-0 z-0 overflow-hidden">
          <div
            className="absolute -top-24 -right-12 h-[34rem] w-[34rem] rounded-full"
            style={{
              background:
                "radial-gradient(circle, rgb(232 242 234 / 0.34) 0%, rgb(186 210 194 / 0.16) 32%, rgb(120 152 134 / 0.06) 56%, transparent 74%)",
            }}
          />
          <div
            className="absolute top-8 right-[7%] h-16 w-16 rounded-full sm:top-12 sm:right-[9%] sm:h-20 sm:w-20"
            style={{
              background:
                "radial-gradient(circle at 40% 38%, #ffffff 0%, #f1f6f1 52%, #cedad0 100%)",
              boxShadow:
                "0 0 36px rgb(236 246 238 / 0.85), 0 0 90px rgb(206 226 212 / 0.55), 0 0 180px rgb(166 196 176 / 0.3)",
            }}
          />
        </div>
      )}
      {showSun && (
        <div aria-hidden="true" className="pointer-events-none absolute inset-0 z-0 overflow-hidden">
          <div
            className="dawn-rays absolute -top-28 -right-24 h-[30rem] w-[30rem] rounded-full"
            style={{
              background:
                weather === "sunset"
                  ? "radial-gradient(circle, rgb(255 152 84 / 0.56) 0%, rgb(255 204 132 / 0.26) 44%, transparent 72%)"
                  : "radial-gradient(circle, rgb(255 214 102 / 0.58) 0%, rgb(255 232 163 / 0.26) 44%, transparent 72%)",
            }}
          />
          <div
            className="dawn-sun absolute top-6 right-[6%] h-20 w-20 rounded-full sm:top-8 sm:right-[7%] sm:h-28 sm:w-28"
            style={{
              background:
                weather === "sunset"
                  ? "radial-gradient(circle at 42% 40%, #fff4dc 0%, #ffb067 44%, #e25f32 82%, rgb(226 95 50 / 0.22) 100%)"
                  : "radial-gradient(circle at 40% 38%, #fffef4 0%, #ffe07d 42%, #f5a623 78%, rgb(245 166 35 / 0.25) 100%)",
              boxShadow:
                weather === "sunset"
                  ? "0 0 46px rgb(245 122 56 / 0.8), 0 0 118px rgb(255 168 98 / 0.48)"
                  : "0 0 42px rgb(255 196 64 / 0.85), 0 0 110px rgb(255 208 98 / 0.52)",
            }}
          />
        </div>
      )}

      <div aria-hidden="true" className="pointer-events-none absolute inset-x-0 bottom-0 z-0 h-56 sm:h-72">
        <svg viewBox="0 0 1440 240" preserveAspectRatio="none" className="h-full w-full">
          <defs>
            <linearGradient id="ridge-far" gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="0" y2="240">
              <stop offset="0%" stopColor={isNight ? "#162d24" : weather === "rainy" ? "#34444b" : weather === "snowy" ? "#566e85" : weather === "sunset" ? "#6d5248" : "#1f3522"} stopOpacity={isNight ? "0.95" : "0.28"} />
              <stop offset="68%" stopColor={isNight ? "#0e1d17" : "#1f3522"} stopOpacity={isNight ? "0.7" : "0.14"} />
              <stop offset="100%" stopColor={isNight ? "#0a1612" : "#1f3522"} stopOpacity="0" />
            </linearGradient>
            <linearGradient id="ridge-near" gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="0" y2="240">
              <stop offset="0%" stopColor={isNight ? "#091511" : weather === "rainy" ? "#213036" : weather === "snowy" ? "#314659" : weather === "sunset" ? "#3b2c26" : "#162718"} stopOpacity={isNight ? "0.98" : "0.46"} />
              <stop offset="66%" stopColor={isNight ? "#07100d" : "#162718"} stopOpacity={isNight ? "0.86" : "0.22"} />
              <stop offset="100%" stopColor={isNight ? "#07100d" : "#162718"} stopOpacity="0" />
            </linearGradient>
          </defs>
          {/* Sweeping distant mountain range blended into the horizon */}
          <path
            d="M0,214 L155,180 L250,196 L410,146 L520,166 L695,112 L815,134 L1005,78 L1125,100 L1320,46 L1440,58 L1440,240 L0,240 Z"
            fill="url(#ridge-far)"
          />
          {/* Rich darker foreground ridge with gentler, realistic Himalayan grade */}
          <path
            d="M0,226 L175,198 L280,212 L465,164 L570,180 L760,126 L865,146 L1065,92 L1175,114 L1380,58 L1440,70 L1440,240 L0,240 Z"
            fill="url(#ridge-near)"
          />
          {/* Subtle snow-dusted crest only in snowstorm */}
          {weather === "snowy" && (
            <path
              d="M0,226 L175,198 L280,212 L465,164 L570,180 L760,126 L865,146 L1065,92 L1175,114 L1380,58 L1440,70"
              fill="none"
              stroke="rgba(255,255,255,0.72)"
              strokeWidth="2.2"
              strokeLinecap="round"
            />
          )}
          {/* Summit marker fluttering at the peak (1380, 58) */}
          <g transform="translate(1380, 35)">
            <line x1="0" y1="0" x2="0" y2="24" stroke={isNight ? "#e6efe8" : "#162718"} strokeWidth="1.6" strokeLinecap="round" opacity="0.9" />
            <path
              d="M0,1 Q9,-1 17,3 Q9,7 0,9 Z"
              fill={weather === "sunset" ? "#e27d42" : isNight ? "#d4a024" : "#1f3522"}
              opacity="0.92"
            >
              <animate
                attributeName="d"
                values="M0,1 Q9,-1 17,3 Q9,7 0,9 Z; M0,1 Q8,4 17,1 Q9,9 0,9 Z; M0,1 Q9,-1 17,3 Q9,7 0,9 Z"
                dur="2.3s"
                repeatCount="indefinite"
              />
            </path>
          </g>
        </svg>
        <div className={`ridge-climber climber-${weather} absolute h-12 w-7`}>
          <svg viewBox="0 0 40 78" className="climber-figure h-full w-full overflow-visible">
            {/* Subtle ground contact shadow anchoring boots to the ridge */}
            <ellipse cx="18.5" cy="67.5" rx="7.5" ry="1.8" fill="rgba(0,0,0,0.22)" />
            {/* Headlamp beam cutting ahead in mist or night */}
            {(weather === "misty" || weather === "night") && (
              <path
                d={weather === "night" ? "M22 10 L76 -2 L76 26 Z" : "M22 10 L66 1 L66 24 Z"}
                fill={weather === "night" ? "rgb(255 244 188 / 0.42)" : "rgb(255 246 204 / 0.32)"}
                style={{ filter: "blur(2px)" }}
              />
            )}

            {/* Cold alpine breath puff in snow */}
            {weather === "snowy" && (
              <circle
                cx="24"
                cy="12"
                r="2.4"
                fill="#ffffff"
                className="climber-breath"
              />
            )}

            {/* Fluttering warm scarf in snow */}
            {weather === "snowy" && (
              <path
                d="M15 16 Q7 17 1 13 Q4 21 15 19 Z"
                fill="#b84a39"
                className="climber-scarf"
              />
            )}

            {/* Backpack + torso (winter puffer in snow, waterproof hooded raincoat in rain) */}
            <path
              d="M10 18 h8 a2 2 0 0 1 2 2 v9 a2 2 0 0 1 -2 2 h-8 a2 2 0 0 1 -2 -2 v-9 a2 2 0 0 1 2 -2 z"
              fill={weather === "snowy" ? "#1c2d3b" : weather === "rainy" ? "#162a24" : "#1f3522"}
            />
            {weather === "snowy" ? (
              <>
                {/* Heavy winter puffer jacket with quilted seams */}
                <path d="M12.5 15 C8.5 16.5 8 24.5 9.5 35.5 C11 38.5 23.5 38.5 25 35.5 C26.5 24.5 24 16.5 19.5 15 Z" fill="#22384a" stroke="#152430" strokeWidth="1" />
                <path d="M9.5 21.5 Q17 22.8 24.5 21.5" fill="none" stroke="#152430" strokeWidth="0.9" />
                <path d="M9.2 26.8 Q17 28.2 25 26.8" fill="none" stroke="#152430" strokeWidth="0.9" />
                <path d="M9.5 32 Q17 33.4 24.8 32" fill="none" stroke="#152430" strokeWidth="0.9" />
                {/* Fur-trimmed hood around head */}
                <circle cx="17.8" cy="11" r="5.6" fill="#22384a" stroke="#152430" strokeWidth="0.9" />
                <circle cx="18.6" cy="11" r="4" fill="#d8e0e6" opacity="0.22" />
                <path d="M14.5 7.2 Q19 4.5 22.8 8.2" fill="none" stroke="#e5edf2" strokeWidth="1.7" strokeLinecap="round" />
              </>
            ) : weather === "rainy" ? (
              <>
                {/* Waterproof hooded rain jacket / slicker */}
                <path d="M12.5 15 C9 16.5 8.5 25 9 37.5 C11 40.5 23.5 40.5 25.5 37.5 C26 25 24 16.5 19.5 15 Z" fill="#1e3a32" stroke="#12241f" strokeWidth="1" />
                <line x1="17.5" y1="16" x2="17.5" y2="38.5" stroke="#12241f" strokeWidth="0.85" opacity="0.7" />
                {/* Rain hood with brim */}
                <path d="M12.5 14 Q12.2 5.8 18 5.6 Q23.2 5.8 23.8 11.4 L25.2 12.2 L22 14 Z" fill="#1e3a32" stroke="#12241f" strokeWidth="0.95" />
                <circle cx="19" cy="11" r="3.4" fill="#162a24" opacity="0.55" />
              </>
            ) : (
              <>
                <path d="M14 16 C11 17 10 24 11 34 C12 37 22 37 23 34 C24 24 22 17 18 16 Z" fill="#1f3522" />
                <circle cx="18" cy="11" r="4.4" fill="#1f3522" />
                <path d="M14.2 9.2 a4 4 0 0 1 7.6 0" fill="none" stroke="#1f3522" strokeWidth="1.6" strokeLinecap="round" />
              </>
            )}

            {/* Headlamp bulb in mist or night */}
            {(weather === "misty" || weather === "night") && (
              <circle cx="22.5" cy="10.2" r="1.6" fill="#fff8d6" />
            )}

            {/* Warm lantern casting golden light ahead at dusk or night */}
            {(weather === "sunset" || weather === "night") && (
              <g>
                <circle
                  cx="31"
                  cy="31"
                  r="10"
                  fill="rgb(255 196 84 / 0.34)"
                  className="climber-lantern-glow"
                />
                <line x1="29" y1="26" x2="29" y2="29" stroke="#162718" strokeWidth="1.2" />
                <rect x="27" y="28.5" width="4.4" height="5.5" rx="1.1" fill="#ffd166" stroke="#162718" strokeWidth="1" />
                <circle cx="29.2" cy="31.2" r="1.4" fill="#fffbe6" />
              </g>
            )}
            <g transform="translate(20 21)" fill="none" stroke="#1f3522" strokeLinecap="round" strokeLinejoin="round">
              <g>
                <animateTransform attributeName="transform" type="rotate" values="18;38;18" dur="2.2s" repeatCount="indefinite" calcMode="spline" keySplines="0.42 0 0.58 1; 0.42 0 0.58 1" />
                <path d="M0 0 L10.5 9.5" strokeWidth="3.2" />
                <g transform="translate(10.5 9.5)">
                  <g>
                    <animateTransform attributeName="transform" type="rotate" values="2;24;2" dur="2.2s" repeatCount="indefinite" calcMode="spline" keySplines="0.35 0 0.2 1; 0.2 0 0.55 1" />
                    <path d="M0 -6 L11.5 42" stroke="#121f14" strokeWidth="2.4" />
                    <circle cx="0" cy="-6" r="1.8" fill="#121f14" stroke="none" />
                    <circle cx="0" cy="0" r="1.7" fill="#1f3522" stroke="none" />
                    {/* Trekking pole basket near tip */}
                    <ellipse cx="10.2" cy="37" rx="3.4" ry="1.1" fill="#121f14" stroke="none" />
                  </g>
                </g>
              </g>
            </g>
            <g transform="translate(15 22)" fill="none" stroke="#1f3522" strokeWidth="3.1" strokeLinecap="round">
              <g>
                <animateTransform attributeName="transform" type="rotate" values="30;-26;30" dur="2.2s" repeatCount="indefinite" calcMode="spline" keySplines="0.42 0 0.58 1; 0.42 0 0.58 1" />
                <path d="M0 0 L-8 11" />
              </g>
            </g>
            {/* Articulated uphill legs with high knee lift & boot plant */}
            <g transform="translate(18 36)" fill="none" stroke="#1f3522" strokeWidth="3.5" strokeLinecap="round">
              <g>
                <animateTransform attributeName="transform" type="rotate" values="28;-22;28" dur="2.2s" repeatCount="indefinite" calcMode="spline" keySplines="0.42 0 0.58 1; 0.42 0 0.58 1" />
                <path d="M0 0 L0 13.5" />
                <g transform="translate(0 13.5)">
                  <g>
                    <animateTransform attributeName="transform" type="rotate" values="4;28;4" dur="2.2s" repeatCount="indefinite" calcMode="spline" keySplines="0.42 0 0.58 1; 0.42 0 0.58 1" />
                    <path d="M0 0 L0 15" />
                    <path d="M0 15 L6.5 16.4" strokeWidth="3.3" />
                  </g>
                </g>
              </g>
            </g>
            <g transform="translate(18 36)" fill="none" stroke="#1f3522" strokeWidth="3.5" strokeLinecap="round">
              <g>
                <animateTransform attributeName="transform" type="rotate" values="-22;28;-22" dur="2.2s" repeatCount="indefinite" calcMode="spline" keySplines="0.42 0 0.58 1; 0.42 0 0.58 1" />
                <path d="M0 0 L0 13.5" />
                <g transform="translate(0 13.5)">
                  <g>
                    <animateTransform attributeName="transform" type="rotate" values="28;4;28" dur="2.2s" repeatCount="indefinite" calcMode="spline" keySplines="0.42 0 0.58 1; 0.42 0 0.58 1" />
                    <path d="M0 0 L0 15" />
                    <path d="M0 15 L6.5 16.4" strokeWidth="3.3" />
                  </g>
                </g>
              </g>
            </g>
          </svg>
        </div>
      </div>

      <div className="section-shell relative z-10 flex min-h-[calc(100svh-4.25rem)] flex-col items-center justify-center pt-10 pb-48 text-center sm:min-h-[calc(100svh-4.5rem)] sm:pt-12 sm:pb-56">
        <div className="animate-fade-up mx-auto max-w-3xl">
          <h1 className={`type-display ${isNight ? "!text-[#f4f7fb]" : "text-ink"}`}>
            You are what you think you are.
          </h1>

          <p className={`type-lede mx-auto max-w-xl ${isNight ? "!text-[#d4e0ee]" : ""}`}>
            Reflect reads your TAT, WAT, SRT, and SDT together with your PIQ,
            so feedback reflects your real pattern rather than one lucky story.
            Practise all tests, GTO, and Personal Interview in one focused
            workspace.
          </p>

          <div className="mt-8 flex flex-wrap items-center justify-center gap-3 sm:mt-10">
            {onOpenAuth ? (
              <button
                type="button"
                onClick={() => onOpenAuth("signup")}
                className={`btn-primary min-h-12 px-6 text-sm ${
                  isNight ? "!bg-[#f4f7fb] !text-[#121f14] hover:!bg-white" : ""
                }`}
              >
                Start free evaluation
              </button>
            ) : (
              <Link
                href="/signup"
                className={`btn-primary min-h-12 px-6 text-sm ${
                  isNight ? "!bg-[#f4f7fb] !text-[#121f14] hover:!bg-white" : ""
                }`}
              >
                Start free evaluation
              </Link>
            )}

            <a
              href="#product-tour"
              className={`btn-secondary min-h-12 px-6 text-sm ${
                isNight ? "!border-white/35 !bg-white/14 !text-white hover:!bg-white/22" : ""
              }`}
            >
              See how it works
            </a>
          </div>
        </div>
      </div>
    </section>

    <section className="relative z-10 pb-14 pt-6 sm:pb-20 sm:pt-10">
      <div className="section-shell">
        <div className="mx-auto max-w-3xl">
          <div className="overflow-hidden rounded-2xl border border-white/80 bg-white/94 shadow-[0_24px_64px_rgb(31_53_34_/_0.14),0_2px_8px_rgb(28_28_30_/_0.05)] backdrop-blur-md">
            {/* Deep olive report header matching Reflect's brand surface */}
            <div className="bg-[#162718] px-6 py-4 text-[#f4f6f2]">
              <p className="text-sm font-medium text-[#f4f6f2]">Sample TAT Review</p>
              <p className="text-xs text-[#d7e3d0]/80">
                Slide 04 · Two teammates facing a missed deadline
              </p>
            </div>

            {/* Clean story reading surface */}
            <div className="px-6 py-6 sm:px-7">
              <p className="font-serif text-[1.08rem] leading-[1.75] text-ink">
                Arjun noticed his unit&apos;s project report was stuck with
                two days left.{" "}
                <button
                  type="button"
                  onMouseEnter={() => pickQuality("green")}
                  onFocus={() => pickQuality("green")}
                  onClick={() => pickQuality("green")}
                  className={`inline rounded px-1 py-0.5 text-left transition-colors ${
                    selected === "green"
                      ? "bg-[#c8efd4] text-ink ring-1 ring-emerald-600/50"
                      : "bg-[#c8efd4]/55 text-ink hover:bg-[#c8efd4]"
                  }`}
                >
                  He split the pending chapters by strength, took the field
                  data himself, and fixed a morning review.
                </button>{" "}
                <button
                  type="button"
                  onMouseEnter={() => pickQuality("yellow")}
                  onFocus={() => pickQuality("yellow")}
                  onClick={() => pickQuality("yellow")}
                  className={`inline rounded px-1 py-0.5 text-left transition-colors ${
                    selected === "yellow"
                      ? "bg-[#f8e7a0] text-ink ring-1 ring-amber-500/60"
                      : "bg-[#f8e7a0]/55 text-ink hover:bg-[#f8e7a0]"
                  }`}
                >
                  He checked in with the team to keep things moving.
                </button>{" "}
                <button
                  type="button"
                  onMouseEnter={() => pickQuality("red")}
                  onFocus={() => pickQuality("red")}
                  onClick={() => pickQuality("red")}
                  className={`inline rounded px-1 py-0.5 text-left transition-colors ${
                    selected === "red"
                      ? "bg-[#f6cccc] text-ink ring-1 ring-red-500/50"
                      : "bg-[#f6cccc]/55 text-ink hover:bg-[#f6cccc]"
                  }`}
                >
                  He hoped the officers would like the presentation.
                </button>
              </p>

              {/* Selector pills matching Reflect's real report colors */}
              <div className="mt-5 flex flex-wrap items-center gap-2">
                {(
                  [
                    { key: "green", label: "Practical", dot: "bg-emerald-600", activeCls: "border-emerald-600/50 bg-[#c8efd4]/70 text-emerald-950" },
                    { key: "yellow", label: "Ordinary", dot: "bg-amber-500", activeCls: "border-amber-500/60 bg-[#f8e7a0]/80 text-amber-950" },
                    { key: "red", label: "Needs work", dot: "bg-red-600", activeCls: "border-red-500/50 bg-[#f6cccc]/80 text-red-950" },
                  ] as const
                ).map((item) => {
                  const isActive = selected === item.key;
                  return (
                    <button
                      key={item.key}
                      type="button"
                      onClick={() => pickQuality(item.key)}
                      className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium transition-colors ${
                        isActive
                          ? item.activeCls
                          : "border-hairline bg-white text-muted hover:text-ink"
                      }`}
                    >
                      <span className={`h-2 w-2 rounded-full ${item.dot}`} />
                      {item.label}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Dynamic assessor note (one clean divider, no nested card) */}
            <div className="border-t border-hairline bg-subtle/55 px-6 py-5 sm:px-7">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-sm font-medium text-ink">{active.quality}</p>
                <span
                  className={`text-xs font-medium ${
                    selected === "green"
                      ? "text-emerald-700"
                      : selected === "yellow"
                        ? "text-amber-700"
                        : "text-red-700"
                  }`}
                >
                  {active.label}
                </span>
              </div>
              <p className="mt-1.5 text-sm leading-relaxed text-muted">
                {active.note}
              </p>
              <p className="mt-2.5 text-xs font-medium text-accent">
                {active.linked}
              </p>
            </div>
          </div>
        </div>
      </div>
    </section>
    </>
  );
}
