"use client";

import Link from "next/link";
import { WorkspaceShell } from "@/components/WorkspaceShell";

export default function ScreeningPage() {
  return (
    <WorkspaceShell>
      <div className="mx-auto max-w-4xl space-y-6 py-4">
        <h1 className="font-serif text-3xl font-normal tracking-tight text-ink">
          Screening
        </h1>

        <div className="grid gap-5 md:grid-cols-2">
          <Link
            href="/screening/ppdt"
            className="glass group flex flex-col justify-between rounded-2xl p-7 transition hover:bg-white/90"
          >
            <div>
              <h2 className="font-serif text-2xl font-normal text-ink">PPDT</h2>
              <p className="mt-1.5 text-sm text-muted">
                Observe a hazy picture briefly and write a practical story around it.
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
              <h2 className="font-serif text-2xl font-normal text-ink">OIR</h2>
              <p className="mt-1.5 text-sm text-muted">
                Timed verbal and non-verbal reasoning test.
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
