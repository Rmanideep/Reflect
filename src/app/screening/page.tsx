"use client";

import Link from "next/link";
import { Brain, Image as ImageIcon } from "lucide-react";
import { WorkspaceShell } from "@/components/WorkspaceShell";

const SCREENING_MODULES = [
  {
    title: "PPDT",
    description:
      "Observe a hazy picture briefly and write a practical story around it.",
    href: "/screening/ppdt",
    icon: ImageIcon,
    cta: "Open PPDT",
  },
  {
    title: "OIR",
    description:
      "Timed verbal and non-verbal reasoning test.",
    href: "/screening/oir",
    icon: Brain,
    cta: "Open OIR",
  },
];

export default function ScreeningPage() {
  return (
    <WorkspaceShell mainClassName="mx-auto w-full max-w-5xl flex-1 px-5 pt-8 pb-24 sm:px-8 sm:pt-10 lg:pb-10">
      <div className="animate-fade-up space-y-8">
        <section className="glass rounded-[1.75rem] p-7 sm:p-9">
          <h1 className="type-page text-ink">Screening</h1>
          <p className="mt-2.5 max-w-xl text-[15px] leading-relaxed text-muted">
            Practice Stage-1 screening tests with real SSB formats and timing.
          </p>
        </section>

        <section className="grid grid-cols-1 gap-6 md:grid-cols-2">
          {SCREENING_MODULES.map(({ title, description, href, icon: Icon, cta }) => (
            <div
              key={title}
              className="glass flex flex-col justify-between rounded-[1.75rem] p-7 transition-all duration-200 hover:-translate-y-0.5 hover:shadow-md"
            >
              <div>
                <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-accent text-white">
                  <Icon className="h-5 w-5" strokeWidth={1.75} />
                </span>

                <h2 className="mt-5 font-serif text-2xl font-normal tracking-tight text-ink">
                  {title}
                </h2>
                <p className="mt-2.5 text-sm leading-relaxed text-muted">
                  {description}
                </p>
              </div>

              <div className="mt-7">
                <Link href={href} className="btn-primary w-full">
                  {cta}
                </Link>
              </div>
            </div>
          ))}
        </section>
      </div>
    </WorkspaceShell>
  );
}
