"use client";

import { useLayoutEffect, useState } from "react";
import { createPortal } from "react-dom";

type Position = { top?: number; bottom?: number; left?: number; right?: number };

export function AnchoredMenu({
  open,
  anchorRef,
  panelRef,
  label,
  placement = "below",
  children,
}: {
  open: boolean;
  anchorRef: React.RefObject<HTMLElement | null>;
  panelRef: React.RefObject<HTMLDivElement | null>;
  label: string;
  /** "above" opens upward, aligned to the anchor's left edge (for menus at the bottom of the screen). */
  placement?: "below" | "above";
  children: React.ReactNode;
}) {
  const [position, setPosition] = useState<Position | null>(null);

  useLayoutEffect(() => {
    if (!open) return;
    const anchor = anchorRef.current;
    if (!anchor) return;

    function place() {
      const current = anchorRef.current;
      if (!current) return;
      const rect = current.getBoundingClientRect();
      setPosition(
        placement === "above"
          ? { bottom: window.innerHeight - rect.top + 8, left: Math.max(12, rect.left) }
          : { top: rect.bottom + 8, right: Math.max(12, window.innerWidth - rect.right) },
      );
    }

    place();
    window.addEventListener("resize", place);
    window.addEventListener("scroll", place, true);
    return () => {
      window.removeEventListener("resize", place);
      window.removeEventListener("scroll", place, true);
    };
  }, [open, anchorRef, placement]);

  if (!open || !position || typeof document === "undefined") return null;

  return createPortal(
    <div
      ref={panelRef}
      role="menu"
      aria-label={label}
      style={position}
      className="fixed z-[70] w-52 overflow-hidden rounded-2xl border border-ink/10 bg-white py-1.5 shadow-lg"
    >
      {children}
    </div>,
    document.body,
  );
}
