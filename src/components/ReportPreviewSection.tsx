"use client";

import { useEffect, useState, type ReactNode } from "react";
import { AuthModalMode } from "@/components/AuthModal";
import { Reveal } from "@/components/Reveal";

type FocusQuality = "green" | "yellow" | "red";
type DeckId = "tat" | "wat" | "srt" | "lec";

const DECK_ORDER: DeckId[] = ["tat", "wat", "srt", "lec"];
const DECK_LABEL: Record<DeckId, string> = {
  tat: "TAT",
  wat: "WAT",
  srt: "SRT",
  lec: "Lecturette",
};
const DECK_POSE: Record<DeckId, string> = {
  tat: "rotate-0 translate-x-0 translate-y-0",
  wat: "rotate-[3.4deg] translate-x-7 translate-y-4",
  srt: "-rotate-[3.6deg] -translate-x-6 translate-y-3",
  lec: "rotate-[2.2deg] translate-x-3 -translate-y-1",
};

const TAT_DEMO: Record<
  FocusQuality,
  { label: string; quality: string; note: string; linked: string }
> = {
  green: {
    label: "Practical",
    quality: "Initiative & Organising Ability",
    note: "Concrete first step under pressure: split the load, took ownership of the hardest part, and set a check-in.",
    linked: "Matches your SRT and WAT PLAN",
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
    linked: "Flagged across TAT endings",
  },
};

function ReportChrome({
  title,
  subtitle,
  children,
  footer,
}: {
  title: string;
  subtitle: string;
  children: ReactNode;
  footer: ReactNode;
}) {
  return (
    <div className="flex h-full flex-col overflow-hidden rounded-2xl border border-white/80 bg-white/94 shadow-[0_24px_64px_rgb(31_53_34_/_0.14),0_2px_8px_rgb(28_28_30_/_0.05)] backdrop-blur-md">
      <div className="bg-[#162718] px-6 py-4 text-[#f4f6f2]">
        <p className="text-sm font-medium">{title}</p>
        <p className="text-xs text-[#d7e3d0]/80">{subtitle}</p>
      </div>
      <div className="flex-1 px-6 py-6 sm:px-7">{children}</div>
      <div className="border-t border-hairline bg-subtle/55 px-6 py-5 sm:px-7">{footer}</div>
    </div>
  );
}

function Mark({
  tone,
  children,
}: {
  tone: "green" | "yellow" | "red";
  children: ReactNode;
}) {
  const cls =
    tone === "green"
      ? "bg-[#c8efd4]/80"
      : tone === "yellow"
        ? "bg-[#f8e7a0]/80"
        : "bg-[#f6cccc]/80";
  return (
    <span className={`inline rounded px-1 py-0.5 ${cls}`}>{children}</span>
  );
}

function FooterNote({
  quality,
  label,
  note,
  linked,
  tone = "green",
}: {
  quality: string;
  label: string;
  note: string;
  linked?: string;
  tone?: "green" | "yellow" | "red";
}) {
  const labelCls =
    tone === "green"
      ? "text-emerald-700"
      : tone === "yellow"
        ? "text-amber-700"
        : "text-red-700";
  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm font-medium text-ink">{quality}</p>
        <span className={`text-xs font-medium ${labelCls}`}>{label}</span>
      </div>
      <p className="mt-1.5 text-sm leading-relaxed text-muted">{note}</p>
      {linked ? (
        <p className="mt-2.5 text-xs font-medium text-accent">{linked}</p>
      ) : null}
    </>
  );
}

export function ReportPreviewSection({
  onOpenAuth,
}: {
  onOpenAuth?: (mode: AuthModalMode) => void;
}) {
  const [selected, setSelected] = useState<FocusQuality>("green");
  const [userInteracted, setUserInteracted] = useState(false);
  const [front, setFront] = useState<DeckId>("tat");
  const active = TAT_DEMO[selected];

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
    <section id="report-preview" className="relative z-10 py-16 sm:py-20">
      <div className="section-shell">
        <Reveal>
          <div className="mx-auto max-w-2xl text-center">
            <h2 className="type-section text-ink">This is the report you get on Pro.</h2>
            <p className="type-lede mx-auto">
              Same marks as the full evaluation: practical, ordinary, needs work —
              quoted from what you wrote or said.
            </p>
          </div>
        </Reveal>

        <Reveal delay={80}>
          <div className="mt-8 flex flex-wrap justify-center gap-2">
            {DECK_ORDER.map((id) => {
              const isFront = front === id;
              return (
                <button
                  key={id}
                  type="button"
                  aria-pressed={isFront}
                  onClick={() => setFront(id)}
                  className={`rounded-full border px-3.5 py-1.5 text-xs font-medium transition-colors ${
                    isFront
                      ? "border-accent bg-white text-ink shadow-xs"
                      : "border-hairline bg-white/60 text-muted hover:text-ink"
                  }`}
                >
                  {DECK_LABEL[id]}
                </button>
              );
            })}
          </div>

          <div className="relative mx-auto mt-8 h-[34rem] w-full max-w-xl sm:h-[32rem]">
            {(
              [
                {
                  id: "wat" as const,
                  node: (
                    <ReportChrome
                      title="Sample WAT Review"
                      subtitle="DELAY · your sentence, marked"
                      footer={
                        <FooterNote
                          quality="Power of Expression"
                          label="Practical"
                          note="Active, specific, and owned. Keep this shape on harder words."
                          linked="Matches the way you closed the TAT story"
                        />
                      }
                    >
                      <p className="font-serif text-[1.05rem] leading-[1.7] text-ink">
                        <Mark tone="green">Early planning prevents last-minute delays.</Mark>
                      </p>
                      <p className="mt-3 font-serif text-[1.05rem] leading-[1.7] text-ink">
                        <Mark tone="red">Delay is bad.</Mark>
                      </p>
                    </ReportChrome>
                  ),
                },
                {
                  id: "srt" as const,
                  node: (
                    <ReportChrome
                      title="Sample SRT Review"
                      subtitle="Transport failed on the way to the board"
                      footer={
                        <FooterNote
                          quality="Speed of Decision"
                          label="Practical"
                          note="You named the next step and who you told. That is what the assessor is looking for."
                        />
                      }
                    >
                      <p className="font-serif text-[1.05rem] leading-[1.7] text-ink">
                        <Mark tone="green">
                          Arranged local transport and updated the coordinator.
                        </Mark>
                      </p>
                      <p className="mt-3 font-serif text-[1.05rem] leading-[1.7] text-ink">
                        <Mark tone="yellow">Waited for someone to decide.</Mark>
                      </p>
                    </ReportChrome>
                  ),
                },
                {
                  id: "lec" as const,
                  node: (
                    <ReportChrome
                      title="Sample Lecturette Review"
                      subtitle="Defence theme · the talk you gave"
                      footer={
                        <FooterNote
                          quality="Structure held"
                          label="Ordinary"
                          note="Opening was clean. Fillers piled up in the close — finish the point, then stop."
                          tone="yellow"
                        />
                      }
                    >
                      <p className="text-sm leading-relaxed text-ink">
                        Pace was steady.{" "}
                        <Mark tone="yellow">um, like, you know</Mark> clustered
                        near the close. The argument moved from problem to a
                        clear last line.
                      </p>
                    </ReportChrome>
                  ),
                },
                {
                  id: "tat" as const,
                  node: (
                    <ReportChrome
                      title="Sample TAT Review"
                      subtitle="Two teammates facing a missed deadline"
                      footer={
                        <FooterNote
                          quality={active.quality}
                          label={active.label}
                          note={active.note}
                          linked={active.linked}
                          tone={selected}
                        />
                      }
                    >
                      <p className="font-serif text-[1.08rem] leading-[1.75] text-ink">
                        Arjun noticed his unit&apos;s project report was stuck
                        with two days left.{" "}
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
                          He split the pending chapters by strength, took the
                          field data himself, and fixed a morning review.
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
                      <div className="mt-5 flex flex-wrap items-center gap-2">
                        {(
                          [
                            {
                              key: "green" as const,
                              label: "Practical",
                              dot: "bg-emerald-600",
                              activeCls:
                                "border-emerald-600/50 bg-[#c8efd4]/70 text-emerald-950",
                            },
                            {
                              key: "yellow" as const,
                              label: "Ordinary",
                              dot: "bg-amber-500",
                              activeCls:
                                "border-amber-500/60 bg-[#f8e7a0]/80 text-amber-950",
                            },
                            {
                              key: "red" as const,
                              label: "Needs work",
                              dot: "bg-red-600",
                              activeCls:
                                "border-red-500/50 bg-[#f6cccc]/80 text-red-950",
                            },
                          ]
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
                    </ReportChrome>
                  ),
                },
              ] as const
            ).map(({ id, node }) => {
              const isFront = front === id;
              return (
                <div
                  key={id}
                  role="button"
                  tabIndex={0}
                  aria-label={`Show ${DECK_LABEL[id]} review`}
                  onClick={() => setFront(id)}
                  onKeyDown={(event) => {
                    if (event.key === "Enter" || event.key === " ") {
                      event.preventDefault();
                      setFront(id);
                    }
                  }}
                  className={`absolute inset-x-0 top-0 mx-auto w-[min(100%,26rem)] origin-bottom cursor-pointer text-left transition-transform duration-500 ease-[cubic-bezier(0.16,1,0.3,1)] motion-reduce:rotate-0 motion-reduce:translate-x-0 motion-reduce:translate-y-0 ${
                    isFront
                      ? "z-20 rotate-0 translate-x-0 translate-y-0"
                      : `z-10 ${DECK_POSE[id]}`
                  }`}
                >
                  <div className={isFront ? "opacity-100" : "opacity-90"}>{node}</div>
                </div>
              );
            })}
          </div>
        </Reveal>

        <Reveal delay={120}>
          <div className="mt-10 flex flex-col items-center gap-3 sm:flex-row sm:justify-center">
            {onOpenAuth ? (
              <button
                type="button"
                onClick={() => onOpenAuth("signup")}
                className="btn-primary min-h-12 px-7"
              >
                Get Pro
              </button>
            ) : (
              <a href="/signup" className="btn-primary min-h-12 px-7">
                Get Pro
              </a>
            )}
            <a href="#pricing" className="btn-secondary min-h-12 px-7">
              See what Pro includes
            </a>
          </div>
        </Reveal>
      </div>
    </section>
  );
}
