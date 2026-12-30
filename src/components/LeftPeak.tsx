export type LeftPeakId = "a" | "b" | "c" | "d";

const PEAKS: Record<
  LeftPeakId,
  { body: string; face: string; ridge: string; ledge?: string }
> = {
  a: {
    body: "M0 420 L0 196 L18 154 L48 120 L88 98 L148 86 L214 82 L252 94 L266 116 L242 128 L236 156 L258 172 L248 198 L268 228 L258 268 L286 322 L318 372 L346 420 Z",
    face: "M0 196 L18 154 L48 120 L88 98 L148 86 L164 420 L0 420 Z",
    ridge: "M88 98 L148 86 L214 82 L252 94 L238 108 L156 102 L98 112 Z",
    ledge: "M236 156 L258 172 L248 198 L226 184 Z",
  },
  b: {
    body: "M0 420 L42 268 L86 156 L124 68 L146 92 L188 188 L228 292 L262 420 Z",
    face: "M42 268 L86 156 L124 68 L118 420 L0 420 Z",
    ridge: "M124 68 L146 92 L132 108 L118 86 Z",
  },
  c: {
    body: "M0 420 L24 286 L62 188 L104 92 L128 138 L150 176 L178 118 L214 176 L248 268 L282 420 Z",
    face: "M24 286 L62 188 L104 92 L112 420 L0 420 Z",
    ridge: "M104 92 L128 138 L118 148 L96 112 Z",
  },
  d: {
    body: "M0 420 L18 292 L64 246 L112 224 L136 168 L158 112 L186 122 L208 176 L236 258 L268 420 Z",
    face: "M18 292 L64 246 L112 224 L136 168 L158 112 L148 420 L0 420 Z",
    ridge: "M136 168 L158 112 L186 122 L172 136 L148 128 Z",
  },
};

export function isLeftPeakId(value: string | null): value is LeftPeakId {
  return value === "a" || value === "b" || value === "c" || value === "d";
}

export function LeftPeak({
  peak,
  isNight,
}: {
  peak: LeftPeakId;
  isNight: boolean;
}) {
  const shape = PEAKS[peak];
  const isCliff = peak === "a";
  const body = isNight ? "#091511" : "#162718";
  const face = isNight ? "#12241c" : "#1d3220";
  const ridge = isNight ? "#1a3328" : "#243828";
  const topOpacity = isCliff ? (isNight ? "0.98" : "0.86") : isNight ? "0.96" : "0.72";
  const midOpacity = isCliff ? (isNight ? "0.9" : "0.62") : isNight ? "0.82" : "0.4";
  const baseOpacity = isCliff ? (isNight ? "0.42" : "0.22") : isNight ? "0.2" : "0.08";

  return (
    <div
      aria-hidden="true"
      className={
        isCliff
          ? "pointer-events-none absolute bottom-8 left-0 z-[1] h-[22rem] w-[68%] max-w-[27rem] sm:bottom-10 sm:h-[31rem] sm:w-[44%] sm:max-w-[36rem]"
          : "pointer-events-none absolute bottom-8 left-0 z-[1] h-[24rem] w-[58%] max-w-[24rem] sm:bottom-10 sm:h-[34rem] sm:w-[38%] sm:max-w-[30rem]"
      }
    >
      <svg
        viewBox={isCliff ? "0 0 420 420" : "0 0 290 420"}
        preserveAspectRatio="xMinYMax meet"
        className="h-full w-full overflow-visible"
      >
        <defs>
          <linearGradient id={`left-peak-body-${peak}`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={body} stopOpacity={topOpacity} />
            <stop offset="68%" stopColor={body} stopOpacity={midOpacity} />
            <stop offset="100%" stopColor={body} stopOpacity={baseOpacity} />
          </linearGradient>
          <linearGradient id={`left-peak-face-${peak}`} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor={face} stopOpacity={isCliff ? (isNight ? "0.94" : "0.7") : isNight ? "0.92" : "0.55"} />
            <stop offset="100%" stopColor={face} stopOpacity={isCliff ? (isNight ? "0.7" : "0.34") : isNight ? "0.6" : "0.22"} />
          </linearGradient>
        </defs>
        <path d={shape.body} fill={`url(#left-peak-body-${peak})`} />
        <path d={shape.face} fill={`url(#left-peak-face-${peak})`} />
        <path d={shape.ridge} fill={ridge} opacity={isCliff ? (isNight ? 0.7 : 0.42) : isNight ? 0.55 : 0.28} />
        {shape.ledge && (
          <path d={shape.ledge} fill={ridge} opacity={isNight ? 0.55 : 0.34} />
        )}
      </svg>
    </div>
  );
}
