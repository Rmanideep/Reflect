"use client";

import { useState } from "react";
import { AlertCircle, CheckCircle2, Info, Sparkles, TrendingUp } from "lucide-react";

export interface SpeechSegmentItem {
  start_seconds: number;
  end_seconds: number;
  kind: "speech" | "silence";
}

export interface FillerWordHit {
  word: string;
  count: number;
}

export interface LecturetteAssessmentMetrics {
  words_per_minute: number | null;
  overall_speaking_rate_wpm?: number | null;
  articulation_rate_wpm?: number | null;
  total_duration_seconds?: number | null;
  speaking_duration_seconds: number | null;
  silence_duration_seconds: number | null;
  pause_count: number | null;
  long_pause_count: number | null;
  average_pause_seconds: number | null;
  longest_pause_seconds: number | null;
  filler_word_count: number | null;
  filler_words: string[];
  filler_word_breakdown?: FillerWordHit[];
  pitch_mean_hz?: number | null;
  pitch_variation_hz: number | null;
  intensity_variation_db?: number | null;
  volume_consistency_score?: number | null;
  speech_to_silence_ratio: number | null;
  voice_modulation_indicator?: string | null;
  vad_engine?: string | null;
  acoustic_engine?: string | null;
  segments?: SpeechSegmentItem[];
}

export interface LecturetteAssessmentPayload {
  assessment_id: string;
  topic: string;
  duration_seconds: number;
  overall_score: number;
  transcription: {
    raw_text: string;
    corrected_text: string;
    word_count: number;
    language?: string | null;
  };
  scores: Record<string, number>;
  speech_metrics: LecturetteAssessmentMetrics;
  content_analysis: {
    introduction: string;
    body: string;
    conclusion: string;
    missing_key_points: string[];
    irrelevant_points: string[];
    logical_inconsistencies: string[];
    unverified_factual_claims: string[];
  };
  grammar_mistakes: Array<{ original: string; corrected: string; explanation: string }>;
  vocabulary_suggestions: string[];
  olq_observations: Array<{ quality: string; observation: string; supporting_evidence: string }>;
  strengths: string[];
  areas_for_improvement: string[];
  personalised_feedback: string;
  improved_lecturette: string;
  practice_recommendations: string[];
  assessment_limitations: string[];
  metadata: {
    transcription_model: string;
    analysis_model: string;
    analysis_provider?: string;
    tier?: string;
    fallback_used?: boolean;
    transcription_cached?: boolean;
    processing_time_ms: number;
    input_tokens: number;
    output_tokens: number;
    estimated_api_cost_usd: number | null;
    actual_api_cost_usd: number | null;
    rubric_version: string;
    rubric_note?: string;
  };
}

export interface ComparisonAttempt {
  id: string;
  topic_title: string;
  overall_score: number | null;
  created_at: string;
}

const RUBRIC_META: Array<{ key: string; label: string; short: string; max: number }> = [
  { key: "content_quality", label: "Content quality", short: "Content", max: 15 },
  { key: "topic_relevance", label: "Topic relevance", short: "Relevance", max: 10 },
  { key: "logical_reasoning", label: "Logical reasoning", short: "Logic", max: 15 },
  { key: "organisation_of_thoughts", label: "Organisation of thoughts", short: "Order", max: 10 },
  { key: "clarity_of_expression", label: "Clarity of expression", short: "Clarity", max: 10 },
  { key: "practical_perspective", label: "Practical perspective", short: "Practical", max: 10 },
  { key: "grammar_and_vocabulary", label: "Grammar & vocabulary", short: "Grammar", max: 10 },
  { key: "fluency", label: "Fluency", short: "Fluency", max: 5 },
  { key: "voice_modulation", label: "Voice modulation", short: "Modulation", max: 5 },
  { key: "speaking_pace", label: "Speaking pace", short: "Pace", max: 5 },
  { key: "time_management", label: "Time management", short: "Time", max: 5 },
];

function RubricRadar({ scores }: { scores: Record<string, number> }) {
  const size = 280;
  const cx = size / 2;
  const cy = size / 2;
  const radius = 92;
  const count = RUBRIC_META.length;

  const pointAt = (idx: number, ratio: number) => {
    const angle = (Math.PI * 2 * idx) / count - Math.PI / 2;
    return {
      x: cx + Math.cos(angle) * radius * ratio,
      y: cy + Math.sin(angle) * radius * ratio,
    };
  };

  const rings = [0.25, 0.5, 0.75, 1.0];
  const dataPoints = RUBRIC_META.map((item, i) => {
    const val = scores[item.key] ?? 0;
    const ratio = Math.max(0, Math.min(1, val / item.max));
    return pointAt(i, ratio);
  });
  const polygonStr = dataPoints.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(" ");

  return (
    <svg
      viewBox={`0 0 ${size} ${size}`}
      className="mx-auto h-64 w-64 sm:h-72 sm:w-72"
      role="img"
      aria-label="Lecturette category score radar chart"
    >
      {rings.map((r) => {
        const pts = RUBRIC_META.map((_, i) => pointAt(i, r))
          .map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`)
          .join(" ");
        return (
          <polygon
            key={r}
            points={pts}
            fill="none"
            stroke="currentColor"
            className="text-accent/15"
            strokeWidth="1"
          />
        );
      })}
      {RUBRIC_META.map((item, i) => {
        const outer = pointAt(i, 1);
        const label = pointAt(i, 1.24);
        return (
          <g key={item.key}>
            <line
              x1={cx}
              y1={cy}
              x2={outer.x}
              y2={outer.y}
              stroke="currentColor"
              className="text-accent/15"
              strokeWidth="1"
            />
            <text
              x={label.x}
              y={label.y}
              textAnchor="middle"
              dominantBaseline="middle"
              className="fill-muted text-[9px] font-medium"
            >
              {item.short}
            </text>
          </g>
        );
      })}
      <polygon
        points={polygonStr}
        className="fill-accent/20 stroke-accent"
        strokeWidth="2"
      />
      {dataPoints.map((p, i) => (
        <circle key={RUBRIC_META[i].key} cx={p.x} cy={p.y} r="3" className="fill-accent" />
      ))}
    </svg>
  );
}

function SpeechTimeline({
  segments,
  totalDuration,
}: {
  segments: SpeechSegmentItem[];
  totalDuration: number;
}) {
  if (!segments.length || totalDuration <= 0) return null;
  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between text-xs text-muted">
        <span>Speech &amp; silence timeline</span>
        <span className="tabular-nums">{totalDuration.toFixed(1)}s</span>
      </div>
      <div className="flex h-5 w-full overflow-hidden rounded-full bg-white/70">
        {segments.map((seg, i) => {
          const width = ((seg.end_seconds - seg.start_seconds) / totalDuration) * 100;
          if (width <= 0.1) return null;
          return (
            <div
              key={`${seg.start_seconds}-${i}`}
              title={`${seg.kind === "speech" ? "Speech" : "Silence"}: ${seg.start_seconds.toFixed(1)}s – ${seg.end_seconds.toFixed(1)}s`}
              style={{ width: `${width}%` }}
              className={seg.kind === "speech" ? "bg-accent" : "bg-amber-200/80"}
            />
          );
        })}
      </div>
      <div className="flex gap-4 text-[11px] text-muted">
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-full bg-accent" /> Speech
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-full bg-amber-200" /> Silence / Pause
        </span>
      </div>
    </div>
  );
}

function fmt(val: number | null | undefined, suffix = ""): string {
  if (val === null || val === undefined || Number.isNaN(val)) return "—";
  return `${val}${suffix}`;
}

export function LecturetteDashboard({
  result,
  audioUrl,
  history = [],
}: {
  result: LecturetteAssessmentPayload;
  audioUrl?: string | null;
  history?: ComparisonAttempt[];
}) {
  const [txTab, setTxTab] = useState<"raw" | "corrected" | "improved">("raw");
  const m = result.speech_metrics;
  const scoredHistory = history
    .filter((h): h is ComparisonAttempt & { overall_score: number } => h.overall_score !== null)
    .slice(0, 8)
    .reverse();

  return (
    <div className="space-y-6">
      {/* Header score + Radar */}
      <div className="grid grid-cols-1 gap-5 rounded-2xl bg-accent-mist/35 p-5 lg:grid-cols-[1fr_300px]">
        <div className="space-y-4">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wide text-accent">
                Practice Assessment Score
              </p>
              <div className="mt-1 flex items-baseline gap-2">
                <span className="text-4xl font-bold tabular-nums text-ink">
                  {result.overall_score}
                </span>
                <span className="text-lg text-muted">/ 100</span>
              </div>
              <p className="mt-1 text-xs text-muted">
                Reflect SSB practice-assessment rubric v{result.metadata.rubric_version} (not official SSB scoring).
              </p>
            </div>
            <div className="text-right text-[11px] text-muted">
              <p>{result.metadata.analysis_model}</p>
              {result.metadata.transcription_model && (
                <p>STT: {result.metadata.transcription_model}</p>
              )}
              <p className="tabular-nums">
                {(result.metadata.processing_time_ms / 1000).toFixed(1)}s
                {result.metadata.estimated_api_cost_usd !== null && (
                  <> · ~${result.metadata.estimated_api_cost_usd.toFixed(4)}</>
                )}
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            {RUBRIC_META.map((item) => {
              const val = result.scores[item.key] ?? 0;
              const pct = Math.max(0, Math.min(100, (val / item.max) * 100));
              return (
                <div key={item.key} className="space-y-1">
                  <div className="flex justify-between text-xs">
                    <span className="text-ink">{item.label}</span>
                    <span className="font-medium tabular-nums text-ink">
                      {val}/{item.max}
                    </span>
                  </div>
                  <div className="h-1.5 overflow-hidden rounded-full bg-white/70">
                    <div className="h-full rounded-full bg-accent" style={{ width: `${pct}%` }} />
                  </div>
                </div>
              );
            })}
          </div>
        </div>
        <div className="flex items-center justify-center rounded-2xl bg-white/70 p-2">
          <RubricRadar scores={result.scores} />
        </div>
      </div>

      {/* Audio playback */}
      {audioUrl && (
        <div className="rounded-2xl bg-white/70 p-4">
          <p className="mb-2 text-xs font-medium text-muted">Recording playback</p>
          <audio controls src={audioUrl} className="w-full" preload="metadata" />
        </div>
      )}

      {/* Acoustic & Delivery metrics */}
      <div className="space-y-4 rounded-2xl bg-white/70 p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-semibold text-ink">Measurable Speech &amp; Delivery Metrics</h3>
          {m.voice_modulation_indicator && (
            <span className="rounded-full bg-accent-mist/60 px-3 py-1 text-xs font-medium text-accent">
              {m.voice_modulation_indicator}
            </span>
          )}
        </div>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <MetricCard label="Speaking pace" value={fmt(m.words_per_minute, " WPM")} />
          <MetricCard label="Articulation rate" value={fmt(m.articulation_rate_wpm, " WPM")} />
          <MetricCard label="Speech / silence" value={fmt(m.speech_to_silence_ratio, "×")} />
          <MetricCard label="Filler words" value={fmt(m.filler_word_count)} />
          <MetricCard label="Pauses" value={fmt(m.pause_count)} />
          <MetricCard label="Long pauses (≥2s)" value={fmt(m.long_pause_count)} />
          <MetricCard label="Longest pause" value={fmt(m.longest_pause_seconds, "s")} />
          <MetricCard label="Pitch variation (F0 SD)" value={fmt(m.pitch_variation_hz, " Hz")} />
        </div>

        {m.segments && m.segments.length > 0 && (
          <SpeechTimeline
            segments={m.segments}
            totalDuration={m.total_duration_seconds || result.duration_seconds}
          />
        )}

        {m.filler_words && m.filler_words.length > 0 && (
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span className="font-medium text-muted">Fillers spotted:</span>
            {(m.filler_word_breakdown && m.filler_word_breakdown.length > 0
              ? m.filler_word_breakdown
              : m.filler_words.map((w) => ({ word: w, count: 1 }))
            ).map((f) => (
              <span
                key={f.word}
                className="rounded-full bg-amber-100/80 px-2.5 py-0.5 font-medium text-amber-900"
              >
                {f.word} × {f.count}
              </span>
            ))}
          </div>
        )}
      </div>

      {/* Content Analysis + OLQ observations */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        <div className="space-y-3 rounded-2xl bg-white/70 p-5 text-sm">
          <h3 className="font-semibold text-ink">Content &amp; Structure</h3>
          {result.content_analysis.introduction && (
            <p><span className="font-medium text-ink">Intro:</span> <span className="text-muted">{result.content_analysis.introduction}</span></p>
          )}
          {result.content_analysis.body && (
            <p><span className="font-medium text-ink">Body:</span> <span className="text-muted">{result.content_analysis.body}</span></p>
          )}
          {result.content_analysis.conclusion && (
            <p><span className="font-medium text-ink">Conclusion:</span> <span className="text-muted">{result.content_analysis.conclusion}</span></p>
          )}
          {result.content_analysis.missing_key_points.length > 0 && (
            <ListBlock title="Missing key points" items={result.content_analysis.missing_key_points} />
          )}
          {result.content_analysis.irrelevant_points.length > 0 && (
            <ListBlock title="Off-topic / irrelevant points" items={result.content_analysis.irrelevant_points} />
          )}
          {result.content_analysis.logical_inconsistencies.length > 0 && (
            <ListBlock title="Logical gaps" items={result.content_analysis.logical_inconsistencies} />
          )}
        </div>

        <div className="space-y-3 rounded-2xl bg-white/70 p-5 text-sm">
          <h3 className="font-semibold text-ink">Evidence-Based OLQ Observations</h3>
          {result.olq_observations.length === 0 ? (
            <p className="text-muted">No clear OLQ evidence could be reliably extracted from this talk.</p>
          ) : (
            <div className="space-y-3">
              {result.olq_observations.map((obs) => (
                <div key={`${obs.quality}-${obs.observation}`} className="rounded-xl bg-accent-mist/30 p-3">
                  <p className="text-xs font-semibold text-accent">{obs.quality}</p>
                  <p className="mt-1 text-ink">{obs.observation}</p>
                  <p className="mt-1 text-xs italic text-muted">
                    Evidence: &ldquo;{obs.supporting_evidence}&rdquo;
                  </p>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Strengths / Improvements / Feedback */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        <div className="space-y-3 rounded-2xl bg-white/70 p-5 text-sm">
          <h3 className="inline-flex items-center gap-1.5 font-semibold text-emerald-800">
            <CheckCircle2 className="h-4 w-4" /> Strengths
          </h3>
          <ul className="list-disc space-y-1 pl-5 text-ink">
            {result.strengths.map((s) => (
              <li key={s}>{s}</li>
            ))}
          </ul>
          {result.personalised_feedback && (
            <p className="border-t border-accent/10 pt-3 text-muted">{result.personalised_feedback}</p>
          )}
        </div>

        <div className="space-y-3 rounded-2xl bg-white/70 p-5 text-sm">
          <h3 className="inline-flex items-center gap-1.5 font-semibold text-amber-800">
            <AlertCircle className="h-4 w-4" /> Areas for Improvement
          </h3>
          <ul className="list-disc space-y-1 pl-5 text-ink">
            {result.areas_for_improvement.map((s) => (
              <li key={s}>{s}</li>
            ))}
          </ul>
          {result.practice_recommendations.length > 0 && (
            <div className="border-t border-accent/10 pt-3">
              <p className="text-xs font-semibold text-accent">Practice recommendations</p>
              <ul className="mt-1 list-disc space-y-1 pl-5 text-xs text-ink">
                {result.practice_recommendations.map((r) => (
                  <li key={r}>{r}</li>
                ))}
              </ul>
            </div>
          )}
        </div>
      </div>

      {/* Grammar mistakes */}
      {result.grammar_mistakes.length > 0 && (
        <div className="space-y-3 rounded-2xl bg-white/70 p-5 text-sm">
          <h3 className="font-semibold text-ink">Grammar &amp; Expression Corrections</h3>
          <div className="space-y-2.5">
            {result.grammar_mistakes.map((g, idx) => (
              <div key={idx} className="rounded-xl bg-accent-mist/25 p-3">
                <p className="text-red-700 line-through">{g.original}</p>
                <p className="font-medium text-emerald-800">{g.corrected}</p>
                <p className="mt-0.5 text-xs text-muted">{g.explanation}</p>
              </div>
            ))}
          </div>
          {result.vocabulary_suggestions.length > 0 && (
            <p className="text-xs text-muted">
              <span className="font-medium text-ink">Vocabulary upgrades:</span>{" "}
              {result.vocabulary_suggestions.join(" · ")}
            </p>
          )}
        </div>
      )}

      {/* Transcript tabs */}
      <div className="space-y-3 rounded-2xl bg-white/70 p-5">
        <div className="flex flex-wrap gap-2">
          {(
            [
              ["raw", "Raw transcript"],
              ["corrected", "Corrected transcript"],
              ["improved", "Improved sample"],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setTxTab(id)}
              className={`rounded-full px-3.5 py-1.5 text-xs font-medium transition ${
                txTab === id ? "bg-accent text-white" : "bg-accent-mist/40 text-ink hover:bg-accent-mist/70"
              }`}
            >
              {label}
            </button>
          ))}
        </div>
        <p className="whitespace-pre-wrap text-sm leading-relaxed text-ink">
          {txTab === "raw"
            ? result.transcription.raw_text || "No raw transcript available."
            : txTab === "corrected"
            ? result.transcription.corrected_text || "No corrected transcript available."
            : result.improved_lecturette || "No improved sample available."}
        </p>
      </div>

      {/* Progress comparison */}
      {scoredHistory.length > 1 && (
        <div className="space-y-3 rounded-2xl bg-white/70 p-5">
          <h3 className="inline-flex items-center gap-1.5 text-sm font-semibold text-ink">
            <TrendingUp className="h-4 w-4 text-accent" /> Progress across recent attempts
          </h3>
          <div className="flex items-end gap-2 overflow-x-auto pb-1">
            {scoredHistory.map((h) => (
              <div key={h.id} className="flex min-w-[68px] flex-col items-center gap-1 text-center">
                <span className="text-xs font-semibold tabular-nums text-ink">{h.overall_score}</span>
                <div className="flex h-20 w-8 items-end overflow-hidden rounded-lg bg-accent-mist/40">
                  <div
                    className="w-full rounded-t-lg bg-accent"
                    style={{ height: `${Math.max(4, h.overall_score)}%` }}
                  />
                </div>
                <span className="max-w-[72px] truncate text-[10px] text-muted" title={h.topic_title}>
                  {h.topic_title}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Assessment limitations */}
      {result.assessment_limitations.length > 0 && (
        <div className="rounded-2xl bg-accent-mist/25 p-4 text-xs text-muted">
          <p className="mb-1 inline-flex items-center gap-1.5 font-semibold text-ink">
            <Info className="h-3.5 w-3.5 text-accent" /> Assessment limitations
          </p>
          <ul className="list-disc space-y-0.5 pl-5">
            {result.assessment_limitations.map((lim) => (
              <li key={lim}>{lim}</li>
            ))}
          </ul>
          {result.metadata.fallback_used && (
            <p className="mt-1.5 inline-flex items-center gap-1 text-amber-800">
              <Sparkles className="h-3 w-3" /> Evaluated with fallback model ({result.metadata.analysis_model}).
            </p>
          )}
        </div>
      )}
    </div>
  );
}

function MetricCard({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-xl bg-accent-mist/25 p-3">
      <p className="text-[11px] text-muted">{label}</p>
      <p className="mt-0.5 text-sm font-semibold tabular-nums text-ink">{value}</p>
    </div>
  );
}

function ListBlock({ title, items }: { title: string; items: string[] }) {
  return (
    <div className="border-t border-accent/10 pt-2">
      <p className="text-xs font-semibold text-ink">{title}</p>
      <ul className="mt-1 list-disc space-y-0.5 pl-5 text-xs text-muted">
        {items.map((item) => (
          <li key={item}>{item}</li>
        ))}
      </ul>
    </div>
  );
}
