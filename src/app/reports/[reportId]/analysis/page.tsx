"use client";

import { type CSSProperties, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { ArrowDownRight, ArrowLeft, ArrowUpRight, Download, FileText, Minus } from "lucide-react";
import { WorkspaceShell } from "@/components/WorkspaceShell";
import { ZoomControl, useReportZoom } from "@/components/ZoomControl";
import { API_BASE, ApiError, apiFetch, getStoredToken } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import {
  ANSWER_MARKS,
  type HighlightLike,
  OFFICIAL_15_OLQS,
  OLQ_FACTORS,
  OLQ_SHORT,
  countMarks,
  countOlqs,
  formatAttemptDate,
  testBreakdown,
} from "@/lib/evaluation";

interface ReportHistoryItem {
  report_id: string | null;
  created_at: string;
}

interface ReportDetail {
  report_id: string;
  summary: string;
  model_provider: string | null;
  booklet_highlights?: HighlightLike[];
  contradictions?: string[];
  created_at: string;
}

interface Snapshot {
  marks: ReturnType<typeof countMarks>;
  olqs: Record<string, number>;
  shown: number;
  total: number;
}

function snapshot(report: ReportDetail): Snapshot {
  const items = report.booklet_highlights ?? [];
  const olqs = countOlqs(items);
  return {
    marks: countMarks(items),
    olqs,
    shown: Object.values(olqs).filter((n) => n > 0).length,
    total: items.length,
  };
}

export default function EvaluationAnalysisPage() {
  const params = useParams<{ reportId: string }>();
  const { user, loading: authLoading } = useAuth();
  const zoomState = useReportZoom();
  const [report, setReport] = useState<ReportDetail | null>(null);
  const [previous, setPrevious] = useState<ReportDetail | null>(null);
  const [attemptNumber, setAttemptNumber] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [downloading, setDownloading] = useState(false);

  useEffect(() => {
    if (authLoading) return;
    if (!user) {
      setLoading(false);
      return;
    }
    let cancelled = false;
    async function load() {
      setLoading(true);
      setError(null);
      try {
        const [detail, history] = await Promise.all([
          apiFetch<ReportDetail>(`/api/v1/reports/${params.reportId}`),
          apiFetch<ReportHistoryItem[]>("/api/v1/reports"),
        ]);
        if (cancelled) return;
        setReport(detail);
        const finished = history.filter((r) => r.report_id);
        const idx = finished.findIndex((r) => r.report_id === params.reportId);
        setAttemptNumber(idx >= 0 ? finished.length - idx : null);
        const prevId = idx >= 0 ? finished[idx + 1]?.report_id : null;
        if (prevId) {
          try {
            const prev = await apiFetch<ReportDetail>(`/api/v1/reports/${prevId}`);
            if (!cancelled) setPrevious(prev);
          } catch {
            // Comparison is optional.
          }
        }
      } catch (err) {
        if (!cancelled) setError(err instanceof ApiError ? err.message : "Could not load this analysis.");
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    load();
    return () => {
      cancelled = true;
    };
  }, [authLoading, user, params.reportId]);

  const current = useMemo(() => (report ? snapshot(report) : null), [report]);
  const before = useMemo(() => (previous ? snapshot(previous) : null), [previous]);
  const perTest = useMemo(() => testBreakdown(report?.booklet_highlights ?? []), [report]);

  async function handleDownload() {
    if (!report || downloading) return;
    setDownloading(true);
    try {
      const token = getStoredToken();
      const res = await fetch(`${API_BASE}/api/v1/reports/${report.report_id}/pdf`, {
        headers: token ? { Authorization: `Bearer ${token}` } : undefined,
      });
      if (!res.ok) return;
      const url = URL.createObjectURL(await res.blob());
      const a = document.createElement("a");
      a.href = url;
      a.download = `reflect_ssb_report_${report.report_id.slice(0, 8)}.pdf`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 60_000);
    } finally {
      setDownloading(false);
    }
  }

  const downloadButton = (variant: "solid" | "outline") => (
    <button
      type="button"
      disabled={downloading}
      onClick={() => void handleDownload()}
      className={`inline-flex items-center gap-2 rounded-full px-4 py-2 text-xs font-medium transition-colors disabled:opacity-60 ${
        variant === "solid"
          ? "bg-accent text-white hover:bg-accent-hover"
          : "border border-accent text-accent hover:bg-accent hover:text-white"
      }`}
    >
      <Download className="h-3.5 w-3.5" strokeWidth={1.75} />
      {downloading ? "Downloading..." : "Download Report"}
    </button>
  );

  return (
    <WorkspaceShell mainClassName="mx-auto w-full max-w-5xl flex-1 px-6 py-8 sm:px-8">
      <div className="animate-fade-up">
        <div className="flex items-center justify-between gap-3">
          <Link
            href="/reports"
            className="group inline-flex items-center gap-2 rounded-full border border-hairline bg-white/70 py-2 pr-4 pl-3 text-xs font-medium text-ink shadow-sm transition-colors hover:border-accent hover:text-accent"
          >
            <ArrowLeft className="h-3.5 w-3.5 transition-transform duration-150 group-hover:-translate-x-0.5" strokeWidth={2} />
            Back to reports
          </Link>
          {report && <ZoomControl state={zoomState} />}
        </div>

        {loading ? (
          <p className="mt-8 text-sm text-muted">Loading analysis...</p>
        ) : error ? (
          <div className="glass mt-8 rounded-2xl p-6 text-sm text-ink">{error}</div>
        ) : !report || !current ? (
          <p className="mt-8 text-sm text-muted">Sign in to view this analysis.</p>
        ) : (
          <div
            className="mt-6 space-y-6 [zoom:var(--report-zoom)]"
            style={{ "--report-zoom": zoomState.zoom } as CSSProperties}
          >
            {/* The crux */}
            <section className="glass rounded-[1.75rem] p-6 sm:p-8">
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div>
                  <p className="type-kicker text-accent">Evaluation analysis</p>
                  <h1 className="type-page mt-2 text-ink">
                    {attemptNumber ? `Attempt ${attemptNumber}` : "Your evaluation"}
                  </h1>
                  <p className="mt-1 text-xs text-muted">{formatAttemptDate(report.created_at)}</p>
                </div>
                {downloadButton("solid")}
              </div>

              {report.model_provider === "deterministic" && (
                <p className="mt-4 rounded-xl bg-amber-50 px-3.5 py-2.5 text-xs text-amber-900">
                  This is a basic analysis because the AI was unavailable when it ran. It counts
                  patterns in your answers but reads them less deeply.
                </p>
              )}

              <p className="mt-5 max-w-3xl font-serif text-lg leading-relaxed text-ink">{report.summary}</p>

              <div className="mt-6 grid grid-cols-1 gap-3 sm:grid-cols-3">
                <StatTile
                  label="Strong answers"
                  value={`${Math.round((current.marks.green / Math.max(1, current.total)) * 100)}%`}
                  sub={`${current.marks.green} of ${current.total} answers`}
                />
                <StatTile label="Qualities shown" value={`${current.shown}/15`} sub="Officer-Like Qualities" />
                <StatTile
                  label="Flagged answers"
                  value={String(current.marks.red)}
                  sub={current.marks.red === 0 ? "Nothing raised a concern" : "Worth a closer look"}
                  tone={current.marks.red > 0 ? "red" : "neutral"}
                />
              </div>

              <KeyQualities olqs={current.olqs} />
            </section>

            {/* Answer mix */}
            <section className="grid grid-cols-1 gap-6 md:grid-cols-5">
              <div className="glass rounded-[1.75rem] p-6 md:col-span-2">
                <h2 className="font-serif text-xl font-normal text-ink">How your answers were marked</h2>
                <div className="mt-5 flex items-center gap-6">
                  <Donut marks={current.marks} total={current.total} />
                  <ul className="space-y-2.5 text-xs">
                    {ANSWER_MARKS.map((m) => (
                      <li key={m.key} className="flex items-center gap-2">
                        <span className={`h-2.5 w-2.5 rounded-full ${m.dot}`} />
                        <span className="w-14 text-muted">{m.label}</span>
                        <span className="font-mono font-semibold text-ink">{current.marks[m.key]}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              </div>

              <div className="glass rounded-[1.75rem] p-6 md:col-span-3">
                <h2 className="font-serif text-xl font-normal text-ink">Test by test</h2>
                <ul className="mt-5 space-y-4">
                  {perTest.map((t) => (
                    <li key={t.code}>
                      <div className="flex items-baseline justify-between text-xs">
                        <span className="font-semibold text-ink">{t.code}</span>
                        <span className="text-muted">
                          {ANSWER_MARKS.map((m) => `${t[m.key]} ${m.label.toLowerCase()}`).join(" · ")}
                        </span>
                      </div>
                      <div className="mt-1.5 flex h-2.5 w-full overflow-hidden rounded-full bg-hairline">
                        {ANSWER_MARKS.map((m) => (
                          <div
                            key={m.key}
                            className={m.dot}
                            style={{ width: `${(t[m.key] / Math.max(1, t.total)) * 100}%` }}
                          />
                        ))}
                      </div>
                    </li>
                  ))}
                </ul>
              </div>
            </section>

            {/* OLQ profile */}
            <section className="glass rounded-[1.75rem] p-6">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <h2 className="font-serif text-xl font-normal text-ink">Your OLQ profile</h2>
                <p className="text-xs text-muted">Strong answers tagged with each quality</p>
              </div>
              <div className="mt-4 grid grid-cols-1 items-center gap-8 md:grid-cols-2">
                <Radar olqs={current.olqs} />
                <div className="space-y-5">
                  {OLQ_FACTORS.map((f) => {
                    const shown = f.olqs.filter((o) => current.olqs[o] > 0).length;
                    return (
                      <div key={f.name}>
                        <div className="flex items-baseline justify-between text-xs">
                          <span className="font-semibold text-ink">{f.name}</span>
                          <span className="text-muted">
                            {shown} of {f.olqs.length} shown
                          </span>
                        </div>
                        <div className="mt-1.5 flex gap-1">
                          {f.olqs.map((o) => (
                            <span
                              key={o}
                              title={`${o}: ${current.olqs[o]}`}
                              className={`h-2.5 flex-1 rounded-full ${current.olqs[o] > 0 ? "bg-accent" : "bg-hairline"}`}
                            />
                          ))}
                        </div>
                        {shown > 0 && (
                          <p className="mt-1 text-[11px] text-muted">
                            {f.olqs.filter((o) => current.olqs[o] > 0).join(" · ")}
                          </p>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            </section>

            {before && <Comparison now={current} before={before} />}

            {(report.contradictions ?? []).length > 0 && (
              <section className="glass rounded-[1.75rem] p-6">
                <h2 className="font-serif text-xl font-normal text-ink">Patterns to watch</h2>
                <ul className="mt-4 space-y-2.5">
                  {(report.contradictions ?? []).slice(0, 3).map((c) => (
                    <li key={c} className="flex gap-2.5 text-sm leading-relaxed text-ink">
                      <span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-red-600" />
                      {c}
                    </li>
                  ))}
                </ul>
              </section>
            )}

            {/* Full report CTA */}
            <section className="flex flex-col items-start gap-4 rounded-[1.75rem] bg-accent p-6 text-white sm:flex-row sm:items-center sm:justify-between sm:p-8">
              <div className="flex items-start gap-4">
                <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-white/10">
                  <FileText className="h-5 w-5" strokeWidth={1.75} />
                </span>
                <div>
                  <h2 className="font-serif text-xl font-normal">See every answer, line by line</h2>
                  <p className="mt-1 max-w-xl text-sm text-white/75">
                    The full report marks each of your {current.total} answers, quotes your words and
                    explains what to improve. Download it to go through your responses in detail.
                  </p>
                </div>
              </div>
              <button
                type="button"
                disabled={downloading}
                onClick={() => void handleDownload()}
                className="inline-flex shrink-0 items-center gap-2 rounded-full bg-white px-5 py-2.5 text-xs font-semibold text-accent transition-colors hover:bg-white/90 disabled:opacity-60"
              >
                <Download className="h-3.5 w-3.5" strokeWidth={2} />
                {downloading ? "Downloading..." : "Download full report"}
              </button>
            </section>
          </div>
        )}
      </div>
    </WorkspaceShell>
  );
}

function StatTile({
  label,
  value,
  sub,
  tone = "neutral",
}: {
  label: string;
  value: string;
  sub: string;
  tone?: "neutral" | "red";
}) {
  return (
    <div className="rounded-2xl border border-hairline bg-white/50 p-4">
      <p className="text-[11px] font-semibold tracking-[0.08em] text-muted uppercase">{label}</p>
      <p className={`mt-1.5 font-mono text-3xl font-semibold ${tone === "red" ? "text-red-700" : "text-ink"}`}>
        {value}
      </p>
      <p className="mt-0.5 text-xs text-muted">{sub}</p>
    </div>
  );
}

function KeyQualities({ olqs }: { olqs: Record<string, number> }) {
  const strongest = OFFICIAL_15_OLQS.filter((o) => olqs[o] > 0)
    .sort((a, b) => olqs[b] - olqs[a])
    .slice(0, 3);
  const missing = OFFICIAL_15_OLQS.filter((o) => olqs[o] === 0);
  return (
    <div className="mt-6 grid grid-cols-1 gap-4 md:grid-cols-2">
      <div>
        <p className="text-[11px] font-semibold tracking-[0.08em] text-muted uppercase">Strongest qualities</p>
        <div className="mt-2 flex flex-wrap gap-2">
          {strongest.length === 0 ? (
            <span className="text-xs text-muted">No quality came through clearly yet.</span>
          ) : (
            strongest.map((o) => (
              <span key={o} className="inline-flex items-center gap-1.5 rounded-full bg-accent/10 px-3 py-1 text-xs font-medium text-accent">
                {o}
                <span className="font-mono">{olqs[o]}</span>
              </span>
            ))
          )}
        </div>
      </div>
      <div>
        <p className="text-[11px] font-semibold tracking-[0.08em] text-muted uppercase">
          Not shown yet ({missing.length})
        </p>
        <div className="mt-2 flex flex-wrap gap-1.5">
          {missing.length === 0 ? (
            <span className="text-xs text-muted">All 15 qualities came through.</span>
          ) : (
            missing.map((o) => (
              <span key={o} className="rounded-full border border-hairline px-2.5 py-0.5 text-[11px] text-muted">
                {o}
              </span>
            ))
          )}
        </div>
      </div>
    </div>
  );
}

function Donut({ marks, total }: { marks: Record<"green" | "yellow" | "red", number>; total: number }) {
  const r = 42;
  const c = 2 * Math.PI * r;
  const denom = Math.max(1, total);
  const segments = ANSWER_MARKS.reduce<{ key: string; hex: string; len: number; offset: number }[]>(
    (acc, m) => {
      const prev = acc.length ? acc[acc.length - 1].offset + acc[acc.length - 1].len : 0;
      acc.push({ key: m.key, hex: m.hex, len: (marks[m.key] / denom) * c, offset: prev });
      return acc;
    },
    [],
  );
  return (
    <div className="relative h-32 w-32 shrink-0">
      <svg viewBox="0 0 100 100" className="h-32 w-32 -rotate-90">
        <circle cx="50" cy="50" r={r} fill="none" stroke="#eaeaea" strokeWidth="12" />
        {segments.map((s) =>
          s.len > 0 ? (
            <circle
              key={s.key}
              cx="50"
              cy="50"
              r={r}
              fill="none"
              stroke={s.hex}
              strokeWidth="12"
              strokeDasharray={`${s.len} ${c - s.len}`}
              strokeDashoffset={-s.offset}
            />
          ) : null,
        )}
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center">
        <span className="font-mono text-xl font-semibold text-ink">{total}</span>
        <span className="text-[10px] text-muted">answers</span>
      </div>
    </div>
  );
}

function Radar({ olqs }: { olqs: Record<string, number> }) {
  const width = 440;
  const height = 320;
  const cx = width / 2;
  const cy = height / 2;
  const radius = 108;
  const max = Math.max(1, ...Object.values(olqs));
  const n = OFFICIAL_15_OLQS.length;
  const angle = (i: number) => (Math.PI * 2 * i) / n - Math.PI / 2;
  const point = (i: number, frac: number) => [cx + Math.cos(angle(i)) * radius * frac, cy + Math.sin(angle(i)) * radius * frac];
  const shape = OFFICIAL_15_OLQS.map((o, i) => point(i, olqs[o] > 0 ? 0.12 + 0.88 * (olqs[o] / max) : 0).join(",")).join(" ");

  return (
    <svg viewBox={`0 0 ${width} ${height}`} className="mx-auto w-full max-w-md" role="img" aria-label="OLQ spider chart">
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
      <polygon points={shape} fill="rgba(48,82,53,0.18)" stroke="#305235" strokeWidth={2} strokeLinejoin="round" />
      {OFFICIAL_15_OLQS.map((o, i) => {
        if (olqs[o] === 0) return null;
        const [x, y] = point(i, 0.12 + 0.88 * (olqs[o] / max));
        return <circle key={o} cx={x} cy={y} r={3.5} fill="#305235" />;
      })}
      {OFFICIAL_15_OLQS.map((o, i) => {
        const [x, y] = point(i, 1.2);
        const anchor = Math.abs(x - cx) < 8 ? "middle" : x > cx ? "start" : "end";
        return (
          <text
            key={o}
            x={x}
            y={y}
            textAnchor={anchor}
            dominantBaseline="middle"
            className={`text-[11px] ${olqs[o] > 0 ? "fill-ink font-semibold" : "fill-muted"}`}
          >
            <title>{`${o}: ${olqs[o]}`}</title>
            {OLQ_SHORT[o]}
          </text>
        );
      })}
    </svg>
  );
}

function Comparison({ now, before }: { now: Snapshot; before: Snapshot }) {
  const pct = (s: Snapshot) => Math.round((s.marks.green / Math.max(1, s.total)) * 100);
  const rows = [
    { label: "Strong answers", now: pct(now), before: pct(before), unit: "%", goodWhenUp: true },
    { label: "Qualities shown", now: now.shown, before: before.shown, unit: "/15", goodWhenUp: true },
    { label: "Flagged answers", now: now.marks.red, before: before.marks.red, unit: "", goodWhenUp: false },
  ];
  return (
    <section className="glass rounded-[1.75rem] p-6">
      <h2 className="font-serif text-xl font-normal text-ink">Since your last attempt</h2>
      <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-3">
        {rows.map((r) => {
          const diff = r.now - r.before;
          const better = diff === 0 ? null : r.goodWhenUp ? diff > 0 : diff < 0;
          const Icon = diff === 0 ? Minus : diff > 0 ? ArrowUpRight : ArrowDownRight;
          return (
            <div key={r.label} className="rounded-2xl border border-hairline bg-white/50 p-4">
              <p className="text-[11px] font-semibold tracking-[0.08em] text-muted uppercase">{r.label}</p>
              <div className="mt-1.5 flex items-baseline gap-2">
                <span className="font-mono text-2xl font-semibold text-ink">
                  {r.now}
                  {r.unit}
                </span>
                <span
                  className={`inline-flex items-center gap-0.5 text-xs font-medium ${
                    better === null ? "text-muted" : better ? "text-accent" : "text-red-700"
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" strokeWidth={2} />
                  {diff === 0 ? "No change" : `${diff > 0 ? "+" : ""}${diff}${r.unit === "%" ? " pts" : ""}`}
                </span>
              </div>
              {diff !== 0 && (
                <p className="mt-0.5 text-xs text-muted">
                  was {r.before}
                  {r.unit}
                </p>
              )}
            </div>
          );
        })}
      </div>
    </section>
  );
}
