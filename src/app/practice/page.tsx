"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { ArrowRight, BarChart3, Sparkles, Timer, Zap } from "lucide-react";
import { ProfileDetailsForm, isProfileComplete } from "@/components/ProfileDetailsForm";
import { ProUpgradeCard } from "@/components/ProUpgradeCard";
import { WorkspaceShell } from "@/components/WorkspaceShell";
import { ApiError, apiFetch } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { PracticeSetInfo, PracticeSetsResponse } from "@/lib/practice";

const COMPOSITION_ORDER = ["normal", "moderate", "positive", "neutral", "negative", "hazy", "blank"];

function compositionLabel(composition: Record<string, number>): string {
  return COMPOSITION_ORDER.filter((key) => composition[key])
    .map((key) => `${composition[key]} ${key}`)
    .join(" · ");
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
  const label = compositionLabel(set.composition);
  return (
    <li className="flex flex-col justify-between gap-4 rounded-2xl border border-white/70 bg-white/50 p-4">
      <div>
        <div className="flex items-baseline justify-between gap-3">
          <h3 className="font-serif text-xl font-normal text-ink">Set {set.number}</h3>
          <span className="font-mono text-[11px] text-muted">{set.size} items</span>
        </div>
        {label && <p className="mt-1 text-xs text-muted">{label}</p>}
        <p className="mt-2 text-xs text-muted">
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
                {analysis.counts.green ?? 0}
                <span className="inline-block h-2 w-2 rounded-full bg-amber-500" />
                {analysis.counts.yellow ?? 0}
                <span className="inline-block h-2 w-2 rounded-full bg-red-600" />
                {analysis.counts.red ?? 0}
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
        <ArrowRight className="h-3.5 w-3.5" strokeWidth={1.75} />
      </Link>
    </li>
  );
}

interface PracticeTest {
  code: string;
  slug: string;
  title: string;
  description: string;
  timedFormat: string;
  untimedFormat: string;
  itemsBadge: string;
}

const practiceTests: PracticeTest[] = [
  {
    code: "TAT",
    slug: "tat",
    title: "Thematic Apperception Test",
    description:
      "Write structured stories in response to visual cues and examine recurring themes, initiative, and outcomes.",
    timedFormat: "30s picture · 4 min story",
    untimedFormat: "Self-paced visual prompt",
    itemsBadge: "12 Visual Prompts",
  },
  {
    code: "WAT",
    slug: "wat",
    title: "Word Association Test",
    description:
      "Write immediate, natural sentences to word stimuli and review thought framing across sets.",
    timedFormat: "15 sec per word",
    untimedFormat: "Self-paced word prompt",
    itemsBadge: "60 Word Cues",
  },
  {
    code: "SRT",
    slug: "srt",
    title: "Situation Reaction Test",
    description:
      "Record practical reactions to everyday dilemmas across 2 pages (30 per page) and evaluate consistency.",
    timedFormat: "2 pages (30/page) · 30 min total",
    untimedFormat: "2 pages (30/page) · Self-paced",
    itemsBadge: "60 Dilemmas",
  },
  {
    code: "SDT",
    slug: "sdt",
    title: "Self Description Test",
    description:
      "Articulate self-reflections across 5 perspectives to compare self-view with written patterns.",
    timedFormat: "5 questions · 15 min total",
    untimedFormat: "5 questions · Self-paced",
    itemsBadge: "5 Perspectives",
  },
];

export default function PracticePage() {
  const { user } = useAuth();
  const [isTimed, setIsTimed] = useState(true);
  const [activeIdx, setActiveIdx] = useState(0);
  const activeTest = practiceTests[activeIdx];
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
  const nextSet = sets.find((s) => s.attempts === 0) ?? sets[0];
  const setHref = (n: number) =>
    `/tests/${activeTest.slug}?mode=practice&timed=${isTimed}&set=${n}`;

  return (
    <WorkspaceShell mainClassName="mx-auto w-full max-w-6xl flex-1 px-6 py-8 sm:px-8">
      <div className="animate-fade-up space-y-6">
        <div className="flex flex-col gap-6 glass rounded-[1.75rem] p-6 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h1 className="type-page text-ink">
              Independent Test Practice
            </h1>
          </div>

          {/* Timed vs Untimed Toggle */}
          <div
            role="group"
            aria-label="Practice timing mode"
            className="inline-flex shrink-0 self-start rounded-full border border-white/70 bg-white/45 p-1 sm:self-auto"
          >
            <button
              type="button"
              onClick={() => setIsTimed(true)}
              className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-medium transition-all ${isTimed
                ? "bg-[#1f3522] text-white shadow-xs"
                : "text-muted hover:text-ink"
                }`}
            >
              <Timer className="h-3.5 w-3.5" />
              Timed
            </button>
            <button
              type="button"
              onClick={() => setIsTimed(false)}
              className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-medium transition-all ${!isTimed
                ? "bg-[#1f3522] text-white shadow-xs"
                : "text-muted hover:text-ink"
                }`}
            >
              <Sparkles className="h-3.5 w-3.5" />
              Untimed
            </button>
          </div>
        </div>

        {/* Slideable Test Selector Bar */}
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
                className={`relative z-10 flex flex-col items-center justify-center rounded-lg px-3 py-2.5 text-center transition-colors duration-200 ${selected ? "text-white" : "text-muted hover:text-ink"
                  }`}
              >
                <span className="font-mono text-xs font-semibold tracking-wider">
                  {test.code}
                </span>
                <span
                  className={`mt-0.5 hidden text-[11px] sm:block ${selected ? "text-white/80" : "text-muted"
                    }`}
                >
                  {test.itemsBadge}
                </span>
              </button>
            );
          })}
        </div>

        {/* Focused Selected Test Card */}
        <section
          key={activeTest.code}
          role="tabpanel"
          className="animate-fade-up flex flex-col justify-between gap-8 glass rounded-[1.75rem] p-8 sm:flex-row sm:items-center sm:p-10"
        >
          <div className="max-w-2xl">
            <div className="flex flex-wrap items-center gap-3 font-mono text-xs text-muted">
              <span className="font-semibold text-accent">{activeTest.code}</span>
              <span>·</span>
              <span>{activeTest.itemsBadge}</span>
              <span>·</span>
              <span className="inline-flex items-center gap-1 text-ink">
                <Zap className="h-3 w-3 text-accent" strokeWidth={1.75} />
                {isTimed ? activeTest.timedFormat : activeTest.untimedFormat}
              </span>
            </div>

            <h2 className="mt-3 font-serif text-3xl font-normal tracking-tight text-ink">
              {activeTest.title}
            </h2>
            <p className="mt-2.5 text-sm leading-relaxed text-muted">
              {activeTest.description}
            </p>
          </div>

          <div className="flex shrink-0 flex-col items-stretch gap-2">
            {nextSet && (
              <Link
                href={setHref(nextSet.number)}
                className="inline-flex items-center justify-center gap-2 rounded-full bg-[#1f3522] px-5 py-3 text-xs font-medium text-white transition-all duration-150 hover:bg-[#162718] active:scale-[0.985]"
              >
                Start {activeTest.code} Set {nextSet.number}
                <ArrowRight className="h-3.5 w-3.5" strokeWidth={1.75} />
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
          <section aria-labelledby="practice-sets-heading" className="glass rounded-[1.75rem] p-6 sm:p-8">
            <div className="flex flex-wrap items-baseline justify-between gap-3">
              <h2 id="practice-sets-heading" className="font-serif text-2xl font-normal text-ink">
                {activeTest.code} practice sets
              </h2>
              {setsData?.gender && activeTest.code === "TAT" && (
                <p className="text-xs text-muted">
                  Pictures for {setsData.gender} candidates. Every set has 1 negative and 1 hazy
                  picture, like the real test.
                </p>
              )}
            </div>
            {setsLoading && sets.length === 0 && (
              <p className="mt-4 text-sm text-muted">Loading sets...</p>
            )}
            {setsError && <p className="mt-4 text-sm text-red-700">{setsError}</p>}
            {sets.length > 0 && (
              <ul className="mt-5 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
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
          </section>
        )}

        {setsData && !setsData.pro_active && (
          <ProUpgradeCard
            title="Practice is free. Pro analyses every set."
            onActivated={() => void loadSets(activeTest.code)}
          />
        )}
      </div>
    </WorkspaceShell>
  );
}
