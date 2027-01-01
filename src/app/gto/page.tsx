"use client";

import Link from "next/link";
import { Mic } from "lucide-react";
import { WorkspaceShell } from "@/components/WorkspaceShell";

export default function GtoHubPage() {
  return (
    <WorkspaceShell mainClassName="mx-auto w-full max-w-5xl flex-1 px-5 pt-8 pb-24 sm:px-8 sm:pt-10 lg:pb-10">
      <div className="animate-fade-up space-y-8">
        <section className="glass rounded-[1.75rem] p-7 sm:p-9">
          <h1 className="type-page text-ink">GTO Practice</h1>
          <p className="mt-2.5 max-w-xl text-[15px] leading-relaxed text-muted">
            Practise Lecturette with real SSB cards, 3 minutes of preparation, and 3 minutes of speaking.
          </p>
        </section>

        <section className="max-w-xl">
          <div className="glass flex flex-col justify-between rounded-[1.75rem] p-7 transition-all duration-200 hover:-translate-y-0.5 hover:shadow-md">
            <div>
              <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-accent text-white">
                <Mic className="h-5 w-5" strokeWidth={1.75} />
              </span>
              <h2 className="mt-5 font-serif text-2xl font-normal tracking-tight text-ink">
                Lecturette
              </h2>
              <p className="mt-2.5 text-sm leading-relaxed text-muted">
                50 authentic 4-topic SSB cards plus custom sets. Reveal a card, prepare for 3 minutes,
                speak for 3 minutes, then speak the same topic again and compare the second take.
              </p>
            </div>
            <div className="mt-7">
              <Link href="/lecturette" className="btn-primary w-full">
                Start Lecturette
              </Link>
            </div>
          </div>
        </section>
      </div>
    </WorkspaceShell>
  );
}
