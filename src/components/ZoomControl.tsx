"use client";

import { useEffect, useState } from "react";
import { Minus, Plus } from "lucide-react";

const ZOOM_LEVELS = [0.8, 0.9, 1, 1.1, 1.25, 1.4, 1.6] as const;
const DEFAULT_IDX = ZOOM_LEVELS.indexOf(1);
const ZOOM_STORAGE_KEY = "reflect_report_zoom";

export function useReportZoom() {
  const [idx, setIdx] = useState<number>(DEFAULT_IDX);

  useEffect(() => {
    const saved = Number(window.localStorage.getItem(ZOOM_STORAGE_KEY));
    const found = ZOOM_LEVELS.findIndex((z) => z === saved);
    if (found >= 0) setIdx(found);
  }, []);

  function change(next: number) {
    const clamped = Math.min(ZOOM_LEVELS.length - 1, Math.max(0, next));
    setIdx(clamped);
    window.localStorage.setItem(ZOOM_STORAGE_KEY, String(ZOOM_LEVELS[clamped]));
  }

  return {
    zoom: ZOOM_LEVELS[idx],
    canZoomOut: idx > 0,
    canZoomIn: idx < ZOOM_LEVELS.length - 1,
    zoomOut: () => change(idx - 1),
    zoomIn: () => change(idx + 1),
    reset: () => change(DEFAULT_IDX),
  };
}

export function ZoomControl({ state }: { state: ReturnType<typeof useReportZoom> }) {
  const btn =
    "flex h-7 w-7 items-center justify-center rounded-full text-ink transition-colors hover:bg-subtle disabled:opacity-35 disabled:hover:bg-transparent";
  return (
    <div
      role="group"
      aria-label="Zoom"
      className="inline-flex items-center rounded-full border border-hairline bg-white/70 p-1 shadow-sm print:hidden"
    >
      <button type="button" aria-label="Zoom out" disabled={!state.canZoomOut} onClick={state.zoomOut} className={btn}>
        <Minus className="h-3.5 w-3.5" strokeWidth={2} />
      </button>
      <button
        type="button"
        aria-label="Reset zoom to 100%"
        title="Reset to 100%"
        onClick={state.reset}
        className="min-w-12 px-1 text-center font-mono text-[11px] font-semibold text-ink tabular-nums transition-colors hover:text-accent"
      >
        {Math.round(state.zoom * 100)}%
      </button>
      <button type="button" aria-label="Zoom in" disabled={!state.canZoomIn} onClick={state.zoomIn} className={btn}>
        <Plus className="h-3.5 w-3.5" strokeWidth={2} />
      </button>
    </div>
  );
}
