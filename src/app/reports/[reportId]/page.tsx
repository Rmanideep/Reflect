"use client";

import { type CSSProperties, useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { ArrowLeft, Download, Minus, Plus, Printer } from "lucide-react";
import { WorkspaceShell } from "@/components/WorkspaceShell";
import { API_BASE, ApiError, apiFetch, getStoredToken, parseServerDate } from "@/lib/api";
import { useAuth } from "@/lib/auth";

interface StoredEvidence {
  id: string;
  response_id: string;
  quoted_text: string;
  observation: string;
  interpretation: string | null;
  recommendation: string | null;
  potential_dimension: string | null;
  confidence_label: string;
  alternative_interpretation: string | null;
  is_insufficient_evidence: boolean;
}

interface BookletHighlight {
  test_type: string;
  stimulus_text: string | null;
  stimulus_category: string | null;
  media_url?: string | null;
  response_text: string;
  quoted_text: string;
  color: "green" | "yellow" | "red";
  observation: string;
  interpretation: string | null;
  recommendation: string | null;
  potential_olqs: string[];
  confidence_label: string;
}

interface RecurringOLQ {
  olq: string;
  test_types: string[];
  occurrence_count: number;
  constructive_count: number;
  needs_reflection_count: number;
  evidence_quotes: string[];
}

interface SkippedFlag {
  test_type: string;
  stimulus_text: string;
  stimulus_category: string | null;
  interpretation: string;
}

interface DuplicateWordCheck {
  word: string;
  responses: string[];
  is_consistent: boolean;
  note: string;
}

interface ReportDetail {
  report_id: string;
  evaluation_id: string;
  session_id: string;
  summary: string;
  limitations: string;
  reflection_prompts: string[];
  model_provider: string | null;
  model_identifier: string | null;
  prompt_version: string | null;
  evidence_items: StoredEvidence[];
  personality_narrative?: string | null;
  booklet_highlights?: BookletHighlight[];
  recurring_olqs?: RecurringOLQ[];
  contradictions?: string[];
  skipped_flags?: SkippedFlag[];
  duplicate_word_checks?: DuplicateWordCheck[];
  created_at: string;
}

type BookletSectionFilter = "ALL" | "TAT" | "WAT" | "SRT" | "SDT";
type BookletColorFilter = "ALL" | "green" | "yellow" | "red";

function formatOlqLabel(olq: string): string {
  if (!olq.includes("_")) return olq;
  return olq
    .split("_")
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(" ");
}

const OFFICIAL_15_OLQS = [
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

const OLQ_HABIT_ROUTINES: Record<string, string> = {
  "Effective Intelligence":
    "Practice handling one unscripted practical problem daily (schedule clash, errand with limited resources, or household troubleshooting) without using a pre-set template.",
  "Reasoning Ability":
    "Pause 5 seconds before reacting to ask 'What is actually happening here, and why?' Summarise everyday problems into cause, constraint, and practical solution.",
  "Organizing Ability":
    "Own one group activity weekly from end to end: timeline, clear roles, backup plan, and follow-through.",
  "Power of Expression":
    "Speak or write aloud for 10 minutes daily in clean 3-sentence structures (Situation -> Action -> Outcome) without cliches.",
  "Social Adaptability":
    "Initiate a genuine conversation outside your usual peer group twice a week, listening first to their view before offering yours.",
  Cooperation:
    "Volunteer for an unglamorous shared responsibility in group tasks and actively back a teammate's useful idea.",
  "Sense of Responsibility":
    "Adopt a zero-excuse ownership habit daily: fix or report minor shared issues immediately instead of waiting to be asked.",
  Initiative:
    "Step forward first once a day when a small group hesitates—starting a task, clearing a bottleneck, or helping someone stuck.",
  "Self-Confidence":
    "Do one slightly uncomfortable task daily (asking a direct question, presenting without notes, owning a mistake openly) so confidence rests on lived proof.",
  "Speed of Decision":
    "Practice 15-second decision drills on everyday choices: pick a workable option quickly and commit cleanly.",
  "Ability to Influence the Group":
    "Propose a reasoned, practical plan in group discussions and invite each member's input so the team moves together willingly.",
  Liveliness:
    "Maintain steady physical energy (morning sport + consistent sleep) and meet minor setbacks with calm humour and momentum.",
  Determination:
    "Finish one demanding 20-minute focus block daily (fitness, problem-solving, or reading) without stopping when fatigue hits.",
  Courage:
    "Train composure in tense moments by staying calm, breathing slowly, and taking the first constructive step rather than deferring.",
  Stamina:
    "Build endurance with 30-40 minutes of steady aerobic exercise 4-5 days a week, followed by 15 minutes of focused writing under mild fatigue.",
};

function OlqSpiderChart({ recurringOlqs }: { recurringOlqs: RecurringOLQ[] }) {
  const lookup = new Map(
    recurringOlqs.map((o) => [formatOlqLabel(o.olq).toLowerCase(), o]),
  );
  const scores = OFFICIAL_15_OLQS.map(
    (name) => lookup.get(name.toLowerCase())?.constructive_count ?? 0,
  );
  const maxVal = Math.max(4, ...scores);
  const cx = 320;
  const cy = 215;
  const r = 136;
  const n = OFFICIAL_15_OLQS.length;

  const shortLabels: Record<string, string> = {
    "Effective Intelligence": "Eff. Intelligence",
    "Reasoning Ability": "Reasoning",
    "Organizing Ability": "Organizing",
    "Power of Expression": "Expression",
    "Social Adaptability": "Social Adapt.",
    Cooperation: "Cooperation",
    "Sense of Responsibility": "Responsibility",
    Initiative: "Initiative",
    "Self-Confidence": "Self-Confid.",
    "Speed of Decision": "Speed of Dec.",
    "Ability to Influence the Group": "Influence Grp",
    Liveliness: "Liveliness",
    Determination: "Determination",
    Courage: "Courage",
    Stamina: "Stamina",
  };

  const ringPoints = (frac: number) =>
    OFFICIAL_15_OLQS.map((_, i) => {
      const ang = -Math.PI / 2 + (2 * Math.PI * i) / n;
      return `${(cx + r * frac * Math.cos(ang)).toFixed(1)},${(cy + r * frac * Math.sin(ang)).toFixed(1)}`;
    }).join(" ");

  const vertexCoords = scores.map((val, i) => {
    const ang = -Math.PI / 2 + (2 * Math.PI * i) / n;
    const frac = Math.min(1, val / maxVal);
    return {
      x: cx + r * frac * Math.cos(ang),
      y: cy + r * frac * Math.sin(ang),
    };
  });
  const dataPoints = vertexCoords
    .map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`)
    .join(" ");

  return (
    <div className="glass rounded-[1.75rem] p-6">
      <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
        <h3 className="text-xs font-semibold uppercase tracking-[0.1em] text-accent">
          Strong OLQ Exhibitions Spider Profile
        </h3>
        <span className="text-[11px] text-muted">
          Action-proven (Strong) exhibitions per quality
        </span>
      </div>
      <div className="flex justify-center overflow-x-auto">
        <svg viewBox="0 0 640 430" className="h-[400px] w-full max-w-[660px]">
          {[0.25, 0.5, 0.75, 1].map((frac) => (
            <polygon
              key={frac}
              points={ringPoints(frac)}
              fill="none"
              stroke="currentColor"
              className="text-hairline"
              strokeWidth={frac === 1 ? 1.25 : 0.9}
            />
          ))}
          {OFFICIAL_15_OLQS.map((name, i) => {
            const ang = -Math.PI / 2 + (2 * Math.PI * i) / n;
            const cosA = Math.cos(ang);
            const sinA = Math.sin(ang);
            const lx = cx + (r + 18) * cosA;
            const ly = cy + (r + 18) * sinA;
            const anchor = cosA > 0.12 ? "start" : cosA < -0.12 ? "end" : "middle";
            return (
              <g key={name}>
                <line
                  x1={cx}
                  y1={cy}
                  x2={cx + r * cosA}
                  y2={cy + r * sinA}
                  stroke="currentColor"
                  className="text-hairline"
                  strokeWidth={1}
                />
                <text
                  x={lx}
                  y={ly}
                  textAnchor={anchor}
                  dominantBaseline="middle"
                  className={`text-[11px] ${scores[i] > 0 ? "fill-accent font-semibold" : "fill-muted"}`}
                >
                  {shortLabels[name] ?? name} ({scores[i]})
                </text>
              </g>
            );
          })}
          <polygon
            points={dataPoints}
            fill="rgba(31, 53, 34, 0.16)"
            stroke="#1f3522"
            strokeWidth={2}
          />
          {vertexCoords.map((pt, idx) => (
            <circle
              key={OFFICIAL_15_OLQS[idx]}
              cx={pt.x}
              cy={pt.y}
              r={3.2}
              fill="#1f3522"
            />
          ))}
        </svg>
      </div>
    </div>
  );
}

function renderHighlightedResponse(
  responseText: string,
  _quotedText: string,
  color: "green" | "yellow" | "red",
) {
  const markStyles: Record<"green" | "yellow" | "red", string> = {
    green: "bg-accent-mist text-accent",
    yellow: "bg-amber-200/80 text-amber-950",
    red: "bg-red-200/75 text-red-950",
  };
  const textToShow = responseText.trim() || "[Skipped]";

  return (
    <mark className={`rounded-md px-1.5 py-0.5 leading-relaxed ${markStyles[color]}`}>
      {textToShow}
    </mark>
  );
}

const ZOOM_LEVELS = [0.8, 0.9, 1, 1.1, 1.25, 1.4, 1.6] as const;
const ZOOM_STORAGE_KEY = "reflect_report_zoom";

export default function ReportDetailPage() {
  const params = useParams<{ reportId: string }>();
  const { user, loading: authLoading } = useAuth();
  const [report, setReport] = useState<ReportDetail | null>(null);
  const [prevReport, setPrevReport] = useState<ReportDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [downloadingPdf, setDownloadingPdf] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sectionFilter, setSectionFilter] = useState<BookletSectionFilter>("ALL");
  const [colorFilter, setColorFilter] = useState<BookletColorFilter>("ALL");
  const [showAllSkipped, setShowAllSkipped] = useState(false);
  const [zoomIdx, setZoomIdx] = useState<number>(ZOOM_LEVELS.indexOf(1));

  useEffect(() => {
    const saved = Number(window.localStorage.getItem(ZOOM_STORAGE_KEY));
    const idx = ZOOM_LEVELS.findIndex((z) => z === saved);
    if (idx >= 0) setZoomIdx(idx);
  }, []);

  function changeZoom(nextIdx: number) {
    const clamped = Math.min(ZOOM_LEVELS.length - 1, Math.max(0, nextIdx));
    setZoomIdx(clamped);
    window.localStorage.setItem(ZOOM_STORAGE_KEY, String(ZOOM_LEVELS[clamped]));
  }

  const zoom = ZOOM_LEVELS[zoomIdx];

  async function handleDownloadPdf() {
    if (!report || downloadingPdf) return;
    setDownloadingPdf(true);
    setError(null);
    try {
      const token = getStoredToken();
      const res = await fetch(`${API_BASE}/api/v1/reports/${report.report_id}/pdf`, {
        headers: token ? { Authorization: `Bearer ${token}` } : undefined,
      });
      if (!res.ok) {
        const body = await res.json().catch(() => null);
        throw new Error(body?.detail || `Failed to download PDF (${res.status})`);
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `reflect_ssb_report_${report.report_id.slice(0, 8)}.pdf`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 60_000);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to download report PDF.");
    } finally {
      setDownloadingPdf(false);
    }
  }

  useEffect(() => {
    if (authLoading || !user || !params.reportId) {
      if (!authLoading && !user) setLoading(false);
      return;
    }

    let cancelled = false;
    async function loadDetail() {
      setLoading(true);
      try {
        const data = await apiFetch<ReportDetail>(
          `/api/v1/reports/${params.reportId}`,
        );
        if (!cancelled) setReport(data);

        // Fetch user's report history to compute attempt-to-attempt progress comparison
        try {
          const history = await apiFetch<Array<{ report_id: string; created_at: string }>>(
            "/api/v1/reports",
          );
          const idx = history.findIndex((h) => h.report_id === params.reportId);
          const prevMeta = idx >= 0 && idx + 1 < history.length ? history[idx + 1] : null;
          if (prevMeta && !cancelled) {
            const prevData = await apiFetch<ReportDetail>(
              `/api/v1/reports/${prevMeta.report_id}`,
            );
            if (!cancelled) setPrevReport(prevData);
          }
        } catch {
          // Comparison is optional; ignore if unavailable
        }
      } catch (err) {
        if (!cancelled) {
          setError(
            err instanceof ApiError ? err.message : "Failed to load report.",
          );
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    loadDetail();
    return () => {
      cancelled = true;
    };
  }, [authLoading, user, params.reportId]);

  return (
    <WorkspaceShell mainClassName="mx-auto w-full max-w-5xl flex-1 px-6 py-8 sm:px-8 print:max-w-none print:px-0 print:py-0">
        <div className="animate-fade-up">
          <div className="flex items-center justify-between gap-3 print:hidden">
          <Link
            href="/reports"
            className="group inline-flex items-center gap-2 rounded-full border border-hairline bg-white/70 py-2 pr-4 pl-3 text-xs font-medium text-ink shadow-sm transition-colors hover:border-accent hover:text-accent print:hidden"
          >
            <ArrowLeft
              className="h-3.5 w-3.5 transition-transform duration-150 group-hover:-translate-x-0.5"
              strokeWidth={2}
            />
            Back to reports
          </Link>

          {report && (
            <div
              role="group"
              aria-label="Zoom report"
              className="inline-flex items-center rounded-full border border-hairline bg-white/70 p-1 shadow-sm"
            >
              <button
                type="button"
                aria-label="Zoom out"
                disabled={zoomIdx === 0}
                onClick={() => changeZoom(zoomIdx - 1)}
                className="flex h-7 w-7 items-center justify-center rounded-full text-ink transition-colors hover:bg-subtle disabled:opacity-35 disabled:hover:bg-transparent"
              >
                <Minus className="h-3.5 w-3.5" strokeWidth={2} />
              </button>
              <button
                type="button"
                aria-label="Reset zoom to 100%"
                title="Reset to 100%"
                onClick={() => changeZoom(ZOOM_LEVELS.indexOf(1))}
                className="min-w-12 px-1 text-center font-mono text-[11px] font-semibold text-ink tabular-nums transition-colors hover:text-accent"
              >
                {Math.round(zoom * 100)}%
              </button>
              <button
                type="button"
                aria-label="Zoom in"
                disabled={zoomIdx === ZOOM_LEVELS.length - 1}
                onClick={() => changeZoom(zoomIdx + 1)}
                className="flex h-7 w-7 items-center justify-center rounded-full text-ink transition-colors hover:bg-subtle disabled:opacity-35 disabled:hover:bg-transparent"
              >
                <Plus className="h-3.5 w-3.5" strokeWidth={2} />
              </button>
            </div>
          )}
          </div>

          {loading ? (
            <p className="mt-8 text-sm text-muted">Loading report...</p>
          ) : error ? (
            <div className="mt-8 border border-hairline bg-subtle p-6 text-xs text-ink">
              {error}
            </div>
          ) : !report ? (
            <p className="mt-8 text-sm text-muted">Sign in to view this report.</p>
          ) : (
            <div
              className="mt-8 space-y-10 [zoom:var(--report-zoom)] print:[zoom:1]"
              style={{ "--report-zoom": zoom } as CSSProperties}
            >
              <div className="glass rounded-[1.75rem] p-6 sm:p-8">
                <p className="type-kicker text-accent">Evaluation</p>
                <div className="mt-3 flex flex-wrap items-end justify-between gap-4">
                  <h1 className="type-page text-ink">Your reflection report</h1>
                  <div className="flex flex-wrap items-center gap-2 print:hidden">
                    <button
                      type="button"
                      disabled={downloadingPdf}
                      onClick={() => void handleDownloadPdf()}
                      className="inline-flex items-center gap-2 rounded-full bg-accent px-4 py-1.5 text-xs font-medium text-white transition-colors hover:bg-accent-hover disabled:opacity-50"
                    >
                      <Download className="h-3.5 w-3.5" />
                      {downloadingPdf ? "Generating PDF..." : "Download Report"}
                    </button>
                    <button
                      type="button"
                      onClick={() => window.print()}
                      className="inline-flex items-center gap-2 rounded-full border border-white/70 bg-white/60 px-3.5 py-1.5 text-xs font-medium text-ink transition-colors hover:bg-subtle"
                    >
                      <Printer className="h-3.5 w-3.5" />
                      Print
                    </button>
                  </div>
                </div>
                <p className="mt-4 max-w-3xl text-base leading-relaxed text-ink">{report.summary}</p>
                <p className="mt-3 text-sm text-muted">
                  {parseServerDate(report.created_at).toLocaleString("en-IN", {
                    dateStyle: "medium",
                    timeStyle: "short",
                  })}
                </p>

                <div className="mt-8 grid grid-cols-2 gap-3 sm:grid-cols-5">
                  <div className="rounded-2xl bg-white/70 p-4">
                    <p className="type-kicker text-muted">Qualities seen</p>
                    <p className="mt-2 font-serif text-3xl text-accent">
                      {report.recurring_olqs?.length ?? 0}
                      <span className="text-lg text-muted"> / 15</span>
                    </p>
                  </div>
                  <div className="rounded-2xl bg-accent-mist/80 p-4">
                    <p className="type-kicker text-accent">Clear lines</p>
                    <p className="mt-2 font-serif text-3xl text-accent">
                      {(report.booklet_highlights ?? []).filter((b) => b.color === "green").length}
                    </p>
                  </div>
                  <div className="rounded-2xl bg-amber-50 p-4">
                    <p className="type-kicker text-amber-900">Neutral lines</p>
                    <p className="mt-2 font-serif text-3xl text-amber-950">
                      {(report.booklet_highlights ?? []).filter((b) => b.color === "yellow").length}
                    </p>
                  </div>
                  <div className="rounded-2xl bg-red-50 p-4">
                    <p className="type-kicker text-red-900">Look again</p>
                    <p className="mt-2 font-serif text-3xl text-red-950">
                      {(report.booklet_highlights ?? []).filter((b) => b.color === "red").length}
                    </p>
                  </div>
                  <div className="rounded-2xl bg-white/70 p-4">
                    <p className="type-kicker text-muted">Left blank</p>
                    <p className="mt-2 font-serif text-3xl text-ink">
                      {report.skipped_flags?.length ?? 0}
                    </p>
                  </div>
                </div>

                {/* #1 Website Workspace: Test-Wise Speed & Completion Snapshot */}
                {report.booklet_highlights && report.booklet_highlights.length > 0 && (
                  <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
                    {(["TAT", "WAT", "SRT", "SDT"] as const).map((sec) => {
                      const items = (report.booklet_highlights ?? []).filter(
                        (b) => b.test_type === sec,
                      );
                      if (items.length === 0) return null;
                      const attempted = items.filter(
                        (b) => b.response_text.trim().length > 0,
                      ).length;
                      const skipped = items.length - attempted;
                      return (
                        <div
                          key={`snap-${sec}`}
                          className="rounded-2xl bg-white/55 px-4 py-3 text-sm"
                        >
                          <div className="flex items-center justify-between">
                            <span className="font-semibold text-ink">{sec}</span>
                            <span
                              className={`text-[11px] font-medium ${skipped === 0 ? "text-accent" : "text-red-800"}`}
                            >
                              {skipped === 0 ? "Complete" : `${skipped} skipped`}
                            </span>
                          </div>
                          <p className="mt-0.5 text-[11px] text-muted">
                            {attempted} / {items.length} attempted
                          </p>
                        </div>
                      );
                    })}
                  </div>
                )}

                {/* #4 Website Workspace: Attempt-to-Attempt Progress Comparison */}
                {prevReport && (() => {
                  const currGreen = (report.booklet_highlights ?? []).filter((b) => b.color === "green").length;
                  const prevGreen = (prevReport.booklet_highlights ?? []).filter((b) => b.color === "green").length;
                  const currRed = (report.booklet_highlights ?? []).filter((b) => b.color === "red").length;
                  const prevRed = (prevReport.booklet_highlights ?? []).filter((b) => b.color === "red").length;
                  const currOlqs = report.recurring_olqs?.length ?? 0;
                  const prevOlqs = prevReport.recurring_olqs?.length ?? 0;
                  const currSkip = report.skipped_flags?.length ?? 0;
                  const prevSkip = prevReport.skipped_flags?.length ?? 0;
                  const delta = (c: number, p: number) => (c - p > 0 ? `+${c - p}` : `${c - p}`);
                  return (
                    <div className="mt-4 rounded-2xl bg-white/55 p-4">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <p className="type-kicker text-accent">
                          Since {parseServerDate(prevReport.created_at).toLocaleDateString("en-IN", {
                            dateStyle: "medium",
                          })}
                        </p>
                        <Link
                          href={`/reports/${prevReport.report_id}`}
                          className="text-[11px] font-medium text-muted underline hover:text-ink"
                        >
                          View Previous Report
                        </Link>
                      </div>
                      <div className="mt-2.5 grid grid-cols-2 gap-3 text-xs sm:grid-cols-4">
                        <div>
                          <span className="text-muted">OLQs Active:</span>{" "}
                          <strong className="text-ink">{prevOlqs} → {currOlqs}</strong>{" "}
                          <span className="text-muted">({delta(currOlqs, prevOlqs)})</span>
                        </div>
                        <div>
                          <span className="text-muted">Green Responses:</span>{" "}
                          <strong className="text-accent">{prevGreen} → {currGreen}</strong>{" "}
                          <span className="text-muted">({delta(currGreen, prevGreen)})</span>
                        </div>
                        <div>
                          <span className="text-muted">Red Flagged:</span>{" "}
                          <strong className="text-red-800">{prevRed} → {currRed}</strong>{" "}
                          <span className="text-muted">({delta(currRed, prevRed)})</span>
                        </div>
                        <div>
                          <span className="text-muted">Skipped Cues:</span>{" "}
                          <strong className="text-ink">{prevSkip} → {currSkip}</strong>{" "}
                          <span className="text-muted">({delta(currSkip, prevSkip)})</span>
                        </div>
                      </div>
                    </div>
                  );
                })()}
              </div>

              {/* Section 1: Personality Review (Paragraph + Positives & Areas of Concern) */}
              <section aria-label="Personality Review" className="space-y-5">
                <h2 className="font-serif text-2xl font-normal text-ink">
                  Personality Review
                </h2>
                {(() => {
                  if (report.personality_narrative) {
                    return (
                      <p className="whitespace-pre-line border-l-2 border-accent pl-4 text-sm leading-relaxed text-ink">
                        {report.personality_narrative}
                      </p>
                    );
                  }
                  const items = report.booklet_highlights ?? [];
                  const greenCnt = items.filter((b) => b.color === "green").length;
                  const yellowCnt = items.filter((b) => b.color === "yellow").length;
                  const redCnt = items.filter((b) => b.color === "red").length;
                  const topOlqs = (report.recurring_olqs ?? [])
                    .slice(0, 5)
                    .map((o) => formatOlqLabel(o.olq));
                  const contradictionsCnt = (report.contradictions ?? []).length;
                  const skippedCnt = (report.skipped_flags ?? []).length;
                  return (
                    <p className="border-l-2 border-accent pl-4 text-sm leading-relaxed text-ink">
                      Out of {items.length} evaluated responses across the dossier,{" "}
                      <strong>{greenCnt}</strong> showed constructive, action-oriented
                      officer-like behaviour, <strong>{yellowCnt}</strong> were neutral or
                      routine, and <strong>{redCnt}</strong> were flagged as areas of concern
                      (including {skippedCnt} skipped item(s)).{" "}
                      {topOlqs.length > 0
                        ? `Recurring qualities observed across tests include ${topOlqs.join(", ")}. `
                        : "Limited recurring OLQ patterns were observed across the submitted responses. "}
                      {contradictionsCnt > 0
                        ? `Cross-test comparison identified ${contradictionsCnt} area(s) of mixed consistency between scenarios, indicating that while constructive intent is present, execution under stress or unfamiliar situations becomes hesitant.`
                        : "Across the attempted items, the candidate's thought pattern remained broadly consistent between storytelling, word associations, and practical reactions."}
                    </p>
                  );
                })()}
                <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
                  <div className="border border-hairline p-5">
                    <h3 className="text-xs font-semibold uppercase tracking-[0.1em] text-accent">
                      Positives &amp; Strengths Observed (Summary)
                    </h3>
                    <p className="mt-3 text-xs leading-relaxed text-ink">
                      {(() => {
                        const greens = (report.booklet_highlights ?? []).filter((b) => b.color === "green");
                        if (greens.length === 0) {
                          return "No consistent constructive, action-oriented patterns were identified yet across the submitted responses.";
                        }
                        const testsSeen = Array.from(new Set(greens.map((b) => b.test_type).filter(Boolean))).join(", ");
                        const olqs = (report.recurring_olqs ?? [])
                          .filter((o) => o.constructive_count > 0)
                          .map((o) => formatOlqLabel(o.olq))
                          .slice(0, 6);
                        return `${greens.length} response(s) in ${testsSeen || "the tests you completed"} were marked constructive because the writing itself showed a clear action.${olqs.length > 0 ? ` The qualities named from those lines are ${olqs.join(", ")}.` : ""} Each one is quoted in the line-by-line section below.`;
                      })()}
                    </p>
                  </div>

                  <div className="border border-hairline p-5">
                    <h3 className="text-xs font-semibold uppercase tracking-[0.1em] text-red-800">
                      Areas of Concern / Negatives Observed (Summary)
                    </h3>
                    <p className="mt-3 text-xs leading-relaxed text-ink">
                      {(() => {
                        const reds = (report.booklet_highlights ?? []).filter((b) => b.color === "red");
                        const contradictions = report.contradictions ?? [];
                        const skipped = report.skipped_flags ?? [];
                        const parts: string[] = [];
                        if (reds.length > 0) {
                          const flaggedTests = Array.from(new Set(reds.map((b) => b.test_type).filter(Boolean))).join(", ");
                          parts.push(
                            `${reds.length} response(s) in ${flaggedTests || "the tests you completed"} were marked for a closer look. The note on each line says what in the writing prompted that, and what else it could mean.`,
                          );
                        }
                        if (contradictions.length > 0) {
                          parts.push(
                            `${contradictions.length} place(s) where one test does not say the same thing as another are listed below. They are differences in the writing, not a verdict.`,
                          );
                        }
                        if (skipped.length > 0) {
                          const watAll = (report.booklet_highlights ?? []).filter((b) => b.test_type === "WAT");
                          const srtAll = (report.booklet_highlights ?? []).filter((b) => b.test_type === "SRT");
                          const watAtt = watAll.filter((b) => b.response_text.trim().length > 0).length;
                          const srtAtt = srtAll.filter((b) => b.response_text.trim().length > 0).length;
                          parts.push(
                            `Additionally, ${skipped.length} timed item(s) were left unanswered (WAT: ${watAtt}/${watAll.length}, SRT: ${srtAtt}/${srtAll.length} attempted), directly affecting Speed of Decision and Stamina under timed pressure.`,
                          );
                        }
                        return parts.length > 0
                          ? `${parts.join(" ")} Strengthening real-time observation and direct situational responsiveness will make this profile much steadier (see Sections 3, 4, and 5 below).`
                          : "No major negative flags or contradictions were detected across this assessment.";
                      })()}
                    </p>
                  </div>
                </div>
              </section>

              {/* Section 2: Strong OLQ Spider Graph, All 15 OLQs Table & Contradictions Review */}
              <section aria-label="All 15 OLQs Table" className="space-y-5">
                <h2 className="font-serif text-2xl font-normal text-ink">
                  Strong OLQ Spider Graph &amp; All 15 OLQs Assessment
                </h2>
                <OlqSpiderChart recurringOlqs={report.recurring_olqs ?? []} />
                <div className="overflow-x-auto border border-hairline">
                  <table className="w-full border-collapse text-left text-xs">
                    <thead>
                      <tr className="border-b border-hairline bg-subtle text-[11px] font-semibold uppercase tracking-[0.06em] text-muted">
                        <th className="px-4 py-3">Officer-Like Quality</th>
                        <th className="px-4 py-3">Status</th>
                        <th className="px-4 py-3">Count</th>
                        <th className="px-4 py-3">Tests Observed</th>
                        <th className="px-4 py-3">Strong</th>
                        <th className="px-4 py-3">Needs Work</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-hairline">
                      {(() => {
                        const lookup = new Map(
                          (report.recurring_olqs ?? []).map((o) => [
                            formatOlqLabel(o.olq).toLowerCase(),
                            o,
                          ]),
                        );
                        return OFFICIAL_15_OLQS.map((olqName) => {
                          const entry = lookup.get(olqName.toLowerCase());
                          const occ = entry?.occurrence_count ?? 0;
                          const pos = entry?.constructive_count ?? 0;
                          const neg = entry?.needs_reflection_count ?? 0;
                          const tests = entry?.test_types?.length
                            ? entry.test_types.join(", ")
                            : "—";
                          let statusLbl = "Missed";
                          let statusCls = "text-muted";
                          if (occ > 0) {
                            if (pos > 0 && neg > 0) {
                              statusLbl = "Contradicted";
                              statusCls = "text-amber-800 font-semibold";
                            } else if (pos === 0 && neg > 0) {
                              statusLbl = "Shown Poorly";
                              statusCls = "text-red-800 font-semibold";
                            } else if (pos >= 2) {
                              statusLbl = "Exhibited";
                              statusCls = "text-accent font-semibold";
                            } else if (pos === 1) {
                              statusLbl = "Less Exhibited";
                              statusCls = "text-amber-800 font-medium";
                            } else {
                              statusLbl = "Neutral";
                              statusCls = "text-muted";
                            }
                          }
                          return (
                            <tr key={olqName} className="hover:bg-subtle/40">
                              <td className="px-4 py-2.5 font-medium text-ink">
                                {olqName}
                              </td>
                              <td className={`px-4 py-2.5 ${statusCls}`}>
                                {statusLbl}
                              </td>
                              <td className="px-4 py-2.5 text-ink">{occ}x</td>
                              <td className="px-4 py-2.5 text-muted">{tests}</td>
                              <td className="px-4 py-2.5 font-medium text-accent">
                                {pos}
                              </td>
                              <td className="px-4 py-2.5 font-medium text-red-800">
                                {neg}
                              </td>
                            </tr>
                          );
                        });
                      })()}
                    </tbody>
                  </table>
                </div>
                <div className="border border-hairline bg-subtle p-4 text-xs leading-relaxed text-muted">
                  <p className="font-semibold text-ink">How to Read Your OLQ Scorecard</p>
                  <ul className="mt-1.5 space-y-1">
                    <li><strong className="text-ink">Strong:</strong> Number of responses where you actively demonstrated this Officer-Like Quality (plotted in the Spider Graph above).</li>
                    <li><strong className="text-ink">Needs Work:</strong> Number of responses where this quality was weak, mismatched the prompt, or contradicted other answers.</li>
                    <li><strong className="text-ink">Exhibited (2+ Strong, 0 Needs Work):</strong> Consistently demonstrated across your answers.</li>
                    <li><strong className="text-ink">Less Exhibited (1 Strong, 0 Needs Work):</strong> Shown once — reinforce it more consistently across tests.</li>
                    <li><strong className="text-ink">Contradicted:</strong> Mixed signals — shown strongly in some responses but weak or contradicted in others.</li>
                    <li><strong className="text-ink">Shown Poorly:</strong> Only weak or negative evidence appeared when this quality was tested.</li>
                    <li><strong className="text-ink">Missed:</strong> Not observed anywhere in your submitted responses.</li>
                  </ul>
                </div>

                {/* Section 4: OLQ Expression & 4-Factor Conglomerate Bar Graphs */}
                {(() => {
                  const lookup = new Map(
                    (report.recurring_olqs ?? []).map((o) => [
                      formatOlqLabel(o.olq).toLowerCase(),
                      o,
                    ]),
                  );
                  const olqStats = OFFICIAL_15_OLQS.map((name) => {
                    const entry = lookup.get(name.toLowerCase());
                    return {
                      name,
                      pos: entry?.constructive_count ?? 0,
                      neg: entry?.needs_reflection_count ?? 0,
                    };
                  });
                  const maxBar = Math.max(4, ...olqStats.map((s) => Math.max(s.pos, s.neg)));

                  const SSB_FACTORS: Array<{ name: string; olqs: string[] }> = [
                    {
                      name: "Factor I: Planning & Organizing",
                      olqs: ["Effective Intelligence", "Reasoning Ability", "Organizing Ability", "Power of Expression"],
                    },
                    {
                      name: "Factor II: Social Adjustment",
                      olqs: ["Social Adaptability", "Cooperation", "Sense of Responsibility"],
                    },
                    {
                      name: "Factor III: Social Effectiveness",
                      olqs: ["Initiative", "Self-Confidence", "Speed of Decision", "Ability to Influence the Group", "Liveliness"],
                    },
                    {
                      name: "Factor IV: Dynamic",
                      olqs: ["Determination", "Courage", "Stamina"],
                    },
                  ];
                  const factorStats = SSB_FACTORS.map((f) => {
                    const pos = f.olqs.reduce((acc, q) => acc + (lookup.get(q.toLowerCase())?.constructive_count ?? 0), 0);
                    const neg = f.olqs.reduce((acc, q) => acc + (lookup.get(q.toLowerCase())?.needs_reflection_count ?? 0), 0);
                    return { name: f.name, pos, neg, net: pos - neg };
                  });
                  const maxFactor = Math.max(4, ...factorStats.map((f) => Math.max(f.pos, f.neg)));
                  const sortedFactors = [...factorStats].sort((a, b) => a.net - b.net);
                  const weakestFactor = sortedFactors[0];

                  return (
                    <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
                      <div className="glass rounded-[1.75rem] p-5 space-y-3">
                        <div>
                          <h3 className="text-xs font-semibold uppercase tracking-[0.1em] text-accent">
                            15 OLQ Expression Profile
                          </h3>
                          <p className="mt-0.5 text-[11px] text-muted">
                            Overly expressed vs. under-expressed qualities (Green = Strong, Red = Needs Work)
                          </p>
                        </div>
                        <div className="space-y-2">
                          {olqStats.map((s) => (
                            <div key={s.name} className="grid grid-cols-12 items-center gap-2 text-[11px]">
                              <span className="col-span-5 truncate text-ink" title={s.name}>
                                {s.name}
                              </span>
                              <div className="col-span-5 space-y-1">
                                <div className="h-1.5 w-full rounded-full bg-subtle">
                                  <div
                                    className="h-1.5 rounded-full bg-[#1f3522]"
                                    style={{ width: `${Math.round((s.pos / maxBar) * 100)}%` }}
                                  />
                                </div>
                                {s.neg > 0 && (
                                  <div className="h-1.5 w-full rounded-full bg-subtle">
                                    <div
                                      className="h-1.5 rounded-full bg-red-700"
                                      style={{ width: `${Math.round((s.neg / maxBar) * 100)}%` }}
                                    />
                                  </div>
                                )}
                              </div>
                              <span className="col-span-2 text-right font-mono text-[10px] text-muted">
                                {s.pos}S/{s.neg}W
                              </span>
                            </div>
                          ))}
                        </div>
                      </div>

                      <div className="glass rounded-[1.75rem] p-5 flex flex-col justify-between space-y-4">
                        <div className="space-y-4">
                          <div>
                            <h3 className="text-xs font-semibold uppercase tracking-[0.1em] text-accent">
                              4 Official OLQ Factor Conglomerates
                            </h3>
                            <p className="mt-0.5 text-[11px] text-muted">
                              Group comparison showing which SSB factor cluster is most lacking
                            </p>
                          </div>
                          <div className="space-y-4">
                            {factorStats.map((f) => (
                              <div key={f.name} className="space-y-1.5 text-xs">
                                <div className="flex items-center justify-between">
                                  <span className="font-medium text-ink">{f.name}</span>
                                  <span className="font-mono text-[11px] text-muted">
                                    {f.pos} Strong · {f.neg} Weak
                                  </span>
                                </div>
                                <div className="space-y-1">
                                  <div className="h-2.5 w-full rounded-full bg-subtle">
                                    <div
                                      className="h-2.5 rounded-full bg-[#1f3522]"
                                      style={{ width: `${Math.round((f.pos / maxFactor) * 100)}%` }}
                                    />
                                  </div>
                                  <div className="h-2 w-full rounded-full bg-subtle">
                                    <div
                                      className="h-2 rounded-full bg-red-700"
                                      style={{ width: `${Math.round((f.neg / maxFactor) * 100)}%` }}
                                    />
                                  </div>
                                </div>
                              </div>
                            ))}
                          </div>
                        </div>

                        {weakestFactor && (
                          <div className="rounded-lg border border-hairline bg-subtle p-3 text-xs text-ink">
                            <span className="font-semibold text-accent">Most Lacking Group:</span>{" "}
                            {weakestFactor.name} ({weakestFactor.pos} Strong, {weakestFactor.neg} Weak).
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })()}

                {/* Cross-Test Contradictions & Negating Signals */}
                {(report.contradictions ?? []).length > 0 && (
                  <div className="glass rounded-[1.75rem] p-5 space-y-2.5">
                    <h3 className="text-xs font-semibold uppercase tracking-[0.1em] text-red-800">
                      Negating Signals &amp; Cross-Test Contradictions
                    </h3>
                    {(report.contradictions ?? []).map((c) => (
                      <p key={c} className="text-xs text-ink">
                        <strong className="text-red-800">[Cross-Test Contradiction]</strong> {c}
                      </p>
                    ))}
                  </div>
                )}
              </section>

              {/* Section 3: Where Improvement Is Needed & Daily Habit Builder */}
              <section aria-label="Where Improvement Is Needed" className="space-y-4">
                <h2 className="font-serif text-2xl font-normal text-ink">
                  Areas of Improvement in Detail &amp; Daily Habit Builder
                </h2>
                {((report.booklet_highlights ?? []).some((b) => b.color === "red") ||
                  (report.reflection_prompts ?? []).length > 0) && (
                  <div className="divide-y divide-hairline border border-hairline">
                    {(() => {
                      const counters: Record<string, number> = {};
                      const nounMap: Record<string, string> = {
                        TAT: "Picture",
                        WAT: "Word",
                        SRT: "SRT",
                        SDT: "SDT",
                      };
                      const indexedHighlights = (report.booklet_highlights ?? []).map((bh) => {
                        const tt = (bh.test_type || "").toUpperCase();
                        counters[tt] = (counters[tt] ?? 0) + 1;
                        const num = counters[tt];
                        const noun = nounMap[tt] ?? "Item";
                        const itemTag = noun === tt ? `${tt} #${num}` : `${tt} ${noun} #${num}`;
                        return { ...bh, itemTag };
                      });
                      return indexedHighlights
                        .filter((b) => b.color === "red")
                        .map((b, i) => (
                          <div key={`imp-${i}`} className="space-y-1.5 p-4 text-xs">
                            <p className="font-semibold text-red-800">
                              [{b.itemTag}
                              {b.stimulus_text
                                ? ` · ${b.stimulus_text.replace(/^PICTURE CONTEXT:\s*/i, "Scene: ")}`
                                : ""}]
                            </p>
                            <p className="italic text-ink">
                              What you wrote: &ldquo;{(b.quoted_text || b.response_text || "[Skipped]").trim()}&rdquo;
                            </p>
                            {(b.observation || b.interpretation) && (
                              <p className="text-muted">
                                <strong className="text-ink">Why it was flagged:</strong>{" "}
                                {[b.observation, b.interpretation].filter(Boolean).join(" ")}
                              </p>
                            )}
                            <p className="text-accent">
                              <strong>How to improve:</strong>{" "}
                              {b.recommendation || b.interpretation || b.observation}
                            </p>
                          </div>
                        ));
                    })()}
                    {(report.reflection_prompts ?? []).map((p) => (
                      <div key={`prompt-${p}`} className="p-4 text-xs text-ink">
                        <strong className="text-accent">Focus Area:</strong> {p}
                      </div>
                    ))}
                  </div>
                )}

                <div className="border border-hairline bg-subtle p-5 space-y-2.5">
                  <h3 className="text-xs font-semibold uppercase tracking-[0.1em] text-accent">
                    Habits to Inculcate in Daily Routine (Real Growth, Not Memorization)
                  </h3>
                  <p className="text-xs text-muted">
                    Build these everyday habits so Officer-Like Qualities reflect naturally instead of relying on memorized templates:
                  </p>
                  <ul className="space-y-2 text-xs text-ink">
                    {(() => {
                      const lookup = new Map(
                        (report.recurring_olqs ?? []).map((o) => [
                          formatOlqLabel(o.olq).toLowerCase(),
                          o,
                        ]),
                      );
                      const targets = OFFICIAL_15_OLQS.filter((name) => {
                        const e = lookup.get(name.toLowerCase());
                        if (!e) return true;
                        return e.needs_reflection_count > 0 || e.constructive_count < 2;
                      }).slice(0, 6);
                      return targets.map((name) => (
                        <li key={name}>
                          <strong>{name}:</strong> {OLQ_HABIT_ROUTINES[name]}
                        </li>
                      ));
                    })()}
                  </ul>
                </div>
              </section>

              {/* Color-Coded Annotated Answer Booklet (Green / Yellow / Red) */}
              {report.booklet_highlights && report.booklet_highlights.length > 0 && (() => {
                const availableSections = (["TAT", "WAT", "SRT", "SDT"] as const).filter(
                  (sec) => report.booklet_highlights!.some((b) => b.test_type === sec),
                );
                const filteredHighlights = report.booklet_highlights!.filter((bh) => {
                  const matchesSection =
                    sectionFilter === "ALL" || bh.test_type === sectionFilter;
                  const matchesColor =
                    colorFilter === "ALL" || bh.color === colorFilter;
                  return matchesSection && matchesColor;
                });

                const sectionOrder = ["TAT", "WAT", "SRT", "SDT"] as const;
                const orderedHighlights = [...filteredHighlights].sort(
                  (a, b) =>
                    sectionOrder.indexOf(a.test_type as (typeof sectionOrder)[number]) -
                    sectionOrder.indexOf(b.test_type as (typeof sectionOrder)[number]),
                );
                const sectionCounters: Record<string, number> = {};

                const colorLabels = {
                  green: "Shows Qualities",
                  yellow: "Neutral",
                  red: "Needs Improvement",
                };

                return (
                  <section id="answer-booklet" aria-label="Color-coded answer booklet" className="scroll-mt-20 space-y-5">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div>
                        <h2 className="font-serif text-2xl font-normal text-ink">
                          Highlighted Answer Booklet
                        </h2>
                        <p className="mt-1 text-xs text-muted">
                          Key phrases from your written responses are highlighted inline alongside psychologist notes.
                        </p>
                      </div>
                      <div className="flex flex-wrap gap-2 text-[11px] font-medium">
                        <span className="inline-flex items-center gap-1.5 rounded-full border border-accent/40 bg-accent-mist px-2.5 py-1 text-accent">
                          Green · Qualities
                        </span>
                        <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-400 bg-amber-50 px-2.5 py-1 text-amber-900">
                          Yellow · Neutral
                        </span>
                        <span className="inline-flex items-center gap-1.5 rounded-full border border-red-500 bg-red-50 px-2.5 py-1 text-red-900">
                          Red · Flagged
                        </span>
                      </div>
                    </div>

                    {/* Section & Color Filter Bar */}
                    <div className="flex flex-wrap items-center justify-between gap-3 border-y border-hairline py-3 print:hidden">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => setSectionFilter("ALL")}
                          className={`rounded-full px-2.5 py-1 text-xs font-medium transition-colors ${
                            sectionFilter === "ALL"
                              ? "bg-ink text-canvas"
                              : "border border-hairline bg-canvas text-muted hover:text-ink"
                          }`}
                        >
                          All ({report.booklet_highlights!.length})
                        </button>
                        {availableSections.map((sec) => {
                          const count = report.booklet_highlights!.filter(
                            (b) => b.test_type === sec,
                          ).length;
                          return (
                            <button
                              key={sec}
                              type="button"
                              onClick={() => setSectionFilter(sec)}
                              className={`rounded-full px-2.5 py-1 text-xs font-medium transition-colors ${
                                sectionFilter === sec
                                  ? "bg-ink text-canvas"
                                  : "border border-hairline bg-canvas text-muted hover:text-ink"
                              }`}
                            >
                              {sec} ({count})
                            </button>
                          );
                        })}
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5">
                        {(["ALL", "green", "yellow", "red"] as const).map((clr) => (
                          <button
                            key={clr}
                            type="button"
                            onClick={() => setColorFilter(clr)}
                            className={`rounded-full px-2.5 py-1 text-xs font-medium transition-colors ${
                              colorFilter === clr
                                ? "bg-accent text-white"
                                : "border border-hairline bg-canvas text-muted hover:text-ink"
                            }`}
                          >
                            {clr === "ALL" ? "All Colors" : colorLabels[clr]}
                          </button>
                        ))}
                      </div>
                    </div>

                    {orderedHighlights.length === 0 ? (
                      <p className="border border-hairline bg-subtle p-6 text-xs text-muted">
                        No responses match the selected filters.
                      </p>
                    ) : (
                      <div className="divide-y divide-hairline border-y border-hairline">
                        {orderedHighlights.map((bh, idx) => {
                          sectionCounters[bh.test_type] =
                            (sectionCounters[bh.test_type] || 0) + 1;
                          const itemNum = String(sectionCounters[bh.test_type]).padStart(2, "0");
                          return (
                          <article
                            key={`${bh.test_type}-${idx}`}
                            className="py-5"
                          >
                            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                              <span className="font-semibold uppercase tracking-[0.08em] text-ink">
                                {bh.test_type} #{itemNum}
                                {bh.stimulus_text ? ` · ${bh.stimulus_text}` : ""}
                              </span>
                              {bh.potential_olqs.length > 0 && (
                                <span className="text-[11px] font-medium text-accent">
                                  OLQs: {bh.potential_olqs.map(formatOlqLabel).join(", ")}
                                </span>
                              )}
                            </div>
                            <div className="mt-3 flex flex-col gap-4 sm:flex-row sm:items-start">
                              {bh.media_url && (
                                <img
                                  src={`${API_BASE}${bh.media_url}`}
                                  alt={bh.stimulus_text || "TAT stimulus"}
                                  className="h-28 w-40 shrink-0 rounded-2xl border border-hairline bg-subtle object-contain"
                                />
                              )}
                              <div className="min-w-0 flex-1 space-y-2.5">
                                <p className="whitespace-pre-wrap text-sm leading-relaxed text-ink">
                                  {renderHighlightedResponse(
                                    bh.response_text,
                                    bh.quoted_text,
                                    bh.color,
                                  )}
                                </p>
                                <div className="space-y-1 pt-1 text-xs text-muted">
                                  <p>
                                    <strong className="text-ink">Observation:</strong>{" "}
                                    {bh.observation}
                                  </p>
                                  {bh.interpretation && (
                                    <p>
                                      <strong className="text-ink">Interpretation:</strong>{" "}
                                      {bh.interpretation}
                                    </p>
                                  )}
                                  {bh.recommendation && (
                                    <p>
                                      <strong className="text-ink">Recommendation:</strong>{" "}
                                      {bh.recommendation}
                                    </p>
                                  )}
                                </div>
                              </div>
                            </div>
                          </article>
                          );
                        })}
                      </div>
                    )}
                  </section>
                );
              })()}

              {/* Legacy fallback when booklet_highlights is unavailable */}
              {(!report.booklet_highlights || report.booklet_highlights.length === 0) &&
                report.evidence_items.length > 0 && (
                <section aria-label="Evidence highlights" className="space-y-6">
                <h2 className="font-serif text-2xl font-normal text-ink">
                  Evidence-Linked Observations
                </h2>

                {report.evidence_items.map((item) => (
                  <article
                    key={item.id}
                    className="border border-hairline p-6 sm:p-8"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-xs font-medium tracking-[0.1em] text-accent uppercase">
                        {item.potential_dimension || "General Observation"}
                      </span>
                      <span className="border border-hairline bg-subtle px-2.5 py-0.5 text-[11px] font-medium text-muted uppercase">
                        Confidence: {item.confidence_label.replace("_", " ")}
                      </span>
                    </div>

                    {item.quoted_text && (
                      <blockquote className="mt-4 border-l-2 border-accent/50 bg-subtle px-4 py-3 text-sm italic text-ink">
                        &ldquo;{item.quoted_text}&rdquo;
                      </blockquote>
                    )}

                    <dl className="mt-5 space-y-4 text-sm">
                      <div>
                        <dt className="text-xs font-medium text-muted uppercase">
                          Observation
                        </dt>
                        <dd className="mt-1 leading-relaxed text-ink">
                          {item.observation}
                        </dd>
                      </div>

                      {item.interpretation && (
                        <div>
                          <dt className="text-xs font-medium text-muted uppercase">
                            Interpretation
                          </dt>
                          <dd className="mt-1 leading-relaxed text-ink">
                            {item.interpretation}
                          </dd>
                        </div>
                      )}

                      {item.recommendation && (
                        <div>
                          <dt className="text-xs font-medium text-muted uppercase">
                            Recommendation
                          </dt>
                          <dd className="mt-1 leading-relaxed text-muted">
                            {item.recommendation}
                          </dd>
                        </div>
                      )}

                      {item.alternative_interpretation && (
                        <div>
                          <dt className="text-xs font-medium text-muted uppercase">
                            Alternative Explanation
                          </dt>
                          <dd className="mt-1 text-xs leading-relaxed text-muted">
                            {item.alternative_interpretation}
                          </dd>
                        </div>
                      )}
                    </dl>
                  </article>
                ))}
              </section>
              )}

              {/* Conclusion & Motivational Quote */}
              <section aria-label="Conclusion" className="rounded-xl border border-hairline bg-subtle p-6 space-y-3">
                <h2 className="font-serif text-xl font-normal text-ink">
                  Conclusion: Your Path Forward
                </h2>
                {(() => {
                  const allH = report.booklet_highlights ?? [];
                  const gCount = allH.filter((b) => b.color === "green").length;
                  const rCount = allH.filter((b) => b.color === "red").length;
                  const ratio = allH.length > 0 ? gCount / allH.length : 0;
                  const standing =
                    ratio >= 0.7 && rCount <= 2 && (report.contradictions ?? []).length <= 1
                      ? "Consistent / Above Baseline"
                      : ratio >= 0.45 || gCount > rCount
                        ? "Developing / Mixed Signals (Trainable)"
                        : "Needs Foundational Work";
                  return (
                    <div className="glass rounded-[1.5rem] px-4 py-3 text-xs text-ink">
                      <span className="font-semibold text-accent">Overall Psychological Standing:</span>{" "}
                      <span className="font-medium">{standing}</span>
                    </div>
                  );
                })()}
                <p className="text-xs leading-relaxed text-ink">
                  True officer-like growth does not come from memorizing model stories or stock sentences—it comes from how steadily you observe, decide, take ownership, and support people in everyday life.
                </p>
                <ol className="list-decimal pl-4 space-y-1 text-xs leading-relaxed text-ink">
                  <li><strong>Observe before reacting:</strong> Identify the exact people, setting, and constraints in every TAT picture or SRT cue instead of forcing a pre-prepared script.</li>
                  <li><strong>Step forward calmly under pressure:</strong> Meet daily challenges with a structured 3-step plan (assess → coordinate → resolve) rather than waiting for others.</li>
                  <li><strong>Maintain pacing discipline:</strong> Keep timed responses flowing without skipping cues, even under negative or stressful prompts.</li>
                  <li><strong>Live your daily habits:</strong> Let fitness, accountability, and open-mindedness become daily routines so your character reflects effortlessly in every test.</li>
                </ol>
                <blockquote className="border-l-2 border-accent pl-3 text-xs italic text-muted">
                  &ldquo;We are what we repeatedly do. Excellence, then, is not an act, but a habit.&rdquo; — Will Durant (on Aristotle)
                </blockquote>
              </section>

              </div>
          )}
        </div>
    </WorkspaceShell>
  );
}
