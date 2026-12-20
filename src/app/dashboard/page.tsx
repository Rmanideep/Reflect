"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  ArrowUpRight,
  BarChart3,
  Calendar,
  ClipboardCheck,
  X,
} from "lucide-react";
import { WorkspaceShell } from "@/components/WorkspaceShell";
import { API_BASE, apiFetch, getStoredToken } from "@/lib/api";
import { useAuth } from "@/lib/auth";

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

interface RecurringOLQ {
  olq: string;
  test_types: string[];
  occurrence_count: number;
  constructive_count: number;
  needs_reflection_count: number;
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
  recurring_olqs?: RecurringOLQ[];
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

const OFFICIAL_15_OLQS = [
  "Effective Intelligence",
  "Reasoning Ability",
  "Organizing Ability",
  "Power of Expression",
  "Social Adaptability",
  "Cooperation",
  "Sense of Responsibility",
  "Initiative",
  "Self-Confidence",
  "Speed of Decision",
  "Ability to Influence the Group",
  "Liveliness",
  "Determination",
  "Courage",
  "Stamina",
] as const;

const SHORT_OLQ: Record<string, string> = {
  "Effective Intelligence": "Eff. Intel",
  "Reasoning Ability": "Reasoning",
  "Organizing Ability": "Organizing",
  "Power of Expression": "Expression",
  "Social Adaptability": "Social Ad.",
  Cooperation: "Coop.",
  "Sense of Responsibility": "Responsib.",
  Initiative: "Initiative",
  "Self-Confidence": "Self-Conf.",
  "Speed of Decision": "Decision",
  "Ability to Influence the Group": "Influence",
  Liveliness: "Liveliness",
  Determination: "Determin.",
  Courage: "Courage",
  Stamina: "Stamina",
};

function getTimeGreeting(): string {
  const hr = new Date().getHours();
  if (hr < 12) return "Good morning";
  if (hr < 17) return "Good afternoon";
  return "Good evening";
}

function formatOlq(olq: string): string {
  if (!olq.includes("_")) return olq;
  return olq
    .split("_")
    .filter(Boolean)
    .map((p) => p.charAt(0).toUpperCase() + p.slice(1))
    .join(" ");
}

export default function DashboardPage() {
  const { user, loading: authLoading } = useAuth();

  const [reports, setReports] = useState<ReportHistoryItem[]>([]);
  const [detailsById, setDetailsById] = useState<Record<string, ReportDetail>>({});
  const [selectedReportId, setSelectedReportId] = useState<string | null>(null);
  const [selectedTestFilter, setSelectedTestFilter] = useState<TestFilter>("ALL");
  const [loadingData, setLoadingData] = useState(true);
  const [hoveredOlq, setHoveredOlq] = useState<string | null>(null);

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
    async function loadOne(reportId: string): Promise<void> {
      try {
        const detail = await apiFetch<ReportDetail>(`/api/v1/reports/${reportId}`);
        if (!cancelled) {
          setDetailsById((prev) => ({ ...prev, [reportId]: detail }));
        }
      } catch {
        // Leave that attempt out of the chart if it cannot be loaded.
      }
    }
    async function loadDashboard() {
      setLoadingData(true);
      try {
        const list = await apiFetch<ReportHistoryItem[]>("/api/v1/reports");
        if (cancelled) return;
        setReports(list);

        const completed = list.filter((r) => r.report_id);
        const firstId = completed[0]?.report_id ?? null;
        if (firstId) setSelectedReportId(firstId);
        if (!firstId) return;

        await loadOne(firstId);
        if (cancelled) return;
        setLoadingData(false);
        const rest = completed.slice(1, 8).map((r) => r.report_id).filter((id): id is string => Boolean(id));
        await Promise.all(rest.map((id) => loadOne(id)));
      } catch {
        // Empty dashboard if offline or unauthenticated
      } finally {
        if (!cancelled) setLoadingData(false);
      }
    }
    loadDashboard();
    return () => {
      cancelled = true;
    };
  }, [authLoading, user]);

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

  const activeReport = selectedReportId ? detailsById[selectedReportId] ?? null : null;

  const olqBars = useMemo(() => {
    if (selectedTestFilter === "ALL") {
      const lookup = new Map(
        (activeReport?.recurring_olqs ?? []).map((o) => [
          formatOlq(o.olq).toLowerCase(),
          o,
        ]),
      );
      return OFFICIAL_15_OLQS.map((name) => {
        const entry = lookup.get(name.toLowerCase());
        return {
          name,
          short: SHORT_OLQ[name] ?? name,
          strong: entry?.constructive_count ?? 0,
          needsWork: entry?.needs_reflection_count ?? 0,
          total: entry?.occurrence_count ?? 0,
        };
      });
    }

    const strongMap = new Map<string, number>();
    const weakMap = new Map<string, number>();
    for (const h of activeReport?.booklet_highlights ?? []) {
      if ((h.test_type || "").toUpperCase() !== selectedTestFilter) continue;
      for (const rawOlq of h.potential_olqs ?? []) {
        const key = formatOlq(rawOlq).toLowerCase();
        if (h.color === "green") {
          strongMap.set(key, (strongMap.get(key) ?? 0) + 1);
        } else if (h.color === "red") {
          weakMap.set(key, (weakMap.get(key) ?? 0) + 1);
        }
      }
    }
    return OFFICIAL_15_OLQS.map((name) => {
      const k = name.toLowerCase();
      const s = strongMap.get(k) ?? 0;
      const w = weakMap.get(k) ?? 0;
      return {
        name,
        short: SHORT_OLQ[name] ?? name,
        strong: s,
        needsWork: w,
        total: s + w,
      };
    });
  }, [activeReport, selectedTestFilter]);

  const maxOlqBar = useMemo(
    () => Math.max(4, ...olqBars.map((b) => Math.max(b.strong + b.needsWork, b.total))),
    [olqBars],
  );

  const activeHighlights = useMemo(() => {
    const all = activeReport?.booklet_highlights ?? [];
    if (selectedTestFilter === "ALL") return all;
    return all.filter((b) => (b.test_type || "").toUpperCase() === selectedTestFilter);
  }, [activeReport, selectedTestFilter]);

  const greenCount = activeHighlights.filter((b) => b.color === "green").length;
  const yellowCount = activeHighlights.filter((b) => b.color === "yellow").length;
  const redCount = activeHighlights.filter((b) => b.color === "red").length;
  const activeOlqCount = olqBars.filter((o) => o.strong > 0).length;

  // Test-wise breakdown across TAT, WAT, SRT, SDT for the selected report
  const testWiseBreakdown = useMemo(() => {
    const all = activeReport?.booklet_highlights ?? [];
    return (["TAT", "WAT", "SRT", "SDT"] as const).map((code) => {
      const items = all.filter((b) => (b.test_type || "").toUpperCase() === code);
      const green = items.filter((b) => b.color === "green").length;
      const yellow = items.filter((b) => b.color === "yellow").length;
      const red = items.filter((b) => b.color === "red").length;
      return { code, total: items.length, green, yellow, red };
    });
  }, [activeReport]);

  // Trend series across up to 8 recent completed reports (filtered by selectedTestFilter)
  const trendSeries = useMemo(() => {
    const ordered = [...completedReports]
      .slice(0, 8)
      .reverse()
      .map((r, idx) => {
        const d = r.report_id ? detailsById[r.report_id] : undefined;
        const items = (d?.booklet_highlights ?? []).filter(
          (b) => selectedTestFilter === "ALL" || (b.test_type || "").toUpperCase() === selectedTestFilter,
        );
        const greens = items.filter((b) => b.color === "green").length;
        const reds = items.filter((b) => b.color === "red").length;
        return {
          label: `#${idx + 1}`,
          date: new Date(r.created_at).toLocaleDateString(undefined, { month: "short", day: "numeric" }),
          greens,
          reds,
        };
      });
    return ordered;
  }, [completedReports, detailsById, selectedTestFilter]);

  const firstName = useMemo(() => {
    const raw = user?.full_name?.trim().split(" ")[0] || "";
    return raw ? raw.charAt(0).toUpperCase() + raw.slice(1) : "Candidate";
  }, [user]);

  const activeQuote = ARMY_QUOTES[quoteIdx % ARMY_QUOTES.length];

  async function handleDownloadPdf(reportId: string) {
    const token = getStoredToken();
    let res: Response;
    try {
      res = await fetch(`${API_BASE}/api/v1/reports/${reportId}/pdf`, {
        headers: token ? { Authorization: `Bearer ${token}` } : undefined,
      });
    } catch {
      window.alert("Couldn't download the PDF. Check your connection and try again.");
      return;
    }
    if (!res.ok) {
      const body = await res.json().catch(() => null);
      window.alert(body?.detail || "Couldn't download the PDF. Please try again in a moment.");
      return;
    }
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `reflect_ssb_report_${reportId.slice(0, 8)}.pdf`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 60_000);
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
                      <p className="text-muted">Psychology</p>
                      <p className="font-mono font-semibold text-ink">
                        {activeReport ? `${greenCount} Green · ${redCount} Red` : "—"}
                      </p>
                    </div>
                  </div>
                </div>
              </div>

              <Link
                href={activeReport ? `/reports/${activeReport.report_id}` : "/evaluation"}
                className="mt-5 inline-flex w-full items-center justify-center gap-1.5 rounded-full bg-[#1f3522] px-4 py-2.5 text-xs font-medium text-white transition-colors hover:bg-[#162718]"
              >
                <span>
                  {activeReport ? "View latest dossier" : "Start full psych evaluation"}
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
              <div className="flex w-full items-center gap-3">
                <span className="shrink-0 text-[11px] font-semibold tracking-[0.12em] text-white/70 uppercase">
                  SSB Countdown
                </span>
                <span className="h-px flex-1 bg-white/15" />
                <Calendar className="h-3.5 w-3.5 text-white/70 transition-transform duration-150 group-hover:scale-110" strokeWidth={1.75} />
              </div>

              <div className="my-auto flex items-baseline gap-3 py-5">
                {daysToSsb !== null ? (
                  <>
                    <span className="font-mono text-5xl font-bold tracking-tight text-white">
                      {daysToSsb >= 0 ? daysToSsb : 0}
                    </span>
                    <span className="whitespace-pre-line text-[11px] font-semibold leading-tight tracking-[0.08em] text-white/80 uppercase">
                      {daysToSsb === 1
                        ? "Day\nUntil SSB"
                        : daysToSsb === 0
                          ? "Today is\nSSB Day"
                          : daysToSsb < 0
                            ? "Target\nPassed"
                            : "Days\nUntil SSB"}
                    </span>
                  </>
                ) : (
                  <div>
                    <p className="font-serif text-2xl font-normal text-white">
                      Set SSB Date
                    </p>
                    <p className="mt-1 text-xs text-white/70">
                      Add your upcoming SSB schedule
                    </p>
                  </div>
                )}
              </div>

              <div className="w-full pt-3">
                <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/15">
                  <div
                    className="h-full rounded-full bg-[#d4a024] transition-all duration-500"
                    style={{ width: `${countdownProgress}%` }}
                  />
                </div>
                <p className="mt-2.5 text-xs text-white/80">
                  {activeSsb
                    ? `${activeSsb.service} · ${activeSsb.board} · ${formatReadableDate(activeSsb.date)}`
                    : "Schedule SSB"}
                </p>
              </div>
            </button>
          </section>

          {/* Test-Wise Filter & Per-Test Breakdown Bar */}
          {activeReport && (
            <section className="glass rounded-[1.75rem] p-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="font-serif text-xl font-normal text-ink">
                    Test-Wise Progress Breakdown
                  </h2>
                  <p className="mt-0.5 text-xs text-muted">
                    Select any test to filter all graphs and OLQ breakdowns below
                  </p>
                </div>

                <div
                  role="tablist"
                  aria-label="Filter dashboard graphs by test"
                  className="inline-flex rounded-lg border border-hairline bg-subtle p-1"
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
                        className={`rounded-md px-3 py-1.5 font-mono text-xs font-medium transition-colors ${
                          active
                            ? "bg-accent text-white"
                            : "text-muted hover:text-ink"
                        }`}
                      >
                        {opt === "ALL" ? "All Tests" : opt}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
                {testWiseBreakdown.map((tb) => {
                  const selected = selectedTestFilter === tb.code;
                  const denom = Math.max(1, tb.total);
                  const greenPct = Math.round((tb.green / denom) * 100);
                  const redPct = Math.round((tb.red / denom) * 100);
                  return (
                    <button
                      key={tb.code}
                      type="button"
                      onClick={() =>
                        setSelectedTestFilter((prev) => (prev === tb.code ? "ALL" : tb.code))
                      }
                      className={`rounded-lg border p-3.5 text-left transition-all ${
                        selected
                          ? "border-accent bg-subtle ring-1 ring-accent/30"
                          : "border-hairline bg-subtle/40 hover:border-accent/50"
                      }`}
                    >
                      <div className="flex items-center justify-between">
                        <span className="font-mono text-xs font-semibold text-ink">{tb.code}</span>
                        <span className="font-mono text-[11px] text-muted">{tb.total} items</span>
                      </div>
                      <div className="mt-2 flex items-center gap-3 font-mono text-[11px]">
                        <span className="text-accent">{tb.green} Strong</span>
                        <span className="text-red-700">{tb.red} Flagged</span>
                      </div>
                      <div className="mt-2 flex h-1.5 w-full overflow-hidden rounded-full bg-hairline">
                        <div className="bg-accent transition-all duration-500" style={{ width: `${greenPct}%` }} />
                        <div className="bg-red-700 transition-all duration-500" style={{ width: `${redPct}%` }} />
                      </div>
                    </button>
                  );
                })}
              </div>
            </section>
          )}

          {/* Row 2: OLQs Bar Graph (with Test Attempt Switcher) + Progress Trend */}
          <section className="grid grid-cols-1 gap-6 lg:grid-cols-12">
            {/* Left (7 cols): Interactive Animated OLQ Bar Graph */}
            <div className="glass rounded-[1.75rem] p-6 lg:col-span-7">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="font-serif text-xl font-normal text-ink">
                    OLQ Exhibitions Bar Graph
                  </h2>
                  <p className="mt-0.5 text-xs text-muted">
                    Strong vs. Needs Work tags across all 15 Officer-Like Qualities
                  </p>
                </div>

                {completedReports.length > 0 && (
                  <select
                    aria-label="Switch attempted evaluation report"
                    value={selectedReportId || ""}
                    onChange={(e) => setSelectedReportId(e.target.value)}
                    className="rounded-2xl border border-hairline bg-subtle px-3 py-1.5 font-mono text-xs text-ink focus:border-accent focus:outline-none"
                  >
                    {completedReports.map((r, i) => (
                      <option key={r.report_id!} value={r.report_id!}>
                        Attempt #{completedReports.length - i} ·{" "}
                        {new Date(r.created_at).toLocaleDateString()}
                      </option>
                    ))}
                  </select>
                )}
              </div>

              {loadingData ? (
                <p className="py-16 text-center text-xs text-muted">
                  Loading OLQ graph...
                </p>
              ) : !activeReport ? (
                <div className="my-10 border border-dashed border-hairline bg-subtle p-8 text-center">
                  <p className="text-sm text-ink">No evaluation report yet.</p>
                  <p className="mt-1 text-xs text-muted">
                    Complete an evaluation to see your 15 OLQ bars populate live.
                  </p>
                </div>
              ) : (
                <div className="mt-6">
                  <div className="mb-3 flex items-center justify-between text-[11px] text-muted">
                    <div className="flex items-center gap-4">
                      <span className="inline-flex items-center gap-1.5">
                        <span className="h-2.5 w-2.5 bg-accent" />
                        Strong
                      </span>
                      <span className="inline-flex items-center gap-1.5">
                        <span className="h-2.5 w-2.5 bg-ink/25" />
                        Needs Work
                      </span>
                    </div>
                    {hoveredOlq && (
                      <span className="font-mono text-ink">{hoveredOlq}</span>
                    )}
                  </div>

                  <div className="flex h-52 items-end gap-1.5 border-b border-hairline pb-2 pt-4">
                    {olqBars.map((bar) => {
                      const strongH = Math.round((bar.strong / maxOlqBar) * 100);
                      const weakH = Math.round((bar.needsWork / maxOlqBar) * 100);
                      return (
                        <div
                          key={bar.name}
                          onMouseEnter={() =>
                            setHoveredOlq(
                              `${bar.name}: ${bar.strong} Strong, ${bar.needsWork} Needs Work`,
                            )
                          }
                          onMouseLeave={() => setHoveredOlq(null)}
                          className="group flex h-full flex-1 flex-col items-center justify-end gap-1"
                        >
                          <div className="flex h-full w-full items-end justify-center gap-0.5">
                            <div
                              style={{ height: `${Math.max(bar.strong > 0 ? 8 : 2, strongH)}%` }}
                              className="w-2.5 rounded-t-xs bg-accent transition-all duration-500 group-hover:bg-accent-hover"
                            />
                            <div
                              style={{ height: `${Math.max(bar.needsWork > 0 ? 8 : 0, weakH)}%` }}
                              className="w-2 rounded-t-xs bg-ink/25 transition-all duration-500"
                            />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                  <div className="mt-2 flex gap-1.5">
                    {olqBars.map((bar) => (
                      <span
                        key={bar.name}
                        className="flex-1 truncate text-center font-mono text-[9px] text-muted"
                        title={bar.name}
                      >
                        {bar.short}
                      </span>
                    ))}
                  </div>
                </div>
              )}
            </div>

            {/* Right (5 cols): Attempt Progress Line Chart */}
            <div className="glass rounded-[1.75rem] p-6 lg:col-span-5">
              <h2 className="font-serif text-xl font-normal text-ink">
                Attempt Progress Trend
              </h2>
              <p className="mt-0.5 text-xs text-muted">
                Green (constructive) vs. Red (flagged) responses across attempts
              </p>

              {trendSeries.length === 0 ? (
                <div className="my-10 border border-dashed border-hairline bg-subtle p-8 text-center">
                  <p className="text-xs text-muted">
                    Trend line will appear once you have saved evaluations.
                  </p>
                </div>
              ) : (
                <div className="mt-6">
                  {(() => {
                    const maxY = Math.max(
                      10,
                      ...trendSeries.flatMap((t) => [t.greens, t.reds]),
                    );
                    const w = 320;
                    const h = 165;
                    const pad = 24;
                    const xAt = (i: number) =>
                      trendSeries.length === 1
                        ? w / 2
                        : pad + (i * (w - 2 * pad)) / (trendSeries.length - 1);
                    const yAt = (v: number) =>
                      h - pad - (v / maxY) * (h - 2 * pad);

                    const greenPts = trendSeries
                      .map((t, i) => `${xAt(i).toFixed(1)},${yAt(t.greens).toFixed(1)}`)
                      .join(" ");
                    const redPts = trendSeries
                      .map((t, i) => `${xAt(i).toFixed(1)},${yAt(t.reds).toFixed(1)}`)
                      .join(" ");

                    return (
                      <svg viewBox={`0 0 ${w} ${h}`} className="h-48 w-full">
                        {[0.25, 0.5, 0.75, 1].map((f) => {
                          const y = yAt(maxY * f);
                          return (
                            <line
                              key={f}
                              x1={pad}
                              y1={y}
                              x2={w - pad}
                              y2={y}
                              stroke="#eaeaea"
                              strokeWidth={1}
                            />
                          );
                        })}
                        {trendSeries.length > 1 && (
                          <>
                            <polyline
                              fill="none"
                              stroke="#305235"
                              strokeWidth={2}
                              points={greenPts}
                            />
                            <polyline
                              fill="none"
                              stroke="#b91c1c"
                              strokeWidth={1.75}
                              strokeDasharray="4 3"
                              points={redPts}
                            />
                          </>
                        )}
                        {trendSeries.map((t, i) => (
                          <g key={t.label}>
                            <circle cx={xAt(i)} cy={yAt(t.greens)} r={3.5} fill="#305235" />
                            <circle cx={xAt(i)} cy={yAt(t.reds)} r={3} fill="#b91c1c" />
                            <text
                              x={xAt(i)}
                              y={h - 6}
                              textAnchor="middle"
                              className="fill-muted font-mono text-[9px]"
                            >
                              {t.date}
                            </text>
                          </g>
                        ))}
                      </svg>
                    );
                  })()}
                  <div className="mt-2 flex items-center gap-4 text-[11px] text-muted">
                    <span className="inline-flex items-center gap-1.5">
                      <span className="h-2 w-2 bg-accent" />
                      Green Responses
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                      <span className="h-2 w-2 bg-red-700" />
                      Red Flagged
                    </span>
                  </div>
                </div>
              )}
            </div>
          </section>

          {/* Row 2.5: 4 Official OLQ Factor Conglomerates (from Selected Evaluation Report) */}
          {activeReport && (
            <section className="glass rounded-[1.75rem] p-6">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="font-serif text-xl font-normal text-ink">
                    4 Official OLQ Factor Groups
                  </h2>
                  <p className="mt-0.5 text-xs text-muted">
                    Factor-level standing from your selected evaluation report
                  </p>
                </div>
                <Link
                  href={`/reports/${activeReport.report_id}#answer-booklet`}
                  className="text-xs font-medium text-accent hover:underline"
                >
                  Open Answer Booklet →
                </Link>
              </div>
              <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
                {[
                  {
                    name: "Factor I: Planning & Organizing",
                    olqs: ["Effective Intelligence", "Reasoning Ability", "Organizing Ability", "Power of Expression"],
                  },
                  {
                    name: "Factor II: Social Adjustment",
                    olqs: ["Social Adaptability", "Cooperation", "Sense of Responsibility"],
                  },
                  {
                    name: "Factor III: Social Effectiveness",
                    olqs: ["Initiative", "Self-Confidence", "Speed of Decision", "Ability to Influence the Group", "Liveliness"],
                  },
                  {
                    name: "Factor IV: Dynamic",
                    olqs: ["Determination", "Courage", "Stamina"],
                  },
                ].map((factor) => {
                  const matched = olqBars.filter((b) => factor.olqs.includes(b.name));
                  const strongSum = matched.reduce((acc, b) => acc + b.strong, 0);
                  const weakSum = matched.reduce((acc, b) => acc + b.needsWork, 0);
                  const total = Math.max(1, strongSum + weakSum);
                  const strongPct = Math.round((strongSum / total) * 100);
                  return (
                    <div key={factor.name} className="rounded-lg border border-hairline bg-subtle/50 p-4">
                      <p className="text-xs font-semibold text-ink">{factor.name}</p>
                      <div className="mt-2.5 flex items-baseline justify-between font-mono text-xs">
                        <span className="text-accent">{strongSum} Strong</span>
                        <span className="text-red-700">{weakSum} Weak</span>
                      </div>
                      <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-hairline">
                        <div
                          className="h-full rounded-full bg-accent transition-all duration-500"
                          style={{ width: `${strongSum + weakSum > 0 ? strongPct : 0}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>
          )}

          {/* Row 3: Recent Attempted Tests Table */}
          <section className="glass rounded-[1.75rem] p-6">
            <div className="flex items-center justify-between">
              <h2 className="font-serif text-xl font-normal text-ink">
                Attempted Evaluations
              </h2>
              <Link
                href="/reports"
                className="text-xs font-medium text-accent hover:underline"
              >
                View All
              </Link>
            </div>

            {completedReports.length === 0 ? (
              <p className="mt-4 text-xs text-muted">
                No completed evaluations yet. Start an evaluation or practice session from the sidebar.
              </p>
            ) : (
              <div className="mt-4 overflow-x-auto">
                <table className="w-full border-collapse text-left text-xs">
                  <thead>
                    <tr className="border-b border-hairline text-muted">
                      <th className="py-2.5 font-medium">Attempt</th>
                      <th className="py-2.5 font-medium">Date</th>
                      <th className="py-2.5 font-medium">Active OLQs</th>
                      <th className="py-2.5 font-medium">Green / Red</th>
                      <th className="py-2.5 text-right font-medium">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-hairline">
                    {completedReports.slice(0, 6).map((item, idx) => {
                      const d = item.report_id ? detailsById[item.report_id] : undefined;
                      const greens = (d?.booklet_highlights ?? []).filter((b) => b.color === "green").length;
                      const reds = (d?.booklet_highlights ?? []).filter((b) => b.color === "red").length;
                      const olqs = d?.recurring_olqs?.length ?? 0;
                      const isSel = item.report_id === selectedReportId;
                      return (
                        <tr
                          key={item.evaluation_id}
                          onClick={() => item.report_id && setSelectedReportId(item.report_id)}
                          className={`cursor-pointer transition-colors ${
                            isSel ? "bg-subtle" : "hover:bg-subtle/50"
                          }`}
                        >
                          <td className="py-3 font-medium text-ink">
                            Evaluation #{completedReports.length - idx}
                          </td>
                          <td className="py-3 font-mono text-muted">
                            {new Date(item.created_at).toLocaleDateString()}
                          </td>
                          <td className="py-3 font-mono text-ink">{olqs} / 15</td>
                          <td className="py-3 font-mono">
                            <span className="text-accent">{greens}</span>
                            {" / "}
                            <span className="text-red-700">{reds}</span>
                          </td>
                          <td className="py-3 text-right">
                            <div className="inline-flex items-center gap-3">
                              <Link
                                href={`/reports/${item.report_id}`}
                                onClick={(e) => e.stopPropagation()}
                                className="font-medium text-accent hover:underline"
                              >
                                Report
                              </Link>
                              <Link
                                href={`/reports/${item.report_id}#answer-booklet`}
                                onClick={(e) => e.stopPropagation()}
                                className="text-ink hover:text-accent hover:underline"
                              >
                                Booklet
                              </Link>
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  if (item.report_id) void handleDownloadPdf(item.report_id);
                                }}
                                className="text-muted hover:text-ink"
                              >
                                PDF
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </section>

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
