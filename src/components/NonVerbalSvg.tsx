"use client";

import React from "react";

export interface VisualSpec {
  kind: "arrow" | "dots" | "polygon" | "glyph" | "mirror_bar" | "corner_dot";
  angle?: number;
  count?: number;
  shape?: "circle" | "square";
  sides?: number;
  filled?: boolean;
  rot?: number;
  char?: string;
  flipX?: boolean;
  flipY?: boolean;
  corner?: number;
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

function dotCoords(count: number): Array<[number, number]> {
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
  return map[Math.min(11, Math.max(1, count))] || map[1];
}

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
            const corners: Array<[number, number]> = [
              [21, 21],
              [43, 21],
              [43, 43],
              [21, 43],
            ];
            const [cx, cy] = corners[(spec.corner || 0) % 4];
            return <circle cx={cx} cy={cy} r="4.5" fill="currentColor" />;
          })()}
        </>
      )}
    </svg>
  );
}
