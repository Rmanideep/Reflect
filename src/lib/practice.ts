import { API_BASE, ApiError, getStoredToken } from "@/lib/api";

export type HighlightColor = "green" | "yellow" | "red";

export interface AnalysisBrief {
  analysis_id: string;
  status: "pending" | "completed" | "failed";
  created_at: string;
  set_number: number | null;
  counts: Partial<Record<HighlightColor, number>>;
  attempted: number | null;
  total: number | null;
}

export interface PracticeSetInfo {
  number: number;
  size: number;
  composition: Record<string, number>;
  attempts: number;
  latest_analysis: AnalysisBrief | null;
}

export interface PracticeSetsResponse {
  test_type: string;
  gender: string | null;
  pro_active: boolean;
  sets: PracticeSetInfo[];
}

export interface AnalysisHighlight {
  sequence: number;
  stimulus_text: string;
  category: string | null;
  media_url: string | null;
  response_text: string;
  color: HighlightColor;
  sentences: { text: string; color: HighlightColor }[];
  observation: string;
  improvement: string;
  olqs: string[];
  word_count: number;
}

export interface AnalysisFlag {
  kind: string;
  severity: "red" | "yellow";
  title: string;
  detail: string;
  items: number[];
}

export interface OlqRecurrence {
  olq: string;
  ticked: number;
  needs_work: number;
  occurrences: number;
  quotes: string[];
}

export interface AnalysisResult {
  test_type: string;
  set_number: number | null;
  attempted: number;
  total: number;
  summary: string;
  counts: Record<HighlightColor, number>;
  highlights: AnalysisHighlight[];
  olq_recurrence: OlqRecurrence[];
  olqs_not_seen: string[];
  flags: AnalysisFlag[];
  improvements: string[];
  used_ai: boolean;
}

export interface PracticeAnalysis extends AnalysisBrief {
  session_id: string;
  test_type: string;
  completed_at: string | null;
  error_message: string | null;
  result: AnalysisResult | null;
}

export interface PracticeDashboard {
  test_type: string;
  analyses: AnalysisBrief[];
  totals: Partial<Record<HighlightColor | "attempted" | "total", number>>;
  olq_totals: { olq: string; ticked?: number; needs_work?: number; sets?: number }[];
  frequent_flags: { kind: string; title: string; severity: "red" | "yellow"; sets: number }[];
  improvements: string[];
}

export const TEST_SLUGS: Record<string, string> = {
  TAT: "tat",
  WAT: "wat",
  SRT: "srt",
  SDT: "sdt",
};

export const TEST_NAMES: Record<string, string> = {
  TAT: "Thematic Apperception Test",
  WAT: "Word Association Test",
  SRT: "Situation Reaction Test",
  SDT: "Self Description Test",
};

export type CustomTestCode = "TAT" | "WAT" | "SRT";

export const CUSTOM_COUNT_RANGE: Record<CustomTestCode, { min: number; max: number; step: number }> = {
  TAT: { min: 3, max: 12, step: 1 },
  WAT: { min: 10, max: 60, step: 5 },
  SRT: { min: 10, max: 60, step: 5 },
};

export const COLOR_STYLES: Record<HighlightColor, { mark: string; dot: string; label: string }> = {
  green: { mark: "bg-[#c8efd4]", dot: "bg-emerald-600", label: "Practical" },
  yellow: { mark: "bg-[#f8e7a0]", dot: "bg-amber-500", label: "Ordinary" },
  red: { mark: "bg-[#f6cccc]", dot: "bg-red-600", label: "Needs work" },
};

export async function downloadPracticePdf(analysisId: string): Promise<void> {
  const token = getStoredToken();
  const response = await fetch(`${API_BASE}/api/v1/practice/analyses/${analysisId}/pdf`, {
    headers: token ? { Authorization: `Bearer ${token}` } : {},
  });
  if (!response.ok) {
    let detail = `Download failed (${response.status})`;
    try {
      const data = await response.json();
      if (typeof data?.detail === "string") detail = data.detail;
    } catch {}
    throw new ApiError(detail, response.status);
  }
  const disposition = response.headers.get("Content-Disposition") || "";
  const filename = /filename="([^"]+)"/.exec(disposition)?.[1] || "reflect_practice.pdf";
  const url = URL.createObjectURL(await response.blob());
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

// A finished practice set waits on the review screen until it is marked, so a refresh keeps it.
const PRACTICE_REVIEW_KEY = "reflect_practice_review";
const PRACTICE_REVIEW_MAX_AGE_MS = 24 * 60 * 60 * 1000;

interface StoredPracticeReview<S> {
  testCode: string;
  session: S;
  answers: Record<number, string>;
  savedAt: number;
}

export function savePracticeReview<S extends { session_id: string }>(
  testCode: string,
  session: S,
  answers: Record<number, string>,
): void {
  if (typeof window === "undefined") return;
  const stored: StoredPracticeReview<S> = { testCode, session, answers, savedAt: Date.now() };
  window.localStorage.setItem(PRACTICE_REVIEW_KEY, JSON.stringify(stored));
}

export function updatePracticeReviewAnswers(sessionId: string, answers: Record<number, string>): void {
  if (typeof window === "undefined") return;
  const raw = window.localStorage.getItem(PRACTICE_REVIEW_KEY);
  if (!raw) return;
  try {
    const stored = JSON.parse(raw) as StoredPracticeReview<{ session_id: string }>;
    if (stored.session?.session_id !== sessionId) return;
    window.localStorage.setItem(PRACTICE_REVIEW_KEY, JSON.stringify({ ...stored, answers }));
  } catch {
    window.localStorage.removeItem(PRACTICE_REVIEW_KEY);
  }
}

export function readPracticeReview<S>(
  testCode: string,
): { session: S; answers: Record<number, string> } | null {
  if (typeof window === "undefined") return null;
  const raw = window.localStorage.getItem(PRACTICE_REVIEW_KEY);
  if (!raw) return null;
  try {
    const stored = JSON.parse(raw) as StoredPracticeReview<S>;
    if (stored.testCode !== testCode || Date.now() - stored.savedAt > PRACTICE_REVIEW_MAX_AGE_MS) {
      return null;
    }
    return { session: stored.session, answers: stored.answers || {} };
  } catch {
    window.localStorage.removeItem(PRACTICE_REVIEW_KEY);
    return null;
  }
}

export function clearPracticeReview(): void {
  if (typeof window === "undefined") return;
  window.localStorage.removeItem(PRACTICE_REVIEW_KEY);
}
