"use client";

import Link from "next/link";
import { ArrowRight, Map, Mic, Users } from "lucide-react";
import { WorkspaceShell } from "@/components/WorkspaceShell";

const GTO_MODULES = [
  {
    title: "Lecturette",
    description:
      "50 authentic 4-topic SSB cards plus custom sets. Reveal a card, prepare for 3 minutes, speak for 3 minutes, and track your delivery.",
    href: "/lecturette",
    icon: Mic,
    status: "active" as const,
  },
  {
    title: "Group Discussion (GD)",
    description:
      "Structured group discussion topics with reasoned lead-ins, counter-points, and calm participation drills.",
    href: null,
    icon: Users,
    status: "soon" as const,
  },
  {
    title: "Group Planning Exercise (GPE)",
    description:
      "Realistic map-based emergencies with prioritized time, distance, and resource planning.",
    href: null,
    icon: Map,
    status: "soon" as const,
  },
];

export default function GtoHubPage() {
  return (
    <WorkspaceShell mainClassName="mx-auto w-full max-w-5xl flex-1 px-5 py-8 sm:px-8 sm:py-10">
      <div className="animate-fade-up space-y-8">
        <section className="glass rounded-[1.75rem] p-7 sm:p-9">
          <h1 className="type-page text-ink">GTO Practice</h1>
          <p className="mt-2.5 max-w-xl text-[15px] leading-relaxed text-muted">
            Practice outdoor group-testing tasks with real SSB formats and timing.
          </p>
        </section>

        <section className="grid grid-cols-1 gap-6 md:grid-cols-3">
          {GTO_MODULES.map(({ title, description, href, icon: Icon, status }) => {
            const active = status === "active" && href;
            return (
              <div
                key={title}
                className={`flex flex-col justify-between rounded-[1.75rem] p-7 transition-all duration-200 ${
                  active
                    ? "glass hover:-translate-y-0.5 hover:shadow-md"
                    : "glass opacity-75"
                }`}
              >
                <div>
                  <div className="flex items-center justify-between">
                    <span
                      className={`flex h-11 w-11 items-center justify-center rounded-2xl ${
                        active
                          ? "bg-accent text-white"
                          : "bg-white/70 text-muted"
                      }`}
                    >
                      <Icon className="h-5 w-5" strokeWidth={1.75} />
                    </span>
                    {!active && (
                      <span className="rounded-full bg-white/70 px-2.5 py-1 text-xs font-medium text-muted">
                        Soon
                      </span>
                    )}
                  </div>

                  <h2 className="mt-5 font-serif text-2xl font-normal tracking-tight text-ink">
                    {title}
                  </h2>
                  <p className="mt-2.5 text-sm leading-relaxed text-muted">
                    {description}
                  </p>
                </div>

                <div className="mt-7">
                  {active ? (
                    <Link href={href} className="btn-primary w-full">
                      Start Lecturette
                      <ArrowRight className="h-4 w-4" strokeWidth={1.75} />
                    </Link>
                  ) : (
                    <span className="btn-secondary w-full cursor-default opacity-70">
                      Coming soon
                    </span>
                  )}
                </div>
              </div>
            );
          })}
        </section>
      </div>
    </WorkspaceShell>
  );
}
