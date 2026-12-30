import { Check, Minus } from "lucide-react";
import { COMPARISON_ROWS, ComparisonCell } from "@/lib/plans";

function CellValue({ cell }: { cell: ComparisonCell }) {
  if (cell.kind === "included") {
    return (
      <span className="inline-flex items-center justify-center text-accent">
        <Check className="h-4 w-4" strokeWidth={2.25} aria-label="Included" />
      </span>
    );
  }
  if (cell.kind === "excluded") {
    return (
      <span className="inline-flex items-center justify-center text-muted/50">
        <Minus className="h-4 w-4" strokeWidth={2} aria-label="Not included" />
      </span>
    );
  }
  return <span className="text-xs font-medium leading-snug text-ink">{cell.label}</span>;
}

export function PricingCompareTable() {
  let lastGroup = "";

  return (
    <div className="overflow-x-auto rounded-[1.75rem] border border-hairline bg-white/70">
      <table className="w-full min-w-[36rem] border-collapse text-left text-sm">
        <caption className="sr-only">What Practice, Pro, and an extra evaluation include</caption>
        <thead>
          <tr className="border-b border-hairline text-[11px] font-medium uppercase tracking-[0.12em] text-muted">
            <th scope="col" className="px-5 py-3.5 font-medium">
              Included vs not
            </th>
            <th scope="col" className="px-4 py-3.5 text-center font-medium">
              Practice
            </th>
            <th scope="col" className="bg-[#d4a024]/8 px-4 py-3.5 text-center font-semibold text-ink">
              Pro
            </th>
            <th scope="col" className="px-4 py-3.5 text-center font-medium">
              Extra eval
            </th>
          </tr>
        </thead>
        <tbody>
          {COMPARISON_ROWS.map((row) => {
            const showGroup = row.group !== lastGroup;
            lastGroup = row.group;
            return (
              <tr key={`${row.group}-${row.feature}`} className="border-t border-hairline/80">
                <th scope="row" className="px-5 py-3 font-normal text-ink">
                  {showGroup && (
                    <p className="mb-1 text-[11px] font-medium uppercase tracking-[0.12em] text-muted">
                      {row.group}
                    </p>
                  )}
                  {row.feature}
                </th>
                <td className="px-4 py-3 text-center text-muted">
                  <CellValue cell={row.practice} />
                </td>
                <td className="bg-[#d4a024]/8 px-4 py-3 text-center">
                  <CellValue cell={row.pro} />
                </td>
                <td className="px-4 py-3 text-center text-muted">
                  <CellValue cell={row.extra} />
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
