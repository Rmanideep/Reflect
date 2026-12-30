import { BookOpen, Mic, Users } from "lucide-react";

export const FREE_INCLUDED = [
  "TAT, WAT, SRT, and SDT practice",
  "OIR and PPDT screening",
  "Interview practice",
  "Lecturette practice",
  "1 evaluation free",
];

export const PRO_GROUPS = [
  {
    title: "Psych tests",
    icon: BookOpen,
    items: [
      "Feedback on every practice set",
      "OLQ profile and a dashboard for each test",
      "Download any analysis as PDF",
    ],
  },
  {
    title: "Interview",
    icon: Mic,
    items: [
      "Feedback on your answers",
      "Questions built from your PIQ",
    ],
  },
  {
    title: "Lecturette",
    icon: Users,
    items: [
      "Feedback on pace, fillers, and structure",
    ],
  },
];

export const EVALUATION_FEATURES = [
  "Full psych battery: TAT, WAT, SRT, SDT",
  "Type your answers, or upload handwritten sheets",
  "PIQ check against what you wrote",
  "Colour-coded PDF report",
];

export const DEFAULT_PRICES = {
  evaluation: 149,
  proExtraEvaluation: 49,
  pro: 299,
  proDays: 30,
  proEvaluations: 3,
};

export type ComparisonCell =
  | { kind: "included" }
  | { kind: "excluded" }
  | { kind: "limited"; label: string }
  | { kind: "addon"; label: string };

export type ComparisonRow = {
  group: string;
  feature: string;
  practice: ComparisonCell;
  pro: ComparisonCell;
  extra: ComparisonCell;
};

const yes: ComparisonCell = { kind: "included" };
const no: ComparisonCell = { kind: "excluded" };

export const COMPARISON_ROWS: ComparisonRow[] = [
  {
    group: "Workspace",
    feature: "Psych practice (TAT, WAT, SRT, SDT) with hall timing",
    practice: yes,
    pro: yes,
    extra: no,
  },
  {
    group: "Workspace",
    feature: "Screening: OIR and PPDT",
    practice: yes,
    pro: yes,
    extra: no,
  },
  {
    group: "Workspace",
    feature: "Interview lessons with saved answers",
    practice: yes,
    pro: yes,
    extra: no,
  },
  {
    group: "Workspace",
    feature: "Lecturette cards with live dictation",
    practice: yes,
    pro: yes,
    extra: no,
  },
  {
    group: "Feedback",
    feature: "Line-by-line review of daily psych practice",
    practice: no,
    pro: yes,
    extra: no,
  },
  {
    group: "Feedback",
    feature: "Interview feedback (wording, not a script)",
    practice: no,
    pro: yes,
    extra: no,
  },
  {
    group: "Feedback",
    feature: "Lecturette feedback (pace, fillers, structure)",
    practice: no,
    pro: yes,
    extra: no,
  },
  {
    group: "Feedback",
    feature: "OLQ profile and per-test dashboard",
    practice: no,
    pro: yes,
    extra: no,
  },
  {
    group: "Feedback",
    feature: "Download practice analysis as PDF",
    practice: no,
    pro: yes,
    extra: no,
  },
  {
    group: "Full evaluation",
    feature: "Full psych battery + PIQ cross-check + colour-coded PDF",
    practice: { kind: "limited", label: "1st free" },
    pro: { kind: "limited", label: `${DEFAULT_PRICES.proEvaluations} in ${DEFAULT_PRICES.proDays} days` },
    extra: { kind: "addon", label: "1 report" },
  },
  {
    group: "Full evaluation",
    feature: "Further full evaluations",
    practice: { kind: "addon", label: `₹${DEFAULT_PRICES.evaluation} each` },
    pro: { kind: "addon", label: `₹${DEFAULT_PRICES.proExtraEvaluation} while Pro is active` },
    extra: { kind: "addon", label: "Buy another credit" },
  },
];
