"use client";

import Link from "next/link";
import { WorkspaceShell } from "@/components/WorkspaceShell";

export default function ScreeningPage() {
  return (
    <WorkspaceShell>
      <div className="mx-auto max-w-4xl space-y-6 py-4">
        <div>
          <p className="text-[11px] font-medium uppercase tracking-[0.18em] text-muted">
            Stage 1
          </p>
          <h1 className="font-serif text-3xl font-normal text-ink">
            Screening
          </h1>
          <p className="mt-1.5 max-w-2xl text-sm text-muted">
            Practise both Stage-1 screening tests under realistic timing. Free to attempt; AI PPDT evaluation is available for Pro users.
          </p>
        </div>

        <div className="grid gap-5 md:grid-cols-2">
          <Link
            href="/screening/ppdt"
            className="glass group flex flex-col items-start rounded-[1.75rem] p-7 transition hover:border-[#162718]/30 hover:bg-white/90"
          >
            <span className="rounded-full bg-[#162718]/8 px-3 py-1 text-[11px] font-medium text-[#162718]">
              30s view · 1m box · 4m story
            </span>
            <h2 className="mt-4 font-serif text-2xl font-normal text-ink">
              PPDT
            </h2>
            <p className="mt-2 text-sm leading-relaxed text-muted">
              Picture Perception &amp; Discussion Test using the separate Male and Female picture banks. Draws a random picture every time you start, with a sample booklet for reference beforehand.
            </p>
            <span className="mt-6 rounded-full bg-[#162718] px-5 py-2 text-xs font-medium text-white transition group-hover:opacity-90">
              Open PPDT
            </span>
          </Link>

          <Link
            href="/screening/oir"
            className="glass group flex flex-col items-start rounded-[1.75rem] p-7 transition hover:border-[#162718]/30 hover:bg-white/90"
          >
            <span className="rounded-full bg-[#162718]/8 px-3 py-1 text-[11px] font-medium text-[#162718]">
              10 sets · 20 questions each
            </span>
            <h2 className="mt-4 font-serif text-2xl font-normal text-ink">
              OIR
            </h2>
            <p className="mt-2 text-sm leading-relaxed text-muted">
              Officer Intelligence Rating practice across 10 timed reasoning sets covering number series, coding, analogies, directions, blood relations, odd one out, and logic — with instant scoring and explanations.
            </p>
            <span className="mt-6 rounded-full bg-[#162718] px-5 py-2 text-xs font-medium text-white transition group-hover:opacity-90">
              Open OIR sets
            </span>
          </Link>
        </div>
      </div>
    </WorkspaceShell>
  );
}
