"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { AuthModalMode } from "@/components/AuthModal";

type SampleKey = "SYNTHESIS" | "TAT" | "WAT" | "SRT";
type LayerKey = "observation" | "interpretation" | "alternative";

const LAYERS: LayerKey[] = ["observation", "interpretation", "alternative"];

interface SampleCase {
  code: SampleKey;
  label: string;
  prompt: string;
  beforeQuote: string;
  quote: string;
  afterQuote: string;
  secondaryEvidence?: { test: string; snippet: string }[];
  observation: string;
  interpretation: string;
  alternative: string;
}

const SAMPLES: Record<SampleKey, SampleCase> = {
  SYNTHESIS: {
    code: "SYNTHESIS",
    label: "Cross-Test",
    prompt: "Pattern linked across TAT #4, WAT #19, and SRT #8",
    beforeQuote: "TAT: “Asha noticed her teammate was overwhelmed, so she ",
    quote: "broke the remaining work into clear sections",
    afterQuote: " and took the data charts.”",
    secondaryEvidence: [
      { test: "WAT · RESPONSIBILITY", snippet: "“Taking responsibility early prevents small errors.”" },
      { test: "SRT · Venue transport", snippet: "“Arranged local autos and informed the coordinator.”" },
    ],
    observation:
      "Across three separate formats—storytelling, 15s word association, and crisis reaction—the candidate repeatedly initiates structured delegation and early communication.",
    interpretation:
      "Convergence across unscripted formats provides stronger evidence of practical ownership than any single test could show on its own.",
    alternative:
      "Consistent written framing still requires checking against SDT self-reflection and real-world stress behaviour.",
  },
  TAT: {
    code: "TAT",
    label: "TAT",
    prompt: "Two teammates reviewing an overdue project plan.",
    beforeQuote: "Asha noticed her teammate was overwhelmed, so she ",
    quote: "broke the remaining work into clear sections and took the data charts",
    afterQuote: " so they submitted on time.",
    observation:
      "The candidate describes dividing a stalled task into concrete parts and taking ownership of a deliverable.",
    interpretation:
      "Suggests structured problem-solving and collaborative initiative under time pressure.",
    alternative:
      "A single hypothetical story does not establish consistent teamwork across contexts.",
  },
  WAT: {
    code: "WAT",
    label: "WAT",
    prompt: "Word: RESPONSIBILITY",
    beforeQuote: "",
    quote: "Taking responsibility early prevents small team errors from growing.",
    afterQuote: "",
    observation:
      "The candidate frames responsibility as proactive action rather than a passive duty.",
    interpretation:
      "May indicate an action-oriented framing of accountability.",
    alternative:
      "Short 15-second associations reflect verbal framing and carry narrow context.",
  },
  SRT: {
    code: "SRT",
    label: "SRT",
    prompt: "Your group's transport breaks down 15 km from the venue.",
    beforeQuote: "I ",
    quote: "arranged local autos for the team and informed the coordinator",
    afterQuote: " of our revised arrival.",
    observation:
      "The candidate states both an immediate workaround and communication with stakeholders.",
    interpretation:
      "Points toward practical prioritisation and situational awareness.",
    alternative:
      "Hypothetical reactions may differ from behaviour under real logistical stress.",
  },
};

export function Hero({
  onOpenAuth,
}: {
  onOpenAuth?: (mode: AuthModalMode) => void;
}) {
  const [activeSample, setActiveSample] = useState<SampleKey>("SYNTHESIS");
  const [activeLayer, setActiveLayer] = useState<LayerKey>("observation");
  const [isPaused, setIsPaused] = useState(false);

  useEffect(() => {
    if (isPaused) return;
    const timer = window.setInterval(() => {
      setActiveLayer((prev) => {
        const idx = LAYERS.indexOf(prev);
        return LAYERS[(idx + 1) % LAYERS.length];
      });
    }, 4500);
    return () => window.clearInterval(timer);
  }, [isPaused]);

  const sample = SAMPLES[activeSample];

  return (
    <section className="mx-auto max-w-6xl px-6 pt-12 pb-20 sm:px-8 sm:pt-16 sm:pb-24">
      <div className="grid grid-cols-1 items-start gap-12 lg:grid-cols-12 lg:gap-12">
        <div className="animate-fade-up lg:col-span-6">
          <h1 className="font-serif text-4xl leading-[1.06] font-normal tracking-tight text-ink sm:text-[3.5rem]">
            You are what you think you are.
          </h1>

          <p className="mt-5 max-w-xl text-base leading-relaxed text-muted sm:text-lg">
            A single test in isolation never tells the full story. Reflect
            runs evidence-based analysis <span className="font-medium text-ink">across</span>{" "}
            TAT, WAT, SRT, and SDT together—giving you deep psychological clarity
            without expensive coaching fees.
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

          <div className="mt-8 grid grid-cols-2 gap-5 border-t border-hairline pt-6 sm:grid-cols-4">
            <div>
              <p className="font-mono text-lg font-semibold text-ink">52</p>
              <p className="mt-0.5 text-xs text-muted">TAT visual prompts</p>
            </div>
            <div>
              <p className="font-mono text-lg font-semibold text-ink">300+</p>
              <p className="mt-0.5 text-xs text-muted">WAT &amp; SRT cues</p>
            </div>
            <div>
              <p className="font-mono text-lg font-semibold text-ink">15 OLQs</p>
              <p className="mt-0.5 text-xs text-muted">PIQ-linked factors</p>
            </div>
            <div>
              <p className="font-mono text-lg font-semibold text-accent">1st Eval</p>
              <p className="mt-0.5 text-xs text-muted">Free · Practice free</p>
            </div>
          </div>
        </div>

        {/* Interactive Cross-Test Evidence Preview */}
        <div
          onMouseEnter={() => setIsPaused(true)}
          onMouseLeave={() => setIsPaused(false)}
          className="animate-fade-up border border-hairline bg-canvas shadow-[0_1px_2px_rgba(0,0,0,0.03)] lg:col-span-6"
        >
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-hairline bg-subtle px-5 py-3">
            <span className="font-mono text-[11px] font-medium tracking-[0.08em] text-muted uppercase">
              Evidence Trace
            </span>
            <div className="flex flex-wrap gap-1">
              {(["SYNTHESIS", "TAT", "WAT", "SRT"] as SampleKey[]).map((key) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => {
                    setActiveSample(key);
                    setIsPaused(true);
                  }}
                  className={`rounded-sm px-2.5 py-1 text-xs font-medium transition-all duration-150 ${
                    activeSample === key
                      ? "bg-accent text-white"
                      : "text-muted hover:bg-canvas hover:text-ink"
                  }`}
                >
                  {SAMPLES[key].label}
                </button>
              ))}
            </div>
          </div>

          <div key={activeSample} className="animate-fade-up p-6">
            <p className="text-xs text-muted">{sample.prompt}</p>

            <blockquote className="mt-3 border-l-2 border-accent/50 pl-4 text-sm leading-relaxed text-ink">
              {sample.beforeQuote}
              <mark className="bg-accent/15 px-1 py-0.5 font-medium text-ink underline decoration-accent/60 underline-offset-4">
                {sample.quote}
              </mark>
              {sample.afterQuote}
            </blockquote>

            {sample.secondaryEvidence && (
              <div className="mt-3 space-y-1.5 border-l-2 border-hairline pl-4">
                {sample.secondaryEvidence.map((item) => (
                  <p key={item.test} className="text-xs text-muted">
                    <span className="font-medium text-ink">{item.test}:</span>{" "}
                    {item.snippet}
                  </p>
                ))}
              </div>
            )}

            <div className="mt-6 flex border-b border-hairline">
              {(
                [
                  ["observation", "Observation"],
                  ["interpretation", "Interpretation"],
                  ["alternative", "Alternative"],
                ] as [LayerKey, string][]
              ).map(([layerKey, label]) => (
                <button
                  key={layerKey}
                  type="button"
                  onClick={() => {
                    setActiveLayer(layerKey);
                    setIsPaused(true);
                  }}
                  className={`border-b-2 px-3.5 py-2 text-xs font-medium transition-colors ${
                    activeLayer === layerKey
                      ? "border-accent text-accent"
                      : "border-transparent text-muted hover:text-ink"
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            <p
              key={`${activeSample}-${activeLayer}`}
              className="animate-fade-up mt-4 min-h-[60px] text-sm leading-relaxed text-muted"
            >
              {sample[activeLayer]}
            </p>

            <div className="mt-5 flex items-center justify-between border-t border-hairline pt-4 text-[11px] text-muted">
              <div className="flex items-center gap-1.5">
                {(["TAT", "WAT", "SRT", "SDT"] as const).map((code, idx) => (
                  <span key={code} className="inline-flex items-center gap-1.5">
                    <span
                      className={`px-1.5 py-0.5 font-medium ${
                        activeSample === "SYNTHESIS" || activeSample === code
                          ? "bg-accent/10 text-accent"
                          : "text-muted"
                      }`}
                    >
                      {code}
                    </span>
                    {idx < 3 && <span className="text-hairline">·</span>}
                  </span>
                ))}
              </div>
              <span>{activeSample === "SYNTHESIS" ? "4-test convergence" : "Single-test view"}</span>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
