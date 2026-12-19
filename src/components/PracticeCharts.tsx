import { COLOR_STYLES, HighlightColor } from "@/lib/practice";

const COLORS: HighlightColor[] = ["green", "yellow", "red"];

export function ColorSplit({ counts }: { counts: Partial<Record<HighlightColor, number>> }) {
  const total = COLORS.reduce((sum, c) => sum + (counts[c] || 0), 0) || 1;
  return (
    <div>
      <div className="flex h-3 w-full overflow-hidden rounded-full bg-white/60" aria-hidden="true">
        {COLORS.map((c) => (
          <div
            key={c}
            className={COLOR_STYLES[c].dot}
            style={{ width: `${((counts[c] || 0) / total) * 100}%` }}
          />
        ))}
      </div>
      <ul className="mt-2.5 flex flex-wrap gap-4 text-xs text-muted">
        {COLORS.map((c) => (
          <li key={c} className="inline-flex items-center gap-1.5">
            <span className={`h-2.5 w-2.5 rounded-full ${COLOR_STYLES[c].dot}`} />
            <span className="font-mono font-semibold text-ink">{counts[c] || 0}</span>
            {COLOR_STYLES[c].label}
          </li>
        ))}
      </ul>
    </div>
  );
}

export function OlqBars({
  rows,
}: {
  rows: { olq: string; ticked: number; needs_work: number }[];
}) {
  const max = Math.max(1, ...rows.map((r) => Math.max(r.ticked, r.needs_work)));
  if (rows.length === 0) {
    return <p className="text-sm text-muted">No qualities showed clearly yet.</p>;
  }
  return (
    <ul className="space-y-2.5">
      {rows.map((r) => (
        <li
          key={r.olq}
          className="grid grid-cols-[8rem_1fr] items-center gap-x-3 gap-y-1 text-xs sm:grid-cols-[9.5rem_1fr_auto]"
        >
          <span className="truncate text-ink" title={r.olq}>
            {r.olq}
          </span>
          <span className="space-y-1" aria-hidden="true">
            <span className="block h-1.5 rounded-full bg-white/60">
              <span
                className="block h-1.5 rounded-full bg-emerald-600"
                style={{ width: `${(r.ticked / max) * 100}%` }}
              />
            </span>
            <span className="block h-1.5 rounded-full bg-white/60">
              <span
                className="block h-1.5 rounded-full bg-red-500"
                style={{ width: `${(r.needs_work / max) * 100}%` }}
              />
            </span>
          </span>
          <span className="col-start-2 font-mono text-muted sm:col-start-auto">
            <span className="font-semibold text-emerald-700">{r.ticked}</span> ticked
            {r.needs_work > 0 && (
              <>
                {" · "}
                <span className="font-semibold text-red-700">{r.needs_work}</span> to work on
              </>
            )}
          </span>
        </li>
      ))}
    </ul>
  );
}

/** Green / yellow / red share of each analysed set, oldest first. */
export function SetTrend({
  points,
}: {
  points: { label: string; counts: Partial<Record<HighlightColor, number>> }[];
}) {
  if (points.length === 0) return null;
  const width = 40;
  const gap = 14;
  const height = 120;
  const total = points.length * (width + gap) - gap;
  const fills: Record<HighlightColor, string> = {
    green: "#059669",
    yellow: "#f59e0b",
    red: "#dc2626",
  };
  return (
    <div className="overflow-x-auto">
      <svg
        role="img"
        aria-label="Marking split for each analysed set"
        width={total}
        height={height + 22}
        viewBox={`0 0 ${total} ${height + 22}`}
      >
        {points.map((p, i) => {
          const sum = COLORS.reduce((s, c) => s + (p.counts[c] || 0), 0) || 1;
          let y = height;
          const x = i * (width + gap);
          return (
            <g key={`${p.label}-${i}`}>
              {COLORS.map((c) => {
                const h = ((p.counts[c] || 0) / sum) * height;
                y -= h;
                return <rect key={c} x={x} y={y} width={width} height={h} rx={2} fill={fills[c]} />;
              })}
              <text
                x={x + width / 2}
                y={height + 15}
                textAnchor="middle"
                className="fill-current text-[10px] text-muted"
              >
                {p.label}
              </text>
            </g>
          );
        })}
      </svg>
    </div>
  );
}
