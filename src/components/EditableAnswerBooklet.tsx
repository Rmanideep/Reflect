"use client";

import React from "react";

type BookletTestCode = "TAT" | "WAT" | "SRT" | "SDT";

interface EditableAnswerBookletProps {
  bookletResponses: Record<BookletTestCode, Record<number, string>>;
  reviewFlags?: Partial<Record<BookletTestCode, Record<number, string>>>;
  onChangeItem: (test: BookletTestCode, itemNumber: number, value: string) => void;
  chestNo?: string;
  batchNo?: string;
  onChestNoChange?: (val: string) => void;
  onBatchNoChange?: (val: string) => void;
}

function reviewClass(reason: string | undefined, base: string) {
  return reason
    ? `${base} border-amber-400 bg-amber-50/70`
    : base;
}

function A4Sheet({
  pageNumber,
  heading,
  topSlot,
  children,
}: {
  pageNumber: number;
  heading: string;
  topSlot?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <section className="mx-auto flex w-full max-w-[210mm] flex-col border border-hairline bg-white p-[12mm] text-[#0A0A0A] min-h-[297mm] print:h-[297mm] print:min-h-0 print:max-w-none print:break-after-page print:border-0">
      {topSlot}
      <div className="relative mb-5 border-b border-neutral-300 pb-2.5 text-center">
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

function SessionClock() {
  const [startTime] = React.useState(() => Date.now());
  const [timeElapsed, setTimeElapsed] = React.useState(0);

  React.useEffect(() => {
    const timer = window.setInterval(() => {
      setTimeElapsed(Math.floor((Date.now() - startTime) / 1000));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [startTime]);

  const mins = Math.floor(timeElapsed / 60);
  const secs = timeElapsed % 60;
  return (
    <span className="font-mono tabular-nums">
      {`${mins}:${secs.toString().padStart(2, "0")}`}
    </span>
  );
}

export function EditableAnswerBooklet({
  bookletResponses,
  reviewFlags,
  onChangeItem,
  chestNo = "",
  batchNo = "",
  onChestNoChange,
  onBatchNoChange,
}: EditableAnswerBookletProps) {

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
        { num: 1, title: "1. Parents' Opinion" },
        { num: 2, title: "2. Teachers' / Employer's Opinion" },
      ],
    },
    {
      side: 2,
      items: [
        { num: 3, title: "3. Friends' / Colleagues' Opinion" },
        { num: 4, title: "4. Self-Opinion" },
      ],
    },
    {
      side: 3,
      items: [{ num: 5, title: "5. Qualities to Develop" }],
    },
  ];

  let pageCounter = 0;

  return (
    <div className="space-y-6 print:space-y-0">
      {/* Sticky Time Tracker */}
      <div className="sticky top-20 z-10 mx-auto flex w-full max-w-[210mm] lg:top-4 justify-end">
        <div className="flex items-center gap-2 rounded-full bg-accent/90 px-4 py-2 text-xs font-medium text-white shadow-lg backdrop-blur-sm">
          <span>Session Time:</span>
          <SessionClock />
        </div>
      </div>

      {/* PART I: TAT — 2 stories per A4 page (6 pages) */}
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
                  <div className="flex flex-wrap items-center justify-between gap-4 px-5 py-2 text-xs">
                    <label className="flex items-center gap-2">
                      <span className="font-semibold text-neutral-700">
                        Chest No.:
                      </span>
                      <input
                        type="text"
                        value={chestNo}
                        onChange={(e) => onChestNoChange?.(e.target.value)}
                        placeholder="____"
                        className="w-24 border-b border-neutral-300 bg-transparent font-mono text-xs text-neutral-900 focus:border-neutral-700 focus:outline-none print:border-0"
                      />
                    </label>
                    <label className="flex items-center gap-2">
                      <span className="font-semibold text-neutral-700">
                        Batch No.:
                      </span>
                      <input
                        type="text"
                        value={batchNo}
                        onChange={(e) => onBatchNoChange?.(e.target.value)}
                        placeholder="____"
                        className="w-28 border-b border-neutral-300 bg-transparent font-mono text-xs text-neutral-900 focus:border-neutral-700 focus:outline-none print:border-0"
                      />
                    </label>
                  </div>
                </div>
              ) : undefined
            }
          >
            <div className="grid flex-1 grid-rows-2 gap-5">
              {pair.map((num) => (
                <div
                  key={num}
                  className="flex flex-col border-b border-neutral-200 pb-3 last:border-b-0"
                >
                  <p className="mb-2 text-xs font-bold text-neutral-800">
                    {String(num).padStart(2, "0")}.
                    {num === 12 ? " (Blank Slide)" : ""}
                    {reviewFlags?.TAT?.[num] ? (
                      <span className="ml-2 font-medium text-amber-700">
                        Check: {reviewFlags.TAT[num]}
                      </span>
                    ) : null}
                  </p>
                  <textarea
                    value={bookletResponses.TAT[num] || ""}
                    onChange={(e) => onChangeItem("TAT", num, e.target.value)}
                    placeholder={`Story ${String(num).padStart(2, "0")}...`}
                    className={reviewClass(
                      reviewFlags?.TAT?.[num],
                      "w-full flex-1 resize-none border border-neutral-200 bg-transparent p-2.5 text-xs leading-relaxed text-neutral-900 focus:border-neutral-600 focus:outline-none print:border-0 print:p-0",
                    )}
                  />
                </div>
              ))}
            </div>
          </A4Sheet>
        );
      })}

      {/* PART II: WAT — 20 words per A4 page (3 pages) */}
      {watPages.map(([start], pageIdx) => {
        pageCounter += 1;
        return (
          <A4Sheet
            key={`wat-${pageIdx}`}
            pageNumber={pageCounter}
            heading="Word Association Test (WAT)"
          >
            <div className="flex flex-1 flex-col justify-between">
              {Array.from({ length: 20 }, (_, i) => start + i).map((num) => (
                <div key={num} className="flex items-center gap-3 text-xs">
                  <span className="w-7 shrink-0 font-mono font-semibold text-neutral-700">
                    {String(num).padStart(2, "0")}.
                  </span>
                  <input
                    type="text"
                    value={bookletResponses.WAT[num] || ""}
                    onChange={(e) => onChangeItem("WAT", num, e.target.value)}
                    placeholder={`Sentence ${num}...`}
                    title={reviewFlags?.WAT?.[num] || undefined}
                    className={reviewClass(
                      reviewFlags?.WAT?.[num],
                      "w-full border-b border-neutral-200 bg-transparent py-0.5 text-xs text-neutral-900 focus:border-neutral-600 focus:outline-none print:border-0",
                    )}
                  />
                </div>
              ))}
            </div>
          </A4Sheet>
        );
      })}

      {/* PART III: SRT — 15 reactions per A4 page (4 pages) */}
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
                <div key={num} className="flex items-center gap-3 text-xs">
                  <span className="w-7 shrink-0 font-mono font-semibold text-neutral-700">
                    {String(num).padStart(2, "0")}.
                  </span>
                  <input
                    type="text"
                    value={bookletResponses.SRT[num] || ""}
                    onChange={(e) => onChangeItem("SRT", num, e.target.value)}
                    placeholder={`Reaction ${num}...`}
                    title={reviewFlags?.SRT?.[num] || undefined}
                    className={reviewClass(
                      reviewFlags?.SRT?.[num],
                      "w-full border-b border-neutral-200 bg-transparent py-1 text-xs text-neutral-900 focus:border-neutral-600 focus:outline-none print:border-0",
                    )}
                  />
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
          >
            <div
              className={`grid flex-1 gap-5 ${
                sideObj.items.length === 2 ? "grid-rows-2" : "grid-rows-1"
              }`}
            >
              {sideObj.items.map((item) => (
                <div
                  key={item.num}
                  className="flex flex-col border-b border-neutral-200 pb-3 last:border-b-0"
                >
                  <p className="mb-2 text-xs font-bold text-neutral-800">
                    {item.title}
                    {reviewFlags?.SDT?.[item.num] ? (
                      <span className="ml-2 font-medium text-amber-700">
                        Check: {reviewFlags.SDT[item.num]}
                      </span>
                    ) : null}
                  </p>
                  <textarea
                    value={bookletResponses.SDT[item.num] || ""}
                    onChange={(e) =>
                      onChangeItem("SDT", item.num, e.target.value)
                    }
                    placeholder={`${item.title}...`}
                    className={reviewClass(
                      reviewFlags?.SDT?.[item.num],
                      "w-full flex-1 resize-none border border-neutral-200 bg-transparent p-2.5 text-xs leading-relaxed text-neutral-900 focus:border-neutral-600 focus:outline-none print:border-0 print:p-0",
                    )}
                  />
                </div>
              ))}
            </div>

            {isLast && (
              <div className="pt-5 text-center">
                <p className="text-xs font-semibold tracking-[0.2em] text-neutral-600 uppercase">
                  End of Booklet
                </p>
              </div>
            )}
          </A4Sheet>
        );
      })}
    </div>
  );
}
