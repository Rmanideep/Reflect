"use client";

import React from "react";

export interface VisualSpec {
  kind:
    | "arrow"
    | "dots"
    | "polygon"
    | "glyph"
    | "glyph_str"
    | "mirror_bar"
    | "water_bar"
    | "corner_dot"
    | "die"
    | "cube_net"
    | "paper_punch"
    | "compound"
    | "poly_dots"
    | "clock_face";
  angle?: number;
  count?: number;
  shape?: "circle" | "square";
  sides?: number;
  filled?: boolean;
  rot?: number;
  char?: string;
  text?: string;
  flipX?: boolean;
  flipY?: boolean;
  corner?: number;
  front?: string;
  top?: string;
  right?: string;
  faces?: string[];
  holes?: number[][];
  folded?: boolean;
  hour?: number;
  minute?: number;
}

function polygonPoints(sides: number, cx: number, cy: number, r: number, rotDeg = 0): string {
  const pts: string[] = [];
  const offset = (-90 + rotDeg) * (Math.PI / 180);
  for (let i = 0; i < sides; i += 1) {
    const theta = offset + (2 * Math.PI * i) / sides;
    pts.push(`${(cx + r * Math.cos(theta)).toFixed(1)},${(cy + r * Math.sin(theta)).toFixed(1)}`);
  }
  return pts.join(" ");
}

function dotCoords(count: number, scale = 1, offset = 0): Array<[number, number]> {
  const map: Record<number, Array<[number, number]>> = {
    1: [[32, 32]],
    2: [[22, 32], [42, 32]],
    3: [[32, 20], [20, 42], [44, 42]],
    4: [[22, 22], [42, 22], [22, 42], [42, 42]],
    5: [[20, 20], [44, 20], [32, 32], [20, 44], [44, 44]],
    6: [[22, 18], [42, 18], [22, 32], [42, 32], [22, 46], [42, 46]],
    7: [[20, 18], [44, 18], [20, 32], [32, 32], [44, 32], [20, 46], [44, 46]],
    8: [[18, 18], [32, 18], [46, 18], [18, 32], [46, 32], [18, 46], [32, 46], [46, 46]],
    9: [[18, 18], [32, 18], [46, 18], [18, 32], [32, 32], [46, 32], [18, 46], [32, 46], [46, 46]],
    10: [[16, 18], [28, 18], [40, 18], [50, 18], [22, 32], [42, 32], [16, 46], [28, 46], [40, 46], [50, 46]],
    11: [[16, 16], [28, 16], [40, 16], [50, 16], [20, 32], [32, 32], [44, 32], [16, 48], [28, 48], [40, 48], [50, 48]],
  };
  const base = map[Math.min(11, Math.max(1, count))] || map[1];
  if (scale === 1 && offset === 0) return base;
  return base.map(([x, y]) => [32 + (x - 32) * scale + offset, 32 + (y - 32) * scale + offset]);
}

const CORNERS: Array<[number, number]> = [
  [14, 14],
  [50, 14],
  [50, 50],
  [14, 50],
];

export function NonVerbalSvg({
  spec,
  size = 64,
  className = "",
}: {
  spec: VisualSpec;
  size?: number;
  className?: string;
}) {
  if (spec.kind === "mirror_bar") {
    return (
      <svg width={20} height={size} viewBox="0 0 20 64" className={className} aria-label="Mirror line">
        <line x1="10" y1="6" x2="10" y2="58" stroke="currentColor" strokeWidth="2" strokeDasharray="4 3" />
      </svg>
    );
  }

  if (spec.kind === "water_bar") {
    return (
      <svg width={size} height={18} viewBox="0 0 64 18" className={className} aria-label="Water line">
        <line x1="4" y1="9" x2="60" y2="9" stroke="currentColor" strokeWidth="2" strokeDasharray="4 3" />
      </svg>
    );
  }

  if (spec.kind === "glyph_str") {
    const text = spec.text || "F2";
    const width = Math.max(size, Math.round(size * 1.45));
    const step = 80 / Math.max(1, text.length);
    return (
      <svg
        width={width}
        height={size}
        viewBox="0 0 96 64"
        className={className}
        aria-hidden="true"
      >
        <rect
          x="2"
          y="2"
          width="92"
          height="60"
          rx="8"
          fill="none"
          stroke="currentColor"
          strokeOpacity="0.22"
          strokeWidth="1.5"
        />
        {text.split("").map((ch, idx) => {
          const cx = 8 + step * idx + step / 2;
          return (
            <g
              key={`${ch}-${idx}`}
              transform={`translate(${cx} 32) scale(${spec.flipX ? -1 : 1} ${spec.flipY ? -1 : 1}) translate(${-cx} -32)`}
            >
              <text
                x={cx}
                y="41"
                textAnchor="middle"
                fontSize="26"
                fontWeight="700"
                fontFamily="Georgia, serif"
                fill="currentColor"
              >
                {ch}
              </text>
            </g>
          );
        })}
      </svg>
    );
  }

  if (spec.kind === "die") {
    return (
      <svg
        width={Math.round(size * 1.1)}
        height={Math.round(size * 1.1)}
        viewBox="0 0 72 72"
        className={className}
        aria-hidden="true"
      >
        {/* Top face */}
        <polygon
          points="36,8 62,22 36,36 10,22"
          fill="currentColor"
          fillOpacity="0.06"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinejoin="round"
        />
        {/* Front-left face */}
        <polygon
          points="10,22 36,36 36,64 10,50"
          fill="currentColor"
          fillOpacity="0.14"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinejoin="round"
        />
        {/* Right face */}
        <polygon
          points="62,22 36,36 36,64 62,50"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinejoin="round"
        />
        <text x="36" y="27" textAnchor="middle" fontSize="14" fontWeight="700" fill="currentColor">
          {spec.top}
        </text>
        <text x="23" y="48" textAnchor="middle" fontSize="15" fontWeight="700" fill="currentColor">
          {spec.front}
        </text>
        <text x="49" y="48" textAnchor="middle" fontSize="15" fontWeight="700" fill="currentColor">
          {spec.right}
        </text>
      </svg>
    );
  }

  if (spec.kind === "cube_net") {
    const f = spec.faces || ["1", "2", "3", "4", "5", "6"];
    // Vertical cross cells: (col, row, label)
    const cells: Array<[number, number, string]> = [
      [1, 0, f[0]],
      [0, 1, f[1]],
      [1, 1, f[2]],
      [2, 1, f[3]],
      [1, 2, f[4]],
      [1, 3, f[5]],
    ];
    const cell = 20;
    const ox = 16;
    const oy = 8;
    return (
      <svg
        width={Math.round(size * 1.4)}
        height={Math.round(size * 1.5)}
        viewBox="0 0 92 96"
        className={className}
        aria-hidden="true"
      >
        {cells.map(([col, row, label], idx) => (
          <g key={idx}>
            <rect
              x={ox + col * cell}
              y={oy + row * cell}
              width={cell}
              height={cell}
              fill="currentColor"
              fillOpacity="0.06"
              stroke="currentColor"
              strokeWidth="1.6"
            />
            <text
              x={ox + col * cell + cell / 2}
              y={oy + row * cell + cell / 2 + 4}
              textAnchor="middle"
              fontSize="11"
              fontWeight="700"
              fill="currentColor"
            >
              {label}
            </text>
          </g>
        ))}
      </svg>
    );
  }

  if (spec.kind === "paper_punch") {
    const holes = spec.holes || [];
    const coord = (i: number) => 14 + i * 12;
    return (
      <svg
        width={size}
        height={size}
        viewBox="0 0 64 64"
        className={className}
        aria-hidden="true"
      >
        <rect
          x="6"
          y="6"
          width="52"
          height="52"
          rx="4"
          fill="currentColor"
          fillOpacity="0.04"
          stroke="currentColor"
          strokeWidth="1.8"
        />
        <line x1="32" y1="6" x2="32" y2="58" stroke="currentColor" strokeOpacity="0.35" strokeWidth="1.2" strokeDasharray="3 3" />
        <line x1="6" y1="32" x2="58" y2="32" stroke="currentColor" strokeOpacity="0.35" strokeWidth="1.2" strokeDasharray="3 3" />
        {spec.folded && (
          <rect
            x="6"
            y="6"
            width="26"
            height="26"
            fill="currentColor"
            fillOpacity="0.14"
            stroke="currentColor"
            strokeWidth="1.5"
          />
        )}
        {holes.map(([gx, gy], idx) => (
          <circle
            key={idx}
            cx={coord(gx)}
            cy={coord(gy)}
            r="3.6"
            fill="currentColor"
          />
        ))}
      </svg>
    );
  }

  if (spec.kind === "clock_face") {
    const h = spec.hour ?? 3;
    const m = spec.minute ?? 0;
    const minuteAngle = m * 6;
    const hourAngle = (h % 12) * 30 + m * 0.5;
    return (
      <svg
        width={Math.round(size * 1.1)}
        height={Math.round(size * 1.1)}
        viewBox="0 0 64 64"
        className={className}
        aria-hidden="true"
      >
        <circle cx="32" cy="32" r="26" fill="none" stroke="currentColor" strokeWidth="2.2" />
        {Array.from({ length: 12 }).map((_, i) => {
          const ang = (i * 30 - 90) * (Math.PI / 180);
          const x1 = 32 + 21 * Math.cos(ang);
          const y1 = 32 + 21 * Math.sin(ang);
          const x2 = 32 + 25 * Math.cos(ang);
          const y2 = 32 + 25 * Math.sin(ang);
          return (
            <line
              key={i}
              x1={x1.toFixed(1)}
              y1={y1.toFixed(1)}
              x2={x2.toFixed(1)}
              y2={y2.toFixed(1)}
              stroke="currentColor"
              strokeWidth={i % 3 === 0 ? "2" : "1"}
            />
          );
        })}
        <g transform={`rotate(${hourAngle} 32 32)`}>
          <line x1="32" y1="32" x2="32" y2="19" stroke="currentColor" strokeWidth="2.8" strokeLinecap="round" />
        </g>
        <g transform={`rotate(${minuteAngle} 32 32)`}>
          <line x1="32" y1="32" x2="32" y2="13" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
        </g>
        <circle cx="32" cy="32" r="2.2" fill="currentColor" />
      </svg>
    );
  }

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 64 64"
      className={className}
      aria-hidden="true"
    >
      <rect
        x="2"
        y="2"
        width="60"
        height="60"
        rx="8"
        fill="none"
        stroke="currentColor"
        strokeOpacity="0.22"
        strokeWidth="1.5"
      />
      {spec.kind === "arrow" && (
        <g transform={`rotate(${spec.angle || 0} 32 32)`}>
          <line x1="32" y1="50" x2="32" y2="16" stroke="currentColor" strokeWidth="3.2" strokeLinecap="round" />
          <polygon points="32,11 23,23 41,23" fill="currentColor" />
        </g>
      )}
      {spec.kind === "compound" && (
        <>
          <g transform={`rotate(${spec.angle || 0} 32 32)`}>
            <line x1="32" y1="45" x2="32" y2="20" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" />
            <polygon points="32,16 26,25 38,25" fill="currentColor" />
          </g>
          {(() => {
            const [cx, cy] = CORNERS[(spec.corner || 0) % 4];
            return <circle cx={cx} cy={cy} r="4.2" fill="currentColor" />;
          })()}
        </>
      )}
      {spec.kind === "dots" &&
        dotCoords(spec.count || 1).map(([x, y], i) =>
          spec.shape === "square" ? (
            <rect key={i} x={x - 3.5} y={y - 3.5} width="7" height="7" rx="1" fill="currentColor" />
          ) : (
            <circle key={i} cx={x} cy={y} r="3.8" fill="currentColor" />
          ),
        )}
      {spec.kind === "polygon" && (
        <polygon
          points={polygonPoints(spec.sides || 4, 32, 32, 20, spec.rot || 0)}
          fill={spec.filled ? "currentColor" : "none"}
          stroke="currentColor"
          strokeWidth="2.5"
          strokeLinejoin="round"
        />
      )}
      {spec.kind === "poly_dots" && (
        <>
          <polygon
            points={polygonPoints(spec.sides || 4, 32, 32, 23, 0)}
            fill="none"
            stroke="currentColor"
            strokeWidth="2.2"
            strokeLinejoin="round"
          />
          {dotCoords(spec.count || 1, 0.56).map(([x, y], i) => (
            <circle key={i} cx={x} cy={y} r="2.7" fill="currentColor" />
          ))}
        </>
      )}
      {spec.kind === "glyph" && (
        <g
          transform={`translate(32 32) rotate(${spec.rot || 0}) scale(${spec.flipX ? -1 : 1} ${spec.flipY ? -1 : 1}) translate(-32 -32)`}
        >
          <text
            x="32"
            y="43"
            textAnchor="middle"
            fontSize="36"
            fontWeight="700"
            fontFamily="Georgia, serif"
            fill="currentColor"
          >
            {spec.char || "F"}
          </text>
        </g>
      )}
      {spec.kind === "corner_dot" && (
        <>
          <rect x="14" y="14" width="36" height="36" fill="none" stroke="currentColor" strokeWidth="1.8" />
          {(() => {
            const [cx, cy] = CORNERS[(spec.corner || 0) % 4];
            const inset = (v: number) => (v < 32 ? v + 7 : v - 7);
            return <circle cx={inset(cx)} cy={inset(cy)} r="4.5" fill="currentColor" />;
          })()}
        </>
      )}
    </svg>
  );
}
