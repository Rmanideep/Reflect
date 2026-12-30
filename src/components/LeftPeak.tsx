export type LeftPeakId = "a" | "b" | "c" | "d";

const PEAKS: Record<
  LeftPeakId,
  {
    body: string;
    face: string;
    shade: string;
    ridge: string;
    spur: string;
    ledges?: string[];
    cracks?: string[];
  }
> = {
  // One-sided hanging cliff: left wall cut by the screen, summit level with the lower headline
  a: {
    body: "M0 520 L0 130 L118 130 L126 136 L148 178 L166 182 L170 192 L178 198 L214 262 L238 268 L244 280 L254 286 L292 356 L334 424 L400 520 Z",
    face: "M0 130 L118 130 L112 520 L0 520 Z",
    shade: "M118 130 L126 136 L148 178 L166 182 L170 192 L178 198 L214 262 L238 268 L244 280 L254 286 L292 356 L334 424 L400 520 L112 520 Z",
    ridge: "M72 130 L118 130 L126 136 L72 136 Z",
    spur: "M0 520 L0 492 L80 478 L170 490 L260 476 L340 494 L400 520 Z",
    cracks: [
      "M104 142 L132 236 L168 340 L214 448",
      "M86 214 L118 328 L158 438",
      "M142 278 L176 388 L222 478",
    ],
  },
  // Matterhorn horn: sharp point, steep ridges, flared base
  b: {
    body: "M0 520 L0 404 L28 348 L58 286 L90 220 L118 154 L142 92 L158 36 L176 88 L198 154 L226 226 L258 304 L298 382 L348 452 L404 520 Z",
    face: "M0 404 L28 348 L58 286 L90 220 L118 154 L142 92 L158 36 L168 520 L0 520 Z",
    shade: "M158 36 L176 88 L198 154 L226 226 L258 304 L298 382 L348 452 L404 520 L168 520 Z",
    ridge: "M142 92 L158 36 L176 88 L164 104 L152 78 Z",
    spur: "M0 520 L0 452 L72 418 L148 444 L230 412 L318 448 L404 520 Z",
  },
  // Machapuchare fishtail: twin summit, massive lower slopes
  c: {
    body: "M0 520 L0 400 L26 344 L56 286 L88 226 L118 164 L142 108 L156 62 L172 108 L188 148 L206 96 L222 48 L240 104 L262 168 L292 236 L326 310 L364 384 L408 456 L456 520 Z",
    face: "M0 400 L26 344 L56 286 L88 226 L118 164 L142 108 L156 62 L168 520 L0 520 Z",
    shade: "M222 48 L240 104 L262 168 L292 236 L326 310 L364 384 L408 456 L456 520 L188 520 L188 148 L206 96 Z",
    ridge: "M142 108 L156 62 L172 108 L188 148 L206 96 L222 48 L208 78 L188 118 L168 92 Z",
    spur: "M0 520 L0 450 L78 416 L160 442 L248 410 L340 446 L456 520 Z",
  },
  // Himalayan shoulder wall: lower left ridge rising to a thin summit
  d: {
    body: "M0 520 L0 418 L34 372 L78 338 L124 312 L158 268 L184 214 L206 156 L222 98 L236 42 L254 96 L272 156 L296 222 L326 292 L362 362 L406 430 L456 520 Z",
    face: "M0 418 L34 372 L78 338 L124 312 L158 268 L184 214 L206 156 L222 98 L236 42 L214 520 L0 520 Z",
    shade: "M236 42 L254 96 L272 156 L296 222 L326 292 L362 362 L406 430 L456 520 L214 520 Z",
    ridge: "M222 98 L236 42 L254 96 L242 112 L228 78 Z",
    spur: "M0 520 L0 456 L70 424 L142 448 L220 418 L308 450 L456 520 Z",
    ledges: ["M124 312 L158 268 L184 214 L162 248 L128 286 Z"],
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
  const face = body;
  const shade = body;
  const ridge = body;
  const topOpacity = isCliff ? (isNight ? "0.98" : "0.96") : isNight ? "0.98" : "0.88";
  const midOpacity = isCliff ? (isNight ? "0.96" : "0.92") : isNight ? "0.9" : "0.64";
  const fadeOpacity = isCliff ? (isNight ? "0.9" : "0.78") : isNight ? "0.38" : "0.18";
  const baseOpacity = isCliff ? (isNight ? "0.42" : "0.28") : isNight ? "0.38" : "0.18";

  return (
    <div
      aria-hidden="true"
      className={
        isCliff
          ? "pointer-events-none absolute bottom-10 left-0 z-[1] h-[23rem] w-[58%] max-w-[22rem] sm:bottom-12 sm:h-[34rem] sm:w-[34%] sm:max-w-[26rem]"
          : "pointer-events-none absolute bottom-10 left-0 z-[1] h-[22rem] w-[64%] max-w-[24rem] sm:bottom-12 sm:h-[33rem] sm:w-[36%] sm:max-w-[28rem]"
      }
    >
      <svg
        viewBox={isCliff ? "0 0 400 520" : "0 0 460 520"}
        preserveAspectRatio="xMinYMax meet"
        className="h-full w-full overflow-visible"
      >
        <defs>
          <linearGradient id={`left-peak-body-${peak}`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={body} stopOpacity={topOpacity} />
            <stop offset={isCliff ? "58%" : "62%"} stopColor={body} stopOpacity={midOpacity} />
            {isCliff && (
              <stop offset="78%" stopColor={body} stopOpacity={fadeOpacity} />
            )}
            <stop offset="100%" stopColor={body} stopOpacity={baseOpacity} />
          </linearGradient>
          <linearGradient id={`left-peak-face-${peak}`} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor={face} stopOpacity={isCliff ? (isNight ? "0.98" : "0.96") : isNight ? "0.94" : "0.72"} />
            <stop offset="100%" stopColor={face} stopOpacity={isCliff ? (isNight ? "0.9" : "0.82") : isNight ? "0.62" : "0.28"} />
          </linearGradient>
          <linearGradient id={`left-peak-shade-${peak}`} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor={shade} stopOpacity={isCliff ? (isNight ? "0.98" : "0.94") : isNight ? "0.78" : "0.52"} />
            <stop offset="100%" stopColor={shade} stopOpacity={isCliff ? (isNight ? "0.88" : "0.8") : isNight ? "0.42" : "0.16"} />
          </linearGradient>
          <linearGradient id={`left-peak-spur-${peak}`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={body} stopOpacity={isCliff ? (isNight ? "0.7" : "0.55") : isNight ? "0.72" : "0.4"} />
            <stop offset="100%" stopColor={body} stopOpacity="0" />
          </linearGradient>
        </defs>
        <path d={shape.body} fill={`url(#left-peak-body-${peak})`} />
        <path d={shape.face} fill={`url(#left-peak-face-${peak})`} />
        <path d={shape.shade} fill={`url(#left-peak-shade-${peak})`} />
        <path d={shape.spur} fill={`url(#left-peak-spur-${peak})`} />
        <path d={shape.ridge} fill={ridge} opacity={isCliff ? (isNight ? 0.98 : 0.96) : isNight ? 0.72 : 0.46} />
        {shape.ledges?.map((ledge) => (
          <path
            key={ledge}
            d={ledge}
            fill={ridge}
            opacity={isCliff ? (isNight ? 0.98 : 0.94) : isNight ? 0.55 : 0.36}
          />
        ))}
        {shape.cracks?.map((crack) => (
          <path
            key={crack}
            d={crack}
            fill="none"
            stroke={isNight ? "#06100c" : "#0d180f"}
            strokeWidth="1.6"
            opacity={isCliff ? (isNight ? 0.7 : 0.45) : isNight ? 0.45 : 0.28}
          />
        ))}
      </svg>
    </div>
  );
}
