"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { AuthModalMode } from "@/components/AuthModal";
import { isLeftPeakId, LEFT_CLIFF_EDGE, LeftPeak, LeftPeakId } from "@/components/LeftPeak";
import { WeatherMode } from "@/components/WeatherAtmosphere";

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

function ridgeJoinAt(
  from: readonly [number, number],
  to: readonly [number, number],
  t: number,
): readonly [number, number] {
  return [from[0] + (to[0] - from[0]) * t, from[1] + (to[1] - from[1]) * t];
}

function backRangePath(
  startX: number,
  startY: number,
  join: readonly [number, number],
  peaks: ReadonlyArray<readonly [number, number]>,
) {
  const n = (v: number) => v.toFixed(1);
  const parts = [`M${n(startX)},${n(startY)}`];
  for (const [x, y] of peaks) parts.push(`L${n(x)},${n(y)}`);
  parts.push(`L${n(join[0])},${n(join[1])}`);
  parts.push(`L${n(join[0])},240`);
  parts.push(`L${n(startX)},240`);
  parts.push("Z");
  return parts.join(" ");
}

function sampleRidge(
  xPx: number,
  ridgeRect: DOMRect,
  secRect: DOMRect,
): { y: number; angleDeg: number } {
  const relX = Math.max(0, Math.min(1, xPx / Math.max(1, ridgeRect.width)));
  const svgX = relX * 1440;
  const slopeAt = (svgX: number) => {
    const cx = Math.max(0, Math.min(1440, svgX));
    let i = 0;
    while (i < RIDGE_PTS.length - 2 && RIDGE_PTS[i + 1][0] < cx) i++;
    const [x1, y1] = RIDGE_PTS[i];
    const [x2, y2] = RIDGE_PTS[i + 1];
    const t = x2 === x1 ? 0 : (cx - x1) / (x2 - x1);
    const svgY = y1 + (y2 - y1) * t;
    const dy = ((y2 - y1) / 240) * ridgeRect.height;
    const dx = ((x2 - x1) / 1440) * ridgeRect.width;
    return { svgY, slopeDeg: (Math.atan2(dy, dx) * 180) / Math.PI };
  };

  const center = slopeAt(svgX);
  const leftS = slopeAt(svgX - 18);
  const rightS = slopeAt(svgX + 18);
  const avgSlope = leftS.slopeDeg * 0.25 + center.slopeDeg * 0.5 + rightS.slopeDeg * 0.25;
  const pxY = ridgeRect.top - secRect.top + (center.svgY / 240) * ridgeRect.height;
  // Going uphill (avgSlope < 0) leans forward (+angle) smoothly over crests and saddles
  const angleDeg = Math.max(-5, Math.min(14, -avgSlope * 0.65));
  return { y: pxY, angleDeg };
}

function easeInOut(t: number): number {
  return t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
}

function easeOutCubic(t: number): number {
  return 1 - Math.pow(1 - t, 3);
}

function clamp01(t: number): number {
  return Math.max(0, Math.min(1, t));
}

interface PaceProfile {
  /** Multiplier on rope, button-walk, and transition durations (>1 = slower, more cautious) */
  tempo: number;
  /** Extra resistance per unit uphill steepness on mountain ridges */
  uphillCost: number;
  /** Speed factor on downhill saddles (lower = faster) */
  downhillCost: number;
  /** Walking step cadence on mountain slopes (rad/s) */
  ridgeStepFreq: number;
  /** Walking step cadence on flat button edges (rad/s) */
  btnStepFreq: number;
  /** Stride amplitude (smaller careful steps in harsh weather) */
  strideAmp: number;
}

const WEATHER_PACE: Record<WeatherMode, PaceProfile> = {
  // Steady walk in every weather. Sunny is the baseline; harsher weather slows from there.
  sunny: { tempo: 1.12, uphillCost: 1.05, downhillCost: 1.02, ridgeStepFreq: 3.5, btnStepFreq: 4.55, strideAmp: 0.94 },
  sunset: { tempo: 1.21, uphillCost: 1.16, downhillCost: 1.06, ridgeStepFreq: 3.25, btnStepFreq: 4.3, strideAmp: 0.9 },
  misty: { tempo: 1.3, uphillCost: 1.28, downhillCost: 1.1, ridgeStepFreq: 3.05, btnStepFreq: 4.0, strideAmp: 0.86 },
  night: { tempo: 1.39, uphillCost: 1.36, downhillCost: 1.14, ridgeStepFreq: 2.85, btnStepFreq: 3.8, strideAmp: 0.84 },
  rainy: { tempo: 1.5, uphillCost: 1.52, downhillCost: 1.2, ridgeStepFreq: 2.7, btnStepFreq: 3.55, strideAmp: 0.8 },
  snowy: { tempo: 1.7, uphillCost: 1.82, downhillCost: 1.28, ridgeStepFreq: 2.3, btnStepFreq: 3.15, strideAmp: 0.74 },
};

function buildSlopeProgressTable(
  startX: number,
  endX: number,
  ridgeRect: DOMRect,
  secRect: DOMRect,
  uphillCost: number,
  downhillCost: number,
  steps = 48,
): number[] {
  const cum: number[] = [0];
  let prev = sampleRidge(startX, ridgeRect, secRect);
  for (let i = 1; i <= steps; i++) {
    const x = startX + ((endX - startX) * i) / steps;
    const cur = sampleRidge(x, ridgeRect, secRect);
    const dx = Math.abs((endX - startX) / steps);
    const dy = cur.y - prev.y;
    // Screen y grows downward, so a negative dy is uphill in either walk direction.
    const grade = dx < 0.5 ? 0 : -dy / dx;
    const slopePenalty =
      grade > 0.03
        ? 1 + Math.min(1.45, grade * uphillCost)
        : grade < -0.03
          ? downhillCost
          : 1;
    const dist = Math.hypot(dx, dy) * slopePenalty;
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

interface RigState {
  hipL: number;
  kneeL: number;
  footL: number;
  hipR: number;
  kneeR: number;
  footR: number;
  shL: number;
  elL: number;
  shR: number;
  elR: number;
  torsoY: number;
  torsoRot: number;
  packY: number;
  packRot: number;
  headRot: number;
  poleOp: number;
  shadowOp: number;
}

const BASE_RIG: RigState = {
  hipL: 0,
  kneeL: 0,
  footL: 0,
  hipR: 0,
  kneeR: 0,
  footR: 0,
  shL: 0,
  elL: -18,
  shR: 0,
  elR: -22,
  torsoY: 0,
  torsoRot: 0,
  packY: 0,
  packRot: 0,
  headRot: 0,
  poleOp: 1,
  shadowOp: 1,
};

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function blendRig(cur: RigState, target: RigState, alpha: number): void {
  const keys = Object.keys(cur) as Array<keyof RigState>;
  for (const k of keys) {
    cur[k] = lerp(cur[k], target[k], alpha);
  }
}

/**
 * Biomechanical 2-bone walk / hike cycle:
 * - Hip swing with phase shift π
 * - Double knee bend (contact absorption + passing clearance fold)
 * - Heel-to-toe ankle roll
 * - Contrapposto arm swing with elbow lag
 * - Vertical Center-of-Gravity wave (2× step frequency) + lagging backpack inertia
 */
function evalWalkRig(phase: number, strideAmp: number, uphill: number, withPole: boolean): RigState {
  const s = Math.sin(phase);
  const c = Math.cos(phase);
  const s2 = Math.sin(phase + Math.PI);
  const c2 = Math.cos(phase + Math.PI);

  // Double knee bend: bend sharply while swinging forward (c > 0) and cushion on contact (s < -0.5)
  const kneeL = Math.max(2, (c * 0.5 + 0.5) * 34 * strideAmp + Math.max(0, -s - 0.3) * 16 * strideAmp + uphill * 8);
  const kneeR = Math.max(2, (c2 * 0.5 + 0.5) * 34 * strideAmp + Math.max(0, -s2 - 0.3) * 16 * strideAmp + uphill * 8);

  // Ankle pitch: heel strike tilts toes up (-), push-off points toes down (+)
  const footL = -s * 9 * strideAmp + Math.max(0, s) * 7 * strideAmp;
  const footR = -s2 * 9 * strideAmp + Math.max(0, s2) * 7 * strideAmp;

  // Center of gravity wave (lowest on contact/down, highest on passing/up)
  const cogY = Math.cos(phase * 2) * 1.45 * strideAmp;
  // Backpack lags behind the torso by ~0.65 rad for natural carried weight
  const packY = Math.cos(phase * 2 - 0.65) * 1.8 * strideAmp;
  const packRot = Math.sin(phase * 2 - 0.65) * 2.2 * strideAmp;

  return {
    hipL: s * 25 * strideAmp - uphill * 6,
    kneeL,
    footL,
    hipR: s2 * 25 * strideAmp - uphill * 6,
    kneeR,
    footR,
    // Contrapposto arm swing (opposite leg forward) with delayed elbow bend
    shL: s2 * 26 * strideAmp,
    elL: -24 - (s2 * 0.5 + 0.5) * 28 * strideAmp,
    shR: withPole ? -24 + s * 10 * strideAmp : s * 26 * strideAmp,
    elR: withPole ? -36 + c * 10 * strideAmp : -24 - (s * 0.5 + 0.5) * 28 * strideAmp,
    torsoY: cogY,
    torsoRot: uphill * 6 + Math.sin(phase * 2) * 1.2 * strideAmp,
    packY,
    packRot,
    headRot: -uphill * 4 + Math.cos(phase * 2 - 0.4) * 1.1,
    poleOp: withPole ? 1 : 0,
    shadowOp: 1,
  };
}

function evalThrowRig(p: number): RigState {
  // Phase 1: coil wind-up (0..0.32), Phase 2: explosive whip (0.32..0.62), Phase 3: follow-through (0.62..1)
  if (p < 0.32) {
    const k = easeInOut(p / 0.32);
    return {
      hipL: lerp(0, -14, k),
      kneeL: lerp(4, 24, k),
      footL: lerp(0, -6, k),
      hipR: lerp(0, 14, k),
      kneeR: lerp(4, 16, k),
      footR: lerp(0, 6, k),
      shL: lerp(0, 32, k),
      elL: lerp(-20, -48, k),
      shR: lerp(-18, 68, k),
      elR: lerp(-24, -64, k),
      torsoY: lerp(0, 2.2, k),
      torsoRot: lerp(0, -8, k),
      packY: lerp(0, 1.4, k),
      packRot: lerp(0, -5, k),
      headRot: lerp(0, -15, k),
      poleOp: 0,
      shadowOp: 1,
    };
  }
  if (p < 0.62) {
    const k = easeOutCubic((p - 0.32) / 0.3);
    return {
      hipL: lerp(-14, -8, k),
      kneeL: lerp(24, 12, k),
      footL: lerp(-6, -2, k),
      hipR: lerp(14, 10, k),
      kneeR: lerp(16, 10, k),
      footR: lerp(6, 4, k),
      shL: lerp(32, 48, k),
      elL: lerp(-48, -28, k),
      shR: lerp(68, -138, k),
      elR: lerp(-64, -14, k),
      torsoY: lerp(2.2, -1.2, k),
      torsoRot: lerp(-8, 7, k),
      packY: lerp(1.4, -0.6, k),
      packRot: lerp(-5, 4, k),
      headRot: lerp(-15, -20, k),
      poleOp: 0,
      shadowOp: 1,
    };
  }
  const k = easeInOut((p - 0.62) / 0.38);
  return {
    hipL: lerp(-8, -4, k),
    kneeL: lerp(12, 8, k),
    footL: 0,
    hipR: lerp(10, 6, k),
    kneeR: lerp(10, 6, k),
    footR: 0,
    shL: lerp(48, 12, k),
    elL: lerp(-28, -42, k),
    shR: lerp(-138, -118, k),
    elR: lerp(-14, -26, k),
    torsoY: lerp(-1.2, 0.2, k),
    torsoRot: lerp(7, 3, k),
    packY: lerp(-0.6, 0.4, k),
    packRot: lerp(4, 1, k),
    headRot: lerp(-20, -18, k),
    poleOp: 0,
    shadowOp: 1,
  };
}

function evalRopeRig(stepFrac: number, isLeftHigh: boolean): RigState {
  // True military/mountaineering vertical rope climb (foot-lock + high reach):
  // 0.00..0.38: top hand holds taut; knees tuck high up to clamp the rope
  // 0.38..0.78: legs drive down straight, pushing chest UP past the holding hand
  // 0.78..1.00: free hand shoots straight overhead to grab higher on the rope
  const load = stepFrac < 0.38 ? easeInOut(stepFrac / 0.38) : 1;
  const push = stepFrac < 0.38 ? 0 : stepFrac < 0.78 ? easeOutCubic((stepFrac - 0.38) / 0.4) : 1;
  const reach = stepFrac < 0.72 ? 0 : easeOutCubic((stepFrac - 0.72) / 0.28);

  // High gripping arm vs. lower supporting arm swapping cleanly each cycle
  const highSh = lerp(-158, -112, push);
  const highEl = lerp(-14, -68, push);
  const lowSh = lerp(-102, -162, reach);
  const lowEl = lerp(-62, -10, reach);

  // Legs draw up together (foot-lock clamp on rope) then extend to push body UP
  const hipBend = lerp(-16, -54, load * (1 - push));
  const kneeBend = lerp(24, 78, load * (1 - push));

  return {
    hipL: hipBend - 4,
    kneeL: kneeBend + 4,
    footL: lerp(8, 22, load * (1 - push)),
    hipR: hipBend + 6,
    kneeR: kneeBend - 4,
    footR: lerp(8, 18, load * (1 - push)),
    shL: isLeftHigh ? highSh : lowSh,
    elL: isLeftHigh ? highEl : lowEl,
    shR: isLeftHigh ? lowSh : highSh,
    elR: isLeftHigh ? lowEl : highEl,
    torsoY: lerp(1.5, -1.6, push),
    torsoRot: -6 + push * 4,
    packY: lerp(1.8, -0.8, push),
    packRot: -4 + push * 3,
    headRot: -24,
    poleOp: 0,
    shadowOp: 0.05,
  };
}

function evalCrouchRig(k: number): RigState {
  // Coiled parkour anticipation before leaping
  return {
    hipL: lerp(0, -34, k),
    kneeL: lerp(6, 58, k),
    footL: lerp(0, -12, k),
    hipR: lerp(0, -24, k),
    kneeR: lerp(6, 48, k),
    footR: lerp(0, -8, k),
    shL: lerp(0, 56, k),
    elL: lerp(-22, -48, k),
    shR: lerp(0, 42, k),
    elR: lerp(-22, -52, k),
    torsoY: lerp(0, 4.6, k),
    torsoRot: lerp(0, 14, k),
    packY: lerp(0, 2.2, k),
    packRot: lerp(0, 8, k),
    headRot: lerp(0, -12, k),
    poleOp: 0,
    shadowOp: 1,
  };
}

function evalJumpRig(p: number): RigState {
  // 0..0.25 explosive takeoff -> 0.25..0.62 apex tuck -> 0.62..1.0 descent reach
  if (p < 0.25) {
    const k = easeOutCubic(p / 0.25);
    return {
      hipL: lerp(-34, 38, k),
      kneeL: lerp(58, 16, k),
      footL: lerp(-12, 24, k),
      hipR: lerp(-24, -36, k),
      kneeR: lerp(48, 34, k),
      footR: lerp(-8, 12, k),
      shL: lerp(56, -42, k),
      elL: lerp(-48, -26, k),
      shR: lerp(42, -92, k),
      elR: lerp(-52, -22, k),
      torsoY: lerp(4.6, -1.6, k),
      torsoRot: lerp(14, 4, k),
      packY: lerp(2.2, 2.8, k),
      packRot: lerp(8, -6, k),
      headRot: lerp(-12, -8, k),
      poleOp: 0,
      shadowOp: lerp(0.85, 0.14, k),
    };
  }
  if (p < 0.62) {
    const k = easeInOut((p - 0.25) / 0.37);
    return {
      hipL: lerp(38, -26, k),
      kneeL: lerp(16, 62, k),
      footL: lerp(24, 10, k),
      hipR: lerp(-36, -52, k),
      kneeR: lerp(34, 72, k),
      footR: lerp(12, 6, k),
      shL: lerp(-42, 28, k),
      elL: lerp(-26, -58, k),
      shR: lerp(-92, -38, k),
      elR: lerp(-22, -52, k),
      torsoY: lerp(-1.6, 0.6, k),
      torsoRot: lerp(4, 10, k),
      packY: lerp(2.8, -2.2, k),
      packRot: lerp(-6, -10, k),
      headRot: lerp(-8, 6, k),
      poleOp: 0,
      shadowOp: 0.08,
    };
  }
  const k = easeInOut((p - 0.62) / 0.38);
  return {
    hipL: lerp(-26, -16, k),
    kneeL: lerp(62, 22, k),
    footL: lerp(10, -10, k),
    hipR: lerp(-52, -28, k),
    kneeR: lerp(72, 26, k),
    footR: lerp(6, -12, k),
    shL: lerp(28, -28, k),
    elL: lerp(-58, -32, k),
    shR: lerp(-38, -16, k),
    elR: lerp(-52, -26, k),
    torsoY: lerp(0.6, -1.2, k),
    torsoRot: lerp(10, 6, k),
    packY: lerp(-2.2, -3.4, k),
    packRot: lerp(-10, -12, k),
    headRot: lerp(6, 12, k),
    poleOp: 0,
    shadowOp: lerp(0.1, 0.65, k),
  };
}

function evalPullRopeRig(p: number): RigState {
  // 0.00..0.22: bend down over the edge reaching for the rope
  // 0.22..0.74: haul the complete rope up hand-over-hand while bent low
  // 0.74..1.00: stand smoothly back up straight before turning to continue
  const bend =
    p < 0.22
      ? easeInOut(p / 0.22)
      : p < 0.74
        ? 1
        : 1 - easeInOut((p - 0.74) / 0.26);

  const pulling = p >= 0.2 && p <= 0.76 ? 1 : 0;
  const pullP = pulling ? (p - 0.2) / 0.56 : 0;
  const cycle = pullP * Math.PI * 5;
  const a = Math.sin(cycle) * pulling;
  const b = Math.sin(cycle + Math.PI) * pulling;

  return {
    hipL: lerp(0, -32, bend),
    kneeL: lerp(4, 48, bend),
    footL: lerp(0, -10, bend),
    hipR: lerp(0, -16, bend),
    kneeR: lerp(4, 28, bend),
    footR: lerp(0, -4, bend),
    shL: lerp(-10, -28 + a * 34, bend),
    elL: lerp(-18, -32 + (-a * 0.5 + 0.5) * -46, bend),
    shR: lerp(-12, -28 + b * 34, bend),
    elR: lerp(-18, -32 + (-b * 0.5 + 0.5) * -46, bend),
    torsoY: lerp(0, 4.2, bend) + Math.abs(a) * 0.8 * bend,
    torsoRot: lerp(0, 36, bend) + a * 3.5 * bend,
    packY: lerp(0, 2.8, bend) + Math.abs(a) * 0.5 * bend,
    packRot: lerp(0, 18, bend),
    headRot: lerp(0, 22, bend),
    poleOp: 0,
    shadowOp: 1,
  };
}

function evalSteepRig(phase: number, strideAmp: number): RigState {
  const s = Math.sin(phase);
  const c = Math.cos(phase);
  const s2 = Math.sin(phase + Math.PI);
  const effort = 0.62 + Math.max(0, s) * 0.38;
  return {
    hipL: s * 16 * strideAmp - 14,
    kneeL: 28 + Math.max(0, c) * 26 * strideAmp,
    footL: -s * 6,
    hipR: s2 * 16 * strideAmp - 10,
    kneeR: 24 + Math.max(0, -c) * 24 * strideAmp,
    footR: -s2 * 6,
    shL: -18 + s2 * 10,
    elL: -48,
    shR: -36 + s * 8,
    elR: -58,
    torsoY: Math.cos(phase * 2) * 1.1 + 1.4,
    torsoRot: 16 + effort * 4,
    packY: 1.6,
    packRot: 6,
    headRot: -16,
    poleOp: 1,
    shadowOp: 1,
  };
}

function evalHoistRig(p: number): RigState {
  const lift = easeOutCubic(clamp01(p));
  return {
    hipL: -4,
    kneeL: 8,
    footL: 0,
    hipR: 6,
    kneeR: 6,
    footR: 0,
    shL: lerp(-10, -150, lift),
    elL: lerp(-20, -12, lift),
    shR: lerp(-16, -158, lift),
    elR: lerp(-22, -8, lift),
    torsoY: lerp(0, -1.4, lift),
    torsoRot: lerp(4, -2, lift),
    packY: 0.4,
    packRot: 1,
    headRot: lerp(-6, -22, lift),
    poleOp: 0,
    shadowOp: 1,
  };
}

function leftPeakPoint(
  svgX: number,
  svgY: number,
  secRect: DOMRect,
): { x: number; y: number } | null {
  const svg = document.getElementById("left-peak-cliff-a")?.closest("svg");
  const ctm = svg?.getScreenCTM();
  if (!svg || !ctm) return null;
  const pt = svg.createSVGPoint();
  pt.x = svgX;
  pt.y = svgY;
  const screen = pt.matrixTransform(ctm);
  return { x: screen.x - secRect.left, y: screen.y - secRect.top };
}

function evalLandRig(p: number): RigState {
  // Impact compression past neutral (0..0.4), then smooth recovery (0.4..1)
  const k = p < 0.4 ? easeOutCubic(p / 0.4) : 1 - easeInOut((p - 0.4) / 0.6);
  return {
    hipL: lerp(0, -34, k),
    kneeL: lerp(4, 62, k),
    footL: lerp(0, -14, k),
    hipR: lerp(0, -28, k),
    kneeR: lerp(4, 54, k),
    footR: lerp(0, -10, k),
    shL: lerp(0, -32, k),
    elL: lerp(-20, -48, k),
    shR: lerp(0, -22, k),
    elR: lerp(-22, -46, k),
    torsoY: lerp(0, 5.2, k),
    torsoRot: lerp(0, 13, k),
    packY: lerp(0, 4.1, k),
    packRot: lerp(0, 11, k),
    headRot: lerp(0, -6, k),
    poleOp: 0,
    shadowOp: 1,
  };
}

export function Hero({
  onOpenAuth,
  weather = "sunny",
}: {
  onOpenAuth?: (mode: AuthModalMode) => void;
  weather?: WeatherMode;
}) {
  const [summitReached, setSummitReached] = useState(false);
  const [leftPeak, setLeftPeak] = useState<LeftPeakId | null>(null);
  const [peakReady, setPeakReady] = useState(false);
  const [leftFlagUp, setLeftFlagUp] = useState(false);
  const [leftSummit, setLeftSummit] = useState<{ x: number; y: number } | null>(null);
  const showSun = weather === "sunny" || weather === "sunset";
  const isNight = weather === "night";

  useEffect(() => {
    const value = new URLSearchParams(window.location.search).get("peak");
    setLeftPeak(isLeftPeakId(value) ? value : "a");
    setPeakReady(true);
  }, []);

  const sectionRef = useRef<HTMLElement>(null);
  const ridgeRef = useRef<HTMLDivElement>(null);
  const backFarPathRef = useRef<SVGPathElement>(null);
  const backNearPathRef = useRef<SVGPathElement>(null);
  const backFarFadeRef = useRef<SVGLinearGradientElement>(null);
  const backNearFadeRef = useRef<SVGLinearGradientElement>(null);
  const startBtnRef = useRef<HTMLDivElement>(null);
  const howBtnRef = useRef<HTMLAnchorElement>(null);
  const climberRef = useRef<HTMLDivElement>(null);
  const ropeGroupRef = useRef<SVGGElement>(null);
  const ropePathRef = useRef<SVGPathElement>(null);
  const ropeHookRef = useRef<SVGGElement>(null);
  const dustRef = useRef<SVGGElement>(null);

  useEffect(() => {
    const ridgeEl = ridgeRef.current;
    if (!ridgeEl) return;

    if (leftPeak !== "a") {
      ridgeEl.style.clipPath = "";
      return;
    }

    let tries = 0;
    let raf = 0;
    const applyClip = () => {
      const svg = document.getElementById("left-peak-cliff-a")?.closest("svg");
      const ctm = svg?.getScreenCTM();
      if (!svg || !ctm) {
        if (tries++ < 30) raf = requestAnimationFrame(applyClip);
        return;
      }

      const ridgeRect = ridgeEl.getBoundingClientRect();
      if (ridgeRect.width === 0 || ridgeRect.height === 0) return;

      const pts = LEFT_CLIFF_EDGE.map(([x, y]) => {
        const pt = svg.createSVGPoint();
        pt.x = x;
        pt.y = y;
        const screen = pt.matrixTransform(ctm);
        return {
          x: ((screen.x - ridgeRect.left) / ridgeRect.width) * 100,
          y: ((screen.y - ridgeRect.top) / ridgeRect.height) * 100,
        };
      });

      const xAtY = (y: number) => {
        if (y <= pts[0].y) return pts[0].x;
        for (let i = 1; i < pts.length; i++) {
          const a = pts[i - 1];
          const b = pts[i];
          if (y <= b.y) {
            const t = (y - a.y) / (b.y - a.y || 1);
            return a.x + (b.x - a.x) * t;
          }
        }
        return pts[pts.length - 1].x;
      };

      const mid = pts.filter((p) => p.y > 0 && p.y < 100).reverse();
      const poly = [
        `${xAtY(0)}% 0%`,
        "100% 0%",
        "100% 100%",
        `${xAtY(100)}% 100%`,
        ...mid.map((p) => `${p.x}% ${p.y}%`),
      ].join(", ");
      ridgeEl.style.clipPath = `polygon(${poly})`;

      const throwPt = svg.createSVGPoint();
      throwPt.x = 252;
      throwPt.y = 328;
      const throwScreen = throwPt.matrixTransform(ctm);
      const startX = ((throwScreen.x - ridgeRect.left) / ridgeRect.width) * 1440;
      const startY = ((throwScreen.y - ridgeRect.top) / ridgeRect.height) * 240;
      // Meet the lower ridges on the mid-slope, below the crest and short of the peak.
      const farJoin = ridgeJoinAt([520, 166], [695, 112], 0.42);
      const nearJoin = ridgeJoinAt([570, 180], [760, 126], 0.42);
      const farPeakY = Math.max(18, startY - 14);
      const nearPeakY = Math.max(28, startY + 2);
      const farStartY = Math.max(farPeakY + 10, startY + 2);
      const nearStartY = Math.max(nearPeakY + 10, startY + 16);
      const farPeakX = startX + 56;
      const nearPeakX = startX + 74;

      backFarPathRef.current?.setAttribute(
        "d",
        backRangePath(startX + 1, farStartY, farJoin, [
          [farPeakX, farPeakY],
          [farPeakX + 58, farPeakY + 18],
          [farPeakX + 108, farPeakY + 8],
        ]),
      );
      backNearPathRef.current?.setAttribute(
        "d",
        backRangePath(startX + 8, nearStartY, nearJoin, [
          [nearPeakX, nearPeakY],
          [nearPeakX + 64, nearPeakY + 16],
          [nearPeakX + 118, nearPeakY + 6],
        ]),
      );

      const setFade = (el: SVGLinearGradientElement | null, joinX: number) => {
        if (!el) return;
        el.setAttribute("x1", (joinX - 120).toFixed(1));
        el.setAttribute("x2", joinX.toFixed(1));
      };
      setFade(backFarFadeRef.current, farJoin[0]);
      setFade(backNearFadeRef.current, nearJoin[0]);
    };

    applyClip();
    window.addEventListener("resize", applyClip);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("resize", applyClip);
      ridgeEl.style.clipPath = "";
    };
  }, [leftPeak]);

  // Articulated bone refs driven directly at 60fps with zero React re-renders
  const shadowRef = useRef<SVGEllipseElement>(null);
  const torsoRef = useRef<SVGGElement>(null);
  const packRef = useRef<SVGGElement>(null);
  const headRef = useRef<SVGGElement>(null);
  const hipLRef = useRef<SVGGElement>(null);
  const kneeLRef = useRef<SVGGElement>(null);
  const footLRef = useRef<SVGGElement>(null);
  const hipRRef = useRef<SVGGElement>(null);
  const kneeRRef = useRef<SVGGElement>(null);
  const footRRef = useRef<SVGGElement>(null);
  const shLRef = useRef<SVGGElement>(null);
  const elLRef = useRef<SVGGElement>(null);
  const shRRef = useRef<SVGGElement>(null);
  const elRRef = useRef<SVGGElement>(null);
  const poleRef = useRef<SVGGElement>(null);

  useEffect(() => {
    if (!peakReady) return;
    setSummitReached(false);
    setLeftFlagUp(false);
    setLeftSummit(null);
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reduced) {
      setSummitReached(true);
      if (leftPeak === "a") {
        setLeftFlagUp(true);
      }
      return;
    }

    const durations: Record<WeatherMode, number> = {
      sunny: 45_000,
      sunset: 48_000,
      misty: 52_000,
      night: 54_000,
      rainy: 58_000,
      snowy: 65_000,
    };
    const baseTotal = durations[weather];
    const startTs = performance.now();
    let prevTs = startTs;
    let rafId = 0;
    let reached = false;
    let bumpedStart = false;
    let bumpedHow = false;
    let cheered = false;
    let lastRot = 0;
    let dustStart = -1;
    let dustX = 0;
    let dustY = 0;
    let lastAnchorKey = "";
    let leg1Table: number[] = [];
    let leg2Table: number[] = [];
    let walkPhase = 0;
    const curRig: RigState = { ...BASE_RIG };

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
      const dp = (now - dustStart) / 460;
      if (dp >= 1) {
        el.style.opacity = "0";
        dustStart = -1;
        return;
      }
      el.style.opacity = `${(1 - dp) * 0.65}`;
      el.setAttribute(
        "transform",
        `translate(${dustX.toFixed(1)}, ${dustY.toFixed(1)}) scale(${(0.55 + dp * 1.25).toFixed(2)}, ${(0.65 - dp * 0.28).toFixed(2)})`,
      );
    };

    const applyRig = (r: RigState) => {
      if (shadowRef.current) shadowRef.current.style.opacity = `${r.shadowOp.toFixed(2)}`;
      if (torsoRef.current) {
        torsoRef.current.setAttribute(
          "transform",
          `translate(0 ${r.torsoY.toFixed(2)}) rotate(${r.torsoRot.toFixed(1)} 21 39)`,
        );
      }
      if (packRef.current) {
        packRef.current.setAttribute(
          "transform",
          `translate(0 ${r.packY.toFixed(2)}) rotate(${r.packRot.toFixed(1)} 14 28)`,
        );
      }
      if (headRef.current) {
        headRef.current.setAttribute("transform", `rotate(${r.headRot.toFixed(1)} 22.8 14.5)`);
      }
      if (hipLRef.current) hipLRef.current.setAttribute("transform", `rotate(${r.hipL.toFixed(1)})`);
      if (kneeLRef.current) kneeLRef.current.setAttribute("transform", `rotate(${r.kneeL.toFixed(1)})`);
      if (footLRef.current) footLRef.current.setAttribute("transform", `rotate(${r.footL.toFixed(1)})`);
      if (hipRRef.current) hipRRef.current.setAttribute("transform", `rotate(${r.hipR.toFixed(1)})`);
      if (kneeRRef.current) kneeRRef.current.setAttribute("transform", `rotate(${r.kneeR.toFixed(1)})`);
      if (footRRef.current) footRRef.current.setAttribute("transform", `rotate(${r.footR.toFixed(1)})`);
      if (shLRef.current) shLRef.current.setAttribute("transform", `rotate(${r.shL.toFixed(1)})`);
      if (elLRef.current) elLRef.current.setAttribute("transform", `rotate(${r.elL.toFixed(1)})`);
      if (shRRef.current) shRRef.current.setAttribute("transform", `rotate(${r.shR.toFixed(1)})`);
      if (elRRef.current) elRRef.current.setAttribute("transform", `rotate(${r.elR.toFixed(1)})`);
      if (poleRef.current) poleRef.current.style.opacity = `${r.poleOp.toFixed(2)}`;
    };

    const tick = (now: number) => {
      const dt = Math.min(0.05, Math.max(0.001, (now - prevTs) / 1000));
      prevTs = now;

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

      const evalRopeXAtT = (
        x1: number,
        x2: number,
        curveX: number,
        sWave: number,
        t: number,
      ): number => {
        const dx = x2 - x1;
        const c1x = x1 + dx * 0.32 + curveX * 1.05 + sWave;
        const c2x = x1 + dx * 0.68 + curveX * 0.7 - sWave * 0.85;
        const u = 1 - t;
        return u * u * u * x1 + 3 * u * u * t * c1x + 3 * u * t * t * c2x + t * t * t * x2;
      };

      const showRope = (
        x1: number,
        y1: number,
        x2: number,
        y2: number,
        curveX: number,
        hookAngleDeg = 0,
        sWave = 0,
      ) => {
        if (!ropeGroupRef.current || !ropePathRef.current || !ropeHookRef.current) return;
        ropeGroupRef.current.style.opacity = "1";
        // Two-control-point cubic Bézier gives real flexible braided-rope sag & S-curves
        const dx = x2 - x1;
        const dy = y2 - y1;
        const c1x = x1 + dx * 0.32 + curveX * 1.05 + sWave;
        const c1y = y1 + dy * 0.34;
        const c2x = x1 + dx * 0.68 + curveX * 0.7 - sWave * 0.85;
        const c2y = y1 + dy * 0.66;
        ropePathRef.current.setAttribute(
          "d",
          `M ${x1.toFixed(1)} ${y1.toFixed(1)} C ${c1x.toFixed(1)} ${c1y.toFixed(1)}, ${c2x.toFixed(1)} ${c2y.toFixed(1)}, ${x2.toFixed(1)} ${y2.toFixed(1)}`,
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
        lastRot = instantRot ? targetRotDeg : lastRot + (targetRotDeg - lastRot) * Math.min(1, dt * 12);
        // Compensate for body center (x=20.5) vs SVG midpoint (x=23) so turns stay pinned in place
        const flipOffset = sx < 0 ? -1.96 : 1.96;
        // Exact boot-sole Y offset inside 36x56 scaled viewBox (71.2/82 * 56 = 48.62px)
        climberEl.style.opacity = `${opacity}`;
        climberEl.style.left = `${(footX - climberW / 2 + flipOffset).toFixed(1)}px`;
        climberEl.style.top = `${(footY - 48.6).toFixed(1)}px`;
        climberEl.style.transform = `rotate(${lastRot.toFixed(1)}deg) scale(${sx.toFixed(3)}, ${sy.toFixed(3)})`;
      };

      updateDust(now);

      let targetRig: RigState = BASE_RIG;
      let blendSpeed = 14;

      if (leftPeak === "a") {
        const pad = leftPeakPoint(80, 129, secRect);
        const lip = leftPeakPoint(116, 131, secRect);
        const crest = leftPeakPoint(136, 188, secRect);
        const shoulder = leftPeakPoint(170, 234, secRect);
        const midLedge = leftPeakPoint(206, 276, secRect);
        const lowLedge = leftPeakPoint(252, 328, secRect);
        const base = leftPeakPoint(294, 366, secRect);
        if (!pad || !lip || !crest || !shoulder || !midLedge || !lowLedge || !base) {
          place(ridgeRect.width - 40, sampleRidge(ridgeRect.width - 40, ridgeRect, secRect).y, 0, 0, -1);
          rafId = requestAnimationFrame(tick);
          return;
        }

        const pace = WEATHER_PACE[weather];
        const tp = pace.tempo;
        const ridgeStartX = Math.max(40, ridgeRect.width - 36);
        const parkour = canParkour && sBtn && hBtn;
        const b1L = sBtn ? sBtn.left - secRect.left : 0;
        const b1R = sBtn ? sBtn.right - secRect.left : 0;
        const b1Top = sBtn ? sBtn.top - secRect.top : 0;
        const b2L = hBtn ? hBtn.left - secRect.left : 0;
        const b2R = hBtn ? hBtn.right - secRect.left : 0;
        const b2Top = hBtn ? hBtn.top - secRect.top : 0;
        const howAnchorX = b2R - 16;
        const howAnchorY = b2Top + 2;
        const approachX = Math.min(ridgeRect.width - 28, b2R + 14);
        const dropX = Math.max(28, b1L + 12);
        const ridgeEdge = LEFT_CLIFF_EDGE.map(([x, y]) => leftPeakPoint(x, y, secRect)).filter(
          (p): p is { x: number; y: number } => !!p,
        );
        const ridgeXAtY = (y: number) => {
          if (ridgeEdge.length === 0) return pad.x;
          if (y <= ridgeEdge[0].y) return ridgeEdge[0].x;
          for (let i = 1; i < ridgeEdge.length; i++) {
            const a = ridgeEdge[i - 1];
            const b = ridgeEdge[i];
            if (y <= b.y) {
              const t = (y - a.y) / (b.y - a.y || 1);
              return a.x + (b.x - a.x) * t;
            }
          }
          return ridgeEdge[ridgeEdge.length - 1].x;
        };
        let vJunctionX = Math.max(42, base.x + 26);
        for (let x = Math.min(ridgeRect.width * 0.55, 560); x >= 42; x -= 1) {
          const y = sampleRidge(x, ridgeRect, secRect).y;
          if (x <= ridgeXAtY(y)) {
            vJunctionX = x + 1;
            break;
          }
        }
        // Stand on the ridge just outside the V, so the body stays off the cliff.
        const cliffStanceX = Math.min(ridgeRect.width - 28, vJunctionX + 22);

        const key = `${weather}:${Math.round(ridgeRect.width)}:${Math.round(approachX)}:${Math.round(cliffStanceX)}:left`;
        if (key !== lastAnchorKey) {
          lastAnchorKey = key;
          leg1Table = buildSlopeProgressTable(ridgeStartX, parkour ? approachX : cliffStanceX, ridgeRect, secRect, pace.uphillCost, pace.downhillCost);
          leg2Table = buildSlopeProgressTable(dropX, cliffStanceX, ridgeRect, secRect, pace.uphillCost, pace.downhillCost);
        }

        const tHike = baseTotal * 0.15;
        const tThrow = tHike + (parkour ? 1360 * tp : 0);
        const tClimb = tThrow + (parkour ? 1680 * tp : 0);
        const tSettle = tClimb + (parkour ? 280 * tp : 0);
        const tPull = tSettle + (parkour ? 1200 * tp : 0);
        const tWalkHow = tPull + (parkour ? 1240 * tp : 0);
        const tCrouch = tWalkHow + (parkour ? 240 * tp : 0);
        const tJump = tCrouch + (parkour ? 720 * Math.sqrt(tp) : 0);
        const tLand = tJump + (parkour ? 280 * tp : 0);
        const tWalkStart = tLand + (parkour ? 1160 * tp : 0);
        const tDrop = tWalkStart + (parkour ? 720 * tp : 0);
        const tRappel = tDrop + (parkour ? 1860 * tp : 0);
        const tUnhook = tRappel + (parkour ? 600 * tp : 0);
        const tToCliff = tUnhook + (parkour ? baseTotal * 0.11 : 0);
        const tNear = tToCliff + 980 * tp;
        const tThrow1 = tNear + 1760 * tp;
        const tClimb1 = tThrow1 + 2860 * tp;
        const tStand1 = tClimb1 + 1240 * tp;
        const tThrow2 = tStand1 + 1760 * tp;
        const tClimb2 = tThrow2 + 3480 * tp;
        const tMantle = tClimb2 + 980 * tp;
        const tSteep = tMantle + 1960 * tp;
        const tHoist = tSteep + 1320 * tp;
        const tTurn = tHoist + 580 * tp;
        const tCheer = tTurn + 3800;

        const ridgeAtApproach = sampleRidge(parkour ? approachX : cliffStanceX, ridgeRect, secRect).y;
        const ridgeAtDrop = sampleRidge(dropX, ridgeRect, secRect).y;
        const ridgeAtCliff = sampleRidge(cliffStanceX, ridgeRect, secRect).y;
        const pitch1Base = { x: cliffStanceX, y: ridgeAtCliff };
        const onRidge = (y: number, out = 7) => ridgeXAtY(y) + out;
        const steepPath = [
          { x: lip.x - 2, y: lip.y + 1 },
          { x: pad.x + 2, y: pad.y + 1 },
        ];
        const ropeStep = (rawP: number, steps: number) => {
          const stepPos = rawP * steps;
          const stepIdx = Math.min(steps - 1, Math.floor(stepPos));
          const stepFrac = stepPos - stepIdx;
          const pull = stepFrac < 0.44 ? 0 : stepFrac < 0.82 ? easeOutCubic((stepFrac - 0.44) / 0.38) : 1;
          return { stepIdx, stepFrac, climbP: (stepIdx + pull) / steps };
        };

        const walkLeft = (x: number, y: number, angleDeg: number, opacity: number) => {
          // angleDeg is signed for a rightward walk; reverse it when travelling left.
          const uphill = clamp01(-angleDeg / 12);
          const downhill = clamp01(angleDeg / 12);
          const cadence = pace.ridgeStepFreq * (1 - uphill * 0.32 - downhill * 0.14);
          walkPhase += dt * cadence;
          targetRig = evalWalkRig(walkPhase, pace.strideAmp * (1 - uphill * 0.12), uphill, true);
          place(x, y, -angleDeg * 0.55, opacity, -1);
        };

        if (elapsed < tHike) {
          hideRope();
          const p = elapsed / tHike;
          const endX = parkour ? approachX : cliffStanceX;
          const x = evalSlopeX(p, ridgeStartX, endX, leg1Table);
          const { y, angleDeg } = sampleRidge(x, ridgeRect, secRect);
          walkLeft(x, y, angleDeg, Math.min(1, p * 8));
        } else if (parkour && elapsed < tThrow) {
          const p = clamp01((elapsed - tHike) / (tThrow - tHike));
          const handStartX = approachX - 6;
          const handStartY = ridgeAtApproach - 42;
          place(approachX, ridgeAtApproach, 0, 1, -1);
          if (p < 0.58) {
            const sp = p / 0.58;
            const spinAngle = (sp * sp * 0.55 + sp * 0.45) * Math.PI * 5;
            const radius = 14 + easeOutCubic(sp) * 14;
            const hookX = handStartX - Math.cos(spinAngle) * radius;
            const hookY = handStartY - 8 + Math.sin(spinAngle) * (radius * 0.68);
            targetRig = evalThrowRig(0.2 + sp * 0.2);
            blendSpeed = 20;
            showRope(handStartX, handStartY, hookX, hookY, Math.sin(spinAngle) * 10, (spinAngle * 180) / Math.PI);
          } else {
            const rp = easeOutCubic(clamp01((p - 0.58) / 0.3));
            targetRig = evalThrowRig(0.32 + ((p - 0.58) / 0.42) * 0.68);
            blendSpeed = 20;
            const tipX = lerp(handStartX - 16, howAnchorX, rp);
            const tipY = lerp(handStartY - 12, howAnchorY, rp);
            showRope(handStartX, handStartY, tipX, tipY, (1 - rp) * Math.sin(rp * Math.PI * 2.4) * 18, (1 - rp) * 180);
            if (p > 0.88 && !bumpedHow) {
              bumpedHow = true;
              triggerBump(howBtnRef.current);
            }
          }
        } else if (parkour && elapsed < tClimb) {
          const rawP = clamp01((elapsed - tThrow) / (tClimb - tThrow));
          const totalSteps = 5;
          const stepPos = rawP * totalSteps;
          const stepIdx = Math.min(totalSteps - 1, Math.floor(stepPos));
          const stepFrac = stepPos - stepIdx;
          const pushFrac = stepFrac < 0.38 ? 0 : stepFrac < 0.78 ? easeOutCubic((stepFrac - 0.38) / 0.4) : 1;
          const climbP = (stepIdx + pushFrac) / totalSteps;
          const swing = Math.sin(rawP * Math.PI * 3.5) * 3.6 * (1 - rawP * 0.3);
          const sWave = Math.sin(rawP * Math.PI * 6) * 3.2;
          const freeTailX = howAnchorX + 4 + swing;
          const freeTailY = ridgeAtApproach - 8;
          showRope(freeTailX, freeTailY, howAnchorX, howAnchorY, swing, 0, sWave);
          const footY = ridgeAtApproach + (b2Top + 1 - ridgeAtApproach) * climbP;
          const handY = footY - 34;
          const ropeT = clamp01((freeTailY - handY) / Math.max(1, freeTailY - howAnchorY));
          const ropeXAtHand = evalRopeXAtT(freeTailX, howAnchorX, swing, sWave, ropeT);
          targetRig = evalRopeRig(stepFrac, stepIdx % 2 === 0);
          blendSpeed = 16;
          place(ropeXAtHand + 4.2, footY, swing * 0.28, 1, -1);
        } else if (parkour && elapsed < tSettle) {
          const p = clamp01((elapsed - tClimb) / (tSettle - tClimb));
          targetRig = p < 0.55 ? evalRopeRig(0.7 + p * 0.3, true) : evalLandRig((p - 0.55) / 0.45);
          place(howAnchorX, b2Top + 1, -2 * (1 - p), 1, -1);
          if (p > 0.55 && dustStart < 0) spawnDust(howAnchorX, b2Top + 1, now);
          showRope(howAnchorX + 4, ridgeAtApproach - 8, howAnchorX, howAnchorY, 2.4, 0);
        } else if (parkour && elapsed < tPull) {
          const p = clamp01((elapsed - tSettle) / (tPull - tSettle));
          targetRig = evalPullRopeRig(p);
          const facing = p < 0.9 ? 1 : -1;
          place(howAnchorX, b2Top + 1, 0, 1, facing);
          if (p < 0.82) {
            const pullP = easeInOut(clamp01((p - 0.2) / 0.56));
            const ropeBotY = ridgeAtApproach - 10 - (ridgeAtApproach - 10 - (b2Top + 12)) * pullP;
            showRope(howAnchorX + 4, ropeBotY, howAnchorX, howAnchorY, 3, 0);
          } else hideRope();
        } else if (parkour && elapsed < tWalkHow) {
          hideRope();
          const p = clamp01((elapsed - tPull) / (tWalkHow - tPull));
          const x = b2R - 12 + (b2L + 12 - (b2R - 12)) * p;
          walkPhase += dt * pace.btnStepFreq;
          targetRig = evalWalkRig(walkPhase, pace.strideAmp * 0.82, 0, false);
          place(x, b2Top + 1, -2, 1, -1);
        } else if (parkour && elapsed < tCrouch) {
          hideRope();
          const p = clamp01((elapsed - tWalkHow) / (tCrouch - tWalkHow));
          targetRig = evalCrouchRig(easeInOut(p));
          place(b2L + 12, b2Top + 1, -2, 1, -1);
        } else if (parkour && elapsed < tJump) {
          hideRope();
          const p = clamp01((elapsed - tCrouch) / (tJump - tCrouch));
          const sx = b2L + 12;
          const ex = b1R - 12;
          const x = sx + (ex - sx) * p;
          const baseY = b2Top + 1 + (b1Top - b2Top) * p;
          const clearance = Math.max(30, Math.min(44, Math.abs(ex - sx) * 0.72));
          const arc = 4 * p * (1 - p) * clearance;
          targetRig = evalJumpRig(p);
          place(x, baseY - arc, 8 - p * 16, 1, -1);
        } else if (parkour && elapsed < tLand) {
          hideRope();
          const p = clamp01((elapsed - tJump) / (tLand - tJump));
          if (!bumpedStart) {
            bumpedStart = true;
            triggerBump(startBtnRef.current);
            spawnDust(b1R - 12, b1Top + 1, now);
          }
          targetRig = evalLandRig(p);
          place(b1R - 12, b1Top + 1, 0, 1, -1);
        } else if (parkour && elapsed < tWalkStart) {
          hideRope();
          const p = clamp01((elapsed - tLand) / (tWalkStart - tLand));
          const x = b1R - 12 + (dropX - (b1R - 12)) * p;
          walkPhase += dt * pace.btnStepFreq;
          targetRig = evalWalkRig(walkPhase, pace.strideAmp * 0.82, 0, false);
          place(x, b1Top + 1, -2, 1, -1);
        } else if (parkour && elapsed < tDrop) {
          const p = clamp01((elapsed - tWalkStart) / (tDrop - tWalkStart));
          targetRig = evalThrowRig(p * 0.72 + 0.15);
          place(dropX, b1Top + 1, -2, 1, -1);
          const dropP = easeOutCubic(clamp01((p - 0.15) / 0.85));
          const ropeTopY = b1Top + 3;
          const ropeBotY = ropeTopY + (ridgeAtDrop + 2 - ropeTopY) * dropP;
          showRope(dropX, ropeBotY, dropX, ropeTopY, (1 - dropP) * 10, 0);
        } else if (parkour && elapsed < tRappel) {
          const rawP = clamp01((elapsed - tDrop) / (tRappel - tDrop));
          const totalSteps = 4;
          const stepPos = rawP * totalSteps;
          const stepIdx = Math.min(totalSteps - 1, Math.floor(stepPos));
          const stepFrac = stepPos - stepIdx;
          const lowerFrac = stepFrac < 0.35 ? 0 : stepFrac < 0.8 ? easeInOut((stepFrac - 0.35) / 0.45) : 1;
          const descendP = (stepIdx + lowerFrac) / totalSteps;
          showRope(dropX, ridgeAtDrop - 8, dropX, b1Top + 3, Math.sin(rawP * Math.PI * 3) * 3, 0);
          const footY = b1Top + 2 + (ridgeAtDrop - (b1Top + 2)) * descendP;
          targetRig = evalRopeRig(1 - stepFrac, stepIdx % 2 === 1);
          place(dropX, footY, 0, 1, -1);
        } else if (parkour && elapsed < tUnhook) {
          const p = clamp01((elapsed - tRappel) / (tUnhook - tRappel));
          if (p < 0.12 && dustStart < 0) spawnDust(dropX, ridgeAtDrop, now);
          const { y, angleDeg } = sampleRidge(dropX, ridgeRect, secRect);
          targetRig = p < 0.38 ? evalLandRig(p / 0.38) : evalPullRopeRig((p - 0.38) / 0.62);
          place(dropX, y, -angleDeg * 0.4, 1, -1);
          if (p < 0.86) {
            const retP = easeInOut(clamp01((p - 0.18) / 0.68));
            showRope(dropX, y - 28, dropX, lerp(b1Top + 3, y - 34, retP), 2, 0);
          } else hideRope();
        } else if (parkour && elapsed < tToCliff) {
          hideRope();
          const p = clamp01((elapsed - tUnhook) / (tToCliff - tUnhook));
          const x = evalSlopeX(p, dropX, cliffStanceX, leg2Table);
          const { y, angleDeg } = sampleRidge(x, ridgeRect, secRect);
          walkLeft(x, y, angleDeg, 1);
        } else if (elapsed < tNear) {
          hideRope();
          const { y, angleDeg } = sampleRidge(pitch1Base.x, ridgeRect, secRect);
          targetRig = evalWalkRig(0.15, 0.04, 0, true);
          blendSpeed = 12;
          place(pitch1Base.x, y, -angleDeg * 0.35, 1, -1);
        } else if (elapsed < tThrow1) {
          const p = clamp01((elapsed - tNear) / (tThrow1 - tNear));
          const handX = pitch1Base.x - 6;
          const handY = ridgeAtCliff - 42;
          place(pitch1Base.x, ridgeAtCliff, -4, 1, -1);
          blendSpeed = 20;
          if (p < 0.56) {
            const sp = p / 0.56;
            const spinAngle = (sp * sp * 0.55 + sp * 0.45) * Math.PI * 5;
            const radius = 14 + easeOutCubic(sp) * 14;
            targetRig = evalThrowRig(0.18 + sp * 0.22);
            showRope(
              handX,
              handY,
              handX - Math.cos(spinAngle) * radius,
              handY - 8 + Math.sin(spinAngle) * radius * 0.68,
              Math.sin(spinAngle) * 10,
              (spinAngle * 180) / Math.PI,
            );
          } else {
            const rp = easeOutCubic(clamp01((p - 0.56) / 0.32));
            targetRig = evalThrowRig(0.34 + ((p - 0.56) / 0.44) * 0.66);
            const tipX = lerp(handX - 16, lowLedge.x, rp);
            const tipY = lerp(handY - 12, lowLedge.y - 4, rp);
            const whip = rp < 1 ? (1 - rp) * Math.sin(rp * Math.PI * 2.4) * 16 : Math.sin((p - 0.88) * 50) * 4 * (1 - clamp01((p - 0.88) / 0.12));
            showRope(handX, handY, tipX, tipY, whip, (1 - rp) * -180);
          }
        } else if (elapsed < tClimb1) {
          const rawP = clamp01((elapsed - tThrow1) / (tClimb1 - tThrow1));
          const { stepIdx, stepFrac, climbP } = ropeStep(rawP, 5);
          const footY = lerp(ridgeAtCliff, lowLedge.y, climbP);
          const footX = climbP < 0.16 ? lerp(pitch1Base.x, onRidge(footY), climbP / 0.16) : onRidge(footY);
          showRope(footX + 1, footY - 8, lowLedge.x, lowLedge.y - 4, Math.sin(stepFrac * Math.PI) * 1.4, 0);
          targetRig = evalRopeRig(stepFrac, stepIdx % 2 === 0);
          blendSpeed = 16;
          place(footX, footY, -8, 1, -1);
        } else if (elapsed < tStand1) {
          const p = clamp01((elapsed - tClimb1) / (tStand1 - tClimb1));
          targetRig = p < 0.28 ? evalLandRig(p / 0.28) : evalPullRopeRig((p - 0.28) / 0.72);
          blendSpeed = 16;
          const facing = p < 0.88 ? 1 : -1;
          place(onRidge(lowLedge.y), lowLedge.y, -4, 1, facing);
          if (p < 0.84) {
            const pullP = easeInOut(clamp01((p - 0.22) / 0.56));
            showRope(lowLedge.x + 2, lerp(lowLedge.y + 18, lowLedge.y - 26, pullP), lowLedge.x, lowLedge.y - 4, 2, 0);
          } else hideRope();
        } else if (elapsed < tThrow2) {
          const p = clamp01((elapsed - tStand1) / (tThrow2 - tStand1));
          const handX = onRidge(lowLedge.y) - 6;
          const handY = lowLedge.y - 42;
          place(onRidge(lowLedge.y), lowLedge.y, -4, 1, -1);
          blendSpeed = 20;
          if (p < 0.56) {
            const sp = p / 0.56;
            const spinAngle = (sp * sp * 0.55 + sp * 0.45) * Math.PI * 5;
            const radius = 14 + easeOutCubic(sp) * 13;
            targetRig = evalThrowRig(0.18 + sp * 0.22);
            showRope(
              handX,
              handY,
              handX - Math.cos(spinAngle) * radius,
              handY - 8 + Math.sin(spinAngle) * radius * 0.68,
              Math.sin(spinAngle) * 9,
              (spinAngle * 180) / Math.PI,
            );
          } else {
            const rp = easeOutCubic(clamp01((p - 0.56) / 0.32));
            targetRig = evalThrowRig(0.34 + ((p - 0.56) / 0.44) * 0.66);
            const tipX = lerp(handX - 14, lip.x, rp);
            const tipY = lerp(handY - 14, lip.y, rp);
            const whip = rp < 1 ? (1 - rp) * Math.sin(rp * Math.PI * 2.2) * 14 : Math.sin((p - 0.88) * 48) * 3.5 * (1 - clamp01((p - 0.88) / 0.12));
            showRope(handX, handY, tipX, tipY, whip, (1 - rp) * -160);
          }
        } else if (elapsed < tClimb2) {
          const rawP = clamp01((elapsed - tThrow2) / (tClimb2 - tThrow2));
          const { stepIdx, stepFrac, climbP } = ropeStep(rawP, 7);
          const footY = lerp(lowLedge.y, crest.y, climbP);
          const footX = onRidge(footY);
          showRope(footX + 1, footY - 8, lip.x, lip.y, Math.sin(stepFrac * Math.PI) * 1.2, 0);
          targetRig = evalRopeRig(stepFrac, stepIdx % 2 === 0);
          blendSpeed = 15;
          place(footX, footY, -10, 1, -1);
        } else if (elapsed < tMantle) {
          const p = clamp01((elapsed - tClimb2) / (tMantle - tClimb2));
          targetRig = p < 0.55 ? evalRopeRig(0.72 + p * 0.28, true) : evalLandRig((p - 0.55) / 0.45);
          blendSpeed = 14;
          place(onRidge(lerp(crest.y, lip.y + 1, easeOutCubic(p)), 4), lerp(crest.y, lip.y + 1, easeOutCubic(p)), -8, 1, -1);
          if (p < 0.7) showRope(lip.x - 2, lip.y + 8, lip.x, lip.y, 1.5, 0);
          else hideRope();
        } else if (elapsed < tSteep) {
          hideRope();
          const rawP = clamp01((elapsed - tMantle) / (tSteep - tMantle));
          const pause = Math.sin(rawP * Math.PI * 4) > 0.74 ? 0.12 : 1;
          const p = easeInOut(rawP);
          const scaled = p * (steepPath.length - 1);
          const idx = Math.min(steepPath.length - 2, Math.floor(scaled));
          const local = scaled - idx;
          const a = steepPath[idx];
          const b = steepPath[idx + 1];
          walkPhase += dt * pace.ridgeStepFreq * 0.38 * pause;
          targetRig = evalSteepRig(walkPhase, pace.strideAmp * 0.46);
          blendSpeed = 11;
          place(lerp(a.x, b.x, local), lerp(a.y, b.y, local), -12, 1, -1);
        } else if (elapsed < tHoist) {
          hideRope();
          const p = clamp01((elapsed - tSteep) / (tHoist - tSteep));
          targetRig = evalHoistRig(p);
          blendSpeed = 14;
          place(pad.x, pad.y + 1, -2, 1, -1);
          if (p > 0.72 && !reached) {
            reached = true;
            setLeftSummit({ x: pad.x - 22, y: pad.y + 2 });
            setLeftFlagUp(true);
          }
        } else if (elapsed < tTurn) {
          if (!reached) {
            reached = true;
            setLeftSummit({ x: pad.x - 22, y: pad.y + 2 });
            setLeftFlagUp(true);
          }
          hideRope();
          const p = clamp01((elapsed - tHoist) / (tTurn - tHoist));
          targetRig = evalWalkRig(0.4, 0.2, 0, false);
          place(pad.x, pad.y + 1, 0, 1, p < 0.45 ? -1 : 1);
        } else {
          hideRope();
          if (!reached) {
            reached = true;
            setLeftSummit({ x: pad.x - 22, y: pad.y + 2 });
            setLeftFlagUp(true);
          }
          if (!cheered) {
            cheered = true;
            setSummitReached(true);
          }
          const cheerElapsed = elapsed - tTurn;
          const hop =
            cheerElapsed < 1800
              ? Math.abs(Math.sin((cheerElapsed / 1800) * Math.PI * 2)) * 7
              : 0;
          place(pad.x + 18, pad.y + 1 - hop, 0, 1, 1, 1, true);
          if (elapsed > tCheer) {
            return;
          }
        }
      } else if (canParkour && sBtn && hBtn) {
        const b1L = sBtn.left - secRect.left;
        const b1R = sBtn.right - secRect.left;
        const b1Top = sBtn.top - secRect.top;
        const b2L = hBtn.left - secRect.left;
        const b2R = hBtn.right - secRect.left;
        const b2Top = hBtn.top - secRect.top;

        const anchorX = b1L + 16;
        const anchorY = b1Top + 2;
        // Stop strictly at the starting left edge of "Start free evaluation" (never walk underneath it)
        const launchX = Math.max(24, b1L - 10);
        const ridgeAtLaunch = sampleRidge(launchX, ridgeRect, secRect).y;
        const landX = b2R - 4;
        const ridgeAtLand = sampleRidge(landX, ridgeRect, secRect).y;

        const pace = WEATHER_PACE[weather];
        const key = `${weather}:${Math.round(ridgeRect.width)}:${Math.round(launchX)}:${Math.round(landX)}`;
        if (key !== lastAnchorKey) {
          lastAnchorKey = key;
          leg1Table = buildSlopeProgressTable(8, launchX, ridgeRect, secRect, pace.uphillCost, pace.downhillCost);
          leg2Table = buildSlopeProgressTable(landX, summitX, ridgeRect, secRect, pace.uphillCost, pace.downhillCost);
        }

        const tp = pace.tempo;
        const t1 = baseTotal * 0.24;          // slope-aware hike -> beneath button 1
        const t2 = t1 + 1680 * tp;            // twirl/spin rope overhead -> whip throw -> latch
        const t3 = t2 + 1960 * tp;            // fixed taut rope foot-lock climb UP
        const t3b = t3 + 320 * tp;            // step up & settle onto button 1
        const t3c = t3b + 1640 * tp;          // TURN left -> bend down -> pull rope -> stand up -> turn right
        const t4 = t3c + 1680 * tp;           // continue walking across button 1
        const t4b = t4 + 280 * tp;            // anticipation crouch before leap
        const t5 = t4b + 820 * Math.sqrt(tp); // jump arc to button 2
        const t5b = t5 + 320 * tp;            // landing absorption on button 2
        const t6 = t5b + 1560 * tp;           // walk across button 2
        const t6b = t6 + 880 * tp;            // hook & drop solid rope off right edge of button 2
        const t7 = t6b + 2360 * tp;           // TURN around (face left) & rappel slowly down rope
        const t7b = t7 + 740 * tp;            // land softly on ridge & pull/unhook rope
        const t8 = t7b + baseTotal * 0.42;    // turn right & hike to summit peak

        if (elapsed < t1) {
          hideRope();
          const p = elapsed / t1;
          const x = evalSlopeX(p, 8, launchX, leg1Table);
          const { y, angleDeg } = sampleRidge(x, ridgeRect, secRect);
          const uphill = clamp01(angleDeg / 12);
          const downhill = clamp01(-angleDeg / 12);
          walkPhase += dt * pace.ridgeStepFreq * (1 - uphill * 0.32 - downhill * 0.14);
          targetRig = evalWalkRig(walkPhase, pace.strideAmp * (1 - uphill * 0.12), uphill, true);
          place(x, y, angleDeg * 0.6, Math.min(1, p * 8));
        } else if (elapsed < t2) {
          const p = clamp01((elapsed - t1) / (t2 - t1));
          const handStartX = launchX + 6;
          const handStartY = ridgeAtLaunch - 42;
          place(launchX, ridgeAtLaunch, 0, 1);

          if (p < 0.58) {
            // Twirl / lasso-spin the grappling rope overhead 2.5 accelerating revolutions
            const sp = p / 0.58;
            const easedSpin = sp * sp * 0.55 + sp * 0.45;
            const spinAngle = easedSpin * Math.PI * 5; // 2.5 full spins
            const radius = 14 + easeOutCubic(sp) * 14;
            const hookX = handStartX + Math.cos(spinAngle) * radius;
            const hookY = handStartY - 8 + Math.sin(spinAngle) * (radius * 0.68);
            const curveBow = Math.sin(spinAngle) * -10;
            const hookDeg = (spinAngle * 180) / Math.PI + 90;

            // Dynamic overhead twirling arm & athletic knee rhythm
            targetRig = {
              hipL: -10,
              kneeL: 16 + Math.sin(spinAngle) * 5,
              footL: -2,
              hipR: 12,
              kneeR: 12 + Math.cos(spinAngle) * 4,
              footR: 2,
              shL: 28 + Math.sin(spinAngle) * 12,
              elL: -36,
              shR: -124 + Math.cos(spinAngle) * 28,
              elR: -28 + Math.sin(spinAngle) * 20,
              torsoY: Math.sin(spinAngle) * 1.1,
              torsoRot: -3 + Math.cos(spinAngle) * 5,
              packY: Math.sin(spinAngle - 0.5) * 1.2,
              packRot: Math.cos(spinAngle - 0.5) * 3,
              headRot: -18,
              poleOp: 0,
              shadowOp: 1,
            };
            blendSpeed = 20;
            showRope(handStartX, handStartY, hookX, hookY, curveBow, hookDeg);
          } else {
            // Explosive upward whip-release from the peak of the spin -> latch & pluck vibration
            const rpRaw = clamp01((p - 0.58) / 0.3);
            const rp = easeOutCubic(rpRaw);
            targetRig = evalThrowRig(0.32 + ((p - 0.58) / 0.42) * 0.68);
            blendSpeed = 20;

            const startX = handStartX + 18;
            const startY = handStartY - 12;
            const tipX = lerp(startX, anchorX, rp);
            const tipY = lerp(startY, anchorY, rp);
            const whip =
              rpRaw < 1
                ? (1 - rp) * Math.sin(rp * Math.PI * 2.4) * 22
                : Math.sin((p - 0.88) * 62) * 6 * (1 - (p - 0.88) / 0.12);
            const hookSpin =
              rpRaw < 1 ? (1 - rp) * -220 : Math.sin((p - 0.88) * 48) * 7 * (1 - (p - 0.88) / 0.12);
            showRope(handStartX, handStartY, tipX, tipY, whip, hookSpin, (1 - rp) * 10);

            if (p > 0.88 && !bumpedStart) {
              bumpedStart = true;
              triggerBump(startBtnRef.current);
            }
          }
        } else if (elapsed < t3) {
          const rawP = clamp01((elapsed - t2) / (t3 - t2));
          // Discrete foot-lock climbing steps: clamp -> push body UP -> reach higher
          const totalSteps = 4;
          const stepPos = rawP * totalSteps;
          const stepIdx = Math.min(totalSteps - 1, Math.floor(stepPos));
          const stepFrac = stepPos - stepIdx;
          const pushFrac =
            stepFrac < 0.38 ? 0 : stepFrac < 0.78 ? easeOutCubic((stepFrac - 0.38) / 0.4) : 1;
          const climbP = (stepIdx + pushFrac) / totalSteps;

          // Full-length elastic rope hanging straight down from button lip with gentle swing
          const swing =
            Math.sin(rawP * Math.PI * 3.5) * 4.6 * (1 - rawP * 0.25) +
            Math.sin(stepFrac * Math.PI) * 2.8 * (stepIdx % 2 === 0 ? -1 : 1);
          const sWave = Math.sin(rawP * Math.PI * 6) * 4.2 * 1.2;
          const elasticStretch = Math.sin(stepFrac * Math.PI) * 5.5;
          const freeTailX = anchorX - 4 + swing * 2.1;
          const freeTailY = ridgeAtLaunch - 8 + elasticStretch;
          const curveX = swing * 1.35;
          showRope(freeTailX, freeTailY, anchorX, anchorY, curveX, 0, sWave);

          // Lock climber's outstretched hands directly onto the EXACT point on the flexing rope!
          const footY = ridgeAtLaunch + (b1Top - ridgeAtLaunch) * climbP;
          const handY = footY - 34;
          const ropeT = clamp01((freeTailY - handY) / Math.max(1, freeTailY - anchorY));
          const ropeXAtHand = evalRopeXAtT(freeTailX, anchorX, curveX, sWave, ropeT);
          targetRig = evalRopeRig(stepFrac, stepIdx % 2 === 0);
          blendSpeed = 20;
          place(ropeXAtHand - 4.2, footY, swing * 0.4, 1);
        } else if (elapsed < t3b) {
          const p = clamp01((elapsed - t3) / (t3b - t3));
          targetRig = evalLandRig(p * 0.85 + 0.15);
          blendSpeed = 16;
          place(anchorX, b1Top + 1, 2 * (1 - p), 1);
          if (p < 0.12 && dustStart < 0) spawnDust(anchorX, b1Top + 1, now);
          // Same full hanging rope tail gently swaying in mid-air while he steps onto the button
          const swayTail = Math.sin(p * Math.PI * 2) * 5.5;
          showRope(anchorX - 4 + swayTail, ridgeAtLaunch - 8, anchorX, anchorY, swayTail * 0.9, 0, 3.5);
        } else if (elapsed < t3c) {
          const p = clamp01((elapsed - t3b) / (t3c - t3b));
          targetRig = evalPullRopeRig(p);
          blendSpeed = 18;
          // Face LEFT while bending down & pulling rope, stand up, then turn RIGHT at p >= 0.90
          const facing = p < 0.9 ? -1 : 1;
          place(anchorX + (facing === -1 ? 6 : 0), b1Top + 1, facing === -1 ? -2 : 1, 1, facing, 1);
          // Haul the loose hanging rope steadily back up into his hands until the hook clears the lip
          if (p < 0.82) {
            const pullP = easeInOut(clamp01((p - 0.2) / 0.56));
            const ropeBotX = anchorX - 4 + Math.sin(pullP * Math.PI * 4) * 5 * (1 - pullP * 0.5);
            const ropeBotY = ridgeAtLaunch - 10 - (ridgeAtLaunch - 10 - (b1Top + 12)) * pullP;
            const ropeTopY = p < 0.72 ? anchorY : lerp(anchorY, b1Top + 2, (p - 0.72) / 0.1);
            const wiggle = p >= 0.2 && p <= 0.76 ? Math.sin(pullP * Math.PI * 5) * 4.5 * (1 - pullP * 0.35) : 3;
            const sWave = p >= 0.2 && p <= 0.76 ? Math.cos(pullP * Math.PI * 7) * 4 : 2;
            showRope(ropeBotX, ropeBotY, anchorX, ropeTopY, wiggle, p > 0.7 ? -24 * ((p - 0.7) / 0.12) : 0, sWave);
          } else {
            hideRope();
          }
        } else if (elapsed < t4) {
          hideRope();
          const p = clamp01((elapsed - t3c) / (t4 - t3c));
          const x = anchorX + (b1R - 10 - anchorX) * p;
          walkPhase += dt * pace.btnStepFreq;
          targetRig = evalWalkRig(walkPhase, pace.strideAmp * 0.82, 0, false);
          place(x, b1Top + 1, 2, 1);
        } else if (elapsed < t4b) {
          hideRope();
          const p = clamp01((elapsed - t4) / (t4b - t4));
          targetRig = evalCrouchRig(easeInOut(p));
          blendSpeed = 22;
          place(b1R - 10, b1Top + 1, 2, 1);
        } else if (elapsed < t5) {
          hideRope();
          const p = clamp01((elapsed - t4b) / (t5 - t4b));
          const sx = b1R - 10;
          const ex = b2L + 12;
          const x = sx + (ex - sx) * p;
          const baseY = b1Top + 1 + (b2Top - b1Top) * p;
          // Clean symmetric gravity parabola clearing both buttons cleanly
          const clearance = Math.max(30, Math.min(44, (ex - sx) * 0.72));
          const arc = 4 * p * (1 - p) * clearance;
          const pitch = -9 + p * 18;
          targetRig = evalJumpRig(p);
          blendSpeed = 22;
          place(x, baseY - arc, pitch, 1);
        } else if (elapsed < t5b) {
          hideRope();
          const p = clamp01((elapsed - t5) / (t5b - t5));
          if (!bumpedHow) {
            bumpedHow = true;
            triggerBump(howBtnRef.current);
            spawnDust(b2L + 12, b2Top + 1, now);
          }
          targetRig = evalLandRig(p);
          blendSpeed = 22;
          place(b2L + 12, b2Top + 1, 0, 1);
        } else if (elapsed < t6) {
          hideRope();
          const p = clamp01((elapsed - t5b) / (t6 - t5b));
          const x = b2L + 12 + (b2R - 12 - (b2L + 12)) * p;
          walkPhase += dt * pace.btnStepFreq;
          targetRig = evalWalkRig(walkPhase, pace.strideAmp * 0.82, 0, false);
          place(x, b2Top + 1, 2, 1);
        } else if (elapsed < t6b) {
          // Throw/drop the solid rope straight off the right edge of "See how it works" to the ridge
          const p = clamp01((elapsed - t6) / (t6b - t6));
          targetRig = evalThrowRig(p * 0.72 + 0.15);
          blendSpeed = 18;
          place(b2R - 12, b2Top + 1, 2, 1);
          const dropP = easeOutCubic(clamp01((p - 0.15) / 0.85));
          const ropeTopY = b2Top + 3;
          const ropeBotY = ropeTopY + (ridgeAtLand + 2 - ropeTopY) * dropP;
          const wave = (1 - dropP) * Math.sin(dropP * Math.PI * 2.4) * 14;
          showRope(landX, ropeBotY, landX, ropeTopY, wave, 0);
        } else if (elapsed < t7) {
          // TURN around (face LEFT, sx = -1) and slowly rappel/climb down the solid rope
          const rawP = clamp01((elapsed - t6b) / (t7 - t6b));
          const totalSteps = 4;
          const stepPos = rawP * totalSteps;
          const stepIdx = Math.min(totalSteps - 1, Math.floor(stepPos));
          const stepFrac = stepPos - stepIdx;
          const lowerFrac =
            stepFrac < 0.35 ? 0 : stepFrac < 0.8 ? easeInOut((stepFrac - 0.35) / 0.45) : 1;
          const descendP = (stepIdx + lowerFrac) / totalSteps;

          const swing =
            Math.sin(rawP * Math.PI * 3.2) * 3.8 * (1 - rawP * 0.35) +
            Math.sin(stepFrac * Math.PI) * 2.2 * (stepIdx % 2 === 0 ? 1 : -1);
          const sWave = Math.sin(rawP * Math.PI * 5.5) * 4.5;
          const elasticStretch = Math.sin(stepFrac * Math.PI) * 5;
          const freeTailX = landX + swing * 2.1;
          const freeTailY = ridgeAtLand - 8 + elasticStretch;
          const curveX = swing * 1.35;
          showRope(freeTailX, freeTailY, landX, b2Top + 3, curveX, 0, sWave);

          // Lock climber's outstretched hands directly onto the EXACT point on the flexing rope!
          const footY = b2Top + 2 + (ridgeAtLand - (b2Top + 2)) * descendP;
          const handY = footY - 34;
          const ropeT = clamp01((freeTailY - handY) / Math.max(1, freeTailY - (b2Top + 3)));
          const ropeXAtHand = evalRopeXAtT(freeTailX, landX, curveX, sWave, ropeT);
          targetRig = evalRopeRig(1 - stepFrac, stepIdx % 2 === 1);
          blendSpeed = 18;
          place(ropeXAtHand + 4.2, footY, swing * 0.4, 1, -1, 1);
        } else if (elapsed < t7b) {
          // Land gently on ridge, tug & retrieve the rope back down into hands
          const p = clamp01((elapsed - t7) / (t7b - t7));
          if (p < 0.12 && dustStart < 0) spawnDust(landX, ridgeAtLand, now);
          const { y, angleDeg } = sampleRidge(landX, ridgeRect, secRect);
          targetRig = p < 0.38 ? evalLandRig(p / 0.38) : evalPullRopeRig((p - 0.38) / 0.62);
          blendSpeed = 18;
          // Face left while tugging the rope free, then flip back right right before t8
          const facing = p < 0.88 ? -1 : 1;
          place(landX + (facing === -1 ? 5 : 0), y, angleDeg * 0.45 * facing, 1, facing, 1);
          if (p < 0.86) {
            const retP = easeInOut(clamp01((p - 0.18) / 0.68));
            const hookY = lerp(b2Top + 3, y - 34, retP);
            const wiggle = Math.sin(retP * Math.PI * 4) * 3.5 * (1 - retP);
            showRope(landX, y - 28, landX, hookY, wiggle, retP > 0.1 ? -18 * retP : 0);
          } else {
            hideRope();
          }
        } else if (elapsed < t8) {
          hideRope();
          const p = clamp01((elapsed - t7b) / (t8 - t7b));
          const x = evalSlopeX(p, landX, summitX, leg2Table);
          const { y, angleDeg } = sampleRidge(x, ridgeRect, secRect);
          const uphill = clamp01(angleDeg / 12);
          const downhill = clamp01(-angleDeg / 12);
          walkPhase += dt * pace.ridgeStepFreq * (1 - uphill * 0.32 - downhill * 0.14);
          targetRig = evalWalkRig(walkPhase, pace.strideAmp * (1 - uphill * 0.12), uphill, true);
          place(x, y, angleDeg * 0.6, 1);
        } else {
          hideRope();
          if (!reached) {
            reached = true;
            setSummitReached(true);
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
        hideRope();
        const pace = WEATHER_PACE[weather];
        const key = `${weather}:${Math.round(ridgeRect.width)}:simple`;
        if (key !== lastAnchorKey) {
          lastAnchorKey = key;
          leg1Table = buildSlopeProgressTable(8, summitX, ridgeRect, secRect, pace.uphillCost, pace.downhillCost);
        }
        const p = clamp01(elapsed / baseTotal);
        if (p < 1) {
          const x = evalSlopeX(p, 8, summitX, leg1Table);
          const { y, angleDeg } = sampleRidge(x, ridgeRect, secRect);
          const uphill = clamp01(angleDeg / 12);
          const downhill = clamp01(-angleDeg / 12);
          walkPhase += dt * pace.ridgeStepFreq * (1 - uphill * 0.32 - downhill * 0.14);
          targetRig = evalWalkRig(walkPhase, pace.strideAmp * (1 - uphill * 0.12), uphill, true);
          place(x, y, angleDeg * 0.6, Math.min(1, p * 8));
        } else {
          if (!reached) {
            reached = true;
            setSummitReached(true);
          }
          const { y } = sampleRidge(summitX, ridgeRect, secRect);
          place(summitX, y, 0, 1, 1, 1, true);
          return;
        }
      }

      if (!reached) {
        const alpha = 1 - Math.exp(-dt * blendSpeed);
        blendRig(curRig, targetRig, alpha);
        applyRig(curRig);
      }

      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [weather, leftPeak, peakReady]);

  useEffect(() => {
    if (!leftFlagUp || leftPeak !== "a") return;
    const secEl = sectionRef.current;
    if (!secEl) return;
    const pad = leftPeakPoint(86, 129, secEl.getBoundingClientRect());
    if (pad) setLeftSummit({ x: pad.x - 22, y: pad.y + 2 });
  }, [leftFlagUp, leftPeak]);

  return (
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
                <stop offset="0%" stopColor={leftPeak === "a" ? (isNight ? "#091511" : "#162718") : isNight ? "#162d24" : "#1f3522"} stopOpacity={leftPeak === "a" ? (isNight ? "0.74" : "0.4") : isNight ? "0.95" : "0.26"} />
                <stop offset="68%" stopColor={leftPeak === "a" ? (isNight ? "#091511" : "#162718") : isNight ? "#0e1d17" : "#1f3522"} stopOpacity={leftPeak === "a" ? (isNight ? "0.48" : "0.2") : isNight ? "0.7" : "0.13"} />
                <stop offset="100%" stopColor={leftPeak === "a" ? (isNight ? "#091511" : "#162718") : isNight ? "#0a1612" : "#1f3522"} stopOpacity="0" />
              </linearGradient>
              <linearGradient id="ridge-near" gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="0" y2="240">
                <stop offset="0%" stopColor={isNight ? "#091511" : "#162718"} stopOpacity={leftPeak === "a" ? (isNight ? "0.9" : "0.5") : isNight ? "0.98" : "0.42"} />
                <stop offset="66%" stopColor={isNight ? "#07100d" : "#162718"} stopOpacity={leftPeak === "a" ? (isNight ? "0.7" : "0.24") : isNight ? "0.86" : "0.2"} />
                <stop offset="100%" stopColor={isNight ? "#07100d" : "#162718"} stopOpacity="0" />
              </linearGradient>
              <linearGradient id="ridge-back-far" gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="0" y2="240">
                <stop offset="0%" stopColor={isNight ? "#091511" : "#162718"} stopOpacity={isNight ? "0.4" : "0.22"} />
                <stop offset="70%" stopColor={isNight ? "#091511" : "#162718"} stopOpacity={isNight ? "0.22" : "0.11"} />
                <stop offset="100%" stopColor={isNight ? "#091511" : "#162718"} stopOpacity="0" />
              </linearGradient>
              <linearGradient id="ridge-back-near" gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="0" y2="240">
                <stop offset="0%" stopColor={isNight ? "#091511" : "#162718"} stopOpacity={isNight ? "0.56" : "0.3"} />
                <stop offset="68%" stopColor={isNight ? "#091511" : "#162718"} stopOpacity={isNight ? "0.32" : "0.15"} />
                <stop offset="100%" stopColor={isNight ? "#091511" : "#162718"} stopOpacity="0" />
              </linearGradient>
              <linearGradient id="ridge-back-far-fade" ref={backFarFadeRef} gradientUnits="userSpaceOnUse" x1="474" y1="0" x2="594" y2="0">
                <stop offset="0%" stopColor="#fff" />
                <stop offset="100%" stopColor="#fff" stopOpacity="0" />
              </linearGradient>
              <linearGradient id="ridge-back-near-fade" ref={backNearFadeRef} gradientUnits="userSpaceOnUse" x1="530" y1="0" x2="650" y2="0">
                <stop offset="0%" stopColor="#fff" />
                <stop offset="100%" stopColor="#fff" stopOpacity="0" />
              </linearGradient>
              <mask id="ridge-back-far-mask" maskUnits="userSpaceOnUse">
                <rect x="0" y="0" width="1440" height="240" fill="url(#ridge-back-far-fade)" />
              </mask>
              <mask id="ridge-back-near-mask" maskUnits="userSpaceOnUse">
                <rect x="0" y="0" width="1440" height="240" fill="url(#ridge-back-near-fade)" />
              </mask>
            </defs>
            {leftPeak === "a" && (
              <>
                {/* Lightest range, starting at the first throw ledge and meeting the far ridge */}
                <path
                  ref={backFarPathRef}
                  d="M309,83 L365,69 L423,87 L473,77 L594,143 L594,240 L309,240 Z"
                  fill="url(#ridge-back-far)"
                  mask="url(#ridge-back-far-mask)"
                />
                {/* Mid range, a step stronger, meeting the near ridge */}
                <path
                  ref={backNearPathRef}
                  d="M317,99 L383,85 L447,101 L501,91 L650,157 L650,240 L317,240 Z"
                  fill="url(#ridge-back-near)"
                  mask="url(#ridge-back-near-mask)"
                />
              </>
            )}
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
            {summitReached && leftPeak !== "a" && (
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

        {leftPeak && <LeftPeak peak={leftPeak} isNight={isNight} />}

      {leftFlagUp && leftSummit && (
        <svg
          aria-hidden="true"
          className="pointer-events-none absolute z-20 overflow-visible"
          style={{ left: leftSummit.x, top: leftSummit.y - 36, width: 34, height: 38 }}
          viewBox="0 0 28 32"
        >
          <g className="summit-flag-pop">
            <line x1="2" y1="2" x2="2" y2="30" stroke={isNight ? "#e6efe8" : "#162718"} strokeWidth="1.6" strokeLinecap="round" />
            <circle cx="2" cy="2" r="1.4" fill="#d4a024" />
            <path d="M2,3.5 Q11,2.2 20,4 L20,7.8 Q11,6.2 2,7.5 Z" fill="#FF9933" />
            <path d="M2,7.5 Q11,6.2 20,7.8 L20,11.6 Q11,10.2 2,11.5 Z" fill="#FFFFFF" />
            <path d="M2,11.5 Q11,10.2 20,11.8 L20,15.6 Q11,14.2 2,15.5 Z" fill="#138808" />
            <circle cx="11" cy="9.2" r="1.2" fill="none" stroke="#000080" strokeWidth="0.5" />
          </g>
        </svg>
      )}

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
            stroke={isNight ? "#e6efe8" : "#3a2d1f"}
            strokeWidth="2"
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
          style={{ opacity: 0, left: 0, top: 0, transformOrigin: "50% 87%" }}
        >
          <svg
            viewBox="0 0 46 82"
            className={`${summitReached ? "climber-figure-summit" : "climber-figure-active"} h-full w-full overflow-visible`}
          >
            {/* Soft ground contact shadow anchoring boots (fades subtly while airborne/on rope) */}
            <ellipse
              ref={shadowRef}
              cx="21"
              cy="71.5"
              rx="9"
              ry="2.1"
              fill="rgba(0,0,0,0.26)"
            />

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

            {/* 2-bone articulated legs (hip -> knee -> ankle) or grounded summit stance */}
            {summitReached ? (
              <>
                <path d="M16.5,39 L14,68 L18.2,68 L20.2,39 Z" fill="#232a30" />
                <path d="M13.4,66.8 L18.5,66.8 L22.2,69 C22.8,69.4 22.7,70.8 21.5,71 L13.2,70.8 Z" fill="#5c3d28" />
                <path d="M13.2,69.6 L22.3,69.8 L22,71.2 L13.2,71 Z" fill="#1a1d1f" />
                <path d="M22.2,39 L25.5,68 L21.4,68 L19.8,39 Z" fill="#313940" />
                <path d="M20.9,66.8 L26.1,66.8 L30.2,69 C30.8,69.4 30.7,70.8 29.5,71 L20.8,70.8 Z" fill="#6a472f" />
                <path d="M20.8,69.6 L30.3,69.8 L30,71.2 L20.8,71 Z" fill="#1a1d1f" />
              </>
            ) : (
              <>
                {/* Back leg: hip -> thigh -> knee -> calf -> ankle -> leather boot */}
                <g transform="translate(20 39)">
                  <g ref={hipLRef}>
                    <path d="M-2.8,0 C-3.2,6 -2.4,11 -1.8,15.5 L2.4,15.5 C2.8,11 3.2,6 2.8,0 Z" fill="#232a30" />
                    <g transform="translate(0.3 14.5)">
                      <g ref={kneeLRef}>
                        <path d="M-2.1,0 L-1.9,14.5 L2,14.5 L2.4,0 Z" fill="#232a30" />
                        <g transform="translate(0 13.8)">
                          <g ref={footLRef}>
                            <path d="M-2.4,-0.6 L1.8,-0.6 L7.4,1.2 C8.2,1.6 8.2,3.2 7,3.4 L-2.6,3.2 Z" fill="#5c3d28" />
                            <path d="M-2.6,2 L7.6,2.2 L7.3,3.5 L-2.6,3.4 Z" fill="#1a1d1f" />
                          </g>
                        </g>
                      </g>
                    </g>
                  </g>
                </g>

                {/* Front leg: hip -> thigh -> knee -> calf -> ankle -> leather boot */}
                <g transform="translate(21 39)">
                  <g ref={hipRRef}>
                    <path d="M-3,0 C-3.4,6 -2.6,11 -2,15.5 L2.6,15.5 C3,11 3.4,6 3,0 Z" fill="#313940" />
                    <g transform="translate(0.3 14.5)">
                      <g ref={kneeRRef}>
                        <path d="M-2.2,0 L-2,14.5 L2.2,14.5 L2.5,0 Z" fill="#313940" />
                        <g transform="translate(0 13.8)">
                          <g ref={footRRef}>
                            <path d="M-2.5,-0.6 L2,-0.6 L7.8,1.2 C8.6,1.6 8.6,3.2 7.2,3.4 L-2.7,3.2 Z" fill="#6a472f" />
                            <path d="M-2.7,2 L8,2.2 L7.6,3.5 L-2.7,3.4 Z" fill="#1a1d1f" />
                          </g>
                        </g>
                      </g>
                    </g>
                  </g>
                </g>
              </>
            )}

            {/* Upper body group (vertical COG wave + lean + secondary pack inertia) */}
            <g ref={torsoRef}>
              {/* Back arm: shoulder -> upper arm -> elbow -> forearm -> hand (or V-cheer at summit) */}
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
              ) : (
                <g transform="translate(18.5 22)">
                  <g ref={shLRef}>
                    <path d="M-2,0 L-1.8,7.2 L1.6,7.2 L2,0 Z" fill={weather === "snowy" ? "#2a4d69" : weather === "rainy" ? "#1e5245" : "#2f5336"} />
                    <g transform="translate(-0.1 6.8)">
                      <g ref={elLRef}>
                        <path d="M-1.6,0 L-1.4,6.4 L1.4,6.4 L1.6,0 Z" fill={weather === "snowy" ? "#2a4d69" : weather === "rainy" ? "#1e5245" : "#2f5336"} />
                        <circle cx="0" cy="7.1" r="1.65" fill={weather === "snowy" ? "#23282d" : "#c68d66"} />
                      </g>
                    </g>
                  </g>
                </g>
              )}

              {/* Realistic khaki-tan canvas expedition backpack with lagging secondary inertia */}
              <g ref={packRef}>
                <rect x="6.5" y="15.5" width="9.5" height="4.2" rx="2.1" fill={weather === "snowy" ? "#5c7080" : "#4b6a50"} stroke="#263628" strokeWidth="0.6" />
                {!summitReached && (
                  <>
                    <line x1="9" y1="10.5" x2="10.2" y2="21" stroke={isNight ? "#dbe6da" : "#2b2118"} strokeWidth="1" strokeLinecap="round" />
                    <rect x="8.3" y="10.5" width="1.8" height="2" rx="0.4" fill="#FF9933" />
                    <rect x="8.5" y="12.5" width="1.8" height="1.5" rx="0.2" fill="#FFFFFF" />
                    <rect x="8.7" y="14" width="1.8" height="1.8" rx="0.4" fill="#138808" />
                  </>
                )}
                <path
                  d="M7.5 19.5 h9 a2.5 2.5 0 0 1 2.5 2.5 v13 a2.5 2.5 0 0 1 -2.5 2.5 h-8.5 a2.5 2.5 0 0 1 -2.5 -2.5 v-13 a2 2 0 0 1 2 -2.5 z"
                  fill="#7d6b4d"
                  stroke="#433827"
                  strokeWidth="0.7"
                />
                <path d="M6.2 24.2 Q12.5 25.8 18.2 23.6" fill="none" stroke="#3c2e1f" strokeWidth="1.2" />
                <rect x="11" y="24" width="2.2" height="2.4" rx="0.4" fill="#d4a024" />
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
                  <g ref={headRef}>
                    <circle cx="22.4" cy="12" r="5.6" fill="#2a4d69" stroke="#182e40" strokeWidth="0.9" />
                    <circle cx="24" cy="12.1" r="3.4" fill="#c68d66" />
                    <circle cx="25.2" cy="11.5" r="0.55" fill="#1e1a18" />
                    <path d="M24.2 13.4 Q25.3 14.1 26.2 13.4" fill="none" stroke="#6b3e26" strokeWidth="0.55" strokeLinecap="round" />
                    <path d="M18.8 8.2 Q23.6 5.2 27.4 9" fill="none" stroke="#eef3f7" strokeWidth="1.9" strokeLinecap="round" />
                  </g>
                </>
              ) : weather === "rainy" ? (
                <>
                  <path d="M15.5 17 C12 18.5 11.4 27 12 42 C14.5 44.6 27.5 44.6 29.5 42 C30 27 28 18.5 23 17 Z" fill="#1e5245" stroke="#102e27" strokeWidth="0.9" />
                  <line x1="23" y1="18" x2="23" y2="42.5" stroke="#f2c94c" strokeWidth="0.95" />
                  <g ref={headRef}>
                    <path d="M16.5 15.8 Q16.2 6.8 22.5 6.4 Q27.8 6.8 28.4 12.2 L30.2 13 L26.5 15.6 Z" fill="#1e5245" stroke="#102e27" strokeWidth="0.9" />
                    <circle cx="24.2" cy="12.2" r="3.2" fill="#c68d66" />
                    <circle cx="25.4" cy="11.6" r="0.55" fill="#1e1a18" />
                    <path d="M24.5 13.5 Q25.5 14 26.3 13.4" fill="none" stroke="#6b3e26" strokeWidth="0.55" strokeLinecap="round" />
                  </g>
                </>
              ) : (
                <>
                  <path d="M16.5 17.5 C13.5 19 13 27 14 39.5 C16.5 41.5 25.5 41.5 27.5 39 C28.6 27 27 19 22.8 17.5 Z" fill="#32593a" stroke="#1b3320" strokeWidth="0.7" />
                  <path d="M15.8 18.5 Q21.5 22 27.2 19.5 L26.8 23.2 Q21.2 25.2 14.8 22.5 Z" fill="#c9952a" opacity="0.88" />
                  <line x1="22.8" y1="18.2" x2="22.8" y2="39.8" stroke="#16291a" strokeWidth="0.8" />
                  <path d="M17.5 18.5 Q18.5 26 17.2 33" fill="none" stroke="#3c2e1f" strokeWidth="1.6" strokeLinecap="round" />
                  <g ref={headRef}>
                    <rect x="20.4" y="14.5" width="3.8" height="3.8" rx="1.2" fill="#b77f59" />
                    <circle cx="22.8" cy="11.5" r="4.6" fill="#c68d66" />
                    <path d="M18.2 11.4 Q18.4 7 23 6.8 Q26 6.8 27 9.4 L21 9.8 L19.8 12.6 Z" fill="#1e1a18" />
                    <circle cx="25.2" cy="11.2" r="0.6" fill="#1e1a18" />
                    <path d="M26.6 11.8 L27.3 12.5 L26.4 12.7" fill="none" stroke="#9e6a48" strokeWidth="0.55" strokeLinecap="round" />
                    <path d="M24.2 13.5 Q25.3 14.2 26.2 13.5" fill="none" stroke="#6b3e26" strokeWidth="0.55" strokeLinecap="round" />
                    {weather === "misty" || weather === "sunset" ? (
                      <>
                        {/* Swept dark warrior hair exposed without cap */}
                        <path d="M17.8 9.4 Q19.2 5.4 23.6 5.6 Q26.8 5.8 27.6 8.8 Q24.8 7.6 21.8 8.4 Z" fill="#1b1715" />
                        {/* Flying crimson hachimaki headband tails billowing in the mountain breeze */}
                        <g transform="translate(18.2 9.4)">
                          <g className="hachimaki-tail-a">
                            <path d="M0 0 Q-6.5 -2.2 -13.5 0.6 Q-16.5 1.8 -19.5 0.2" fill="none" stroke="#c02d28" strokeWidth="2.1" strokeLinecap="round" />
                          </g>
                          <g className="hachimaki-tail-b">
                            <path d="M0 0.6 Q-5.8 2.8 -12.5 5.2 Q-15.2 6.2 -17.5 4.8" fill="none" stroke="#9f221e" strokeWidth="1.65" strokeLinecap="round" />
                          </g>
                        </g>
                        {/* Crimson Japanese warrior headband (hachimaki) + rear knot */}
                        <path d="M17.9 9.5 Q22.8 7.7 27.5 9.2" fill="none" stroke="#c02d28" strokeWidth="2.2" strokeLinecap="round" />
                        <circle cx="18" cy="9.5" r="1.45" fill="#9f221e" />
                      </>
                    ) : (
                      <path d="M18 9.8 Q22.8 6 27.6 9.5 L30.8 10.6 L27 11.4 Z" fill="#2b4a31" stroke="#162718" strokeWidth="0.6" />
                    )}
                    {(weather === "misty" || weather === "night") && (
                      <>
                        <path
                          d={weather === "night" ? "M26 11.5 L86 -2 L86 28 Z" : "M26 11.5 L74 2 L74 26 Z"}
                          fill={weather === "night" ? "rgb(255 244 188 / 0.4)" : "rgb(255 246 204 / 0.3)"}
                          style={{ filter: "blur(2.2px)" }}
                        />
                        <circle cx="27" cy="11.2" r="1.7" fill="#fff8d6" />
                      </>
                    )}
                  </g>
                </>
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

              {/* Front arm: shoulder -> upper arm -> elbow -> forearm -> hand + trekking pole on ridge */}
              {!summitReached && (
                <g transform="translate(23.5 22)">
                  <g ref={shRRef}>
                    <path d="M-2,0 L-1.8,7.4 L1.7,7.4 L2,0 Z" fill={weather === "snowy" ? "#345d7e" : weather === "rainy" ? "#246353" : "#3a6542"} />
                    <g transform="translate(0 7)">
                      <g ref={elRRef}>
                        <path d="M-1.7,0 L-1.5,6.6 L1.5,6.6 L1.7,0 Z" fill={weather === "snowy" ? "#345d7e" : weather === "rainy" ? "#246353" : "#3a6542"} />
                        <g ref={poleRef} transform="translate(0 7.2) rotate(32)">
                          <path d="M0 -5 L1.5 34" stroke="#2a241e" strokeWidth="1.9" strokeLinecap="round" />
                          <path d="M-0.2 -5 L0.4 -0.5" stroke="#161412" strokeWidth="2.9" strokeLinecap="round" />
                          <ellipse cx="1.2" cy="30.5" rx="3" ry="0.9" fill="#161412" />
                        </g>
                        <circle cx="0" cy="7.2" r="1.75" fill={weather === "snowy" ? "#23282d" : "#c68d66"} />
                      </g>
                    </g>
                  </g>
                </g>
              )}
            </g>
          </svg>
        </div>

        <div className="section-shell relative z-30 flex min-h-[calc(100svh-4.25rem)] flex-col items-center justify-center pt-12 pb-44 text-center sm:min-h-[calc(100svh-4.5rem)] sm:pt-14 sm:pb-52">
          <div className="animate-fade-up mx-auto max-w-2xl">
            <h1
              className={`font-serif text-[clamp(2.65rem,5.4vw,4.35rem)] font-normal leading-[1.06] tracking-[-0.028em] ${isNight ? "!text-[#f4f7f5]" : "text-ink"
                }`}
            >
              You are what you
              <br />
              <em className="italic opacity-95">think</em> you are.
            </h1>

            <p
              style={{ fontFamily: '"Palatino Linotype", "Book Antiqua", Palatino, Georgia, serif' }}
              className={`mx-auto mt-5 max-w-xl text-[16px] leading-[1.7] tracking-[0.002em] sm:mt-6 sm:text-[17px] ${isNight ? "!text-[#c7d5cd]" : "text-muted"
                }`}
            >
              SSB psychology practice for TAT, WAT, SRT, and SDT — read with
              your PIQ, not as four isolated quizzes. Interview and lecturette
              live in the same workspace.
            </p>

            <div className="relative mt-8 flex flex-wrap items-center justify-center gap-3 sm:mt-9">
              <div ref={startBtnRef} className="inline-flex">
                {onOpenAuth ? (
                  <button
                    type="button"
                    onClick={() => onOpenAuth("signup")}
                    className={`btn-primary min-h-12 px-6 text-sm ${isNight ? "!bg-[#f4f7fb] !text-[#121f14] hover:!bg-white" : ""
                      }`}
                  >
                    Start free evaluation
                  </button>
                ) : (
                  <Link
                    href="/signup"
                    className={`btn-primary min-h-12 px-6 text-sm ${isNight ? "!bg-[#f4f7fb] !text-[#121f14] hover:!bg-white" : ""
                      }`}
                  >
                    Start free evaluation
                  </Link>
                )}
              </div>

              <a
                ref={howBtnRef}
                href="#product-tour"
                className={`btn-secondary min-h-12 px-6 text-sm ${isNight ? "!border-white/35 !bg-white/14 !text-white hover:!bg-white/22" : ""
                  }`}
              >
                See how it works
              </a>
            </div>
          </div>
        </div>
      </section>
  );
}
