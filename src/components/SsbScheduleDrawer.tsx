"use client";

import { useMemo, useState } from "react";
import { X } from "lucide-react";

export interface SsbScheduleItem {
  id: string;
  service: "Army" | "Navy" | "Air Force" | "Coast Guard";
  date: string;
  board: string;
}

const SSB_SERVICES: Array<SsbScheduleItem["service"]> = [
  "Army",
  "Navy",
  "Air Force",
  "Coast Guard",
];

const SSB_BOARDS = [
  "Bangalore",
  "Bhopal",
  "Allahabad (Prayagraj)",
  "Kapurthala",
  "Jalandhar",
  "Dehradun",
  "Mysore",
  "Gandhinagar",
  "Varanasi",
  "Guwahati",
  "Coimbatore",
  "Visakhapatnam",
  "Kolkata",
  "Noida",
  "Mumbai",
  "Chennai",
  "Goa",
];

export function computeDaysDiff(dateStr: string): number | null {
  if (!dateStr) return null;
  const target = new Date(`${dateStr}T00:00:00`);
  if (Number.isNaN(target.getTime())) return null;
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  return Math.ceil((target.getTime() - today.getTime()) / (1000 * 60 * 60 * 24));
}

export function formatReadableDate(dateStr: string): string {
  if (!dateStr) return "";
  const d = new Date(`${dateStr}T00:00:00`);
  if (Number.isNaN(d.getTime())) return dateStr;
  return d.toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

function tomorrowIso(): string {
  const d = new Date();
  d.setDate(d.getDate() + 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

export default function SsbScheduleDrawer({
  schedules,
  initialTarget,
  onSave,
  onRemove,
  onClose,
}: {
  schedules: SsbScheduleItem[];
  initialTarget: SsbScheduleItem | null;
  onSave: (next: SsbScheduleItem[]) => void;
  onRemove: (id: string) => void;
  onClose: () => void;
}) {
  const [editingScheduleId, setEditingScheduleId] = useState<string | null>(initialTarget?.id ?? null);
  const [draftService, setDraftService] = useState<SsbScheduleItem["service"]>(initialTarget?.service ?? "Army");
  const [draftDate, setDraftDate] = useState<string>(initialTarget?.date ?? "");
  const [draftBoard, setDraftBoard] = useState<string>(initialTarget?.board ?? "Bangalore");
  const [confirmRemoveId, setConfirmRemoveId] = useState<string | null>(null);

  const minDate = useMemo(() => tomorrowIso(), []);
  const draftDaysDiff = useMemo(() => computeDaysDiff(draftDate), [draftDate]);

  function handleSaveSchedule(e: React.FormEvent) {
    e.preventDefault();
    if (!draftDate) return;
    if (editingScheduleId) {
      const next = schedules.map((s) =>
        s.id === editingScheduleId
          ? { ...s, service: draftService, date: draftDate, board: draftBoard }
          : s,
      );
      onSave(next);
    } else {
      const created: SsbScheduleItem = {
        id: `ssb-${Date.now()}`,
        service: draftService,
        date: draftDate,
        board: draftBoard,
      };
      onSave([...schedules, created]);
      setEditingScheduleId(created.id);
    }
    onClose();
  }

  function handleRemove(id: string) {
    onRemove(id);
    setConfirmRemoveId(null);
    if (editingScheduleId === id) {
      setEditingScheduleId(null);
      setDraftDate("");
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-black/40 backdrop-blur-[1px]"
      onClick={onClose}
    >
      <aside
        role="dialog"
        aria-modal="true"
        aria-label="My SSB schedule"
        onClick={(e) => e.stopPropagation()}
        className="flex h-full w-full max-w-md flex-col overflow-y-auto border-l border-hairline bg-[#f7f8f6] p-6 shadow-2xl sm:p-7"
      >
        <div className="flex items-start justify-between">
          <div>
            <h2 className="text-lg font-semibold tracking-tight text-ink">
              My SSB schedule
            </h2>
            <p className="mt-0.5 text-xs text-muted">
              Upcoming and previous SSB attempts
            </p>
          </div>
          <button
            type="button"
            aria-label="Close SSB schedule"
            onClick={onClose}
            className="rounded-full p-1 text-muted transition-colors hover:bg-subtle hover:text-ink"
          >
            <X className="h-4 w-4" strokeWidth={1.75} />
          </button>
        </div>

        <div className="mt-6">
          <p className="text-xs font-semibold text-ink">
            {editingScheduleId ? "Edit SSB" : "Add SSB"}
          </p>

          <form
            onSubmit={handleSaveSchedule}
            className="mt-2.5 space-y-4 rounded-xl border border-hairline bg-white p-4"
          >
            <div>
              <label className="block text-xs text-muted">Service</label>
              <div className="mt-2 grid grid-cols-4 gap-2">
                {SSB_SERVICES.map((svc) => {
                  const active = draftService === svc;
                  return (
                    <button
                      key={svc}
                      type="button"
                      onClick={() => setDraftService(svc)}
                      className={`rounded-md border px-2 py-2 text-xs font-medium transition-colors ${
                        active
                          ? "border-accent bg-accent text-white"
                          : "border-hairline bg-white text-ink hover:border-accent"
                      }`}
                    >
                      {svc}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="block text-xs text-muted">Date</label>
                <input
                  type="date"
                  required
                  min={minDate}
                  value={draftDate}
                  onChange={(e) => setDraftDate(e.target.value)}
                  className="mt-1.5 w-full rounded-full border border-hairline bg-white px-3 py-2 font-mono text-xs text-ink focus:border-accent focus:outline-none"
                />
                {draftDaysDiff !== null && (
                  <p className="mt-1.5 text-[11px] text-muted">
                    {draftDaysDiff > 0
                      ? `${draftDaysDiff} ${draftDaysDiff === 1 ? "day" : "days"} from today`
                      : draftDaysDiff === 0
                        ? "Today"
                        : `${Math.abs(draftDaysDiff)} days ago`}
                  </p>
                )}
              </div>

              <div>
                <label className="block text-xs text-muted">Board / location</label>
                <select
                  value={draftBoard}
                  onChange={(e) => setDraftBoard(e.target.value)}
                  className="mt-1.5 w-full rounded-full border border-hairline bg-white px-3 py-2 text-xs text-ink focus:border-accent focus:outline-none"
                >
                  {SSB_BOARDS.map((b) => (
                    <option key={b} value={b}>
                      {b}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="flex items-center gap-3 pt-1">
              <button
                type="submit"
                className="flex-1 rounded-full bg-accent px-4 py-2.5 text-xs font-medium text-white transition-colors hover:bg-accent-hover"
              >
                Save changes
              </button>
              <button
                type="button"
                onClick={onClose}
                className="px-3 py-2 text-xs font-medium text-muted hover:text-ink"
              >
                Cancel
              </button>
            </div>
          </form>
        </div>

        <div className="mt-6 divide-y divide-hairline border-t border-hairline">
          {schedules.length === 0 ? (
            <p className="py-6 text-center text-xs text-muted">
              No SSB dates added yet. Save a date above to start your countdown.
            </p>
          ) : (
            schedules.map((item) => {
              const diff = computeDaysDiff(item.date);
              const isConfirming = confirmRemoveId === item.id;
              return (
                <div
                  key={item.id}
                  className="flex items-center justify-between gap-3 py-4"
                >
                  <div>
                    <p className="text-[11px] text-muted">{item.service}</p>
                    <p className="text-sm font-semibold text-ink">{item.board}</p>
                    <p className="mt-0.5 font-mono text-[11px] text-muted">
                      {formatReadableDate(item.date)}
                      {diff !== null && (
                        <>
                          {" · "}
                          {diff > 0
                            ? `${diff} ${diff === 1 ? "day" : "days"} left`
                            : diff === 0
                              ? "Today"
                              : "Completed"}
                        </>
                      )}
                    </p>
                  </div>

                  <div className="flex items-center gap-3 text-xs">
                    <button
                      type="button"
                      onClick={() => {
                        setEditingScheduleId(item.id);
                        setDraftService(item.service);
                        setDraftDate(item.date);
                        setDraftBoard(item.board);
                        setConfirmRemoveId(null);
                      }}
                      className="font-medium text-ink hover:text-accent"
                    >
                      Edit
                    </button>
                    {isConfirming ? (
                      <button
                        type="button"
                        onClick={() => handleRemove(item.id)}
                        className="font-medium text-red-600 hover:underline"
                      >
                        Confirm
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmRemoveId(item.id)}
                        className="text-muted hover:text-red-600"
                      >
                        Remove
                      </button>
                    )}
                  </div>
                </div>
              );
            })
          )}
        </div>

        {editingScheduleId && (
          <button
            type="button"
            onClick={() => {
              setEditingScheduleId(null);
              setDraftService("Army");
              setDraftDate("");
              setDraftBoard("Bangalore");
            }}
            className="mt-2 self-start text-xs font-medium text-accent hover:underline"
          >
            + Add another SSB attempt
          </button>
        )}
      </aside>
    </div>
  );
}
