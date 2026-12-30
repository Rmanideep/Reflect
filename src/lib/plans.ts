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
