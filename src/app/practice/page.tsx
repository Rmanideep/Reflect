"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { BarChart3, Shuffle, Sparkles, Timer } from "lucide-react";
import { ProfileDetailsForm, isProfileComplete } from "@/components/ProfileDetailsForm";
import { ProUpgradeCard } from "@/components/ProUpgradeCard";
import { WorkspaceShell } from "@/components/WorkspaceShell";
import { ApiError, apiFetch } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import {
  CUSTOM_COUNT_RANGE,
  CustomTestCode,
  PracticeSetInfo,
  PracticeSetsResponse,
} from "@/lib/practice";

type BuildMode = "sets" | "custom";

interface PracticeTest {
  code: "TAT" | "WAT" | "SRT" | "SDT";
  slug: string;
  title: string;
  description: string;
  itemsBadge: string;
  itemNoun: string;
  secondsPerItem: number;
}

const practiceTests: PracticeTest[] = [
  {
    code: "TAT",
    slug: "tat",
    title: "Thematic Apperception Test",
    description:
      "Write structured stories in response to visual cues and examine recurring themes, initiative, and outcomes.",
    itemsBadge: "12 Visual Prompts",
    itemNoun: "pictures",
    secondsPerItem: 270,
  },
  {
    code: "WAT",
    slug: "wat",
    title: "Word Association Test",
    description:
      "Write immediate, natural sentences to word stimuli and review thought framing across sets.",
    itemsBadge: "60 Word Cues",
    itemNoun: "words",
    secondsPerItem: 15,
  },
  {
    code: "SRT",
    slug: "srt",
    title: "Situation Reaction Test",
    description:
      "Record practical reactions to everyday dilemmas across 2 pages (30 per page) and evaluate consistency.",
    itemsBadge: "60 Dilemmas",
    itemNoun: "situations",
    secondsPerItem: 30,
  },
  {
    code: "SDT",
    slug: "sdt",
    title: "Self Description Test",
    description:
      "Articulate self-reflections across 5 perspectives to compare self-view with written patterns.",
    itemsBadge: "5 Perspectives",
    itemNoun: "questions",
    secondsPerItem: 180,
  },
];

function formatDuration(seconds: number): string {
  const minutes = Math.max(1, Math.round(seconds / 60));
  if (minutes < 60) return `${minutes} min`;
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  return rest ? `${hours} h ${rest} min` : `${hours} h`;
}

function SegmentedToggle<T extends string>({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: T;
  options: { value: T; label: string; icon: typeof Timer }[];
  onChange: (value: T) => void;
}) {
  return (
    <div
      role="group"
      aria-label={label}
      className="inline-flex shrink-0 rounded-full border border-white/70 bg-white/45 p-1"
    >
      {options.map(({ value: optionValue, label: optionLabel, icon: Icon }) => {
        const active = optionValue === value;
        return (
          <button
            key={optionValue}
            type="button"
            aria-pressed={active}
            onClick={() => onChange(optionValue)}
            className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent ${
              active ? "bg-[#1f3522] text-white shadow-xs" : "text-muted hover:text-ink"
            }`}
          >
            <Icon className="h-3.5 w-3.5" strokeWidth={1.75} />
            {optionLabel}
          </button>
        );
      })}
    </div>
  );
}

function SetCard({
  set,
  href,
  proActive,
}: {
  set: PracticeSetInfo;
  href: string;
  proActive: boolean;
}) {
  const analysis = set.latest_analysis;
  return (
    <li className="flex flex-col justify-between gap-5 rounded-2xl border border-white/70 bg-white/50 p-5">
      <div>
        <h3 className="font-serif text-xl font-normal text-ink">Set {set.number}</h3>
        <p className="mt-1 text-xs text-muted">
          {set.attempts === 0
            ? "Not attempted"
            : `Attempted ${set.attempts} ${set.attempts === 1 ? "time" : "times"}`}
        </p>
        {analysis && proActive && (
          <Link
            href={`/practice/analysis/${analysis.analysis_id}`}
            className="mt-2 inline-flex items-center gap-1.5 text-xs font-medium text-accent hover:underline"
          >
            {analysis.status === "completed" ? (
              <>
                <span className="inline-block h-2 w-2 rounded-full bg-emerald-600" />
                <span className="tabular-nums">{analysis.counts.green ?? 0}</span>
                <span className="inline-block h-2 w-2 rounded-full bg-amber-500" />
                <span className="tabular-nums">{analysis.counts.yellow ?? 0}</span>
                <span className="inline-block h-2 w-2 rounded-full bg-red-600" />
                <span className="tabular-nums">{analysis.counts.red ?? 0}</span>
                <span className="ml-1">View analysis</span>
              </>
            ) : analysis.status === "pending" ? (
              "Analysis in progress"
            ) : (
              "Analysis failed"
            )}
          </Link>
        )}
      </div>
      <Link
        href={href}
        className="inline-flex items-center justify-center gap-2 rounded-full bg-[#1f3522] px-4 py-2 text-xs font-medium text-white transition-colors hover:bg-[#162718]"
      >
        {set.attempts === 0 ? "Start set" : "Practise again"}
      </Link>
    </li>
  );
}

function CustomBuilder({
  test,
  count,
  isTimed,
  onCountChange,
  href,
}: {
  test: PracticeTest & { code: CustomTestCode };
  count: number;
  isTimed: boolean;
  onCountChange: (value: number) => void;
  href: string;
}) {
  const range = CUSTOM_COUNT_RANGE[test.code];
  const inputId = `custom-count-${test.code}`;
  return (
    <div className="mt-6 grid gap-8 rounded-2xl border border-white/70 bg-white/50 p-6 sm:grid-cols-[1fr_auto] sm:items-end sm:p-8">
      <div>
        <label htmlFor={inputId} className="text-sm text-ink">
          Number of {test.itemNoun}
        </label>
        <div className="mt-3 flex items-baseline gap-3">
          <output htmlFor={inputId} className="font-serif text-5xl leading-none text-ink tabular-nums">
            {count}
          </output>
          <span className="text-sm text-muted">
            {isTimed ? `about ${formatDuration(count * test.secondsPerItem)}` : "self-paced"}
          </span>
        </div>
        <input
          id={inputId}
          type="range"
          min={range.min}
          max={range.max}
          step={range.step}
          value={count}
          onChange={(e) => onCountChange(Number(e.target.value))}
          className="mt-6 w-full max-w-md accent-[#1f3522]"
        />
        <div className="mt-1 flex max-w-md justify-between text-[11px] text-muted tabular-nums">
          <span>{range.min}</span>
          <span>{range.max}</span>
        </div>
        <p className="mt-5 max-w-md text-sm leading-relaxed text-muted">
          {test.code === "TAT"
            ? "Pictures are picked at random for your gender, and the last one is the blank slide."
            : `${test.itemNoun[0].toUpperCase()}${test.itemNoun.slice(1)} are picked at random from the bank, with the same balance as the real test.`}{" "}
          Each start gives you a new mix.
        </p>
      </div>
      <Link
        href={href}
        className="inline-flex items-center justify-center gap-2 rounded-full bg-[#1f3522] px-5 py-3 text-xs font-medium text-white transition-all duration-150 hover:bg-[#162718] active:scale-[0.985]"
      >
        <Shuffle className="h-3.5 w-3.5" strokeWidth={1.75} />
        Start custom test
      </Link>
    </div>
  );
}

export default function PracticePage() {
  const { user } = useAuth();
  const [isTimed, setIsTimed] = useState(true);
  const [activeIdx, setActiveIdx] = useState(0);
  const [buildMode, setBuildMode] = useState<BuildMode>("sets");
  const [customCounts, setCustomCounts] = useState<Record<CustomTestCode, number>>({
    TAT: CUSTOM_COUNT_RANGE.TAT.max,
    WAT: CUSTOM_COUNT_RANGE.WAT.max,
    SRT: CUSTOM_COUNT_RANGE.SRT.max,
  });
  const activeTest = practiceTests[activeIdx];
  const isSdt = activeTest.code === "SDT";
  const [setsData, setSetsData] = useState<PracticeSetsResponse | null>(null);
  const [setsError, setSetsError] = useState<string | null>(null);
  const [setsLoading, setSetsLoading] = useState(false);
  const profileComplete = isProfileComplete(user);

  const loadSets = useCallback(async (code: string) => {
    setSetsLoading(true);
    setSetsError(null);
    try {
      setSetsData(await apiFetch<PracticeSetsResponse>(`/api/v1/practice/sets?test_type=${code}`));
    } catch (err) {
      setSetsData(null);
      setSetsError(err instanceof ApiError ? err.message : "Could not load practice sets.");
    } finally {
      setSetsLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!user || !profileComplete) return;
    void loadSets(activeTest.code);
  }, [activeTest.code, loadSets, profileComplete, user]);

  const sets = setsData?.test_type === activeTest.code ? setsData.sets : [];
  const baseHref = `/tests/${activeTest.slug}?mode=practice&timed=${isTimed}`;
  const setHref = (n: number) => `${baseHref}&set=${n}`;
  const customCount = isSdt ? null : customCounts[activeTest.code as CustomTestCode];
  const customHref = customCount ? `${baseHref}&count=${customCount}` : baseHref;
  const nextSet =
    sets.find((s) => (s.latest_analysis?.counts.red ?? 0) > 0) ||
    sets.find((s) => s.attempts === 0) ||
    sets[0] ||
    null;
  const nextSetLabel = nextSet
    ? (nextSet.latest_analysis?.counts.red ?? 0) > 0
      ? `Rewrite ${activeTest.code} Set ${nextSet.number}`
      : nextSet.attempts === 0
        ? `Start ${activeTest.code} Set ${nextSet.number}`
        : `Continue ${activeTest.code} Set ${nextSet.number}`
    : null;

  const primary = isSdt ? { href: baseHref, label: "Start SDT" } : null;

  return (
    <WorkspaceShell mainClassName="mx-auto w-full max-w-6xl flex-1 px-4 pt-4 pb-24 sm:px-6 sm:py-10 lg:px-8 lg:pb-10">
      <div className="animate-fade-up space-y-5">
        <div className="flex flex-col gap-4 glass rounded-[1.75rem] p-5 sm:flex-row sm:items-center sm:justify-between sm:gap-5 sm:p-6 sm:px-8">
          <h1 className="type-page text-ink">Independent Test Practice</h1>
          <SegmentedToggle
            label="Practice timing mode"
            value={isTimed ? "timed" : "untimed"}
            onChange={(v) => setIsTimed(v === "timed")}
            options={[
              { value: "timed", label: "Timed", icon: Timer },
              { value: "untimed", label: "Untimed", icon: Sparkles },
            ]}
          />
        </div>

        <div
          role="tablist"
          aria-label="Select psychology test"
          className="relative grid grid-cols-4 glass rounded-[1.75rem] p-1.5"
        >
          <div
            aria-hidden="true"
            className="pointer-events-none absolute top-1.5 bottom-1.5 left-1.5 w-[calc((100%-0.75rem)/4)] rounded-lg bg-[#1f3522] transition-transform duration-300 ease-out"
            style={{ transform: `translateX(${activeIdx * 100}%)` }}
          />
          {practiceTests.map((test, idx) => {
            const selected = idx === activeIdx;
            return (
              <button
                key={test.code}
                role="tab"
                type="button"
                aria-selected={selected}
                onClick={() => setActiveIdx(idx)}
                className={`relative z-10 flex flex-col items-center justify-center rounded-lg px-3 py-2.5 text-center transition-colors duration-200 ${
                  selected ? "text-white" : "text-muted hover:text-ink"
                }`}
              >
                <span className="text-sm font-semibold">{test.code}</span>
                <span
                  className={`mt-0.5 hidden text-[11px] sm:block ${selected ? "text-white/80" : "text-muted"}`}
                >
                  {test.itemsBadge}
                </span>
              </button>
            );
          })}
        </div>

        <section
          key={activeTest.code}
          role="tabpanel"
          className="animate-fade-up flex flex-col justify-between gap-5 glass rounded-2xl p-5 sm:flex-row sm:items-center sm:gap-8 sm:rounded-[1.75rem] sm:p-8"
        >
          <div className="max-w-2xl">
            <h2 className="font-serif text-3xl font-normal tracking-tight text-ink">
              {activeTest.title}
            </h2>
            <p className="mt-3 text-sm leading-relaxed text-muted">{activeTest.description}</p>
          </div>

          <div className="flex shrink-0 flex-col items-stretch gap-2">
            {primary && (
              <Link
                href={primary.href}
                className="inline-flex items-center justify-center gap-2 rounded-full bg-[#1f3522] px-5 py-3 text-xs font-medium text-white transition-all duration-150 hover:bg-[#162718] active:scale-[0.985]"
              >
                {primary.label}
              </Link>
            )}
            {!isSdt && nextSet && nextSetLabel && (
              <Link
                href={
                  setsData?.pro_active &&
                  nextSet.latest_analysis?.status === "completed" &&
                  (nextSet.latest_analysis.counts.red ?? 0) > 0
                    ? `/practice/analysis/${nextSet.latest_analysis.analysis_id}`
                    : setHref(nextSet.number)
                }
                className="inline-flex items-center justify-center gap-2 rounded-full bg-[#1f3522] px-5 py-3 text-xs font-medium text-white transition-all duration-150 hover:bg-[#162718] active:scale-[0.985]"
              >
                {nextSetLabel}
              </Link>
            )}
            {setsData?.pro_active && (
              <Link
                href={`/practice/${activeTest.slug}`}
                className="inline-flex items-center justify-center gap-2 rounded-full border border-white/70 bg-white/60 px-5 py-2.5 text-xs font-medium text-ink transition-colors hover:border-ink/30"
              >
                <BarChart3 className="h-3.5 w-3.5 text-accent" strokeWidth={1.75} />
                {activeTest.code} dashboard
              </Link>
            )}
          </div>
        </section>

        {user && !profileComplete ? (
          <ProfileDetailsForm onSaved={() => void loadSets(activeTest.code)} />
        ) : (
          !isSdt && (
            <section
              aria-labelledby="practice-build-heading"
              className="glass rounded-[1.75rem] p-6 sm:p-8"
            >
              <div className="flex flex-wrap items-center justify-between gap-4">
                <h2 id="practice-build-heading" className="font-serif text-2xl font-normal text-ink">
                  {buildMode === "sets"
                    ? `${activeTest.code} practice sets`
                    : `Custom ${activeTest.code} test`}
                </h2>
                <SegmentedToggle
                  label="Practice sets or custom test"
                  value={buildMode}
                  onChange={setBuildMode}
                  options={[
                    { value: "sets", label: "Sets", icon: BarChart3 },
                    { value: "custom", label: "Custom", icon: Shuffle },
                  ]}
                />
              </div>

              {buildMode === "custom" && customCount ? (
                <CustomBuilder
                  test={activeTest as PracticeTest & { code: CustomTestCode }}
                  count={customCount}
                  isTimed={isTimed}
                  href={customHref}
                  onCountChange={(value) =>
                    setCustomCounts((prev) => ({ ...prev, [activeTest.code]: value }))
                  }
                />
              ) : (
                <>
                  {setsLoading && sets.length === 0 && (
                    <p className="mt-5 text-sm text-muted">Loading sets...</p>
                  )}
                  {setsError && <p className="mt-5 text-sm text-red-700">{setsError}</p>}
                  {sets.length > 0 && (
                    <ul className="mt-6 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                      {sets.map((s) => (
                        <SetCard
                          key={s.number}
                          set={s}
                          href={setHref(s.number)}
                          proActive={Boolean(setsData?.pro_active)}
                        />
                      ))}
                    </ul>
                  )}
                </>
              )}
            </section>
          )
        )}

        {setsData && !setsData.pro_active && (
          <ProUpgradeCard
            title="Practice is free. Take Pro only if you need feedback."
            onActivated={() => void loadSets(activeTest.code)}
          />
        )}
      </div>
    </WorkspaceShell>
  );
}
