export type LeftPeakId = "a" | "b" | "c" | "d";

const PEAKS: Record<
  LeftPeakId,
  { body: string; face: string; ridge: string }
> = {
  a: {
    body: "M0 420 L0 132 L10 104 L28 86 L86 78 L118 86 L126 108 L108 122 L114 168 L132 236 L158 318 L186 420 Z",
    face: "M0 132 L10 104 L28 86 L86 78 L92 420 L0 420 Z",
    ridge: "M28 86 L86 78 L118 86 L108 96 L42 98 Z",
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
  const body = isNight ? "#0c1a14" : "#1a2e1c";
  const face = isNight ? "#173028" : "#314a34";
  const ridge = isNight ? "#214036" : "#3d5840";

  return (
    <div
      aria-hidden="true"
      className="pointer-events-none absolute bottom-8 left-0 z-[1] h-[24rem] w-[58%] max-w-[24rem] sm:bottom-10 sm:h-[34rem] sm:w-[38%] sm:max-w-[30rem]"
    >
      <svg
        viewBox="0 0 290 420"
        preserveAspectRatio="xMinYMax meet"
        className="h-full w-full overflow-visible"
      >
        <defs>
          <linearGradient id={`left-peak-body-${peak}`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={body} stopOpacity={isNight ? "0.96" : "0.72"} />
            <stop offset="68%" stopColor={body} stopOpacity={isNight ? "0.82" : "0.4"} />
            <stop offset="100%" stopColor={body} stopOpacity="0.08" />
          </linearGradient>
          <linearGradient id={`left-peak-face-${peak}`} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor={face} stopOpacity={isNight ? "0.92" : "0.55"} />
            <stop offset="100%" stopColor={face} stopOpacity={isNight ? "0.6" : "0.22"} />
          </linearGradient>
        </defs>
        <path d={shape.body} fill={`url(#left-peak-body-${peak})`} />
        <path d={shape.face} fill={`url(#left-peak-face-${peak})`} />
        <path d={shape.ridge} fill={ridge} opacity={isNight ? 0.55 : 0.28} />
      </svg>
    </div>
  );
}
