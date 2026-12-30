import { BookOpen, Mic, Users } from "lucide-react";

export const FREE_INCLUDED = [
  "Psych practice: TAT, WAT, SRT, and SDT with hall timing and bells",
  "Screening: OIR and PPDT",
  "Interview lessons with saved answers",
  "Lecturette cards with live dictation",
  "Your first full psych evaluation",
];

export const FREE_EXCLUDED = [
  "Feedback on daily practice",
  "Interview and Lecturette feedback",
  "More full evaluations after the first",
];

export const PRO_GROUPS = [
  {
    title: "Psych tests",
    icon: BookOpen,
    items: [
      "Every practice set reviewed: what worked, what to change",
      "OLQ profile and a dashboard for each test",
      "Download any analysis as PDF",
    ],
  },
  {
    title: "Interview",
    icon: Mic,
    items: [
      "Feedback on wording, not a script to memorise",
      "Questions built from your PIQ",
    ],
  },
  {
    title: "Lecturette",
    icon: Users,
    items: [
      "Pace, fillers, pauses, and structure on the talk you gave",
    ],
  },
];

export const EVALUATION_FEATURES = [
  "Full psych battery: TAT, WAT, SRT, SDT",
  "Handwritten booklet OCR, or type your answers",
  "PIQ cross-check against what you wrote",
  "Colour-coded PDF with what to work on next",
];

export const DEFAULT_PRICES = {
  evaluation: 149,
  proExtraEvaluation: 49,
  pro: 299,
  proDays: 30,
  proEvaluations: 3,
};
