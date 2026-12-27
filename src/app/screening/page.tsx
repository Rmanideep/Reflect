"use client";

import Link from "next/link";
import { WorkspaceShell } from "@/components/WorkspaceShell";

export default function ScreeningPage() {
  return (
    <WorkspaceShell>
      <div className="mx-auto max-w-4xl space-y-6 py-4">
        <header className="space-y-2">
          <h1 className="font-serif text-3xl font-normal tracking-tight text-ink">
            Screening
          </h1>
          <p className="max-w-[65ch] text-sm leading-relaxed text-muted">
            Practise both Stage-1 screening tests under realistic timing. Free to attempt; AI PPDT evaluation is included with Pro.
          </p>
        </header>

        <div className="grid gap-5 md:grid-cols-2">
          <Link
            href="/screening/ppdt"
            className="glass group flex flex-col justify-between rounded-2xl p-7 transition hover:bg-white/90"
          >
            <div>
              <p className="text-xs font-medium text-accent tabular-nums">
                30 sec view · 1 min box · 4 min story
              </p>
              <h2 className="mt-3 font-serif text-2xl font-normal text-ink">
                PPDT
              </h2>
              <p className="mt-2 text-sm leading-relaxed text-muted">
                Picture Perception &amp; Discussion Test using your profile&rsquo;s Male or Female picture bank, with a printable sample sheet before you start.
              </p>
            </div>
            <span className="mt-6 self-start rounded-full bg-accent px-5 py-2 text-xs font-medium text-white transition group-hover:bg-accent-hover">
              Open PPDT
            </span>
          </Link>

          <Link
            href="/screening/oir"
            className="glass group flex flex-col justify-between rounded-2xl p-7 transition hover:bg-white/90"
          >
            <div>
              <p className="text-xs font-medium text-accent tabular-nums">
                10 sets · 20 questions · 12 min each
              </p>
              <h2 className="mt-3 font-serif text-2xl font-normal text-ink">
                OIR
              </h2>
              <p className="mt-2 text-sm leading-relaxed text-muted">
                Officer Intelligence Rating practice across 10 timed reasoning sets with instant scoring, practice rating band, and step-by-step explanations.
              </p>
            </div>
            <span className="mt-6 self-start rounded-full bg-accent px-5 py-2 text-xs font-medium text-white transition group-hover:bg-accent-hover">
              Open OIR sets
            </span>
          </Link>
        </div>
      </div>
    </WorkspaceShell>
  );
}
