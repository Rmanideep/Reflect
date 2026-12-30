"use client";

import { useEffect, useRef, useState } from "react";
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

const RIDGE_PTS: ReadonlyArray<readonly [number, number]> = [
  [0, 226],
  [175, 198],
  [280, 212],
  [465, 164],
  [570, 180],
  [760, 126],
  [865, 146],
  [1065, 92],
  [1175, 114],
  [1380, 58],
  [1440, 70],
];

function sampleRidge(
  xPx: number,
  ridgeRect: DOMRect,
  secRect: DOMRect,
): { y: number; angleDeg: number } {
  const relX = Math.max(0, Math.min(1, xPx / Math.max(1, ridgeRect.width)));
  const svgX = relX * 1440;
  let i = 0;
  while (i < RIDGE_PTS.length - 2 && RIDGE_PTS[i + 1][0] < svgX) i++;
  const [x1, y1] = RIDGE_PTS[i];
  const [x2, y2] = RIDGE_PTS[i + 1];
  const t = x2 === x1 ? 0 : (svgX - x1) / (x2 - x1);
  const svgY = y1 + (y2 - y1) * t;
  const pxY = ridgeRect.top - secRect.top + (svgY / 240) * ridgeRect.height;
  const dy = ((y2 - y1) / 240) * ridgeRect.height;
  const dx = ((x2 - x1) / 1440) * ridgeRect.width;
  const slopeDeg = (Math.atan2(dy, dx) * 180) / Math.PI;
  // Going uphill (slopeDeg < 0) leans forward (+angle)
  const angleDeg = Math.max(-5, Math.min(14, -slopeDeg * 0.65));
  return { y: pxY, angleDeg };
}

type ClimberPose =
  | "hike"
  | "throw"
  | "rope"
  | "walk_btn"
  | "crouch"
  | "jump"
  | "land"
  | "summit";

function easeInOut(t: number): number {
  return t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
}

function easeOutCubic(t: number): number {
  return 1 - Math.pow(1 - t, 3);
}

function clamp01(t: number): number {
  return Math.max(0, Math.min(1, t));
}

function buildSlopeProgressTable(
  startX: number,
  endX: number,
  ridgeRect: DOMRect,
  secRect: DOMRect,
  steps = 48,
): number[] {
  const cum: number[] = [0];
  let prev = sampleRidge(startX, ridgeRect, secRect);
  for (let i = 1; i <= steps; i++) {
    const x = startX + ((endX - startX) * i) / steps;
    const cur = sampleRidge(x, ridgeRect, secRect);
    const dx = (endX - startX) / steps;
    const dy = cur.y - prev.y;
    // Going uphill (dy < 0) adds effort cost so the climber naturally slows on steep grades
    const uphillPenalty = dy < 0 ? 1 + Math.min(0.65, (-dy / Math.max(1, dx)) * 1.15) : 0.88;
    const dist = Math.hypot(dx, dy) * uphillPenalty;
    cum.push(cum[i - 1] + dist);
    prev = cur;
  }
  const total = cum[steps] || 1;
  return cum.map((v) => v / total);
}

function evalSlopeX(
  progress: number,
  startX: number,
  endX: number,
  table: number[],
): number {
  const p = clamp01(progress);
  const steps = table.length - 1;
  let i = 0;
  while (i < steps - 1 && table[i + 1] < p) i++;
  const seg = (table[i + 1] - table[i]) || 1;
  const local = (p - table[i]) / seg;
  return startX + ((endX - startX) * (i + local)) / steps;
}

export function Hero({
  onOpenAuth,
  weather = "sunny",
}: {
  onOpenAuth?: (mode: AuthModalMode) => void;
  weather?: WeatherMode;
}) {
  const [selected, setSelected] = useState<FocusQuality>("green");
  const [userInteracted, setUserInteracted] = useState(false);
  const [summitReached, setSummitReached] = useState(false);
  const [pose, setPose] = useState<ClimberPose>("hike");
  const active = HERO_DEMO[selected];
  const showSun = weather === "sunny" || weather === "sunset";
  const isNight = weather === "night";

  const sectionRef = useRef<HTMLElement>(null);
  const ridgeRef = useRef<HTMLDivElement>(null);
  const startBtnRef = useRef<HTMLDivElement>(null);
  const howBtnRef = useRef<HTMLAnchorElement>(null);
  const climberRef = useRef<HTMLDivElement>(null);
  const ropeGroupRef = useRef<SVGGElement>(null);
  const ropePathRef = useRef<SVGPathElement>(null);
  const ropeHookRef = useRef<SVGGElement>(null);
  const dustRef = useRef<SVGGElement>(null);

  useEffect(() => {
    setSummitReached(false);
    setPose("hike");
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reduced) {
      setSummitReached(true);
      setPose("summit");
      return;
    }

    const durations: Record<WeatherMode, number> = {
      sunny: 38_000,
      rainy: 48_000,
      snowy: 56_000,
      sunset: 42_000,
      misty: 45_000,
      night: 46_000,
    };
    const baseTotal = durations[weather];
    const startTs = performance.now();
    let rafId = 0;
    let reached = false;
    let currentPose: ClimberPose = "hike";
    let bumpedStart = false;
    let bumpedHow = false;
    let lastRot = 0;
    let dustStart = -1;
    let dustX = 0;
    let dustY = 0;
    let lastAnchorKey = "";
    let leg1Table: number[] = [];
    let leg2Table: number[] = [];

    const setClimberPose = (next: ClimberPose) => {
      if (currentPose !== next) {
        currentPose = next;
        setPose(next);
      }
    };

    const triggerBump = (el: HTMLElement | null) => {
      if (!el) return;
      el.classList.remove("btn-parkour-bump");
      void el.offsetWidth;
      el.classList.add("btn-parkour-bump");
    };

    const spawnDust = (x: number, y: number, now: number) => {
      dustX = x;
      dustY = y;
      dustStart = now;
    };

    const updateDust = (now: number) => {
      const el = dustRef.current;
      if (!el) return;
      if (dustStart < 0) {
        el.style.opacity = "0";
        return;
      }
      const dp = (now - dustStart) / 420;
      if (dp >= 1) {
        el.style.opacity = "0";
        dustStart = -1;
        return;
      }
      el.style.opacity = `${(1 - dp) * 0.65}`;
      el.setAttribute(
        "transform",
        `translate(${dustX.toFixed(1)}, ${dustY.toFixed(1)}) scale(${(0.55 + dp * 1.15).toFixed(2)}, ${(0.65 - dp * 0.25).toFixed(2)})`,
      );
    };

    const tick = (now: number) => {
      const secEl = sectionRef.current;
      const ridgeEl = ridgeRef.current;
      const climberEl = climberRef.current;
      if (!secEl || !ridgeEl || !climberEl) {
        rafId = requestAnimationFrame(tick);
        return;
      }

      const secRect = secEl.getBoundingClientRect();
      const ridgeRect = ridgeEl.getBoundingClientRect();
      const sBtn = startBtnRef.current?.getBoundingClientRect() ?? null;
      const hBtn = howBtnRef.current?.getBoundingClientRect() ?? null;
      const canParkour =
        Boolean(sBtn && hBtn) &&
        secRect.width >= 640 &&
        sBtn!.bottom - secRect.top < ridgeRect.bottom - secRect.top - 40;

      const elapsed = now - startTs;
      const climberW = 36;
      const climberH = 56;
      const summitX = (1380 / 1440) * ridgeRect.width - 28;

      const hideRope = () => {
        if (ropeGroupRef.current) ropeGroupRef.current.style.opacity = "0";
      };

      const showRope = (
        x1: number,
        y1: number,
        x2: number,
        y2: number,
        curveX: number,
        hookAngleDeg = 0,
      ) => {
        if (!ropeGroupRef.current || !ropePathRef.current || !ropeHookRef.current) return;
        ropeGroupRef.current.style.opacity = "1";
        const mx = (x1 + x2) / 2 + curveX;
        const my = (y1 + y2) / 2;
        ropePathRef.current.setAttribute(
          "d",
          `M ${x1.toFixed(1)} ${y1.toFixed(1)} Q ${mx.toFixed(1)} ${my.toFixed(1)} ${x2.toFixed(1)} ${y2.toFixed(1)}`,
        );
        ropeHookRef.current.setAttribute(
          "transform",
          `translate(${x2.toFixed(1)}, ${y2.toFixed(1)}) rotate(${hookAngleDeg.toFixed(1)})`,
        );
      };

      const place = (
        footX: number,
        footY: number,
        targetRotDeg: number,
        opacity = 1,
        sx = 1,
        sy = 1,
        instantRot = false,
      ) => {
        lastRot = instantRot ? targetRotDeg : lastRot + (targetRotDeg - lastRot) * 0.2;
        climberEl.style.opacity = `${opacity}`;
        climberEl.style.left = `${footX - climberW / 2}px`;
        climberEl.style.top = `${footY - climberH + 7}px`;
        climberEl.style.transform = `rotate(${lastRot.toFixed(1)}deg) scale(${sx.toFixed(3)}, ${sy.toFixed(3)})`;
      };

      updateDust(now);

      if (canParkour && sBtn && hBtn) {
        const b1L = sBtn.left - secRect.left;
        const b1R = sBtn.right - secRect.left;
        const b1Top = sBtn.top - secRect.top;
        const b1Bot = sBtn.bottom - secRect.top;
        const b2L = hBtn.left - secRect.left;
        const b2R = hBtn.right - secRect.left;
        const b2Top = hBtn.top - secRect.top;

        // X anchor directly beneath left side of "Start free evaluation"
        const anchorX = b1L + 18;
        const anchorY = b1Bot - 1;
        const ridgeAtAnchor = sampleRidge(anchorX, ridgeRect, secRect).y;
        const landX = b2R + 52;
        const ridgeAtLand = sampleRidge(landX, ridgeRect, secRect).y;

        const key = `${Math.round(ridgeRect.width)}:${Math.round(anchorX)}:${Math.round(landX)}`;
        if (key !== lastAnchorKey) {
          lastAnchorKey = key;
          leg1Table = buildSlopeProgressTable(8, anchorX, ridgeRect, secRect);
          leg2Table = buildSlopeProgressTable(landX, summitX, ridgeRect, secRect);
        }

        // Segment timings (ms) tuned for natural athletic rhythm
        const t1 = baseTotal * 0.24;     // hike ridge -> below button 1
        const t2 = t1 + 780;             // plant feet, wind-up & whip grappling rope
        const t3 = t2 + 1680;            // hand-over-hand rope climb with sway
        const t3b = t3 + 220;            // quick mantle/step-up settle on button 1
        const t4 = t3b + 1680;           // brisk walk across button 1
        const t4b = t4 + 210;            // anticipation crouch before leap
        const t5 = t4b + 740;            // parabolic jump arc to button 2
        const t5b = t5 + 230;            // landing squash recovery on button 2
        const t6 = t5b + 1500;           // brisk walk across button 2
        const t6b = t6 + 240;            // deeper crouch before ridge leap
        const t7 = t6b + 1020;           // athletic downhill leap to mountain ridge
        const t7b = t7 + 280;            // landing absorption on ridge
        const t8 = t7b + baseTotal * 0.4; // slope-aware hike to summit peak

        if (elapsed < t1) {
          hideRope();
          setClimberPose("hike");
          const p = elapsed / t1;
          const x = evalSlopeX(p, 8, anchorX, leg1Table);
          const { y, angleDeg } = sampleRidge(x, ridgeRect, secRect);
          place(x, y, angleDeg, Math.min(1, p * 8));
        } else if (elapsed < t2) {
          setClimberPose("throw");
          const p = clamp01((elapsed - t1) / (t2 - t1));
          // Slight wind-up lean back, then follow-through forward tilt
          const lean = p < 0.35 ? -4 * (p / 0.35) : -4 + 8 * easeOutCubic((p - 0.35) / 0.65);
          place(anchorX, ridgeAtAnchor, lean, 1);

          // Whip the rope smoothly upward after a short 180ms wind-up
          const ropeP = clamp01((p - 0.16) / 0.8);
          if (ropeP > 0) {
            const rp = easeOutCubic(ropeP);
            const tipY = ridgeAtAnchor - 38 - (ridgeAtAnchor - 38 - anchorY) * rp;
            // S-whip curve that snaps straight & taut right at latch
            const whip = (1 - rp) * Math.sin(rp * Math.PI * 2.2) * 18;
            const hookSpin = (1 - rp) * -140 + (rp > 0.9 ? Math.sin((p - 0.9) * 35) * 6 : 0);
            showRope(anchorX + 7, ridgeAtAnchor - 38, anchorX, tipY, whip, hookSpin);
          } else {
            hideRope();
          }

          if (p > 0.9 && !bumpedStart) {
            bumpedStart = true;
            triggerBump(startBtnRef.current);
          }
        } else if (elapsed < t3) {
          setClimberPose("rope");
          const rawP = clamp01((elapsed - t2) / (t3 - t2));
          // Rhythmic hand-over-hand climb surges instead of flat constant speed
          const surge = Math.sin(rawP * Math.PI * 6) * 0.022 * (1 - rawP * 0.4);
          const climbP = clamp01(easeInOut(rawP) + surge);
          const footY = ridgeAtAnchor + (b1Top - ridgeAtAnchor) * climbP;
          // Damped natural pendulum sway while ascending the rope
          const sway = Math.sin(rawP * Math.PI * 3.5) * 4.2 * (1 - rawP * 0.55);
          place(anchorX + sway, footY, sway * 1.15, 1);
          const handY = Math.max(anchorY, footY - 37);
          const ropeBow = -sway * 0.7;
          showRope(anchorX + sway * 0.9 + 5, handY, anchorX, anchorY, ropeBow, 0);
        } else if (elapsed < t3b) {
          hideRope();
          setClimberPose("land");
          const p = clamp01((elapsed - t3) / (t3b - t3));
          const squash = Math.sin(p * Math.PI);
          place(anchorX, b1Top + 1, 2 * (1 - p), 1, 1 + squash * 0.09, 1 - squash * 0.13);
          if (p < 0.12 && dustStart < 0) spawnDust(anchorX, b1Top + 1, now);
        } else if (elapsed < t4) {
          hideRope();
          setClimberPose("walk_btn");
          const p = clamp01((elapsed - t3b) / (t4 - t3b));
          const x = anchorX + (b1R - 14 - anchorX) * p;
          place(x, b1Top + 1, 2.5, 1);
        } else if (elapsed < t4b) {
          hideRope();
          setClimberPose("crouch");
          const p = clamp01((elapsed - t4) / (t4b - t4));
          const k = Math.sin(p * Math.PI * 0.85);
          place(b1R - 14, b1Top + 1, 7 * k, 1, 1 + k * 0.11, 1 - k * 0.17);
        } else if (elapsed < t5) {
          hideRope();
          setClimberPose("jump");
          const p = clamp01((elapsed - t4b) / (t5 - t4b));
          const sx = b1R - 14;
          const ex = b2L + 16;
          const x = sx + (ex - sx) * p;
          const baseY = b1Top + (b2Top - b1Top) * p;
          // Parabolic gravity arc (4p(1-p))
          const arc = 4 * p * (1 - p) * 38;
          // Slight stretch on launch & drop, level at apex
          const stretch = p < 0.25 ? 0.08 * (1 - p / 0.25) : p > 0.8 ? 0.06 * ((p - 0.8) / 0.2) : 0;
          const pitch = -14 + p * 28;
          place(x, baseY - arc, pitch, 1, 1 - stretch * 0.45, 1 + stretch);
        } else if (elapsed < t5b) {
          hideRope();
          setClimberPose("land");
          const p = clamp01((elapsed - t5) / (t5b - t5));
          if (!bumpedHow) {
            bumpedHow = true;
            triggerBump(howBtnRef.current);
            spawnDust(b2L + 16, b2Top + 1, now);
          }
          const squash = Math.sin(p * Math.PI);
          place(b2L + 16, b2Top + 1, 4 * (1 - p), 1, 1 + squash * 0.13, 1 - squash * 0.18);
        } else if (elapsed < t6) {
          hideRope();
          setClimberPose("walk_btn");
          const p = clamp01((elapsed - t5b) / (t6 - t5b));
          const x = b2L + 16 + (b2R - 14 - (b2L + 16)) * p;
          place(x, b2Top + 1, 2.5, 1);
        } else if (elapsed < t6b) {
          hideRope();
          setClimberPose("crouch");
          const p = clamp01((elapsed - t6) / (t6b - t6));
          const k = Math.sin(p * Math.PI * 0.85);
          place(b2R - 14, b2Top + 1, 9 * k, 1, 1 + k * 0.12, 1 - k * 0.19);
        } else if (elapsed < t7) {
          hideRope();
          setClimberPose("jump");
          const p = clamp01((elapsed - t6b) / (t7 - t6b));
          const sx = b2R - 14;
          const x = sx + (landX - sx) * p;
          // Natural ballistic drop: gravity accelerates downward
          const drop = p * p * (ridgeAtLand - b2Top);
          const lift = Math.sin(p * Math.PI) * 34 * (1 - p * 0.35);
          const y = b2Top + drop - lift;
          const pitch = -15 + p * 34;
          const stretch = p > 0.65 ? 0.09 * ((p - 0.65) / 0.35) : p < 0.2 ? 0.07 * (1 - p / 0.2) : 0;
          place(x, y, pitch, 1, 1 - stretch * 0.45, 1 + stretch);
        } else if (elapsed < t7b) {
          hideRope();
          setClimberPose("land");
          const p = clamp01((elapsed - t7) / (t7b - t7));
          if (p < 0.1 && dustStart < 0) spawnDust(landX, ridgeAtLand, now);
          const squash = Math.sin(p * Math.PI);
          const { y, angleDeg } = sampleRidge(landX, ridgeRect, secRect);
          place(landX, y, angleDeg + 5 * (1 - p), 1, 1 + squash * 0.15, 1 - squash * 0.21);
        } else if (elapsed < t8) {
          hideRope();
          setClimberPose("hike");
          const p = clamp01((elapsed - t7b) / (t8 - t7b));
          const x = evalSlopeX(p, landX, summitX, leg2Table);
          const { y, angleDeg } = sampleRidge(x, ridgeRect, secRect);
          place(x, y, angleDeg, 1);
        } else {
          hideRope();
          if (!reached) {
            reached = true;
            setSummitReached(true);
            setClimberPose("summit");
          }
          const cheerElapsed = elapsed - t8;
          const hop =
            cheerElapsed < 2200
              ? Math.abs(Math.sin((cheerElapsed / 2200) * Math.PI * 2)) * 9
              : 0;
          const { y } = sampleRidge(summitX, ridgeRect, secRect);
          place(summitX, y - hop, 0, 1, 1, 1, true);
          if (cheerElapsed > 4000) {
            return;
          }
        }
      } else {
        // Mobile / compact fallback: smooth direct ridge climb -> hoist -> celebrate
        hideRope();
        const p = clamp01(elapsed / baseTotal);
        if (p < 1) {
          setClimberPose("hike");
          const x = 8 + (summitX - 8) * p;
          const { y, angleDeg } = sampleRidge(x, ridgeRect, secRect);
          place(x, y, angleDeg, Math.min(1, p * 8));
        } else {
          if (!reached) {
            reached = true;
            setSummitReached(true);
            setClimberPose("summit");
          }
          const { y } = sampleRidge(summitX, ridgeRect, secRect);
          place(summitX, y, 0, 1, 1, 1, true);
          return;
        }
      }

      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [weather]);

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
    <section ref={sectionRef} className="relative">
      {/* Bright, radiant full moon (aura renders seamlessly in WeatherAtmosphere behind navbar) */}
      {isNight && (
        <div aria-hidden="true" className="pointer-events-none absolute inset-0 z-0">
          <div
            className="absolute top-8 right-[7%] h-16 w-16 rounded-full sm:top-12 sm:right-[9%] sm:h-20 sm:w-20"
            style={{
              background:
                "radial-gradient(circle at 40% 38%, #ffffff 0%, #f1f6f1 52%, #cedad0 100%)",
              boxShadow:
                "0 0 32px rgb(236 246 238 / 0.8), 0 0 80px rgb(206 226 212 / 0.45)",
            }}
          />
        </div>
      )}
      {showSun && (
        <div aria-hidden="true" className="pointer-events-none absolute inset-0 z-0">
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

      <div ref={ridgeRef} aria-hidden="true" className="pointer-events-none absolute inset-x-0 bottom-10 z-0 h-56 sm:bottom-12 sm:h-72">
        <svg viewBox="0 0 1440 240" preserveAspectRatio="none" className="h-full w-full">
          <defs>
            <linearGradient id="ridge-far" gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="0" y2="240">
              <stop offset="0%" stopColor={isNight ? "#162d24" : "#1f3522"} stopOpacity={isNight ? "0.95" : "0.26"} />
              <stop offset="68%" stopColor={isNight ? "#0e1d17" : "#1f3522"} stopOpacity={isNight ? "0.7" : "0.13"} />
              <stop offset="100%" stopColor={isNight ? "#0a1612" : "#1f3522"} stopOpacity="0" />
            </linearGradient>
            <linearGradient id="ridge-near" gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="0" y2="240">
              <stop offset="0%" stopColor={isNight ? "#091511" : "#162718"} stopOpacity={isNight ? "0.98" : "0.42"} />
              <stop offset="66%" stopColor={isNight ? "#07100d" : "#162718"} stopOpacity={isNight ? "0.86" : "0.2"} />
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
          {/* Indian Tricolour hoisted from backpack ONLY when the climber reaches the peak (1380, 58) */}
          {summitReached && (
            <g transform="translate(1378, 33)">
              {/* Expanding celebratory halo ring right behind the peak */}
              <circle
                cx="6"
                cy="10"
                r="16"
                fill="none"
                stroke="#FFD166"
                strokeWidth="1.4"
                className="summit-ring"
              />
              {/* Tricolour confetti ribbons bursting outward & gently drifting down */}
              {[
                { x: 0, y: 2, cx: "-26px", cy: "-28px", color: "#FF9933", delay: "0.05s" },
                { x: 4, y: 0, cx: "-12px", cy: "-36px", color: "#FFFFFF", delay: "0.1s" },
                { x: 10, y: 2, cx: "14px", cy: "-34px", color: "#138808", delay: "0.08s" },
                { x: 14, y: 4, cx: "28px", cy: "-22px", color: "#FFD166", delay: "0.14s" },
                { x: -2, y: 6, cx: "-34px", cy: "-14px", color: "#138808", delay: "0.18s" },
                { x: 8, y: 1, cx: "4px", cy: "-40px", color: "#FF9933", delay: "0.12s" },
                { x: 12, y: 3, cx: "22px", cy: "-30px", color: "#FFFFFF", delay: "0.22s" },
                { x: 2, y: 4, cx: "-20px", cy: "-24px", color: "#FFD166", delay: "0.2s" },
              ].map((c, idx) => (
                <rect
                  key={idx}
                  x={c.x}
                  y={c.y}
                  width="3.6"
                  height="1.9"
                  rx="0.5"
                  fill={c.color}
                  className="summit-confetti"
                  style={
                    {
                      "--cx": c.cx,
                      "--cy": c.cy,
                      animationDelay: c.delay,
                    } as React.CSSProperties
                  }
                />
              ))}
              <g className="summit-flag-pop">
                <line x1="0" y1="0" x2="0" y2="26" stroke={isNight ? "#e6efe8" : "#162718"} strokeWidth="1.6" strokeLinecap="round" opacity="0.95" />
                {/* Tiny golden finial atop the pole */}
                <circle cx="0" cy="0" r="1.4" fill="#d4a024" />
                <g>
                  <animateTransform
                    attributeName="transform"
                    type="skewY"
                    values="-3;3;-3"
                    dur="2.2s"
                    repeatCount="indefinite"
                  />
                  {/* Saffron band */}
                  <path d="M0,1.5 Q9,0.2 18,2 L18,5.8 Q9,4.2 0,5.5 Z" fill="#FF9933" />
                  {/* White band */}
                  <path d="M0,5.5 Q9,4.2 18,5.8 L18,9.6 Q9,8.2 0,9.5 Z" fill="#FFFFFF" />
                  {/* India Green band */}
                  <path d="M0,9.5 Q9,8.2 18,9.6 L18,13.4 Q9,12.2 0,13.5 Z" fill="#138808" />
                  {/* Navy Ashoka Chakra */}
                  <circle cx="9" cy="7.1" r="1.35" fill="none" stroke="#000080" strokeWidth="0.5" />
                  <circle cx="9" cy="7.1" r="0.35" fill="#000080" />
                </g>
              </g>
            </g>
          )}
        </svg>
      </div>

      {/* Live grappling rope overlay connecting climber to "Start free evaluation" + landing dust */}
      <svg
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 z-20 h-full w-full overflow-visible"
      >
        <g ref={ropeGroupRef} style={{ opacity: 0, transition: "opacity 140ms ease" }}>
          <path
            ref={ropePathRef}
            d="M0 0 Q0 0 0 0"
            fill="none"
            stroke={isNight ? "#dbe6da" : "#3a2d1f"}
            strokeWidth="1.75"
            strokeDasharray="3.2 2.2"
            strokeLinecap="round"
          />
          <g ref={ropeHookRef} transform="translate(0, 0)">
            {/* Sculpted 2-prong grappling hook & eye ring */}
            <circle cx="0" cy="4.2" r="1.4" fill="none" stroke={isNight ? "#ffd166" : "#2b2118"} strokeWidth="1.1" />
            <line x1="0" y1="-2" x2="0" y2="3" stroke={isNight ? "#ffd166" : "#162718"} strokeWidth="1.6" strokeLinecap="round" />
            <path
              d="M -4.2 1.8 C -4.6 -1.4 -1.6 -2.6 0 -2.4 C 1.6 -2.6 4.6 -1.4 4.2 1.8"
              fill="none"
              stroke={isNight ? "#ffd166" : "#162718"}
              strokeWidth="1.5"
              strokeLinecap="round"
            />
          </g>
        </g>

        {/* Subtle boot-impact dust puff when landing on buttons or ridge */}
        <g ref={dustRef} style={{ opacity: 0 }}>
          <ellipse cx="-8" cy="-1.5" rx="4.5" ry="2.2" fill={isNight ? "#b8c8be" : "#6f776c"} />
          <ellipse cx="0" cy="-2.2" rx="5.5" ry="2.6" fill={isNight ? "#d0ddd5" : "#858d81"} />
          <ellipse cx="8" cy="-1.5" rx="4.2" ry="2.1" fill={isNight ? "#b8c8be" : "#6f776c"} />
        </g>
      </svg>

      {/* Mountaineer layer positioned at section level so he can climb & leap across buttons */}
      <div
        ref={climberRef}
        aria-hidden="true"
        className="pointer-events-none absolute z-20 h-14 w-9 will-change-transform"
        style={{ opacity: 0, left: 0, top: 0, transformOrigin: "50% 90%" }}
      >
        <svg
          viewBox="0 0 46 82"
          className={`${pose === "hike" ? "climber-figure" : pose === "summit" ? "climber-figure-summit" : "climber-figure-active"} h-full w-full overflow-visible`}
        >
            {/* Soft ground contact shadow anchoring boots (fades subtly while airborne/on rope) */}
            <ellipse
              cx="21"
              cy="71.5"
              rx="9"
              ry="2.1"
              fill="rgba(0,0,0,0.26)"
              opacity={pose === "jump" || pose === "rope" ? 0.08 : 1}
            />

            {/* Headlamp beam cutting ahead in mist or night */}
            {(weather === "misty" || weather === "night") && (
              <path
                d={weather === "night" ? "M26 11.5 L86 -2 L86 28 Z" : "M26 11.5 L74 2 L74 26 Z"}
                fill={weather === "night" ? "rgb(255 244 188 / 0.4)" : "rgb(255 246 204 / 0.3)"}
                style={{ filter: "blur(2.2px)" }}
              />
            )}

            {/* Cold alpine breath puff in snow */}
            {weather === "snowy" && (
              <circle cx="28" cy="13.5" r="2.6" fill="#ffffff" className="climber-breath" />
            )}

            {/* Fluttering warm scarf in snow */}
            {weather === "snowy" && (
              <path
                d="M19 18 Q9 19 1 13.5 Q4 23 19 21 Z"
                fill="#c24838"
                className="climber-scarf"
              />
            )}

            {/* Legs driven by real pose: grounded, throw, hand-over-hand rope scramble, brisk button walk, crouch, split-stride jump, landing absorption, or trekking */}
            {summitReached || pose === "throw" ? (
              <>
                <path d="M16.5,39 L14,68 L18.2,68 L20.2,39 Z" fill="#232a30" />
                <path d="M13.4,66.8 L18.5,66.8 L22.2,69 C22.8,69.4 22.7,70.8 21.5,71 L13.2,70.8 Z" fill="#5c3d28" />
                <path d="M13.2,69.6 L22.3,69.8 L22,71.2 L13.2,71 Z" fill="#1a1d1f" />
                <path d="M22.2,39 L25.5,68 L21.4,68 L19.8,39 Z" fill="#313940" />
                <path d="M20.9,66.8 L26.1,66.8 L30.2,69 C30.8,69.4 30.7,70.8 29.5,71 L20.8,70.8 Z" fill="#6a472f" />
                <path d="M20.8,69.6 L30.3,69.8 L30,71.2 L20.8,71 Z" fill="#1a1d1f" />
              </>
            ) : pose === "rope" ? (
              <>
                <g transform="translate(20 39)">
                  <g className="climber-rope-leg-l">
                    <path d="M-2.7,0 L-1.8,14.5 L2.2,14.5 L2.5,0 Z" fill="#232a30" />
                    <g transform="translate(0.4 13.8) rotate(36)">
                      <path d="M-2,0 L-1.8,13.5 L2,13.5 L2.2,0 Z" fill="#232a30" />
                      <path d="M-2.3,12.2 L1.8,12.2 L7.2,14 C8,14.4 7.9,16 6.8,16.2 L-2.5,16 Z" fill="#5c3d28" />
                    </g>
                  </g>
                </g>
                <g transform="translate(21 39)">
                  <g className="climber-rope-leg-r">
                    <path d="M-2.8,0 L-1.9,14.5 L2.4,14.5 L2.7,0 Z" fill="#313940" />
                    <g transform="translate(0.4 13.8) rotate(38)">
                      <path d="M-2.1,0 L-1.9,13.5 L2.1,13.5 L2.3,0 Z" fill="#313940" />
                      <path d="M-2.4,12.2 L1.9,12.2 L7.4,14 C8.2,14.4 8.1,16 7,16.2 L-2.6,16 Z" fill="#6a472f" />
                    </g>
                  </g>
                </g>
              </>
            ) : pose === "crouch" || pose === "land" ? (
              <>
                <g transform="translate(19.5 39) rotate(-32)">
                  <path d="M-2.8,0 L-2,14 L2.4,14 L2.6,0 Z" fill="#232a30" />
                  <g transform="translate(0.2 13.2) rotate(56)">
                    <path d="M-2.1,0 L-1.9,13.8 L2,13.8 L2.3,0 Z" fill="#232a30" />
                    <path d="M-2.4,12.6 L1.8,12.6 L7.3,14.4 C8.1,14.8 8,16.4 6.8,16.6 L-2.5,16.4 Z" fill="#5c3d28" />
                  </g>
                </g>
                <g transform="translate(21.5 39) rotate(-22)">
                  <path d="M-2.9,0 L-2,14 L2.5,14 L2.8,0 Z" fill="#313940" />
                  <g transform="translate(0.2 13.2) rotate(44)">
                    <path d="M-2.2,0 L-2,13.8 L2.1,13.8 L2.4,0 Z" fill="#313940" />
                    <path d="M-2.5,12.6 L1.9,12.6 L7.6,14.4 C8.4,14.8 8.3,16.4 7,16.6 L-2.6,16.4 Z" fill="#6a472f" />
                  </g>
                </g>
              </>
            ) : pose === "jump" ? (
              <>
                {/* Trailing rear leg extended back */}
                <g transform="translate(19.5 39) rotate(36)">
                  <path d="M-2.7,0 L-1.8,14.5 L2.2,14.5 L2.5,0 Z" fill="#232a30" />
                  <g transform="translate(0.3 13.8) rotate(22)">
                    <path d="M-2,0 L-1.8,13.8 L2,13.8 L2.2,0 Z" fill="#232a30" />
                    <path d="M-2.3,12.5 L1.8,12.5 L7.2,14.3 C8,14.7 7.9,16.3 6.8,16.5 L-2.5,16.3 Z" fill="#5c3d28" />
                  </g>
                </g>
                {/* Lead leg driven dynamically forward & tucked */}
                <g transform="translate(21.5 39) rotate(-46)">
                  <path d="M-2.9,0 L-2,14.5 L2.4,14.5 L2.7,0 Z" fill="#313940" />
                  <g transform="translate(0.3 13.8) rotate(58)">
                    <path d="M-2.1,0 L-1.9,13.8 L2.1,13.8 L2.3,0 Z" fill="#313940" />
                    <path d="M-2.4,12.5 L1.9,12.5 L7.5,14.3 C8.3,14.7 8.2,16.3 7,16.5 L-2.6,16.3 Z" fill="#6a472f" />
                  </g>
                </g>
              </>
            ) : pose === "walk_btn" ? (
              <>
                <g transform="translate(20 39)">
                  <g className="climber-walk-leg-a">
                    <path d="M-2.7,0 L-1.9,15 L2.3,15 L2.6,0 Z" fill="#232a30" />
                    <g transform="translate(0.3 14) rotate(10)">
                      <path d="M-2.1,0 L-1.9,14.2 L2,14.2 L2.3,0 Z" fill="#232a30" />
                      <path d="M-2.4,13 L1.8,13 L7.4,14.8 C8.2,15.2 8.2,16.8 7,17 L-2.6,16.8 Z" fill="#5c3d28" />
                    </g>
                  </g>
                </g>
                <g transform="translate(21 39)">
                  <g className="climber-walk-leg-b">
                    <path d="M-2.8,0 L-2,15 L2.4,15 L2.8,0 Z" fill="#313940" />
                    <g transform="translate(0.3 14) rotate(10)">
                      <path d="M-2.2,0 L-2,14.2 L2.1,14.2 L2.4,0 Z" fill="#313940" />
                      <path d="M-2.5,13 L2,13 L7.6,14.8 C8.4,15.2 8.4,16.8 7.1,17 L-2.7,16.8 Z" fill="#6a472f" />
                    </g>
                  </g>
                </g>
              </>
            ) : (
              <>
                {/* Back leg (charcoal trekking trousers -> brown leather hiking boot) */}
                <g transform="translate(20 39)">
                  <g>
                    <animateTransform attributeName="transform" type="rotate" values="-24;28;-24" dur="1.8s" repeatCount="indefinite" calcMode="spline" keySplines="0.45 0 0.55 1; 0.45 0 0.55 1" />
                    <path d="M-2.8,0 C-3.2,6 -2.4,11 -1.8,15.5 L2.4,15.5 C2.8,11 3.2,6 2.8,0 Z" fill="#232a30" />
                    <g transform="translate(0.3 14.5)">
                      <g>
                        <animateTransform attributeName="transform" type="rotate" values="30;4;30" dur="1.8s" repeatCount="indefinite" calcMode="spline" keySplines="0.45 0 0.55 1; 0.45 0 0.55 1" />
                        <path d="M-2.1,0 L-1.9,14.5 L2,14.5 L2.4,0 Z" fill="#232a30" />
                        <path d="M-2.4,13.2 L1.8,13.2 L7.4,15 C8.2,15.4 8.2,17 7,17.2 L-2.6,17 Z" fill="#5c3d28" />
                        <path d="M-2.6,15.8 L7.6,16 L7.3,17.3 L-2.6,17.2 Z" fill="#1a1d1f" />
                      </g>
                    </g>
                  </g>
                </g>

                {/* Front leg (strong uphill knee drive & brown leather boot) */}
                <g transform="translate(21 39)">
                  <g>
                    <animateTransform attributeName="transform" type="rotate" values="28;-24;28" dur="1.8s" repeatCount="indefinite" calcMode="spline" keySplines="0.45 0 0.55 1; 0.45 0 0.55 1" />
                    <path d="M-3,0 C-3.4,6 -2.6,11 -2,15.5 L2.6,15.5 C3,11 3.4,6 3,0 Z" fill="#313940" />
                    <g transform="translate(0.3 14.5)">
                      <g>
                        <animateTransform attributeName="transform" type="rotate" values="4;32;4" dur="1.8s" repeatCount="indefinite" calcMode="spline" keySplines="0.45 0 0.55 1; 0.45 0 0.55 1" />
                        <path d="M-2.2,0 L-2,14.5 L2.2,14.5 L2.5,0 Z" fill="#313940" />
                        <path d="M-2.5,13.2 L2,13.2 L7.8,15 C8.6,15.4 8.6,17 7.2,17.2 L-2.7,17 Z" fill="#6a472f" />
                        <path d="M-2.7,15.8 L8,16 L7.6,17.3 L-2.7,17.2 Z" fill="#1a1d1f" />
                      </g>
                    </g>
                  </g>
                </g>
              </>
            )}

            {/* Back arm driven by real pose */}
            {summitReached ? (
              <>
                <g transform="translate(17 21)">
                  <g className="climber-cheer-left">
                    <path d="M-1.5,1 L-7.5,-12.5 L-4.5,-14 L2,-0.5 Z" fill={weather === "snowy" ? "#2a4d69" : weather === "rainy" ? "#1e5245" : "#2f5336"} />
                    <circle cx="-6" cy="-13.6" r="1.9" fill={weather === "snowy" ? "#23282d" : "#c68d66"} />
                  </g>
                </g>
                <g transform="translate(24.5 21)">
                  <g className="climber-cheer-right">
                    <path d="M-1.8,-0.5 L5.5,-14 L8.5,-12.5 L1.4,1 Z" fill={weather === "snowy" ? "#345d7e" : weather === "rainy" ? "#246353" : "#3a6542"} />
                    <circle cx="7.2" cy="-13.6" r="1.9" fill={weather === "snowy" ? "#23282d" : "#c68d66"} />
                  </g>
                </g>
              </>
            ) : pose === "rope" ? (
              <g transform="translate(18.5 21)">
                <g className="climber-rope-arm-l">
                  <path d="M-2,0 L-1.6,13.5 L1.6,13.5 L2,0 Z" fill={weather === "snowy" ? "#2a4d69" : weather === "rainy" ? "#1e5245" : "#2f5336"} />
                  <circle cx="0" cy="14" r="1.75" fill={weather === "snowy" ? "#23282d" : "#c68d66"} />
                </g>
              </g>
            ) : pose === "crouch" || pose === "land" ? (
              <g transform="translate(18 22) rotate(48)">
                <path d="M-2,0 L-2.2,11.8 L1.4,11.8 L2,0 Z" fill={weather === "snowy" ? "#2a4d69" : weather === "rainy" ? "#1e5245" : "#2f5336"} />
                <circle cx="-0.4" cy="12.4" r="1.7" fill={weather === "snowy" ? "#23282d" : "#c68d66"} />
              </g>
            ) : pose === "jump" ? (
              <g transform="translate(18 22) rotate(62)">
                <path d="M-2,0 L-2.2,12 L1.4,12 L2,0 Z" fill={weather === "snowy" ? "#2a4d69" : weather === "rainy" ? "#1e5245" : "#2f5336"} />
                <circle cx="-0.4" cy="12.6" r="1.7" fill={weather === "snowy" ? "#23282d" : "#c68d66"} />
              </g>
            ) : pose === "throw" ? (
              <g transform="translate(18 22) rotate(26)">
                <path d="M-2,0 L-2.2,11.5 L1.4,11.5 L2,0 Z" fill={weather === "snowy" ? "#2a4d69" : weather === "rainy" ? "#1e5245" : "#2f5336"} />
                <circle cx="-0.4" cy="12.2" r="1.7" fill={weather === "snowy" ? "#23282d" : "#c68d66"} />
              </g>
            ) : pose === "walk_btn" ? (
              <g transform="translate(18 22)">
                <g className="climber-walk-arm-a">
                  <path d="M-2,0 L-2.4,11.5 C-2.4,13.2 -0.2,13.4 0.6,12 L2,0 Z" fill={weather === "snowy" ? "#2a4d69" : weather === "rainy" ? "#1e5245" : "#2f5336"} />
                  <circle cx="-0.8" cy="12.6" r="1.7" fill={weather === "snowy" ? "#23282d" : "#c68d66"} />
                </g>
              </g>
            ) : (
              <g transform="translate(18 22)">
                <g>
                  <animateTransform attributeName="transform" type="rotate" values="28;-24;28" dur="1.8s" repeatCount="indefinite" calcMode="spline" keySplines="0.45 0 0.55 1; 0.45 0 0.55 1" />
                  <path d="M-2,0 L-2.6,11.5 C-2.6,13.2 -0.2,13.4 0.6,12 L2,0 Z" fill={weather === "snowy" ? "#2a4d69" : weather === "rainy" ? "#1e5245" : "#2f5336"} />
                  <circle cx="-0.8" cy="12.6" r="1.7" fill={weather === "snowy" ? "#23282d" : "#c68d66"} />
                </g>
              </g>
            )}

            {/* Realistic khaki-tan canvas expedition backpack + rolled sleeping mat */}
            <g>
              {!summitReached && (
                <animateTransform attributeName="transform" type="translate" values="0,0; 0,-1.1; 0,0" dur="0.9s" repeatCount="indefinite" />
              )}
              {/* Rolled sleeping mat strapped on top */}
              <rect x="6.5" y="15.5" width="9.5" height="4.2" rx="2.1" fill={weather === "snowy" ? "#5c7080" : "#4b6a50"} stroke="#263628" strokeWidth="0.6" />
              {/* Folded Tricolour stays tucked in pack ONLY until hoisted at the summit */}
              {!summitReached && (
                <>
                  <line x1="9" y1="10.5" x2="10.2" y2="21" stroke={isNight ? "#dbe6da" : "#2b2118"} strokeWidth="1" strokeLinecap="round" />
                  <rect x="8.3" y="10.5" width="1.8" height="2" rx="0.4" fill="#FF9933" />
                  <rect x="8.5" y="12.5" width="1.8" height="1.5" rx="0.2" fill="#FFFFFF" />
                  <rect x="8.7" y="14" width="1.8" height="1.8" rx="0.4" fill="#138808" />
                </>
              )}
              {/* Main canvas pack body */}
              <path
                d="M7.5 19.5 h9 a2.5 2.5 0 0 1 2.5 2.5 v13 a2.5 2.5 0 0 1 -2.5 2.5 h-8.5 a2.5 2.5 0 0 1 -2.5 -2.5 v-13 a2 2 0 0 1 2 -2.5 z"
                fill="#7d6b4d"
                stroke="#433827"
                strokeWidth="0.7"
              />
              {/* Leather lid flap + buckle strap */}
              <path d="M6.2 24.2 Q12.5 25.8 18.2 23.6" fill="none" stroke="#3c2e1f" strokeWidth="1.2" />
              <rect x="11" y="24" width="2.2" height="2.4" rx="0.4" fill="#d4a024" />
              {/* Hip belt wrapping waist */}
              <path d="M12 35.5 L20.5 36.2" stroke="#3c2e1f" strokeWidth="2.1" strokeLinecap="round" />
            </g>

            {/* Full-color torso, weather jacket, realistic face, hair & headgear */}
            {weather === "snowy" ? (
              <>
                <path d="M15.5 17 C11.5 18.5 11.2 27 12.8 39.5 C14.5 42.2 27.2 42 28.8 39 C30.4 27 28 18.5 23 17 Z" fill="#2a4d69" stroke="#182e40" strokeWidth="0.9" />
                <path d="M12.5 23.5 Q20.5 25 28.5 23.5" fill="none" stroke="#182e40" strokeWidth="0.85" />
                <path d="M12.2 29.2 Q20.5 30.8 28.8 29.2" fill="none" stroke="#182e40" strokeWidth="0.85" />
                <path d="M12.6 35 Q20.5 36.5 28.5 35" fill="none" stroke="#182e40" strokeWidth="0.85" />
                <line x1="23.5" y1="18" x2="23.5" y2="40" stroke="#e0a938" strokeWidth="0.9" />
                {/* Fur-trimmed hood with warm visible face */}
                <circle cx="22.4" cy="12" r="5.6" fill="#2a4d69" stroke="#182e40" strokeWidth="0.9" />
                <circle cx="24" cy="12.1" r="3.4" fill="#c68d66" />
                <circle cx="25.2" cy="11.5" r="0.55" fill="#1e1a18" />
                <path d="M24.2 13.4 Q25.3 14.1 26.2 13.4" fill="none" stroke="#6b3e26" strokeWidth="0.55" strokeLinecap="round" />
                <path d="M18.8 8.2 Q23.6 5.2 27.4 9" fill="none" stroke="#eef3f7" strokeWidth="1.9" strokeLinecap="round" />
              </>
            ) : weather === "rainy" ? (
              <>
                <path d="M15.5 17 C12 18.5 11.4 27 12 42 C14.5 44.6 27.5 44.6 29.5 42 C30 27 28 18.5 23 17 Z" fill="#1e5245" stroke="#102e27" strokeWidth="0.9" />
                <line x1="23" y1="18" x2="23" y2="42.5" stroke="#f2c94c" strokeWidth="0.95" />
                {/* Waterproof hood with visible face */}
                <path d="M16.5 15.8 Q16.2 6.8 22.5 6.4 Q27.8 6.8 28.4 12.2 L30.2 13 L26.5 15.6 Z" fill="#1e5245" stroke="#102e27" strokeWidth="0.9" />
                <circle cx="24.2" cy="12.2" r="3.2" fill="#c68d66" />
                <circle cx="25.4" cy="11.6" r="0.55" fill="#1e1a18" />
                <path d="M24.5 13.5 Q25.5 14 26.3 13.4" fill="none" stroke="#6b3e26" strokeWidth="0.55" strokeLinecap="round" />
              </>
            ) : (
              <>
                {/* Rich olive-field climbing jacket with warm ochre yoke & zip */}
                <path d="M16.5 17.5 C13.5 19 13 27 14 39.5 C16.5 41.5 25.5 41.5 27.5 39 C28.6 27 27 19 22.8 17.5 Z" fill="#32593a" stroke="#1b3320" strokeWidth="0.7" />
                <path d="M15.8 18.5 Q21.5 22 27.2 19.5 L26.8 23.2 Q21.2 25.2 14.8 22.5 Z" fill="#c9952a" opacity="0.88" />
                <line x1="22.8" y1="18.2" x2="22.8" y2="39.8" stroke="#16291a" strokeWidth="0.8" />
                {/* Backpack shoulder strap crossing chest */}
                <path d="M17.5 18.5 Q18.5 26 17.2 33" fill="none" stroke="#3c2e1f" strokeWidth="1.6" strokeLinecap="round" />
                {/* Warm neck + realistic face with hair, eye & slight smile */}
                <rect x="20.4" y="14.5" width="3.8" height="3.8" rx="1.2" fill="#b77f59" />
                <circle cx="22.8" cy="11.5" r="4.6" fill="#c68d66" />
                {/* Crisp dark hair beneath cap */}
                <path d="M18.2 11.4 Q18.4 7 23 6.8 Q26 6.8 27 9.4 L21 9.8 L19.8 12.6 Z" fill="#1e1a18" />
                {/* Eye + nose + warm determined smile */}
                <circle cx="25.2" cy="11.2" r="0.6" fill="#1e1a18" />
                <path d="M26.6 11.8 L27.3 12.5 L26.4 12.7" fill="none" stroke="#9e6a48" strokeWidth="0.55" strokeLinecap="round" />
                <path d="M24.2 13.5 Q25.3 14.2 26.2 13.5" fill="none" stroke="#6b3e26" strokeWidth="0.55" strokeLinecap="round" />
                {/* Classic trekking cap pointing uphill */}
                <path d="M18 9.8 Q22.8 6 27.6 9.5 L30.8 10.6 L27 11.4 Z" fill="#2b4a31" stroke="#162718" strokeWidth="0.6" />
              </>
            )}

            {/* Headlamp bulb in mist or night */}
            {(weather === "misty" || weather === "night") && (
              <circle cx="27" cy="11.2" r="1.7" fill="#fff8d6" />
            )}

            {/* Warm lantern carried while climbing at dusk or night (set down while cheering) */}
            {!summitReached && (weather === "sunset" || weather === "night") && (
              <g>
                <circle
                  cx="35"
                  cy="33"
                  r="10.5"
                  fill="rgb(255 196 84 / 0.34)"
                  className="climber-lantern-glow"
                />
                <line x1="33.5" y1="27" x2="33.5" y2="30.5" stroke="#162718" strokeWidth="1.2" />
                <rect x="31.2" y="30" width="4.6" height="5.8" rx="1.2" fill="#ffd166" stroke="#162718" strokeWidth="1" />
                <circle cx="33.5" cy="33" r="1.4" fill="#fffbe6" />
              </g>
            )}

            {/* Celebratory summit sparkles bursting right when the hiker reaches the flag */}
            <g className="summit-burst" transform="translate(23, 8)">
              <circle cx="0" cy="-16" r="1.9" fill="#ffd166" />
              <circle cx="-13" cy="-11" r="1.6" fill="#fff6cc" />
              <circle cx="13" cy="-10" r="1.7" fill="#ffd166" />
              <circle cx="-16" cy="-1" r="1.4" fill="#d7e3d0" />
              <circle cx="17" cy="0" r="1.5" fill="#fff6cc" />
              <circle cx="-8" cy="-18" r="1.3" fill="#e27d42" />
              <circle cx="9" cy="-17" r="1.4" fill="#e27d42" />
            </g>

            {/* Lead arm + gear driven by real pose */}
            {!summitReached && pose === "rope" ? (
              <g transform="translate(24 21)">
                <g className="climber-rope-arm-r">
                  <path d="M-2,0 L-1.6,13.5 L1.6,13.5 L2,0 Z" fill={weather === "snowy" ? "#345d7e" : weather === "rainy" ? "#246353" : "#3a6542"} />
                  <circle cx="0" cy="14" r="1.8" fill={weather === "snowy" ? "#23282d" : "#c68d66"} />
                </g>
              </g>
            ) : !summitReached && pose === "throw" ? (
              <g transform="translate(24 21)">
                <g className="climber-throw-arm">
                  <path d="M-2,0 L-1.6,13.5 L1.6,13.5 L2,0 Z" fill={weather === "snowy" ? "#345d7e" : weather === "rainy" ? "#246353" : "#3a6542"} />
                  <circle cx="0" cy="14" r="1.85" fill={weather === "snowy" ? "#23282d" : "#c68d66"} />
                </g>
              </g>
            ) : !summitReached && pose === "jump" ? (
              <g transform="translate(23.5 22) rotate(-66)">
                <path d="M-2,0 L-1.7,12.5 L1.7,12.5 L2,0 Z" fill={weather === "snowy" ? "#345d7e" : weather === "rainy" ? "#246353" : "#3a6542"} />
                <circle cx="0" cy="13" r="1.8" fill={weather === "snowy" ? "#23282d" : "#c68d66"} />
              </g>
            ) : !summitReached && (pose === "crouch" || pose === "land") ? (
              <g transform="translate(23.5 22) rotate(-28)">
                <path d="M-2,0 L-1.7,12 L1.7,12 L2,0 Z" fill={weather === "snowy" ? "#345d7e" : weather === "rainy" ? "#246353" : "#3a6542"} />
                <circle cx="0" cy="12.6" r="1.8" fill={weather === "snowy" ? "#23282d" : "#c68d66"} />
              </g>
            ) : !summitReached && pose === "walk_btn" ? (
              <g transform="translate(23.5 22)">
                <g className="climber-walk-leg-a">
                  <path d="M-2,0 L-1.7,11.8 L1.7,11.8 L2,0 Z" fill={weather === "snowy" ? "#345d7e" : weather === "rainy" ? "#246353" : "#3a6542"} />
                  <circle cx="0" cy="12.4" r="1.8" fill={weather === "snowy" ? "#23282d" : "#c68d66"} />
                </g>
              </g>
            ) : !summitReached ? (
              <g transform="translate(23.5 22.5)" fill="none" strokeLinecap="round" strokeLinejoin="round">
                <g>
                  <animateTransform attributeName="transform" type="rotate" values="18;38;18" dur="1.8s" repeatCount="indefinite" calcMode="spline" keySplines="0.45 0 0.55 1; 0.45 0 0.55 1" />
                  <path d="M0 0 L10.8 9" stroke={weather === "snowy" ? "#345d7e" : weather === "rainy" ? "#246353" : "#3a6542"} strokeWidth="3.8" />
                  <g transform="translate(10.8 9)">
                    <g>
                      <animateTransform attributeName="transform" type="rotate" values="2;24;2" dur="1.8s" repeatCount="indefinite" calcMode="spline" keySplines="0.35 0 0.2 1; 0.2 0 0.55 1" />
                      {/* Trekking pole shaft + ergonomic grip + snow basket */}
                      <path d="M-0.4 -6.5 L12 43" stroke="#2a241e" strokeWidth="2.1" />
                      <path d="M-0.6 -6.5 L0.6 -1.5" stroke="#161412" strokeWidth="3.2" />
                      <ellipse cx="10.7" cy="38" rx="3.4" ry="1" fill="#161412" stroke="none" />
                      {/* Gripping hand / glove */}
                      <circle cx="0" cy="0" r="2" fill={weather === "snowy" ? "#23282d" : "#c68d66"} stroke="none" />
                    </g>
                  </g>
                </g>
              </g>
            ) : null}
          </svg>
      </div>

      <div className="section-shell relative z-10 flex min-h-[calc(100svh-4.25rem)] flex-col items-center justify-center pt-12 pb-44 text-center sm:min-h-[calc(100svh-4.5rem)] sm:pt-14 sm:pb-52">
        <div className="animate-fade-up mx-auto max-w-2xl">
          <h1
            className={`font-serif text-[clamp(2.65rem,5.4vw,4.35rem)] font-normal leading-[1.06] tracking-[-0.028em] ${
              isNight ? "!text-[#f4f7f5]" : "text-ink"
            }`}
          >
            You are what you
            <br />
            <em className="italic opacity-95">think</em> you are.
          </h1>

          <p
            style={{ fontFamily: '"Palatino Linotype", "Book Antiqua", Palatino, Georgia, serif' }}
            className={`mx-auto mt-5 max-w-xl text-[16px] leading-[1.7] tracking-[0.002em] sm:mt-6 sm:text-[17px] ${
              isNight ? "!text-[#c7d5cd]" : "text-muted"
            }`}
          >
            Reflect reads your TAT, WAT, SRT, and SDT together with your PIQ,
            so feedback reflects your real pattern rather than one lucky story.
            Practise all tests, GTO, and Personal Interview in one focused
            workspace.
          </p>

          <div className="mt-8 flex flex-wrap items-center justify-center gap-3 sm:mt-9">
            <div ref={startBtnRef} className="inline-flex">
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
            </div>

            <a
              ref={howBtnRef}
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

    <section className="relative z-10 pb-16 pt-12 sm:pb-24 sm:pt-16">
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
