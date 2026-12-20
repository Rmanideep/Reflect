"use client";

import { useLayoutEffect, useState } from "react";
import { createPortal } from "react-dom";

export function AnchoredMenu({
  open,
  anchorRef,
  panelRef,
  label,
  children,
}: {
  open: boolean;
  anchorRef: React.RefObject<HTMLElement | null>;
  panelRef: React.RefObject<HTMLDivElement | null>;
  label: string;
  children: React.ReactNode;
}) {
  const [position, setPosition] = useState<{ top: number; right: number } | null>(
    null,
  );

  useLayoutEffect(() => {
    if (!open) return;
    const anchor = anchorRef.current;
    if (!anchor) return;

    function place() {
      const current = anchorRef.current;
      if (!current) return;
      const rect = current.getBoundingClientRect();
      setPosition({
        top: rect.bottom + 8,
        right: Math.max(12, window.innerWidth - rect.right),
      });
    }

    place();
    window.addEventListener("resize", place);
    window.addEventListener("scroll", place, true);
    return () => {
      window.removeEventListener("resize", place);
      window.removeEventListener("scroll", place, true);
    };
  }, [open, anchorRef]);

  if (!open || !position || typeof document === "undefined") return null;

  return createPortal(
    <div
      ref={panelRef}
      role="menu"
      aria-label={label}
      style={{ top: position.top, right: position.right }}
      className="fixed z-[70] w-52 overflow-hidden rounded-2xl border border-ink/10 bg-white py-1.5 shadow-lg"
    >
      {children}
    </div>,
    document.body,
  );
}
