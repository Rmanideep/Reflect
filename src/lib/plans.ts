import { BookOpen, Mic, Users } from "lucide-react";

export const FREE_INCLUDED = [
  "Unlimited TAT, WAT, SRT and SDT practice sets",
  "Timed and untimed modes with SSB bell cues",
  "Interview practice journey with saved answers",
  "50 Lecturette cards with live dictation",
  "Your first full evaluation free",
];

export const FREE_EXCLUDED = [
  "AI analysis of practice sets",
  "Interview and Lecturette AI feedback",
  "Monthly full evaluations",
];

export const PRO_GROUPS = [
  {
    title: "Psych tests",
    icon: BookOpen,
    items: [
      "Every practice set analysed: highlighted answers, flags, and how to improve",
      "OLQ recurrence and a dashboard for each test",
      "Download any analysis as PDF",
    ],
  },
  {
    title: "Interview",
    icon: Mic,
    items: [
      "AI feedback with OLQ tagging and better wording",
      "Personalised questions generated from your PIQ",
    ],
  },
  {
    title: "GTO Lecturette",
    icon: Users,
    items: [
      "Speech analysis: pace, filler words, pauses, and modulation",
      "Structure, OLQs, and daily speaking habits",
    ],
  },
];

export const EVALUATION_FEATURES = [
  "Full 2h 30m Psych Test (TAT, WAT, SRT, SDT)",
  "Live handwritten PDF booklet OCR extraction",
  "Visual analysis: OLQ profile, test-by-test results and your next focus",
  "PIQ cross-check & complete profile with strengths and weaknesses",
  "Line-by-line Red / Amber / Green PDF report",
];

export const DEFAULT_PRICES = {
  evaluation: 149,
  proExtraEvaluation: 49,
  pro: 299,
  proDays: 30,
  proEvaluations: 3,
};
