"use client";

import dynamic from "next/dynamic";
import { memo, useCallback, useEffect, useMemo, useRef, useState, useTransition } from "react";
import Link from "next/link";
import { ArrowUpRight, Calendar, Check, ChevronDown, Download } from "lucide-react";
import { WorkspaceShell } from "@/components/WorkspaceShell";
import { API_BASE, apiFetch, downloadPdf, getStoredToken } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { isPiqReady, type PiqSnapshot } from "@/lib/piq";
import {
  DashboardReportDetail,
  DashboardReportHistoryItem,
  getCachedReportDetail,
  getCachedReports,
  setCachedReportDetail,
  setCachedReports,
} from "@/lib/dashboard-cache";
import {
  ANSWER_MARKS,
  OLQ_FACTORS,
  countMarks,
  countOlqs,
  filterByTest,
  formatAttemptDate,
  testBreakdown,
} from "@/lib/evaluation";
import type { SsbScheduleItem } from "@/components/SsbScheduleDrawer";
import { computeDaysDiff, formatReadableDate } from "@/components/SsbScheduleDrawer";

// Lazy-load the drawer only when opened so it adds zero mount/re-render cost when closed.
const SsbScheduleDrawer = dynamic(() => import("@/components/SsbScheduleDrawer"), {
  ssr: false,
});

type TestFilter = "ALL" | "TAT" | "WAT" | "SRT" | "SDT";
const TEST_FILTER_OPTIONS: TestFilter[] = ["ALL", "TAT", "WAT", "SRT", "SDT"];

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

const AttemptPicker = memo(function AttemptPicker({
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
        <span className="font-semibold text-ink">Test {selected.number}</span>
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
                      <span className="font-semibold text-ink">Test {a.number}</span>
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
});

const GreetingCard = memo(function GreetingCard({
  greeting,
  firstName,
  quote,
  quoteKey,
}: {
  greeting: string;
  firstName: string;
  quote: { quote: string; author: string };
  quoteKey: number;
}) {
  return (
    <div className="glass relative flex flex-col justify-between overflow-hidden rounded-[1.75rem] p-6 transition-all duration-150 hover:shadow-md">
      <div className="relative z-10">
        <p className="text-base font-medium text-muted">{greeting},</p>
        <h1 className="type-page mt-1 text-ink">{firstName}</h1>
      </div>

      <div key={quoteKey} className="animate-fade-up relative z-10 mt-6 border-t border-ink/10 pt-4">
        <p className="font-serif text-base italic leading-relaxed text-ink sm:text-[17px]">
          &ldquo;{quote.quote}&rdquo;
        </p>
        <p className="mt-2 text-xs font-semibold tracking-wide text-accent">
          — {quote.author}
        </p>
      </div>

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
  );
});

const ReadinessCard = memo(function ReadinessCard({
  completedCount,
  activeOlqCount,
  hasActiveReport,
  markCounts,
  latestReportId,
  loading,
}: {
  completedCount: number;
  activeOlqCount: number;
  hasActiveReport: boolean;
  markCounts: Record<"green" | "yellow" | "red", number>;
  latestReportId: string | null;
  loading: boolean;
}) {
  const readinessPct =
    completedCount > 0 ? Math.min(100, Math.round((activeOlqCount / 15) * 100)) : 22;
  const ringCircumference = 2 * Math.PI * 36;
  const ringOffset = ringCircumference - (readinessPct / 100) * ringCircumference;

  return (
    <div className="glass flex flex-col justify-between rounded-2xl p-5 transition-all duration-150 hover:border-ink/25 sm:rounded-[1.75rem] sm:p-6">
      <div>
        <p className="text-[11px] font-semibold tracking-[0.12em] text-muted uppercase">
          Readiness
        </p>

        <div className="mt-4 flex items-center gap-5">
          <div className="relative flex h-24 w-24 shrink-0 items-center justify-center">
            <svg className="h-24 w-24 -rotate-90" viewBox="0 0 88 88">
              <circle cx="44" cy="44" r="36" fill="none" stroke="#eaeaea" strokeWidth="6.5" />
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
                className="transition-all duration-500 ease-out"
              />
            </svg>
            <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
              {loading ? (
                <span className="h-3.5 w-10 animate-pulse rounded bg-hairline" />
              ) : (
                <>
                  <span className="font-mono text-sm font-bold text-ink">
                    {completedCount > 0 ? `${activeOlqCount}/15` : "Check"}
                  </span>
                  <span className="text-[9px] text-muted">
                    {completedCount > 0 ? "Strong OLQs" : "First score"}
                  </span>
                </>
              )}
            </div>
          </div>

          <div className="flex-1 space-y-2.5 text-xs">
            <div className="border-b border-hairline pb-2">
              <p className="text-muted">Evaluations</p>
              {loading ? (
                <div className="mt-1 h-3.5 w-20 animate-pulse rounded bg-hairline" />
              ) : (
                <p className="font-mono font-semibold text-ink">
                  {completedCount > 0 ? `${completedCount} Completed` : "—"}
                </p>
              )}
            </div>
            <div>
              <p className="text-muted">Answers</p>
              {loading ? (
                <div className="mt-1 space-y-1.5">
                  <div className="h-2.5 w-24 animate-pulse rounded bg-hairline" />
                  <div className="h-2.5 w-20 animate-pulse rounded bg-hairline" />
                </div>
              ) : hasActiveReport ? (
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
  );
});

const CountdownCard = memo(function CountdownCard({
  activeSsb,
  daysToSsb,
  onOpen,
}: {
  activeSsb: SsbScheduleItem | null;
  daysToSsb: number | null;
  onOpen: () => void;
}) {
  const countdownProgress =
    daysToSsb === null
      ? 18
      : daysToSsb <= 0
        ? 100
        : Math.max(10, Math.min(95, Math.round(((30 - Math.min(30, daysToSsb)) / 30) * 100)));

  return (
    <button
      type="button"
      onClick={onOpen}
      className="group flex flex-col justify-between rounded-2xl bg-accent p-5 text-left text-white transition-all duration-150 hover:bg-accent-hover active:scale-[0.99] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent sm:rounded-[1.75rem] sm:p-6"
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
  );
});

const EvaluationSkeleton = memo(function EvaluationSkeleton() {
  return (
    <section className="glass rounded-[1.75rem] p-6" aria-busy="true" aria-label="Loading evaluation">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="space-y-2">
          <div className="h-5 w-36 animate-pulse rounded bg-hairline" />
          <div className="h-3 w-64 animate-pulse rounded bg-hairline/70" />
        </div>
        <div className="flex gap-2">
          <div className="h-9 w-36 animate-pulse rounded-full bg-hairline" />
          <div className="h-9 w-24 animate-pulse rounded-full bg-hairline" />
        </div>
      </div>
      <div className="mt-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
        {Array.from({ length: 4 }).map((_, i) => (
          <div key={i} className="h-28 animate-pulse rounded-2xl border border-hairline bg-white/40" />
        ))}
      </div>
      <div className="mt-8 grid grid-cols-1 gap-x-10 gap-y-4 border-t border-hairline pt-6 md:grid-cols-2">
        {Array.from({ length: 6 }).map((_, i) => (
          <div key={i} className="h-4 animate-pulse rounded bg-hairline/70" />
        ))}
      </div>
    </section>
  );
});

const TestBreakdownGrid = memo(function TestBreakdownGrid({
  items,
  selectedTestFilter,
  onToggleTest,
}: {
  items: ReturnType<typeof testBreakdown>;
  selectedTestFilter: TestFilter;
  onToggleTest: (code: TestFilter) => void;
}) {
  return (
    <div className="mt-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
      {items.map((tb) => {
        const selected = selectedTestFilter === tb.code;
        const denom = Math.max(1, tb.total);
        return (
          <button
            key={tb.code}
            type="button"
            onClick={() => onToggleTest(tb.code as TestFilter)}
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
                  className={`${m.dot} transition-all duration-300`}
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
  );
});

const OlqGrid = memo(function OlqGrid({
  olqCounts,
  maxOlqCount,
  activeOlqCount,
  selectedTestFilter,
}: {
  olqCounts: Record<string, number>;
  maxOlqCount: number;
  activeOlqCount: number;
  selectedTestFilter: TestFilter;
}) {
  return (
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
                        className="block h-full rounded-full bg-accent transition-all duration-300"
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
  );
});

function getTimeGreeting(): string {
  const hr = new Date().getHours();
  if (hr < 12) return "Good morning";
  if (hr < 17) return "Good afternoon";
  return "Good evening";
}

async function fetchJsonWithAbort<T>(path: string, signal: AbortSignal): Promise<T> {
  const token = getStoredToken();
  const res = await fetch(`${API_BASE}${path}`, {
    signal,
    headers: token ? { Authorization: `Bearer ${token}` } : {},
  });
  if (!res.ok) {
    throw new Error(`HTTP ${res.status}`);
  }
  return (await res.json()) as T;
}

export default function DashboardPage() {
  const { user, loading: authLoading } = useAuth();
  const [, startTransition] = useTransition();

  const [reports, setReports] = useState<DashboardReportHistoryItem[]>([]);
  const [detailsById, setDetailsById] = useState<Record<string, DashboardReportDetail>>({});
  const [selectedReportId, setSelectedReportId] = useState<string | null>(null);
  const [selectedTestFilter, setSelectedTestFilter] = useState<TestFilter>("ALL");
  const [loadingList, setLoadingList] = useState(true);
  const [loadingDetail, setLoadingDetail] = useState(false);
  const [downloadingPdf, setDownloadingPdf] = useState(false);
  const [failedReportId, setFailedReportId] = useState<string | null>(null);
  const [quoteIdx, setQuoteIdx] = useState<number>(0);

  // Isolated SSB schedule state; the drawer itself is lazy-mounted only while open.
  const [ssbSchedules, setSsbSchedules] = useState<SsbScheduleItem[]>([]);
  const [ssbDrawerOpen, setSsbDrawerOpen] = useState(false);
  const [nextAction, setNextAction] = useState<{ title: string; detail: string; href: string; label: string } | null>(null);

  const detailAbortRef = useRef<AbortController | null>(null);
  const detailsRef = useRef<Record<string, DashboardReportDetail>>({});
  detailsRef.current = detailsById;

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

  // Single round-trip bootstrap with stale-while-revalidate caching & AbortController
  useEffect(() => {
    if (authLoading) return;
    if (!user) {
      setLoadingList(false);
      return;
    }

    const userId = user.user_id;
    const cachedList = getCachedReports(userId);
    if (cachedList.data) {
      setReports(cachedList.data);
      const firstId = cachedList.data.find((r) => r.report_id)?.report_id ?? null;
      setSelectedReportId((prev) => prev ?? firstId);
      if (firstId) {
        const cachedDet = getCachedReportDetail(firstId);
        if (cachedDet.data) {
          setDetailsById((prev) => (prev[firstId] ? prev : { ...prev, [firstId]: cachedDet.data! }));
        }
      }
      setLoadingList(false);
      if (!cachedList.isStale) return;
    }

    const controller = new AbortController();
    if (!cachedList.data) setLoadingList(true);

    fetchJsonWithAbort<{
      reports: DashboardReportHistoryItem[];
      latest_detail: DashboardReportDetail | null;
    }>("/api/v1/reports/dashboard/init", controller.signal)
      .then((payload) => {
        const list = payload.reports || [];
        setCachedReports(userId, list);
        setReports(list);
        const firstId = list.find((r) => r.report_id)?.report_id ?? null;
        if (payload.latest_detail && payload.latest_detail.report_id) {
          setCachedReportDetail(payload.latest_detail.report_id, payload.latest_detail);
          setDetailsById((prev) => ({
            ...prev,
            [payload.latest_detail!.report_id]: payload.latest_detail!,
          }));
        }
        setSelectedReportId((prev) => prev ?? firstId);
      })
      .catch((err) => {
        if (err instanceof DOMException && err.name === "AbortError") return;
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoadingList(false);
      });

    return () => {
      controller.abort();
    };
  }, [authLoading, user]);

  useEffect(() => {
    if (authLoading || !user) {
      setNextAction(null);
      return;
    }
    let cancelled = false;
    Promise.allSettled([
      apiFetch<PiqSnapshot>("/api/v1/piq"),
      apiFetch<Array<{ category: string; title: string; href: string | null; subtitle: string }>>(
        "/api/v1/reports/history",
      ),
      apiFetch<{ stats: { current_lesson_id: string | null }; piq_lesson: { has_piq: boolean } }>(
        "/api/v1/interview/course",
      ),
    ]).then(([piqRes, historyRes, courseRes]) => {
      if (cancelled) return;
      const piq = piqRes.status === "fulfilled" ? piqRes.value : null;
      if (!isPiqReady(piq)) {
        setNextAction({
          title: "Add your PIQ",
          detail: "Interview questions and the full evaluation work better once your PIQ is saved.",
          href: "/profile",
          label: "Complete PIQ",
        });
        return;
      }
      const history = historyRes.status === "fulfilled" ? historyRes.value : [];
      const rewrite = history.find(
        (item) => item.category === "Practice" && item.subtitle.includes("need work") && item.href,
      );
      if (rewrite?.href) {
        setNextAction({
          title: `Rewrite ${rewrite.title}`,
          detail: "Open the last analysis, rewrite the answers that need work, then take the next set.",
          href: rewrite.href,
          label: "Open analysis",
        });
        return;
      }
      const lessonId =
        courseRes.status === "fulfilled" ? courseRes.value.stats.current_lesson_id : null;
      if (lessonId) {
        setNextAction({
          title: "Continue interview practice",
          detail: "Hear the next officer question, answer it, then practise the follow-up.",
          href: `/interview/${lessonId}`,
          label: "Open lesson",
        });
        return;
      }
      if (!history.some((item) => item.category === "Practice")) {
        setNextAction({
          title: "Start TAT Set 1",
          detail: "A short psychology set is the fastest way to begin daily practice.",
          href: "/tests/tat?mode=practice&set=1",
          label: "Start set",
        });
        return;
      }
      setNextAction({
        title: "Take a full evaluation",
        detail: "When you want marks across TAT, WAT, SRT, and SDT together, start the full battery.",
        href: "/evaluation",
        label: "Start evaluation",
      });
    });
    return () => {
      cancelled = true;
    };
  }, [authLoading, user]);

  // Fetch slim dashboard detail on attempt switch (SWR cache + AbortController)
  useEffect(() => {
    if (!selectedReportId) {
      setLoadingDetail(false);
      return;
    }
    const existing = detailsRef.current[selectedReportId];
    const cached = getCachedReportDetail(selectedReportId);
    if (existing && !cached.isStale) {
      setLoadingDetail(false);
      return;
    }
    if (!existing && cached.data) {
      setDetailsById((prev) => ({ ...prev, [selectedReportId]: cached.data! }));
      if (!cached.isStale) {
        setLoadingDetail(false);
        return;
      }
    }

    detailAbortRef.current?.abort();
    const controller = new AbortController();
    detailAbortRef.current = controller;
    if (!existing && !cached.data) setLoadingDetail(true);
    setFailedReportId(null);

    fetchJsonWithAbort<DashboardReportDetail>(
      `/api/v1/reports/${selectedReportId}?view=dashboard`,
      controller.signal,
    )
      .then((detail) => {
        setCachedReportDetail(selectedReportId, detail);
        setDetailsById((prev) => ({ ...prev, [selectedReportId]: detail }));
      })
      .catch((err) => {
        if (err instanceof DOMException && err.name === "AbortError") return;
        if (!existing && !cached.data) setFailedReportId(selectedReportId);
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoadingDetail(false);
      });

    return () => {
      controller.abort();
    };
  }, [selectedReportId]);

  const persistSchedules = useCallback((next: SsbScheduleItem[]) => {
    setSsbSchedules(next);
    if (typeof window !== "undefined") {
      window.localStorage.setItem("reflect_ssb_schedules", JSON.stringify(next));
    }
  }, []);

  const handleRemoveSchedule = useCallback(
    (id: string) => {
      setSsbSchedules((prev) => {
        const next = prev.filter((s) => s.id !== id);
        if (typeof window !== "undefined") {
          window.localStorage.setItem("reflect_ssb_schedules", JSON.stringify(next));
        }
        return next;
      });
    },
    [],
  );

  const openSsbDrawer = useCallback(() => setSsbDrawerOpen(true), []);
  const closeSsbDrawer = useCallback(() => setSsbDrawerOpen(false), []);

  const handleSelectReport = useCallback((id: string) => {
    startTransition(() => setSelectedReportId(id));
  }, []);

  const handleSelectFilter = useCallback((opt: TestFilter) => {
    startTransition(() => setSelectedTestFilter(opt));
  }, []);

  const handleToggleTest = useCallback((code: TestFilter) => {
    startTransition(() => setSelectedTestFilter((prev) => (prev === code ? "ALL" : code)));
  }, []);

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

  const completedReports = useMemo(
    () => reports.filter((r) => Boolean(r.report_id)),
    [reports],
  );

  const attemptOptions = useMemo<AttemptOption[]>(
    () =>
      completedReports.map((r, i) => ({
        id: r.report_id!,
        number: completedReports.length - i,
        createdAt: r.created_at,
      })),
    [completedReports],
  );

  const latestReportId = completedReports[0]?.report_id ?? null;
  const activeReport = selectedReportId ? detailsById[selectedReportId] ?? null : null;
  const reportPending =
    loadingList ||
    loadingDetail ||
    (Boolean(selectedReportId) && !activeReport && failedReportId !== selectedReportId);

  const activeHighlights = useMemo(
    () => filterByTest(activeReport?.booklet_highlights ?? [], selectedTestFilter),
    [activeReport, selectedTestFilter],
  );
  const olqCounts = useMemo(() => countOlqs(activeHighlights), [activeHighlights]);
  const maxOlqCount = useMemo(
    () => Math.max(1, ...Object.values(olqCounts)),
    [olqCounts],
  );
  const activeOlqCount = useMemo(
    () => Object.values(olqCounts).filter((n) => n > 0).length,
    [olqCounts],
  );
  const markCounts = useMemo(() => countMarks(activeHighlights), [activeHighlights]);
  const testWiseBreakdown = useMemo(
    () => testBreakdown(activeReport?.booklet_highlights ?? []),
    [activeReport],
  );

  const firstName = useMemo(() => {
    const raw = user?.full_name?.trim().split(" ")[0] || "";
    return raw ? raw.charAt(0).toUpperCase() + raw.slice(1) : "Candidate";
  }, [user?.full_name]);

  const greeting = useMemo(() => getTimeGreeting(), []);
  const activeQuote = ARMY_QUOTES[quoteIdx % ARMY_QUOTES.length];

  const handleDownloadPdf = useCallback(async (reportId: string) => {
    setDownloadingPdf(true);
    try {
      await downloadPdf(
        `/api/v1/reports/${reportId}/pdf`,
        `reflect_ssb_report_${reportId.slice(0, 8)}.pdf`,
      );
    } catch {
      // No banner on dashboard; button resets cleanly.
    } finally {
      setDownloadingPdf(false);
    }
  }, []);

  return (
    <WorkspaceShell mainClassName="mx-auto w-full max-w-6xl flex-1 space-y-4 px-4 pt-4 pb-24 sm:space-y-6 sm:px-6 sm:py-8 lg:px-8 lg:pb-8">
      {/* Row 1: 3 Memoized Hero Cards */}
      <section className="animate-fade-up grid grid-cols-1 gap-4 sm:gap-5 md:grid-cols-3">
        <GreetingCard
          greeting={greeting}
          firstName={firstName}
          quote={activeQuote}
          quoteKey={quoteIdx}
        />
        <ReadinessCard
          completedCount={completedReports.length}
          activeOlqCount={activeOlqCount}
          hasActiveReport={Boolean(activeReport)}
          markCounts={markCounts}
          latestReportId={latestReportId}
          loading={loadingList}
        />
        <CountdownCard
          activeSsb={activeSsb}
          daysToSsb={daysToSsb}
          onOpen={openSsbDrawer}
        />
      </section>

      {nextAction && (
        <section className="glass flex flex-col gap-4 rounded-[1.75rem] p-6 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="font-serif text-xl font-normal text-ink">{nextAction.title}</h2>
            <p className="mt-1 max-w-2xl text-sm leading-relaxed text-muted">{nextAction.detail}</p>
          </div>
          <Link
            href={nextAction.href}
            className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-full bg-accent px-4 py-2 text-xs font-medium text-white hover:bg-accent-hover"
          >
            {nextAction.label}
            <ArrowUpRight className="h-3.5 w-3.5" strokeWidth={1.75} />
          </Link>
        </section>
      )}

      {/* Row 2: Evaluation Section with lightweight skeleton instead of blocking full page */}
      {reportPending && !activeReport ? (
        <EvaluationSkeleton />
      ) : !activeReport && failedReportId && failedReportId === selectedReportId ? (
        <section className="glass rounded-[1.75rem] p-8 text-center">
          <p className="text-sm text-ink">This report couldn&apos;t be loaded.</p>
          <button
            type="button"
            onClick={() => {
              setFailedReportId(null);
              handleSelectReport(completedReports[0]?.report_id ?? "");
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
            Practise a set first, or start the full battery when you want marks across all four tests.
          </p>
          <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
            <Link
              href="/practice"
              className="inline-flex items-center gap-1.5 rounded-full bg-accent px-4 py-2 text-xs font-medium text-white transition-colors hover:bg-accent-hover"
            >
              Start practice
              <ArrowUpRight className="h-3.5 w-3.5" strokeWidth={1.75} />
            </Link>
            <Link
              href="/evaluation"
              className="inline-flex items-center gap-1.5 rounded-full border border-accent px-4 py-2 text-xs font-medium text-accent hover:bg-accent hover:text-white"
            >
              Start full evaluation
            </Link>
          </div>
        </section>
      ) : (
        <section className="glass rounded-2xl p-4 sm:rounded-[1.75rem] sm:p-6">
          <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-start sm:justify-between sm:gap-4">
            <div>
              <h2 className="font-serif text-xl font-normal text-ink">Your evaluation</h2>
              <p className="mt-0.5 text-xs text-muted">
                How your answers were marked, and which qualities they showed
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <AttemptPicker
                attempts={attemptOptions}
                selectedId={selectedReportId}
                onSelect={handleSelectReport}
              />
              <Link
                href={`/reports/${activeReport.report_id}/analysis`}
                className="inline-flex min-h-9 flex-1 items-center justify-center gap-1.5 rounded-full bg-accent px-4 py-2 text-xs font-medium text-white transition-colors hover:bg-accent-hover sm:flex-initial"
              >
                Analysis
                <ArrowUpRight className="h-3.5 w-3.5" strokeWidth={1.75} />
              </Link>
              <button
                type="button"
                disabled={downloadingPdf}
                onClick={() => void handleDownloadPdf(activeReport.report_id)}
                className="inline-flex min-h-9 flex-1 items-center justify-center gap-1.5 rounded-full border border-accent px-4 py-2 text-xs font-medium text-accent transition-colors hover:bg-accent hover:text-white disabled:opacity-60 sm:flex-initial"
              >
                <Download className="h-3.5 w-3.5" strokeWidth={1.75} />
                {downloadingPdf ? "Downloading..." : "Download"}
              </button>
            </div>
          </div>

          <div className="mt-5 flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between">
            <div
              role="tablist"
              aria-label="Show results for one test"
              className="no-scrollbar inline-flex max-w-full overflow-x-auto rounded-full border border-hairline bg-subtle p-1"
            >
              {TEST_FILTER_OPTIONS.map((opt) => {
                const active = selectedTestFilter === opt;
                return (
                  <button
                    key={opt}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => handleSelectFilter(opt)}
                    className={`shrink-0 rounded-full px-3 py-1.5 text-xs font-medium transition-colors sm:px-3.5 ${
                      active ? "bg-accent text-white" : "text-muted hover:text-ink"
                    }`}
                  >
                    {opt === "ALL" ? "All tests" : opt}
                  </button>
                );
              })}
            </div>
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-muted">
              {ANSWER_MARKS.map((m) => (
                <span key={m.key} className="inline-flex items-center gap-1.5">
                  <span className={`h-2.5 w-2.5 rounded-full ${m.dot}`} />
                  {m.label}
                </span>
              ))}
            </div>
          </div>

          <TestBreakdownGrid
            items={testWiseBreakdown}
            selectedTestFilter={selectedTestFilter}
            onToggleTest={handleToggleTest}
          />

          <OlqGrid
            olqCounts={olqCounts}
            maxOlqCount={maxOlqCount}
            activeOlqCount={activeOlqCount}
            selectedTestFilter={selectedTestFilter}
          />
        </section>
      )}

      {/* Lazy-mounted isolated drawer: zero DOM/re-render cost while closed */}
      {ssbDrawerOpen && (
        <SsbScheduleDrawer
          schedules={ssbSchedules}
          initialTarget={activeSsb}
          onSave={persistSchedules}
          onRemove={handleRemoveSchedule}
          onClose={closeSsbDrawer}
        />
      )}
    </WorkspaceShell>
  );
}
