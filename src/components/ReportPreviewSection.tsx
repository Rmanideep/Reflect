"use client";

import type { ReactNode } from "react";
import { AuthModalMode } from "@/components/AuthModal";
import { Reveal } from "@/components/Reveal";

function ReportChrome({
  title,
  subtitle,
  children,
  footer,
}: {
  title: string;
  subtitle: string;
  children: ReactNode;
  footer: ReactNode;
}) {
  return (
    <div className="overflow-hidden rounded-2xl border border-white/80 bg-white/94 shadow-[0_24px_64px_rgb(31_53_34_/_0.14),0_2px_8px_rgb(28_28_30_/_0.05)] backdrop-blur-md">
      <div className="bg-[#162718] px-6 py-4 text-[#f4f6f2]">
        <p className="text-sm font-medium">{title}</p>
        <p className="text-xs text-[#d7e3d0]/80">{subtitle}</p>
      </div>
      <div className="px-6 py-6 sm:px-7">{children}</div>
      <div className="border-t border-hairline bg-subtle/55 px-6 py-5 sm:px-7">{footer}</div>
    </div>
  );
}

function Mark({
  tone,
  children,
}: {
  tone: "green" | "yellow" | "red";
  children: ReactNode;
}) {
  const cls =
    tone === "green"
      ? "bg-[#c8efd4]/80"
      : tone === "yellow"
        ? "bg-[#f8e7a0]/80"
        : "bg-[#f6cccc]/80";
  return (
    <span className={`inline rounded px-1 py-0.5 ${cls}`}>{children}</span>
  );
}

export function ReportPreviewSection({
  onOpenAuth,
}: {
  onOpenAuth?: (mode: AuthModalMode) => void;
}) {
  return (
    <section id="report-preview" className="relative z-10 py-16 sm:py-20">
      <div className="section-shell">
        <Reveal>
          <div className="mx-auto max-w-2xl text-center">
            <h2 className="type-section text-ink">This is the report you get on Pro.</h2>
            <p className="type-lede mx-auto">
              Same marks as the full evaluation: practical, ordinary, needs work —
              quoted from what you wrote or said.
            </p>
          </div>
        </Reveal>

        <Reveal delay={80}>
          <div className="mt-10 grid grid-cols-1 items-start gap-6 lg:grid-cols-12">
            <div className="lg:col-span-7">
              <ReportChrome
                title="Sample WAT Review"
                subtitle="DELAY · your sentence, marked"
                footer={
                  <>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="text-sm font-medium text-ink">Power of Expression</p>
                      <span className="text-xs font-medium text-emerald-700">Practical</span>
                    </div>
                    <p className="mt-1.5 text-sm leading-relaxed text-muted">
                      Active, specific, and owned. Keep this shape on harder words.
                    </p>
                    <p className="mt-2.5 text-xs font-medium text-accent">
                      Matches the way you closed the TAT story
                    </p>
                  </>
                }
              >
                <p className="font-serif text-[1.08rem] leading-[1.75] text-ink">
                  <Mark tone="green">Early planning prevents last-minute delays.</Mark>
                </p>
                <p className="mt-4 font-serif text-[1.08rem] leading-[1.75] text-ink">
                  <Mark tone="red">Delay is bad.</Mark>
                </p>
                <div className="mt-5 flex flex-wrap gap-2">
                  <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-600/50 bg-[#c8efd4]/70 px-3 py-1 text-xs font-medium text-emerald-950">
                    <span className="h-2 w-2 rounded-full bg-emerald-600" />
                    Practical
                  </span>
                  <span className="inline-flex items-center gap-1.5 rounded-full border border-hairline bg-white px-3 py-1 text-xs font-medium text-muted">
                    <span className="h-2 w-2 rounded-full bg-red-600" />
                    Needs work
                  </span>
                </div>
              </ReportChrome>
            </div>

            <div className="flex flex-col gap-6 lg:col-span-5">
              <ReportChrome
                title="Sample SRT Review"
                subtitle="Transport failed on the way to the board"
                footer={
                  <>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="text-sm font-medium text-ink">Speed of Decision</p>
                      <span className="text-xs font-medium text-emerald-700">Practical</span>
                    </div>
                    <p className="mt-1.5 text-sm leading-relaxed text-muted">
                      You named the next step and who you told. That is what the
                      assessor is looking for.
                    </p>
                  </>
                }
              >
                <p className="font-serif text-[1.05rem] leading-[1.7] text-ink">
                  <Mark tone="green">
                    Arranged local transport and updated the coordinator.
                  </Mark>
                </p>
                <p className="mt-3 font-serif text-[1.05rem] leading-[1.7] text-ink">
                  <Mark tone="yellow">Waited for someone to decide.</Mark>
                </p>
              </ReportChrome>

              <ReportChrome
                title="Sample Lecturette Review"
                subtitle="Defence theme · the talk you gave"
                footer={
                  <>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="text-sm font-medium text-ink">Structure held</p>
                      <span className="text-xs font-medium text-amber-700">Ordinary</span>
                    </div>
                    <p className="mt-1.5 text-sm leading-relaxed text-muted">
                      Opening was clean. Fillers piled up in the last minute —
                      close on the point, then stop.
                    </p>
                  </>
                }
              >
                <p className="text-sm leading-relaxed text-ink">
                  Pace was steady.{" "}
                  <Mark tone="yellow">um, like, you know</Mark> clustered near
                  the close. The argument moved from problem to a clear last
                  line.
                </p>
              </ReportChrome>
            </div>
          </div>
        </Reveal>

        <Reveal delay={120}>
          <div className="mt-10 flex flex-col items-center gap-3 sm:flex-row sm:justify-center">
            {onOpenAuth ? (
              <button
                type="button"
                onClick={() => onOpenAuth("signup")}
                className="btn-primary min-h-12 px-7"
              >
                Get Pro
              </button>
            ) : (
              <a href="/signup" className="btn-primary min-h-12 px-7">
                Get Pro
              </a>
            )}
            <a href="#pricing" className="btn-secondary min-h-12 px-7">
              See what Pro includes
            </a>
          </div>
        </Reveal>
      </div>
    </section>
  );
}
