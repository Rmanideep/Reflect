"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { AuthModalMode } from "@/components/AuthModal";
import { Reveal } from "@/components/Reveal";
import { OFFICIAL_15_OLQS, OLQ_SHORT } from "@/lib/evaluation";

type FocusQuality = "green" | "yellow" | "red";
type DeckId = "tat" | "piq" | "flags" | "olq" | "wat" | "srt" | "sdt" | "pi" | "lec";

const DECK_IDS: DeckId[] = ["tat", "piq", "olq", "wat", "srt", "sdt", "pi", "lec", "flags"];
const DECK_LABEL: Record<DeckId, string> = {
  tat: "TAT",
  piq: "PIQ check",
  flags: "Flags",
  olq: "OLQ profile",
  wat: "WAT",
  srt: "SRT",
  sdt: "SDT",
  pi: "Interview",
  lec: "Lecturette",
};

const SAMPLE_OLQS: Record<string, number> = {
  "Effective Intelligence": 4,
  "Reasoning Ability": 3,
  "Organizing Ability": 5,
  "Power of Expression": 3,
  "Social Adaptability": 2,
  Cooperation: 3,
  "Sense of Responsibility": 4,
  Initiative: 5,
  "Self-Confidence": 3,
  "Speed of Decision": 4,
  "Ability to Influence the Group": 2,
  Liveliness: 1,
  Determination: 2,
  Courage: 2,
  Stamina: 1,
};

const CARD_PAD = "calc(50% - min(14rem, 36vw))";

const TAT_DEMO: Record<
  FocusQuality,
  { label: string; quality: string; note: string; linked: string }
> = {
  green: {
    label: "Practical",
    quality: "Initiative & Organising Ability",
    note: "Uses the picture: the pipette, the stand, the second person. She resets the test, measures it herself, and gives Nisha a real job — check the tube against the chart.",
    linked: "This is the action the assessor can see in the sketch",
  },
  yellow: {
    label: "Ordinary",
    quality: "Cooperation",
    note: "Nisha is only watching. In the picture she is present — give her the chart, the clock, or the log. Standing behind is not cooperation.",
    linked: "The second figure is scenery, not a colleague",
  },
  red: {
    label: "Needs work",
    quality: "Sense of Responsibility",
    note: "The water sample never gets a result. The story ends on praise. Close with what happened to the test, not what seniors might think of her.",
    linked: "Need-for-approval ending — a common TAT flag",
  },
};

function ReportChrome({
  title,
  subtitle,
  image,
  imageAlt,
  children,
  footer,
}: {
  title: string;
  subtitle: string;
  image?: string;
  imageAlt?: string;
  children: ReactNode;
  footer: ReactNode;
}) {
  return (
    <div className="flex h-full flex-col overflow-hidden rounded-2xl border border-white/80 bg-white/94 shadow-[0_24px_64px_rgb(31_53_34_/_0.16),0_2px_8px_rgb(28_28_30_/_0.05)] backdrop-blur-md">
      <div className="bg-[#162718] px-6 py-4 text-[#f4f6f2]">
        <p className="text-sm font-medium">{title}</p>
        <p className="text-xs text-[#d7e3d0]/80">{subtitle}</p>
      </div>
      {image ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={image}
          alt={imageAlt ?? ""}
          className="h-44 w-full bg-[#ece8e0] object-contain sm:h-52"
        />
      ) : null}
      <div className="flex-1 px-6 py-6 sm:px-7">{children}</div>
      <div className="border-t border-hairline bg-subtle/55 px-6 py-5 sm:px-7">{footer}</div>
    </div>
  );
}

function SampleRadar() {
  const width = 360;
  const height = 250;
  const cx = width / 2;
  const cy = height / 2 + 6;
  const radius = 78;
  const max = Math.max(1, ...Object.values(SAMPLE_OLQS));
  const n = OFFICIAL_15_OLQS.length;
  const angle = (i: number) => (Math.PI * 2 * i) / n - Math.PI / 2;
  const point = (i: number, frac: number) => [
    cx + Math.cos(angle(i)) * radius * frac,
    cy + Math.sin(angle(i)) * radius * frac,
  ];
  const shape = OFFICIAL_15_OLQS.map((o, i) =>
    point(i, SAMPLE_OLQS[o] > 0 ? 0.12 + 0.88 * (SAMPLE_OLQS[o] / max) : 0).join(","),
  ).join(" ");

  return (
    <svg
      viewBox={`0 0 ${width} ${height}`}
      className="mx-auto w-full"
      role="img"
      aria-label="Sample OLQ spider chart"
    >
      {[0.25, 0.5, 0.75, 1].map((f) => (
        <polygon
          key={f}
          points={OFFICIAL_15_OLQS.map((_, i) => point(i, f).join(",")).join(" ")}
          fill="none"
          stroke="#e5e7e2"
          strokeWidth={1}
        />
      ))}
      {OFFICIAL_15_OLQS.map((_, i) => {
        const [x, y] = point(i, 1);
        return <line key={i} x1={cx} y1={cy} x2={x} y2={y} stroke="#eef0ec" strokeWidth={1} />;
      })}
      <polygon
        points={shape}
        fill="rgba(48,82,53,0.18)"
        stroke="#305235"
        strokeWidth={2}
        strokeLinejoin="round"
      />
      {OFFICIAL_15_OLQS.map((o, i) => {
        const [x, y] = point(i, 1.22);
        const anchor = Math.abs(x - cx) < 8 ? "middle" : x > cx ? "start" : "end";
        return (
          <text
            key={o}
            x={x}
            y={y}
            textAnchor={anchor}
            dominantBaseline="middle"
            fontSize={9}
            fill={SAMPLE_OLQS[o] > 2 ? "#1c1c1e" : "#6e6e73"}
          >
            {OLQ_SHORT[o]}
          </text>
        );
      })}
    </svg>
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
  const [active, setActive] = useState<DeckId>("tat");
  const [deckPaused, setDeckPaused] = useState(false);
  const [inView, setInView] = useState(false);
  const [focus, setFocus] = useState<Partial<Record<DeckId, number>>>({ tat: 1 });
  const sectionRef = useRef<HTMLElement>(null);
  const scrollerRef = useRef<HTMLDivElement>(null);
  const cardRefs = useRef<Partial<Record<DeckId, HTMLDivElement | null>>>({});
  const activeRef = useRef<DeckId>("tat");
  const tat = TAT_DEMO[selected];
  activeRef.current = active;

  function scrollDeckTo(id: DeckId, instant = false) {
    const root = scrollerRef.current;
    const node = cardRefs.current[id];
    if (!root || !node) return;
    const left = node.offsetLeft - (root.clientWidth - node.offsetWidth) / 2;
    root.scrollTo({
      left: Math.max(0, left),
      behavior:
        instant || window.matchMedia("(prefers-reduced-motion: reduce)").matches
          ? "auto"
          : "smooth",
    });
  }

  useEffect(() => {
    if (userInteracted) return;
    const order: FocusQuality[] = ["green", "yellow", "red"];
    const id = window.setInterval(() => {
      setSelected((prev) => order[(order.indexOf(prev) + 1) % order.length]);
    }, 4500);
    return () => window.clearInterval(id);
  }, [userInteracted]);

  useEffect(() => {
    const scroller = scrollerRef.current;
    if (!scroller) return;
    let frame = 0;

    function measure() {
      const track = scrollerRef.current;
      if (!track) return;
      const next: Partial<Record<DeckId, number>> = {};
      const mid = track.scrollLeft + track.clientWidth / 2;
      let best: DeckId = activeRef.current;
      let bestDist = Number.POSITIVE_INFINITY;
      for (const id of DECK_IDS) {
        const el = cardRefs.current[id];
        if (!el) continue;
        const cardMid = el.offsetLeft + el.offsetWidth / 2;
        const dist = Math.abs(cardMid - mid);
        const span = Math.max(1, el.offsetWidth * 0.42);
        const linear = Math.max(0, 1 - Math.min(1, dist / span));
        next[id] = linear * linear;
        if (dist < bestDist) {
          bestDist = dist;
          best = id;
        }
      }
      setFocus(next);
      setActive(best);
    }

    function onScroll() {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(measure);
    }

    measure();
    scroller.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll);
    return () => {
      cancelAnimationFrame(frame);
      scroller.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
    };
  }, []);

  useEffect(() => {
    const el = sectionRef.current;
    if (!el) return;
    const observer = new IntersectionObserver(
      ([entry]) => setInView(entry.isIntersecting && entry.intersectionRatio >= 0.35),
      { threshold: [0, 0.35, 0.6] },
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    const root = scrollerRef.current;
    if (!root) return;
    root.scrollLeft = 0;
  }, []);

  useEffect(() => {
    if (!inView || deckPaused) return;
    scrollDeckTo("tat", true);
  }, [inView, deckPaused]);

  useEffect(() => {
    if (!inView || deckPaused) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const id = window.setInterval(() => {
      const i = DECK_IDS.indexOf(activeRef.current);
      const next = DECK_IDS[(i + 1) % DECK_IDS.length];
      scrollDeckTo(next);
    }, 3400);
    return () => window.clearInterval(id);
  }, [inView, deckPaused]);

  function pickQuality(next: FocusQuality) {
    setUserInteracted(true);
    setSelected(next);
  }

  function slideTo(id: DeckId) {
    scrollDeckTo(id);
  }

  const cards: { id: DeckId; node: ReactNode }[] = [
    {
      id: "tat",
      node: (
        <ReportChrome
          title="Sample TAT Review"
          subtitle="This picture · two women at the lab bench"
          image="/media/tat/tat_001.jpeg"
          imageAlt="Official TAT sketch of two women in lab coats at a test-tube stand"
          footer={
            <FooterNote
              quality={tat.quality}
              label={tat.label}
              note={tat.note}
              linked={tat.linked}
              tone={selected}
            />
          }
        >
          <p className="font-serif text-[1.08rem] leading-[1.75] text-ink">
            Meera&apos;s first water sample for the camp hospital had failed
            before evening sick parade.{" "}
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
              She reset the stand, measured the reagent herself, and asked
              Nisha to check the second tube against the chart.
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
              Nisha stood behind her and they talked about being careful.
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
              She hoped the officers would appreciate her effort.
            </button>
          </p>
        </ReportChrome>
      ),
    },
    {
      id: "piq",
      node: (
        <ReportChrome
          title="PIQ vs the booklet"
          subtitle="Same sitting · two sources, one reading"
          footer={
            <FooterNote
              quality="Organizing Ability"
              label="Ordinary"
              note="She did give Nisha the chart. The PIQ still claims a 40-cadet troop. Assessors weigh the scale, not the label."
              tone="yellow"
              linked="The story and the PIQ have to match"
            />
          }
        >
          <div className="space-y-4 text-sm">
            <div>
              <p className="text-xs font-medium uppercase tracking-wide text-muted">
                What you wrote on the PIQ
              </p>
              <p className="mt-1 font-serif text-[1.05rem] leading-relaxed text-ink">
                NCC Senior Under Officer · led a 40-cadet troop.
              </p>
            </div>
            <div>
              <p className="text-xs font-medium uppercase tracking-wide text-muted">
                What showed up in TAT 1
              </p>
              <p className="mt-1 font-serif text-[1.05rem] leading-relaxed text-ink">
                Meera reset the stand, measured the reagent herself, and asked
                Nisha to check the second tube against the chart. Two people.
                One lab task.
              </p>
            </div>
          </div>
        </ReportChrome>
      ),
    },
    {
      id: "olq",
      node: (
        <ReportChrome
          title="OLQ spider"
          subtitle="The shape of this battery"
          footer={
            <FooterNote
              quality="Planning and initiative sit forward"
              label="Practical"
              note="The graph is evidence from your answers, not a personality label."
            />
          }
        >
          <SampleRadar />
        </ReportChrome>
      ),
    },
    {
      id: "wat",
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
      id: "srt",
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
      id: "sdt",
      node: (
        <ReportChrome
          title="Sample SDT Review"
          subtitle="What your teachers would say"
          footer={
            <FooterNote
              quality="Self-view vs booklet"
              label="Ordinary"
              note="You describe yourself as decisive. The SRT waited. Align the two before the hall."
              tone="yellow"
            />
          }
        >
          <p className="font-serif text-[1.05rem] leading-[1.7] text-ink">
            <Mark tone="yellow">
              My teachers would say I take charge when things stall.
            </Mark>
          </p>
          <p className="mt-3 text-sm leading-relaxed text-muted">
            Checked against SRT 7: you named the problem and stopped. Charge
            has to show up as a next step, not as a reputation.
          </p>
        </ReportChrome>
      ),
    },
    {
      id: "pi",
      node: (
        <ReportChrome
          title="Sample Interview Review"
          subtitle="Built from your PIQ · gap year"
          footer={
            <FooterNote
              quality="Power of Expression"
              label="Practical"
              note="You owned the year. Drop the apology. The board asked what you did, not why you paused."
            />
          }
        >
          <p className="text-xs font-medium uppercase tracking-wide text-muted">
            Question from the PIQ
          </p>
          <p className="mt-1 font-serif text-[1.05rem] leading-relaxed text-ink">
            You took a year after graduation. Walk us through a week of it.
          </p>
          <p className="mt-4 font-serif text-[1.05rem] leading-[1.7] text-ink">
            <Mark tone="green">
              Three mornings a week I coached the school NCC troop. Afternoons
              were the written SSB sets.
            </Mark>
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
    {
      id: "flags",
      node: (
        <ReportChrome
          title="Flags in your booklet"
          subtitle="The same lines, called out"
          image="/images/landing/flags-booklet.jpg"
          imageAlt="Handwritten booklet with colour marks in the margin"
          footer={
            <FooterNote
              quality="What a flag means"
              label="Needs work"
              note="A flag is not a fail. It is a sentence you can rewrite before the hall."
              tone="red"
            />
          }
        >
          <ul className="space-y-3 text-sm">
            <li className="border-l-2 border-red-600 pl-3">
              <p className="font-medium text-ink">Praise instead of a result</p>
              <p className="mt-0.5 text-xs leading-relaxed text-muted">
                She hoped the officers would appreciate her effort.
              </p>
            </li>
            <li className="border-l-2 border-amber-500 pl-3">
              <p className="font-medium text-ink">Waited for someone to decide</p>
              <p className="mt-0.5 text-xs leading-relaxed text-muted">
                The SRT names a problem, not the next step.
              </p>
            </li>
            <li className="border-l-2 border-red-600 pl-3">
              <p className="font-medium text-ink">WAT without a verb</p>
              <p className="mt-0.5 text-xs leading-relaxed text-muted">
                Delay is bad.
              </p>
            </li>
          </ul>
        </ReportChrome>
      ),
    },
  ];

  return (
    <section
      ref={sectionRef}
      id="report-preview"
      className="relative z-10 py-16 sm:py-20"
    >
      <div className="section-shell">
        <Reveal>
          <div className="mx-auto max-w-2xl text-center">
            <h2 className="type-section text-ink">This is the report you get on Pro.</h2>
            <p className="type-lede mx-auto">
              The open page stays in the middle. Slide to see the next one on
              either side.
            </p>
          </div>
        </Reveal>
      </div>

      <Reveal delay={80}>
        <div
          ref={scrollerRef}
          className="mt-8 flex snap-x snap-mandatory gap-5 overflow-x-auto pb-4 no-scrollbar"
          style={{
            paddingInline: CARD_PAD,
            scrollPaddingInline: CARD_PAD,
          }}
          onPointerDown={() => setDeckPaused(true)}
          onWheel={() => setDeckPaused(true)}
        >
          {cards.map(({ id, node }) => {
            const amount = focus[id] ?? (id === "tat" ? 1 : 0);
            const isActive = active === id;
            const faded = 0.48 + amount * 0.52;
            const scale = 0.92 + amount * 0.08;
            return (
              <div
                key={id}
                ref={(el) => {
                  cardRefs.current[id] = el;
                }}
                data-deck={id}
                onClick={() => {
                  setDeckPaused(true);
                  if (!isActive) slideTo(id);
                }}
                className="w-[min(28rem,72vw)] shrink-0 snap-center will-change-transform"
                style={{
                  zIndex: isActive ? 10 : 1,
                  cursor: isActive ? "default" : "pointer",
                }}
              >
                <div
                  className={isActive ? "" : "pointer-events-none"}
                  style={{
                    opacity: faded,
                    transform: `scale(${scale})`,
                    filter: amount > 0.92 ? "none" : `blur(${((1 - amount) * 1.1).toFixed(2)}px)`,
                    transformOrigin: "center center",
                  }}
                >
                  {node}
                </div>
                <span className="sr-only">{DECK_LABEL[id]} review</span>
              </div>
            );
          })}
        </div>
      </Reveal>

      <div className="section-shell">
        <Reveal delay={120}>
          <div className="mt-6 flex flex-col items-center gap-3 sm:flex-row sm:justify-center">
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
