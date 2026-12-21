import { parseServerDate } from "@/lib/api";

export type AnswerColor = "green" | "yellow" | "red";
export type TestCode = "TAT" | "WAT" | "SRT" | "SDT";

export const TEST_CODES: TestCode[] = ["TAT", "WAT", "SRT", "SDT"];

export interface HighlightLike {
  test_type: string;
  color: AnswerColor;
  potential_olqs?: string[];
  response_text?: string | null;
}

export const OFFICIAL_15_OLQS = [
  "Effective Intelligence",
  "Reasoning Ability",
  "Organizing Ability",
  "Power of Expression",
  "Social Adaptability",
  "Cooperation",
  "Sense of Responsibility",
  "Initiative",
  "Self-Confidence",
  "Speed of Decision",
  "Ability to Influence the Group",
  "Liveliness",
  "Determination",
  "Courage",
  "Stamina",
] as const;

export const OLQ_SHORT: Record<string, string> = {
  "Effective Intelligence": "Intelligence",
  "Reasoning Ability": "Reasoning",
  "Organizing Ability": "Organising",
  "Power of Expression": "Expression",
  "Social Adaptability": "Adaptability",
  Cooperation: "Cooperation",
  "Sense of Responsibility": "Responsibility",
  Initiative: "Initiative",
  "Self-Confidence": "Confidence",
  "Speed of Decision": "Decision",
  "Ability to Influence the Group": "Influence",
  Liveliness: "Liveliness",
  Determination: "Determination",
  Courage: "Courage",
  Stamina: "Stamina",
};

export const OLQ_FACTORS: Array<{ name: string; olqs: string[] }> = [
  {
    name: "Planning & Organising",
    olqs: ["Effective Intelligence", "Reasoning Ability", "Organizing Ability", "Power of Expression"],
  },
  {
    name: "Social Adjustment",
    olqs: ["Social Adaptability", "Cooperation", "Sense of Responsibility"],
  },
  {
    name: "Social Effectiveness",
    olqs: ["Initiative", "Self-Confidence", "Speed of Decision", "Ability to Influence the Group", "Liveliness"],
  },
  { name: "Dynamic", olqs: ["Determination", "Courage", "Stamina"] },
];

export const ANSWER_MARKS = [
  { key: "green", label: "Strong", dot: "bg-accent", text: "text-accent", hex: "#305235" },
  { key: "yellow", label: "Neutral", dot: "bg-amber-400", text: "text-amber-700", hex: "#fbbf24" },
  { key: "red", label: "Flagged", dot: "bg-red-600", text: "text-red-700", hex: "#dc2626" },
] as const;

export function formatOlq(olq: string): string {
  if (!olq.includes("_")) return olq;
  return olq
    .split("_")
    .filter(Boolean)
    .map((p) => p.charAt(0).toUpperCase() + p.slice(1))
    .join(" ");
}

export function filterByTest<T extends HighlightLike>(items: T[], test: TestCode | "ALL"): T[] {
  if (test === "ALL") return items;
  return items.filter((h) => (h.test_type || "").toUpperCase() === test);
}

/** Strong answers tagged with each of the 15 OLQs (one count per answer). */
export function countOlqs(items: HighlightLike[]): Record<string, number> {
  const byKey = new Map<string, number>();
  for (const h of items) {
    if (h.color !== "green") continue;
    for (const key of new Set((h.potential_olqs ?? []).map((o) => formatOlq(o).toLowerCase()))) {
      byKey.set(key, (byKey.get(key) ?? 0) + 1);
    }
  }
  return Object.fromEntries(
    OFFICIAL_15_OLQS.map((name) => [name, byKey.get(name.toLowerCase()) ?? 0]),
  ) as Record<string, number>;
}

export function countMarks(items: HighlightLike[]): Record<AnswerColor, number> {
  const counts: Record<AnswerColor, number> = { green: 0, yellow: 0, red: 0 };
  for (const h of items) counts[h.color] += 1;
  return counts;
}

export function testBreakdown(items: HighlightLike[]) {
  return TEST_CODES.map((code) => {
    const forTest = filterByTest(items, code);
    return { code, total: forTest.length, ...countMarks(forTest) };
  });
}

/** Strong answers per OLQ, split by test. */
export function olqsByTest(items: HighlightLike[]): Record<string, Record<TestCode, number>> {
  return Object.fromEntries(
    OFFICIAL_15_OLQS.map((olq) => [
      olq,
      Object.fromEntries(TEST_CODES.map((code) => [code, countOlqs(filterByTest(items, code))[olq]])),
    ]),
  ) as Record<string, Record<TestCode, number>>;
}

/** Rough word-count guide per answer; a coaching aid, not an SSB rule. */
export const WORD_GUIDE: Record<TestCode, { min: number; max: number }> = {
  TAT: { min: 50, max: 100 },
  WAT: { min: 5, max: 10 },
  SRT: { min: 10, max: 25 },
  SDT: { min: 30, max: 80 },
};

export function countWords(text: string | null | undefined): number {
  return (text ?? "").trim().split(/\s+/).filter(Boolean).length;
}

export function answerDepth(items: HighlightLike[]) {
  return TEST_CODES.map((code) => {
    const words = filterByTest(items, code).map((h) => countWords(h.response_text));
    const written = words.filter((w) => w > 0);
    const avg = written.length ? Math.round(written.reduce((a, b) => a + b, 0) / written.length) : 0;
    const guide = WORD_GUIDE[code];
    return {
      code,
      answers: words.length,
      blank: words.length - written.length,
      avg,
      guide,
      status: written.length === 0 ? "none" : avg < guide.min ? "short" : avg > guide.max ? "long" : "ok",
    } as const;
  });
}

export function formatAttemptDate(iso: string): string {
  const d = parseServerDate(iso);
  const day = d.toLocaleDateString("en-IN", { day: "numeric", month: "short" });
  const time = d.toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit" });
  return `${day} · ${time}`;
}
