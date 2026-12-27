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
                30 sec view · 5 min on paper · upload sheet
              </p>
              <h2 className="mt-3 font-serif text-2xl font-normal text-ink">
                PPDT
              </h2>
              <p className="mt-2 text-sm leading-relaxed text-muted">
                Full-screen Picture Perception &amp; Discussion Test using your profile&rsquo;s Male or Female bank. Write on paper, then upload your sheet for Pro AI evaluation.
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
                2 booklets · 100 MCQs · 34 min
              </p>
              <h2 className="mt-3 font-serif text-2xl font-normal text-ink">
                OIR
              </h2>
              <p className="mt-2 text-sm leading-relaxed text-muted">
                Standard two-booklet screening format run back-to-back: 50 Verbal MCQs (17 min) followed immediately by 50 Non-Verbal MCQs (17 min), +1 mark each, no negative marking.
              </p>
            </div>
            <span className="mt-6 self-start rounded-full bg-accent px-5 py-2 text-xs font-medium text-white transition group-hover:bg-accent-hover">
              Open OIR
            </span>
          </Link>
        </div>
      </div>
    </WorkspaceShell>
  );
}
