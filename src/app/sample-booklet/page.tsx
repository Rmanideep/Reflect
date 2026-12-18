"use client";

import { useState } from "react";
import { Printer } from "lucide-react";
import { WorkspaceShell } from "@/components/WorkspaceShell";

function A4Sheet({
  pageNumber,
  heading,
  topSlot,
  children,
  isLast = false,
}: {
  pageNumber: number;
  heading: string;
  topSlot?: React.ReactNode;
  children: React.ReactNode;
  isLast?: boolean;
}) {
  return (
    <section
      className={`mx-auto flex w-full max-w-[210mm] flex-col border border-hairline bg-white p-[14mm] text-[#0A0A0A] min-h-[297mm] print:h-[297mm] print:min-h-0 print:max-w-none print:border-0 print:p-[14mm] ${
        isLast ? "" : "print:break-after-page"
      }`}
    >
      {topSlot}
      <div className="relative mb-6 border-b border-neutral-300 pb-3 text-center">
        <h2 className="text-xs font-bold tracking-[0.14em] text-neutral-800 uppercase">
          {heading}
        </h2>
        <span className="absolute right-0 top-0 text-[11px] font-medium text-neutral-500">
          Page {pageNumber}
        </span>
      </div>
      <div className="flex flex-1 flex-col">{children}</div>
    </section>
  );
}

const SAMPLE_TAT: Record<number, string> = {
  1: "Arjun, a final-year civil engineering student, noticed waterlogging on his college approach road after heavy monsoon rains, causing traffic congestion. He surveyed the blocked storm drain with two classmates, coordinated with the campus maintenance supervisor, and organized a student volunteer team to clear debris and place warning markers. Within two hours, water drained smoothly and normal movement resumed.",
  2: "Meera, a community health intern, saw elderly residents struggling to read medicine dosages at a rural camp. She designed color-coded dosage cards, briefed local ASHA volunteers, and spent the afternoon verifying each patient's schedule. Follow-up errors dropped sharply over the next month.",
  12: "Kavya, a district sports coordinator, wanted to revive evening athletics training for local schoolgirls who lacked safe equipment. She mapped municipal ground timings, requested retired coaches to mentor twice a week, and arranged track gear through alumni contributions. Within three months, 45 girls joined regular training.",
};

const SAMPLE_WAT: Record<number, [string, string]> = {
  1: ["COURAGE", "Courage grows when facing challenges honestly."],
  2: ["TEAM", "A united team achieves targets ahead of schedule."],
  3: ["FEAR", "Preparation and calm focus overcome fear."],
  4: ["TABLE", "He organized his study notes neatly on the table."],
  5: ["RESPONSIBILITY", "Taking responsibility builds trust among peers."],
};

const SAMPLE_SRT: Record<number, string> = {
  1: "Pulled the emergency chain, alerted the guard, and used the coach extinguisher to douse the smoke.",
  2: "Calmed both teammates down, heard each point objectively, and reassigned tasks to finish on time.",
  3: "Booked an auto immediately, took a direct route, and reached the exam hall before entry closed.",
};

export default function SampleBookletPage() {
  const [viewMode, setViewMode] = useState<"sample" | "blank">("sample");

  const tatPages = [
    [1, 2],
    [3, 4],
    [5, 6],
    [7, 8],
    [9, 10],
    [11, 12],
  ];
  const watPages = [
    [1, 20],
    [21, 40],
    [41, 60],
  ];
  const srtPages = [
    [1, 15],
    [16, 30],
    [31, 45],
    [46, 60],
  ];
  const sdtSides = [
    {
      side: 1,
      items: [
        {
          title: "1. Parents' Opinion",
          sample:
            "My parents consider me dependable, punctual, and supportive in household responsibilities, though they occasionally advise me not to overcommit to too many activities at once.",
        },
        {
          title: "2. Teachers' / Employer's Opinion",
          sample:
            "My mentors view me as analytical, cooperative in group projects, and steady under deadlines, while encouraging me to speak up earlier during large discussions.",
        },
      ],
    },
    {
      side: 2,
      items: [
        {
          title: "3. Friends' / Colleagues' Opinion",
          sample:
            "Friends find me approachable, level-headed during disagreements, and willing to help with preparation, though sometimes overly strict about schedules.",
        },
        {
          title: "4. Self-Opinion",
          sample:
            "I see myself as consistent, practical, and eager to learn from feedback. My key strength is staying calm under pressure; I am actively improving my delegation skills.",
        },
      ],
    },
    {
      side: 3,
      items: [
        {
          title: "5. Qualities to Develop",
          sample:
            "I want to build greater fluency in public speaking, sharpen my physical endurance through regular distance running, and improve structured time-blocking.",
        },
      ],
    },
  ];

  let pageCounter = 0;

  return (
    <WorkspaceShell mainClassName="mx-auto w-full max-w-[210mm] flex-1 space-y-8 px-4 py-8 sm:px-0 print:max-w-none print:space-y-0 print:px-0 print:py-0">
      <style jsx global>{`
        @page {
          size: A4 portrait;
          margin: 0;
        }
      `}</style>
        {/* Top Controls (hidden when printing) */}
        <div className="flex flex-wrap items-center justify-end gap-4 border-b border-hairline pb-5 print:hidden">
          <div className="flex flex-wrap items-center gap-3">
            <div
              role="group"
              aria-label="Booklet view mode"
              className="inline-flex rounded-full border border-hairline bg-white/50 p-1"
            >
              <button
                type="button"
                onClick={() => setViewMode("sample")}
                className={`rounded-full px-3 py-1.5 text-xs font-medium transition-colors ${
                  viewMode === "sample"
                    ? "bg-accent text-white"
                    : "text-muted hover:text-ink"
                }`}
              >
                Sample Filled
              </button>
              <button
                type="button"
                onClick={() => setViewMode("blank")}
                className={`rounded-full px-3 py-1.5 text-xs font-medium transition-colors ${
                  viewMode === "blank"
                    ? "bg-accent text-white"
                    : "text-muted hover:text-ink"
                }`}
              >
                Blank Printable
              </button>
            </div>

            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-2 rounded-full bg-accent px-4 py-2 text-xs font-medium text-white transition-colors hover:bg-accent-hover"
            >
              <Printer className="h-3.5 w-3.5" />
              Print / Save as PDF
            </button>
          </div>
        </div>

        {/* PART I: TAT — Page 1 has Chest No. & Batch No. at top + Stories 1 & 2 below */}
        {tatPages.map((pair, pageIdx) => {
          pageCounter += 1;
          const isFirstPage = pageIdx === 0;
          return (
            <A4Sheet
              key={`tat-${pageIdx}`}
              pageNumber={pageCounter}
              heading="Thematic Apperception Test (TAT)"
              topSlot={
                isFirstPage ? (
                  <div className="mb-4 border border-neutral-400">
                    <div className="border-b border-neutral-400 py-2 text-center">
                      <h1 className="font-serif text-lg font-normal tracking-tight text-neutral-900">
                        Psychology Test Answer Book Dossier
                      </h1>
                    </div>
                    <div className="flex items-center justify-between px-5 py-2 text-xs">
                      <div>
                        <span className="font-semibold text-neutral-700">
                          Chest No.:
                        </span>{" "}
                        <span className="font-mono">
                          {viewMode === "sample" ? "14" : ""}
                        </span>
                      </div>
                      <div>
                        <span className="font-semibold text-neutral-700">
                          Batch No.:
                        </span>{" "}
                        <span className="font-mono">
                          {viewMode === "sample" ? "B-204" : ""}
                        </span>
                      </div>
                    </div>
                  </div>
                ) : undefined
              }
            >
              <div className="grid flex-1 grid-rows-2 gap-6">
                {pair.map((num) => (
                  <div
                    key={num}
                    className="flex flex-col border-b border-neutral-200 pb-4 last:border-b-0"
                  >
                    <p className="text-xs font-bold text-neutral-800">
                      {String(num).padStart(2, "0")}.
                      {num === 12 ? " (Blank Slide)" : ""}
                    </p>
                    {viewMode === "sample" && SAMPLE_TAT[num] && (
                      <p className="mt-2 text-xs leading-relaxed text-neutral-800">
                        {SAMPLE_TAT[num]}
                      </p>
                    )}
                  </div>
                ))}
              </div>
            </A4Sheet>
          );
        })}

        {/* PART II: WAT — 20 words equally spaced per A4 page (3 pages) */}
        {watPages.map(([start], pageIdx) => {
          pageCounter += 1;
          return (
            <A4Sheet
              key={`wat-${pageIdx}`}
              pageNumber={pageCounter}
              heading="Word Association Test (WAT)"
            >
              <div className="flex flex-1 flex-col justify-between">
                {Array.from({ length: 20 }, (_, i) => start + i).map((num) => {
                  const sample = SAMPLE_WAT[num];
                  return (
                    <div key={num} className="flex items-baseline gap-3 text-xs">
                      <span className="w-7 font-mono font-semibold text-neutral-700">
                        {String(num).padStart(2, "0")}.
                      </span>
                      {viewMode === "sample" && sample ? (
                        <span>
                          <strong className="mr-2">{sample[0]}:</strong>
                          {sample[1]}
                        </span>
                      ) : (
                        <span className="flex-1" />
                      )}
                    </div>
                  );
                })}
              </div>
            </A4Sheet>
          );
        })}

        {/* PART III: SRT — 15 reactions equally spaced per A4 page (4 pages) */}
        {srtPages.map(([start], pageIdx) => {
          pageCounter += 1;
          return (
            <A4Sheet
              key={`srt-${pageIdx}`}
              pageNumber={pageCounter}
              heading="Situation Reaction Test (SRT)"
            >
              <div className="flex flex-1 flex-col justify-between">
                {Array.from({ length: 15 }, (_, i) => start + i).map((num) => (
                  <div key={num} className="flex items-baseline gap-3 text-xs">
                    <span className="w-7 font-mono font-semibold text-neutral-700">
                      {String(num).padStart(2, "0")}.
                    </span>
                    {viewMode === "sample" && SAMPLE_SRT[num] ? (
                      <span className="text-neutral-800">{SAMPLE_SRT[num]}</span>
                    ) : (
                      <span className="flex-1" />
                    )}
                  </div>
                ))}
              </div>
            </A4Sheet>
          );
        })}

        {/* PART IV: SDT — 3 sides of A4 paper */}
        {sdtSides.map((sideObj, idx) => {
          pageCounter += 1;
          const isLast = idx === sdtSides.length - 1;
          return (
            <A4Sheet
              key={`sdt-${sideObj.side}`}
              pageNumber={pageCounter}
              heading="Self Description Test (SDT)"
              isLast={isLast}
            >
              <div
                className={`grid flex-1 gap-6 ${
                  sideObj.items.length === 2 ? "grid-rows-2" : "grid-rows-1"
                }`}
              >
                {sideObj.items.map((item) => (
                  <div
                    key={item.title}
                    className="flex flex-col border-b border-neutral-200 pb-4 last:border-b-0"
                  >
                    <p className="text-xs font-bold text-neutral-800">
                      {item.title}
                    </p>
                    {viewMode === "sample" && (
                      <p className="mt-2 text-xs leading-relaxed text-neutral-800">
                        {item.sample}
                      </p>
                    )}
                  </div>
                ))}
              </div>

              {isLast && (
                <div className="pt-6 text-center">
                  <p className="text-xs font-semibold tracking-[0.2em] text-neutral-600 uppercase">
                    End of Booklet
                  </p>
                </div>
              )}
            </A4Sheet>
          );
        })}
    </WorkspaceShell>
  );
}
