"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { ArrowUpRight, Calendar, Check, ChevronDown, Download, X } from "lucide-react";
import { WorkspaceShell } from "@/components/WorkspaceShell";
import { apiFetch, downloadPdf, getStoredToken } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import {
  ANSWER_MARKS,
  OLQ_FACTORS,
  countMarks,
  countOlqs,
  filterByTest,
  formatAttemptDate,
  testBreakdown,
} from "@/lib/evaluation";

interface SsbScheduleItem {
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

function computeDaysDiff(dateStr: string): number | null {
  if (!dateStr) return null;
  const target = new Date(`${dateStr}T00:00:00`);
  if (Number.isNaN(target.getTime())) return null;
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  return Math.ceil((target.getTime() - today.getTime()) / (1000 * 60 * 60 * 24));
}

function formatReadableDate(dateStr: string): string {
  if (!dateStr) return "";
  const d = new Date(`${dateStr}T00:00:00`);
  if (Number.isNaN(d.getTime())) return dateStr;
  return d.toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

interface ReportHistoryItem {
  report_id: string | null;
  evaluation_id: string;
  session_id: string;
  status: string;
  summary: string;
  created_at: string;
}

interface BookletHighlight {
  test_type: string;
  color: "green" | "yellow" | "red";
  potential_olqs?: string[];
}

type TestFilter = "ALL" | "TAT" | "WAT" | "SRT" | "SDT";
const TEST_FILTER_OPTIONS: TestFilter[] = ["ALL", "TAT", "WAT", "SRT", "SDT"];

interface ReportDetail {
  report_id: string;
  summary: string;
  created_at: string;
  booklet_highlights?: BookletHighlight[];
  skipped_flags?: Array<unknown>;
}

const ARMY_QUOTES: Array<{ quote: string; author: string }> = [
  {
    quote: "If a man says he is not afraid of dying, he is either lying or is a Gurkha.",
    author: "Field Marshal Sam Manekshaw",
  },
  {
    quote: "The safety, honour and welfare of your country come first, always and every time.",
    author: "Field Marshal Philip Chetwode (IMA Credo)",
  },
  {
    quote: "Some goals are so worthy, it's glorious even to fail.",
    author: "Capt. Manoj Kumar Pandey, PVC",
  },
  {
    quote: "Either I will come back after hoisting the Tricolour, or I will come back wrapped in it.",
    author: "Capt. Vikram Batra, PVC",
  },
  {
    quote: "Service before self is not a slogan; it is a daily habit of character.",
    author: "Indian Armed Forces Ethos",
  },
  {
    quote: "Leadership is solving problems calmly when everyone else is looking for certainty.",
    author: "SSB Officer Ethos",
  },
];

interface AttemptOption {
  id: string;
  number: number;
  createdAt: string;
}

function AttemptPicker({
  attempts,
  selectedId,
  onSelect,
}: {
  attempts: AttemptOption[];
  selectedId: string | null;
  onSelect: (id: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const selected = attempts.find((a) => a.id === selectedId) ?? attempts[0];

  useEffect(() => {
    if (!open) return;
    function onPointer(e: PointerEvent) {
      if (!rootRef.current?.contains(e.target as Node)) setOpen(false);
    }
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") setOpen(false);
    }
    document.addEventListener("pointerdown", onPointer);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onPointer);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  if (!selected) return null;

  return (
    <div ref={rootRef} className="relative">
      <button
        type="button"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label="Choose evaluation attempt"
        onClick={() => setOpen((v) => !v)}
        className={`inline-flex items-center gap-2 rounded-full border bg-white/70 py-2 pr-3 pl-4 text-xs transition-colors ${
          open ? "border-accent" : "border-hairline hover:border-accent/60"
        }`}
      >
        <span className="font-semibold text-ink">Attempt {selected.number}</span>
        <span className="text-muted">{formatAttemptDate(selected.createdAt)}</span>
        <ChevronDown
          className={`h-3.5 w-3.5 text-muted transition-transform duration-150 ${open ? "rotate-180" : ""}`}
          strokeWidth={2}
        />
      </button>

      {open && (
        <ul
          role="listbox"
          aria-label="Evaluation attempts"
          className="animate-fade-up absolute left-0 z-30 mt-2 max-h-72 w-64 overflow-y-auto rounded-2xl border border-hairline bg-white p-1.5 shadow-xl"
        >
          {attempts.map((a, i) => {
            const active = a.id === selected.id;
            return (
              <li key={a.id} role="option" aria-selected={active}>
                <button
                  type="button"
                  onClick={() => {
                    onSelect(a.id);
                    setOpen(false);
                  }}
                  className={`flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left text-xs transition-colors ${
                    active ? "bg-subtle" : "hover:bg-subtle/60"
                  }`}
                >
                  <span className="flex-1">
                    <span className="flex items-center gap-2">
                      <span className="font-semibold text-ink">Attempt {a.number}</span>
                      {i === 0 && (
                        <span className="rounded-full bg-accent/10 px-1.5 py-0.5 text-[10px] font-medium text-accent">
                          Latest
                        </span>
                      )}
                    </span>
                    <span className="mt-0.5 block text-[11px] text-muted">
                      {formatAttemptDate(a.createdAt)}
                    </span>
                  </span>
                  {active && <Check className="h-3.5 w-3.5 text-accent" strokeWidth={2.25} />}
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

function getTimeGreeting(): string {
  const hr = new Date().getHours();
  if (hr < 12) return "Good morning";
  if (hr < 17) return "Good afternoon";
  return "Good evening";
}

export default function DashboardPage() {
  const { user, loading: authLoading } = useAuth();

  const [reports, setReports] = useState<ReportHistoryItem[]>([]);
  const [detailsById, setDetailsById] = useState<Record<string, ReportDetail>>({});
  const [selectedReportId, setSelectedReportId] = useState<string | null>(null);
  const [selectedTestFilter, setSelectedTestFilter] = useState<TestFilter>("ALL");
  const [loadingData, setLoadingData] = useState(true);
  const [downloadingPdf, setDownloadingPdf] = useState(false);
  const [failedReportId, setFailedReportId] = useState<string | null>(null);

  // Army quote index (stays constant within a login session, changes on next login)
  const [quoteIdx, setQuoteIdx] = useState<number>(0);

  // Interactive SSB Schedule Drawer & Countdown
  const [ssbSchedules, setSsbSchedules] = useState<SsbScheduleItem[]>([]);
  const [ssbDrawerOpen, setSsbDrawerOpen] = useState(false);
  const [editingScheduleId, setEditingScheduleId] = useState<string | null>(null);
  const [draftService, setDraftService] = useState<SsbScheduleItem["service"]>("Army");
  const [draftDate, setDraftDate] = useState<string>("");
  const [draftBoard, setDraftBoard] = useState<string>("Bangalore");
  const [confirmRemoveId, setConfirmRemoveId] = useState<string | null>(null);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const sessionKey = getStoredToken() || user?.user_id || "guest";
    const savedKey = window.localStorage.getItem("reflect_session_quote_token");
    const savedIdxRaw = window.localStorage.getItem("reflect_session_quote_idx");
    if (savedKey === sessionKey && savedIdxRaw !== null) {
      const parsed = Number(savedIdxRaw);
      if (!Number.isNaN(parsed) && parsed >= 0 && parsed < ARMY_QUOTES.length) {
        setQuoteIdx(parsed);
        return;
      }
    }
    const lastIdx = Number(window.localStorage.getItem("reflect_last_quote_idx") ?? -1);
    const candidates = ARMY_QUOTES.map((_, i) => i).filter(
      (i) => ARMY_QUOTES.length <= 1 || i !== lastIdx,
    );
    const nextIdx = candidates[Math.floor(Math.random() * candidates.length)] ?? 0;
    window.localStorage.setItem("reflect_session_quote_token", sessionKey);
    window.localStorage.setItem("reflect_session_quote_idx", String(nextIdx));
    window.localStorage.setItem("reflect_last_quote_idx", String(nextIdx));
    setQuoteIdx(nextIdx);
  }, [user?.user_id]);

  useEffect(() => {
    if (typeof window === "undefined") return;
    try {
      const rawList = window.localStorage.getItem("reflect_ssb_schedules");
      if (rawList) {
        const parsed = JSON.parse(rawList) as SsbScheduleItem[];
        if (Array.isArray(parsed)) {
          setSsbSchedules(parsed);
          return;
        }
      }
      // Migrate legacy single-date keys if present
      const legacyDate = window.localStorage.getItem("reflect_ssb_target_date") || "";
      const legacyLoc = window.localStorage.getItem("reflect_ssb_location") || "";
      if (legacyDate) {
        const migrated: SsbScheduleItem[] = [
          {
            id: "ssb-1",
            service: "Army",
            date: legacyDate,
            board: legacyLoc || "Bangalore",
          },
        ];
        setSsbSchedules(migrated);
        window.localStorage.setItem("reflect_ssb_schedules", JSON.stringify(migrated));
      }
    } catch {
      // Ignore invalid localStorage
    }
  }, []);

  useEffect(() => {
    if (authLoading) return;
    if (!user) {
      setLoadingData(false);
      return;
    }

    let cancelled = false;
    async function loadDashboard() {
      setLoadingData(true);
      try {
        const list = await apiFetch<ReportHistoryItem[]>("/api/v1/reports");
        if (cancelled) return;
        setReports(list);
        const firstId = list.find((r) => r.report_id)?.report_id ?? null;
        setSelectedReportId(firstId);
        if (!firstId) setLoadingData(false);
      } catch {
        // Empty dashboard if offline or unauthenticated
        if (!cancelled) setLoadingData(false);
      }
    }
    loadDashboard();
    return () => {
      cancelled = true;
    };
  }, [authLoading, user]);

  useEffect(() => {
    if (!selectedReportId || detailsById[selectedReportId]) {
      if (selectedReportId) setLoadingData(false);
      return;
    }
    let cancelled = false;
    setLoadingData(true);
    apiFetch<ReportDetail>(`/api/v1/reports/${selectedReportId}`)
      .then((detail) => {
        if (!cancelled) setDetailsById((prev) => ({ ...prev, [selectedReportId]: detail }));
      })
      .catch(() => {
        if (!cancelled) setFailedReportId(selectedReportId);
      })
      .finally(() => {
        if (!cancelled) setLoadingData(false);
      });
    return () => {
      cancelled = true;
    };
  }, [selectedReportId, detailsById]);

  function persistSchedules(next: SsbScheduleItem[]) {
    setSsbSchedules(next);
    if (typeof window !== "undefined") {
      window.localStorage.setItem("reflect_ssb_schedules", JSON.stringify(next));
    }
  }

  function openSsbDrawer(item?: SsbScheduleItem) {
    const target = item ?? activeSsb ?? null;
    if (target) {
      setEditingScheduleId(target.id);
      setDraftService(target.service);
      setDraftDate(target.date);
      setDraftBoard(target.board);
    } else {
      setEditingScheduleId(null);
      setDraftService("Army");
      setDraftDate("");
      setDraftBoard("Bangalore");
    }
    setConfirmRemoveId(null);
    setSsbDrawerOpen(true);
  }

  function handleSaveSchedule(e: React.FormEvent) {
    e.preventDefault();
    if (!draftDate) return;
    if (editingScheduleId) {
      const next = ssbSchedules.map((s) =>
        s.id === editingScheduleId
          ? { ...s, service: draftService, date: draftDate, board: draftBoard }
          : s,
      );
      persistSchedules(next);
    } else {
      const created: SsbScheduleItem = {
        id: `ssb-${Date.now()}`,
        service: draftService,
        date: draftDate,
        board: draftBoard,
      };
      persistSchedules([...ssbSchedules, created]);
      setEditingScheduleId(created.id);
    }
    setSsbDrawerOpen(false);
  }

  function handleRemoveSchedule(id: string) {
    const next = ssbSchedules.filter((s) => s.id !== id);
    persistSchedules(next);
    setConfirmRemoveId(null);
    if (editingScheduleId === id) {
      setEditingScheduleId(null);
      setDraftDate("");
    }
  }

  const activeSsb = useMemo(() => {
    if (ssbSchedules.length === 0) return null;
    const withDiff = ssbSchedules
      .map((s) => ({ s, diff: computeDaysDiff(s.date) ?? 9999 }))
      .sort((a, b) => a.diff - b.diff);
    const upcoming = withDiff.find((x) => x.diff >= 0);
    return (upcoming ?? withDiff[withDiff.length - 1]).s;
  }, [ssbSchedules]);

  const daysToSsb = useMemo(
    () => (activeSsb ? computeDaysDiff(activeSsb.date) : null),
    [activeSsb],
  );

  const draftDaysDiff = useMemo(() => computeDaysDiff(draftDate), [draftDate]);

  const completedReports = useMemo(
    () => reports.filter((r) => Boolean(r.report_id)),
    [reports],
  );

  const latestReportId = completedReports[0]?.report_id ?? null;
  const activeReport = selectedReportId ? detailsById[selectedReportId] ?? null : null;
  const reportPending =
    loadingData || (Boolean(selectedReportId) && !activeReport && failedReportId !== selectedReportId);

  const activeHighlights = useMemo(
    () => filterByTest(activeReport?.booklet_highlights ?? [], selectedTestFilter),
    [activeReport, selectedTestFilter],
  );
  const olqCounts = useMemo(() => countOlqs(activeHighlights), [activeHighlights]);
  const maxOlqCount = Math.max(1, ...Object.values(olqCounts));
  const activeOlqCount = Object.values(olqCounts).filter((n) => n > 0).length;
  const markCounts = useMemo(() => countMarks(activeHighlights), [activeHighlights]);
  const testWiseBreakdown = useMemo(
    () => testBreakdown(activeReport?.booklet_highlights ?? []),
    [activeReport],
  );

  const firstName = useMemo(() => {
    const raw = user?.full_name?.trim().split(" ")[0] || "";
    return raw ? raw.charAt(0).toUpperCase() + raw.slice(1) : "Candidate";
  }, [user]);

  const activeQuote = ARMY_QUOTES[quoteIdx % ARMY_QUOTES.length];

  async function handleDownloadPdf(reportId: string) {
    setDownloadingPdf(true);
    try {
      await downloadPdf(`/api/v1/reports/${reportId}/pdf`, `reflect_ssb_report_${reportId.slice(0, 8)}.pdf`);
    } catch {
      // The dashboard has no error banner; the button simply resets.
    } finally {
      setDownloadingPdf(false);
    }
  }

  const readinessPct = completedReports.length > 0 ? Math.min(100, Math.round((activeOlqCount / 15) * 100)) : 22;
  const ringCircumference = 2 * Math.PI * 36;
  const ringOffset = ringCircumference - (readinessPct / 100) * ringCircumference;
  const countdownProgress =
    daysToSsb === null
      ? 18
      : daysToSsb <= 0
        ? 100
        : Math.max(10, Math.min(95, Math.round(((30 - Math.min(30, daysToSsb)) / 30) * 100)));

  return (
    <WorkspaceShell mainClassName="mx-auto w-full max-w-6xl flex-1 space-y-6 px-6 py-8 sm:px-8">
          {/* Row 1: 3 Visual Hero Cards (Greeting + Auto-Quote, Readiness Ring, Interactive SSB Countdown) */}
          <section className="animate-fade-up grid grid-cols-1 gap-5 md:grid-cols-3">
            {/* Card 1: Soft Sage Greeting & Auto-Rotating Quote */}
            <div className="glass relative flex flex-col justify-between overflow-hidden rounded-[1.75rem] p-6 transition-all duration-150 hover:shadow-md">
              <div className="relative z-10">
                <p className="text-base font-medium text-muted">{getTimeGreeting()},</p>
                <h1 className="type-page mt-1 text-ink">
                  {firstName}
                </h1>
              </div>

              <div key={quoteIdx} className="animate-fade-up relative z-10 mt-6 border-t border-ink/10 pt-4">
                <p className="font-serif text-base italic leading-relaxed text-ink sm:text-[17px]">
                  &ldquo;{activeQuote.quote}&rdquo;
                </p>
                <p className="mt-2 text-xs font-semibold tracking-wide text-accent">
                  — {activeQuote.author}
                </p>
              </div>

              {/* Subtle flat mountain silhouette */}
              <svg
                aria-hidden="true"
                viewBox="0 0 400 70"
                preserveAspectRatio="none"
                className="pointer-events-none absolute right-0 bottom-0 left-0 h-14 w-full opacity-35"
              >
                <path
                  d="M0,70 L0,45 L75,28 L155,48 L245,20 L330,42 L400,26 L400,70 Z"
                  fill="#d4e0d6"
                />
              </svg>
            </div>

            {/* Card 2: Readiness & Evaluation Ring */}
            <div className="glass flex flex-col justify-between rounded-[1.75rem] p-6 transition-all duration-150 hover:border-ink/25">
              <div>
                <p className="text-[11px] font-semibold tracking-[0.12em] text-muted uppercase">
                  Readiness
                </p>

                <div className="mt-4 flex items-center gap-5">
                  <div className="relative flex h-24 w-24 shrink-0 items-center justify-center">
                    <svg className="h-24 w-24 -rotate-90" viewBox="0 0 88 88">
                      <circle
                        cx="44"
                        cy="44"
                        r="36"
                        fill="none"
                        stroke="#eaeaea"
                        strokeWidth="6.5"
                      />
                      <circle
                        cx="44"
                        cy="44"
                        r="36"
                        fill="none"
                        stroke="#1f3522"
                        strokeWidth="6.5"
                        strokeLinecap="round"
                        strokeDasharray={ringCircumference}
                        strokeDashoffset={ringOffset}
                        className="transition-all duration-700 ease-out"
                      />
                    </svg>
                    <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
                      <span className="font-mono text-sm font-bold text-ink">
                        {completedReports.length > 0 ? `${activeOlqCount}/15` : "Check"}
                      </span>
                      <span className="text-[9px] text-muted">
                        {completedReports.length > 0 ? "Strong OLQs" : "First score"}
                      </span>
                    </div>
                  </div>

                  <div className="flex-1 space-y-2.5 text-xs">
                    <div className="border-b border-hairline pb-2">
                      <p className="text-muted">Evaluations</p>
                      <p className="font-mono font-semibold text-ink">
                        {completedReports.length > 0 ? `${completedReports.length} Completed` : "—"}
                      </p>
                    </div>
                    <div>
                      <p className="text-muted">Answers</p>
                      {activeReport ? (
                        <ul className="mt-1 space-y-0.5">
                          {ANSWER_MARKS.map((m) => (
                            <li key={m.key} className="flex items-center gap-1.5">
                              <span className={`h-2 w-2 rounded-full ${m.dot}`} />
                              <span className="font-mono font-semibold text-ink">{markCounts[m.key]}</span>
                              <span className="text-muted">{m.label}</span>
                            </li>
                          ))}
                        </ul>
                      ) : (
                        <p className="font-mono font-semibold text-ink">—</p>
                      )}
                    </div>
                  </div>
                </div>
              </div>

              <Link
                href={latestReportId ? `/reports/${latestReportId}/analysis` : "/evaluation"}
                className="mt-5 inline-flex w-full items-center justify-center gap-1.5 rounded-full bg-[#1f3522] px-4 py-2.5 text-xs font-medium text-white transition-colors hover:bg-[#162718]"
              >
                <span>
                  {latestReportId ? "View latest analysis" : "Start full psych evaluation"}
                </span>
                <ArrowUpRight className="h-3.5 w-3.5" strokeWidth={1.75} />
              </Link>
            </div>

            {/* Card 3: Deep Forest Interactive SSB Countdown (Entire Card is a Button) */}
            <button
              type="button"
              onClick={() => openSsbDrawer()}
              className="group flex flex-col justify-between rounded-xl bg-accent p-6 text-left text-white transition-all duration-150 hover:bg-accent-hover active:scale-[0.99] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
            >
              <div className="flex w-full items-center justify-between gap-3">
                <span className="text-xs font-medium tracking-[0.06em] text-[#d7e3d0]/85 uppercase">
                  SSB Countdown
                </span>
                <span className="inline-flex h-8 w-8 items-center justify-center rounded-xl bg-white/10 text-[#d7e3d0] transition-colors group-hover:bg-white/15">
                  <Calendar className="h-4 w-4" strokeWidth={1.75} />
                </span>
              </div>

              {daysToSsb !== null ? (
                <>
                  <div className="my-auto flex items-baseline gap-3 py-5">
                    <span className="font-serif text-5xl font-normal leading-none tracking-[-0.03em] text-[#f4f6f2] tabular-nums sm:text-[3.5rem]">
                      {daysToSsb >= 0 ? daysToSsb : 0}
                    </span>
                    <span className="text-sm font-medium text-[#d7e3d0]/85">
                      {daysToSsb === 1
                        ? "day left"
                        : daysToSsb === 0
                          ? "Today is SSB"
                          : daysToSsb < 0
                            ? "date passed"
                            : "days left"}
                    </span>
                  </div>

                  <div className="w-full pt-2">
                    <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/12">
                      <div
                        className="h-full rounded-full bg-[#d7e3d0] transition-all duration-500"
                        style={{ width: `${countdownProgress}%` }}
                      />
                    </div>
                    <p className="mt-2.5 text-xs text-[#d7e3d0]/80">
                      {activeSsb
                        ? `${activeSsb.service} · ${activeSsb.board} · ${formatReadableDate(activeSsb.date)}`
                        : "Update schedule"}
                    </p>
                  </div>
                </>
              ) : (
                <>
                  <div className="my-auto py-5">
                    <p className="font-serif text-[1.65rem] font-normal leading-tight tracking-[-0.02em] text-[#f4f6f2]">
                      Set your SSB date
                    </p>
                    <p className="mt-1.5 text-xs leading-relaxed text-[#d7e3d0]/75">
                      Keep your reporting day, board, and entry in view.
                    </p>
                  </div>

                  <div className="flex w-full items-center justify-between border-t border-white/12 pt-3.5">
                    <span className="text-xs text-[#d7e3d0]/70">No date set yet</span>
                    <span className="inline-flex min-h-8 items-center rounded-full bg-[#f4f6f2] px-3.5 text-xs font-medium text-[#162718] transition-colors group-hover:bg-[#d7e3d0]">
                      Add date
                    </span>
                  </div>
                </>
              )}
            </button>
          </section>

          {/* Selected evaluation: attempt switcher, per-test answer mix, OLQ counts */}
          {reportPending ? (
            <section className="glass rounded-[1.75rem] p-6">
              <p className="py-10 text-center text-xs text-muted">Loading your evaluation...</p>
            </section>
          ) : !activeReport && failedReportId && failedReportId === selectedReportId ? (
            <section className="glass rounded-[1.75rem] p-8 text-center">
              <p className="text-sm text-ink">This report couldn&apos;t be loaded.</p>
              <button
                type="button"
                onClick={() => {
                  setFailedReportId(null);
                  setSelectedReportId(completedReports[0]?.report_id ?? null);
                }}
                className="mt-3 text-xs font-medium text-accent hover:underline"
              >
                Back to latest attempt
              </button>
            </section>
          ) : !activeReport ? (
            <section className="glass rounded-[1.75rem] p-8 text-center">
              <h2 className="font-serif text-xl font-normal text-ink">No evaluation yet</h2>
              <p className="mt-1 text-xs text-muted">
                Complete a full evaluation to see which Officer-Like Qualities your answers show.
              </p>
              <Link
                href="/evaluation"
                className="mt-4 inline-flex items-center gap-1.5 rounded-full bg-accent px-4 py-2 text-xs font-medium text-white transition-colors hover:bg-accent-hover"
              >
                Start full evaluation
                <ArrowUpRight className="h-3.5 w-3.5" strokeWidth={1.75} />
              </Link>
            </section>
          ) : (
            <section className="glass rounded-[1.75rem] p-6">
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div>
                  <h2 className="font-serif text-xl font-normal text-ink">Your evaluation</h2>
                  <p className="mt-0.5 text-xs text-muted">
                    How your answers were marked, and which qualities they showed
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <AttemptPicker
                    attempts={completedReports.map((r, i) => ({
                      id: r.report_id!,
                      number: completedReports.length - i,
                      createdAt: r.created_at,
                    }))}
                    selectedId={selectedReportId}
                    onSelect={setSelectedReportId}
                  />
                  <Link
                    href={`/reports/${activeReport.report_id}/analysis`}
                    className="inline-flex items-center gap-1.5 rounded-full bg-accent px-4 py-2 text-xs font-medium text-white transition-colors hover:bg-accent-hover"
                  >
                    Analysis
                    <ArrowUpRight className="h-3.5 w-3.5" strokeWidth={1.75} />
                  </Link>
                  <button
                    type="button"
                    disabled={downloadingPdf}
                    onClick={() => void handleDownloadPdf(activeReport.report_id)}
                    className="inline-flex items-center gap-1.5 rounded-full border border-accent px-4 py-2 text-xs font-medium text-accent transition-colors hover:bg-accent hover:text-white disabled:opacity-60"
                  >
                    <Download className="h-3.5 w-3.5" strokeWidth={1.75} />
                    {downloadingPdf ? "Downloading..." : "Download Report"}
                  </button>
                </div>
              </div>

              <div className="mt-5 flex flex-wrap items-center justify-between gap-3">
                <div
                  role="tablist"
                  aria-label="Show results for one test"
                  className="inline-flex rounded-full border border-hairline bg-subtle p-1"
                >
                  {TEST_FILTER_OPTIONS.map((opt) => {
                    const active = selectedTestFilter === opt;
                    return (
                      <button
                        key={opt}
                        type="button"
                        role="tab"
                        aria-selected={active}
                        onClick={() => setSelectedTestFilter(opt)}
                        className={`rounded-full px-3.5 py-1.5 text-xs font-medium transition-colors ${
                          active ? "bg-accent text-white" : "text-muted hover:text-ink"
                        }`}
                      >
                        {opt === "ALL" ? "All tests" : opt}
                      </button>
                    );
                  })}
                </div>
                <div className="flex items-center gap-4 text-[11px] text-muted">
                  {ANSWER_MARKS.map((m) => (
                    <span key={m.key} className="inline-flex items-center gap-1.5">
                      <span className={`h-2.5 w-2.5 rounded-full ${m.dot}`} />
                      {m.label}
                    </span>
                  ))}
                </div>
              </div>

              <div className="mt-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
                {testWiseBreakdown.map((tb) => {
                  const selected = selectedTestFilter === tb.code;
                  const denom = Math.max(1, tb.total);
                  return (
                    <button
                      key={tb.code}
                      type="button"
                      onClick={() =>
                        setSelectedTestFilter((prev) => (prev === tb.code ? "ALL" : tb.code))
                      }
                      className={`rounded-2xl border p-4 text-left transition-all ${
                        selected
                          ? "border-accent bg-subtle ring-1 ring-accent/30"
                          : "border-hairline bg-white/40 hover:border-accent/50"
                      }`}
                    >
                      <div className="flex items-baseline justify-between">
                        <span className="text-sm font-semibold text-ink">{tb.code}</span>
                        <span className="text-[11px] text-muted">{tb.total} answers</span>
                      </div>
                      <div className="mt-3 flex h-2 w-full overflow-hidden rounded-full bg-hairline">
                        {ANSWER_MARKS.map((m) => (
                          <div
                            key={m.key}
                            className={`${m.dot} transition-all duration-500`}
                            style={{ width: `${(tb[m.key] / denom) * 100}%` }}
                          />
                        ))}
                      </div>
                      <div className="mt-3 grid grid-cols-3 gap-1 text-center">
                        {ANSWER_MARKS.map((m) => (
                          <div key={m.key}>
                            <p
                              className={`font-mono text-base font-semibold ${
                                tb[m.key] > 0 ? m.text : "text-muted/50"
                              }`}
                            >
                              {tb[m.key]}
                            </p>
                            <p className="text-[10px] text-muted">{m.label}</p>
                          </div>
                        ))}
                      </div>
                    </button>
                  );
                })}
              </div>

              <div className="mt-8 border-t border-hairline pt-6">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <h3 className="font-serif text-lg font-normal text-ink">
                    Officer-Like Qualities shown
                    {selectedTestFilter !== "ALL" ? ` in ${selectedTestFilter}` : ""}
                  </h3>
                  <p className="text-xs text-muted">
                    <span className="font-mono font-semibold text-ink">{activeOlqCount}</span> of 15
                    qualities shown · number = strong answers tagged with that quality
                  </p>
                </div>

                <div className="mt-5 grid grid-cols-1 gap-x-10 gap-y-6 md:grid-cols-2">
                  {OLQ_FACTORS.map((factor) => (
                    <div key={factor.name}>
                      <p className="mb-2 text-[11px] font-semibold tracking-[0.08em] text-muted uppercase">
                        {factor.name}
                      </p>
                      <ul className="space-y-2">
                        {factor.olqs.map((name) => {
                          const count = olqCounts[name] ?? 0;
                          return (
                            <li key={name} className="flex items-center gap-3">
                              <span
                                className={`w-44 shrink-0 text-xs ${count > 0 ? "text-ink" : "text-muted"}`}
                              >
                                {name}
                              </span>
                              <span className="h-2.5 flex-1 overflow-hidden rounded-full bg-hairline/70">
                                <span
                                  className="block h-full rounded-full bg-accent transition-all duration-500"
                                  style={{ width: `${(count / maxOlqCount) * 100}%` }}
                                />
                              </span>
                              <span
                                className={`w-8 shrink-0 text-right font-mono text-xs font-semibold ${
                                  count > 0 ? "text-ink" : "text-muted/60"
                                }`}
                              >
                                {count}
                              </span>
                            </li>
                          );
                        })}
                      </ul>
                    </div>
                  ))}
                </div>
              </div>
            </section>
          )}

      {/* Right-Side Slide-Over Drawer: My SSB Schedule */}
      <div
        aria-hidden={!ssbDrawerOpen}
        className={`fixed inset-0 z-50 flex justify-end bg-black/40 backdrop-blur-[1px] transition-opacity duration-300 ease-out ${
          ssbDrawerOpen ? "pointer-events-auto opacity-100" : "pointer-events-none opacity-0"
        }`}
        onClick={() => setSsbDrawerOpen(false)}
      >
        <aside
          role="dialog"
          aria-modal="true"
          aria-label="My SSB schedule"
          onClick={(e) => e.stopPropagation()}
          className={`flex h-full w-full max-w-md flex-col overflow-y-auto border-l border-hairline bg-[#f7f8f6] p-6 shadow-2xl transition-transform duration-300 ease-out sm:p-7 ${
            ssbDrawerOpen ? "translate-x-0" : "translate-x-full"
          }`}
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
                onClick={() => setSsbDrawerOpen(false)}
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
                      min={(() => {
                        const d = new Date();
                        d.setDate(d.getDate() + 1);
                        const yyyy = d.getFullYear();
                        const mm = String(d.getMonth() + 1).padStart(2, "0");
                        const dd = String(d.getDate()).padStart(2, "0");
                        return `${yyyy}-${mm}-${dd}`;
                      })()}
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
                    onClick={() => setSsbDrawerOpen(false)}
                    className="px-3 py-2 text-xs font-medium text-muted hover:text-ink"
                  >
                    Cancel
                  </button>
                </div>
              </form>
            </div>

            {/* Saved SSB Attempts List */}
            <div className="mt-6 divide-y divide-hairline border-t border-hairline">
              {ssbSchedules.length === 0 ? (
                <p className="py-6 text-center text-xs text-muted">
                  No SSB dates added yet. Save a date above to start your countdown.
                </p>
              ) : (
                ssbSchedules.map((item) => {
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
                            onClick={() => handleRemoveSchedule(item.id)}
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
    </WorkspaceShell>
  );
}
