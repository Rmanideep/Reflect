export type LeftPeakId = "a" | "b" | "c" | "d";

export const LEFT_CLIFF_EDGE: ReadonlyArray<readonly [number, number]> = [
  [116, 130],
  [128, 150],
  [136, 188],
  [144, 226],
  [170, 234],
  [182, 268],
  [206, 276],
  [220, 314],
  [252, 328],
  [294, 366],
  [338, 412],
  [382, 460],
  [426, 520],
];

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
  // One-sided hanging cliff: thin hoist pad and stepped ledges for a harder climb
  a: {
    body: "M0 520 L0 164 L24 146 L52 130 L88 128 L116 130 L128 150 L136 188 L144 226 L170 234 L182 268 L206 276 L220 314 L252 328 L294 366 L338 412 L382 460 L426 520 Z",
    face: "M0 164 L24 146 L52 130 L88 128 L116 130 L110 520 L0 520 Z",
    shade: "M116 130 L128 150 L136 188 L144 226 L170 234 L182 268 L206 276 L220 314 L252 328 L286 366 L324 412 L362 460 L400 520 L110 520 Z",
    ridge: "M52 130 L88 128 L116 130 L110 138 L86 136 L54 138 Z",
    spur: "M0 520 L0 500 L400 520 Z",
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
  layer = "front",
}: {
  peak: LeftPeakId;
  isNight: boolean;
  layer?: "front" | "back";
}) {
  const shape = PEAKS[peak];
  const isCliff = peak === "a";
  const body = isNight ? "#091511" : "#162718";
  const face = isCliff ? body : isNight ? "#12241c" : "#1d3220";
  const shade = isCliff ? body : isNight ? "#07110d" : "#101c12";
  const ridge = isCliff ? body : isNight ? "#1a3328" : "#243828";
  const topOpacity = isCliff ? (isNight ? "0.98" : "0.58") : isNight ? "0.98" : "0.88";
  const midOpacity = isCliff ? (isNight ? "0.98" : "0.54") : isNight ? "0.9" : "0.64";
  const fadeOpacity = isCliff ? (isNight ? "0.86" : "0.24") : isNight ? "0.38" : "0.18";
  const baseOpacity = isCliff ? "0" : isNight ? "0.38" : "0.18";
  const showBack = isCliff && layer === "back";
  const showFront = layer !== "back";

  if (!showBack && !showFront) return null;

  return (
    <div
      aria-hidden="true"
      className={
        isCliff
          ? `pointer-events-none absolute bottom-10 left-0 h-[23rem] w-[58%] max-w-[22rem] overflow-visible sm:bottom-12 sm:h-[34rem] sm:w-[34%] sm:max-w-[26rem] ${showBack ? "z-0" : "z-[1]"}`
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
            <stop offset={isCliff ? "80%" : "62%"} stopColor={isCliff && isNight ? "#07100d" : body} stopOpacity={midOpacity} />
            {isCliff && (
              <stop offset="90%" stopColor={isNight ? "#07100d" : body} stopOpacity={fadeOpacity} />
            )}
            <stop offset="100%" stopColor={isCliff && isNight ? "#07100d" : body} stopOpacity={isCliff ? "0" : baseOpacity} />
          </linearGradient>
          {isCliff && (
            <>
              <linearGradient id={`left-peak-edge-${peak}`} x1="0" y1="0" x2="1" y2="0">
                <stop offset="0%" stopColor="#fff" />
                <stop offset="88%" stopColor="#fff" />
                <stop offset="100%" stopColor="#fff" stopOpacity="0" />
              </linearGradient>
              <mask id={`left-peak-mask-${peak}`} maskUnits="userSpaceOnUse">
                <rect x="0" y="0" width="430" height="520" fill={`url(#left-peak-edge-${peak})`} />
              </mask>
              <linearGradient id={`left-peak-behind-far-${peak}`} gradientUnits="userSpaceOnUse" x1="0" y1="280" x2="0" y2="520">
                <stop offset="0%" stopColor={isNight ? "#162d24" : "#1f3522"} stopOpacity={isNight ? "0.7" : "0.26"} />
                <stop offset="68%" stopColor={isNight ? "#0e1d17" : "#1f3522"} stopOpacity={isNight ? "0.4" : "0.13"} />
                <stop offset="100%" stopColor={isNight ? "#0a1612" : "#1f3522"} stopOpacity="0" />
              </linearGradient>
              <linearGradient id={`left-peak-behind-near-${peak}`} gradientUnits="userSpaceOnUse" x1="0" y1="320" x2="0" y2="520">
                <stop offset="0%" stopColor={isNight ? "#091511" : "#162718"} stopOpacity={isNight ? "0.86" : "0.42"} />
                <stop offset="66%" stopColor={isNight ? "#07100d" : "#162718"} stopOpacity={isNight ? "0.5" : "0.2"} />
                <stop offset="100%" stopColor={isNight ? "#07100d" : "#162718"} stopOpacity="0" />
              </linearGradient>
              <linearGradient id={`left-peak-behind-fade-${peak}`} gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="700" y2="0">
                <stop offset="0%" stopColor="#fff" />
                <stop offset="88%" stopColor="#fff" />
                <stop offset="100%" stopColor="#000" />
              </linearGradient>
              <mask id={`left-peak-behind-${peak}`} maskUnits="userSpaceOnUse">
                <rect x="0" y="0" width="700" height="520" fill={`url(#left-peak-behind-fade-${peak})`} />
                <path d={shape.body} fill="#000" />
              </mask>
            </>
          )}
          <linearGradient id={`left-peak-face-${peak}`} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor={face} stopOpacity={isNight ? "0.94" : "0.72"} />
            <stop offset="100%" stopColor={face} stopOpacity={isNight ? "0.62" : "0.28"} />
          </linearGradient>
          <linearGradient id={`left-peak-shade-${peak}`} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor={shade} stopOpacity={isNight ? "0.78" : "0.52"} />
            <stop offset="100%" stopColor={shade} stopOpacity={isNight ? "0.42" : "0.16"} />
          </linearGradient>
          <linearGradient id={`left-peak-spur-${peak}`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={body} stopOpacity={isNight ? "0.72" : "0.4"} />
            <stop offset="100%" stopColor={body} stopOpacity="0" />
          </linearGradient>
        </defs>
        {showBack && (
          <g mask={`url(#left-peak-behind-${peak})`}>
            <path
              d="M126 448 L126 400 L162 304 L208 332 L256 292 L302 328 L335 407 L425 431 L568 366 L568 372 L425 437 L335 413 L250 472 L155 454 Z"
              fill={`url(#left-peak-behind-far-${peak})`}
            />
            <path
              d="M143 470 L143 420 L172 350 L220 374 L270 338 L318 368 L380 428 L466 448 L621 382 L621 388 L466 454 L380 434 L229 492 L175 476 Z"
              fill={`url(#left-peak-behind-near-${peak})`}
            />
          </g>
        )}
        {showFront && (
          <path
            id={isCliff ? "left-peak-cliff-a" : undefined}
            d={shape.body}
            fill={`url(#left-peak-body-${peak})`}
            mask={isCliff ? `url(#left-peak-mask-${peak})` : undefined}
          />
        )}
        {!isCliff && <path d={shape.face} fill={`url(#left-peak-face-${peak})`} />}
        {!isCliff && <path d={shape.shade} fill={`url(#left-peak-shade-${peak})`} />}
        {!isCliff && <path d={shape.spur} fill={`url(#left-peak-spur-${peak})`} />}
        {!isCliff && <path d={shape.ridge} fill={ridge} opacity={isNight ? 0.72 : 0.46} />}
        {shape.ledges?.map((ledge) => (
          <path
            key={ledge}
            d={ledge}
            fill={isCliff ? body : ridge}
            opacity={isCliff ? (isNight ? 0.55 : 0.28) : isNight ? 0.55 : 0.36}
            mask={isCliff ? `url(#left-peak-mask-${peak})` : undefined}
          />
        ))}
        {shape.cracks?.map((crack) => (
          <path
            key={crack}
            d={crack}
            fill="none"
            stroke={isCliff ? (isNight ? "#07100d" : "#0f1c12") : shade}
            strokeWidth={isCliff ? 1.6 : 1.4}
            opacity={isCliff ? (isNight ? 0.5 : 0.34) : isNight ? 0.45 : 0.28}
            mask={isCliff ? `url(#left-peak-mask-${peak})` : undefined}
          />
        ))}
      </svg>
    </div>
  );
}
