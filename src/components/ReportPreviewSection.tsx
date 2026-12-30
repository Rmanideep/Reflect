"use client";

import { useEffect, useState, type ReactNode } from "react";
import { AuthModalMode } from "@/components/AuthModal";
import { Reveal } from "@/components/Reveal";

type FocusQuality = "green" | "yellow" | "red";
type DeckId = "tat" | "wat" | "srt" | "lec";

const DECK_LABEL: Record<DeckId, string> = {
  tat: "TAT",
  wat: "WAT",
  srt: "SRT",
  lec: "Lecturette",
};

const FAN_POSE: Record<DeckId, string> = {
  tat: "-rotate-[8deg] -translate-x-[18%] translate-y-8",
  wat: "-rotate-[2.8deg] -translate-x-[6%] translate-y-3",
  srt: "rotate-[2.8deg] translate-x-[6%] translate-y-3",
  lec: "rotate-[8deg] translate-x-[18%] translate-y-8",
};

const FAN_Z: Record<DeckId, string> = {
  tat: "z-[1]",
  wat: "z-[2]",
  srt: "z-[3]",
  lec: "z-[4]",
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
  open,
  children,
  footer,
}: {
  title: string;
  subtitle: string;
  open: boolean;
  children: ReactNode;
  footer: ReactNode;
}) {
  return (
    <div className="overflow-hidden rounded-2xl border border-white/80 bg-white/94 shadow-[0_24px_64px_rgb(31_53_34_/_0.14),0_2px_8px_rgb(28_28_30_/_0.05)] backdrop-blur-md">
      <div className="bg-[#162718] px-6 py-4 text-[#f4f6f2]">
        <p className="text-sm font-medium">{title}</p>
        <p className="text-xs text-[#d7e3d0]/80">{subtitle}</p>
        {!open ? (
          <p className="mt-2 text-[11px] text-[#d7e3d0]/70">Tap to reveal</p>
        ) : null}
      </div>
      <div
        className="grid transition-[grid-template-rows] duration-500 ease-[cubic-bezier(0.16,1,0.3,1)] motion-reduce:transition-none"
        style={{ gridTemplateRows: open ? "1fr" : "0fr" }}
      >
        <div className="min-h-0 overflow-hidden">
          <div className="px-6 py-6 sm:px-7">{children}</div>
          <div className="border-t border-hairline bg-subtle/55 px-6 py-5 sm:px-7">
            {footer}
          </div>
        </div>
      </div>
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
  const [front, setFront] = useState<DeckId | null>(null);
  const [liftKey, setLiftKey] = useState(0);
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

  function reveal(id: DeckId) {
    setFront((prev) => {
      if (prev === id) return null;
      setLiftKey((n) => n + 1);
      return id;
    });
  }

  const cards: { id: DeckId; node: ReactNode }[] = [
    {
      id: "tat",
      node: (
        <ReportChrome
          title="Sample TAT Review"
          subtitle="Two teammates facing a missed deadline"
          open={front === "tat"}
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
            Arjun noticed his unit&apos;s project report was stuck with two
            days left.{" "}
            <button
              type="button"
              onMouseEnter={() => pickQuality("green")}
              onFocus={() => pickQuality("green")}
              onClick={(event) => {
                event.stopPropagation();
                pickQuality("green");
              }}
              className={`inline rounded px-1 py-0.5 text-left transition-colors ${
                selected === "green"
                  ? "bg-[#c8efd4] text-ink ring-1 ring-emerald-600/50"
                  : "bg-[#c8efd4]/55 text-ink hover:bg-[#c8efd4]"
              }`}
            >
              He split the pending chapters by strength, took the field data
              himself, and fixed a morning review.
            </button>{" "}
            <button
              type="button"
              onMouseEnter={() => pickQuality("yellow")}
              onFocus={() => pickQuality("yellow")}
              onClick={(event) => {
                event.stopPropagation();
                pickQuality("yellow");
              }}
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
              onClick={(event) => {
                event.stopPropagation();
                pickQuality("red");
              }}
              className={`inline rounded px-1 py-0.5 text-left transition-colors ${
                selected === "red"
                  ? "bg-[#f6cccc] text-ink ring-1 ring-red-500/50"
                  : "bg-[#f6cccc]/55 text-ink hover:bg-[#f6cccc]"
              }`}
            >
              He hoped the officers would like the presentation.
            </button>
          </p>
        </ReportChrome>
      ),
    },
    {
      id: "wat",
      node: (
        <ReportChrome
          title="Sample WAT Review"
          subtitle="DELAY · your sentence, marked"
          open={front === "wat"}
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
      id: "srt",
      node: (
        <ReportChrome
          title="Sample SRT Review"
          subtitle="Transport failed on the way to the board"
          open={front === "srt"}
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
      id: "lec",
      node: (
        <ReportChrome
          title="Sample Lecturette Review"
          subtitle="Defence theme · the talk you gave"
          open={front === "lec"}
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
            Pace was steady. <Mark tone="yellow">um, like, you know</Mark>{" "}
            clustered near the close. The argument moved from problem to a
            clear last line.
          </p>
        </ReportChrome>
      ),
    },
  ];

  return (
    <section id="report-preview" className="relative z-10 py-16 sm:py-20">
      <div className="section-shell">
        <Reveal>
          <div className="mx-auto max-w-2xl text-center">
            <h2 className="type-section text-ink">This is the report you get on Pro.</h2>
            <p className="type-lede mx-auto">
              Four pages of the same booklet. Tap a card — the marking lifts
              open.
            </p>
          </div>
        </Reveal>

        <Reveal delay={80}>
          <div
            className={`relative mx-auto mt-6 w-full max-w-3xl overflow-visible transition-[min-height] duration-500 ${
              front ? "min-h-[36rem] sm:min-h-[38rem]" : "min-h-[21rem] sm:min-h-[25rem]"
            }`}
          >
            <div className="relative h-full w-full">
              {cards.map(({ id, node }, index) => {
                const isFront = front === id;
                const tucked = Boolean(front) && !isFront;
                return (
                  <div
                    key={id}
                    role="button"
                    tabIndex={0}
                    aria-expanded={isFront}
                    aria-label={`${DECK_LABEL[id]} review. ${isFront ? "Tap to close" : "Tap to reveal"}`}
                    onClick={() => reveal(id)}
                    onKeyDown={(event) => {
                      if (event.key === "Enter" || event.key === " ") {
                        event.preventDefault();
                        reveal(id);
                      }
                    }}
                    style={{ transitionDelay: front ? "0ms" : `${index * 40}ms` }}
                    className={`absolute inset-x-0 top-6 mx-auto w-[min(92%,26rem)] origin-bottom cursor-pointer text-left transition-transform duration-500 ease-[cubic-bezier(0.16,1,0.3,1)] motion-reduce:rotate-0 motion-reduce:translate-x-0 motion-reduce:translate-y-0 ${
                      isFront
                        ? `z-30 -translate-y-2 rotate-0 ${liftKey ? "report-deck-lift" : ""}`
                        : tucked
                          ? `scale-[0.92] opacity-70 ${FAN_POSE[id]} ${FAN_Z[id]}`
                          : `${FAN_POSE[id]} ${FAN_Z[id]}`
                    }`}
                  >
                    {node}
                  </div>
                );
              })}
            </div>
          </div>
        </Reveal>

        <Reveal delay={120}>
          <div className="mt-8 flex flex-col items-center gap-3 sm:flex-row sm:justify-center">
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
