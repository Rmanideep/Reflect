"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { ArrowLeft, ArrowRight } from "lucide-react";
import { ColorSplit, OlqBars, SetTrend } from "@/components/PracticeCharts";
import { ProUpgradeCard } from "@/components/ProUpgradeCard";
import { WorkspaceShell } from "@/components/WorkspaceShell";
import { ApiError, apiFetch } from "@/lib/api";
import { PracticeDashboard, TEST_NAMES, TEST_SLUGS } from "@/lib/practice";

const CODES: Record<string, string> = Object.fromEntries(
  Object.entries(TEST_SLUGS).map(([code, slug]) => [slug, code]),
);

export default function PracticeTestDashboardPage() {
  const params = useParams<{ testType: string }>();
  const slug = (params.testType || "").toLowerCase();
  const code = CODES[slug];
  const [data, setData] = useState<PracticeDashboard | null>(null);
  const [needsPro, setNeedsPro] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    if (!code) return;
    let cancelled = false;
    apiFetch<PracticeDashboard>(`/api/v1/practice/dashboard?test_type=${code}`)
      .then((res) => {
        if (cancelled) return;
        setData(res);
        setNeedsPro(false);
      })
      .catch((err) => {
        if (cancelled) return;
        if (err instanceof ApiError && err.status === 402) setNeedsPro(true);
        else setError(err instanceof ApiError ? err.message : "Could not load the dashboard.");
      });
    return () => {
      cancelled = true;
    };
  }, [code, reloadKey]);

  const done = (data?.analyses || []).filter((a) => a.status === "completed");
  const totals = data?.totals || {};
  const answeredPct =
    totals.total ? Math.round(((totals.attempted || 0) / totals.total) * 100) : 0;
  const trend = [...done].reverse().map((a) => ({
    label: a.set_number ? `S${a.set_number}` : "C",
    counts: a.counts,
  }));

  return (
    <WorkspaceShell>
      <div className="animate-fade-up space-y-6">
        <Link
          href="/practice"
          className="inline-flex items-center gap-1.5 text-xs font-medium text-muted hover:text-ink"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Practice
        </Link>

        {!code ? (
          <p className="text-sm text-muted">Unknown test.</p>
        ) : (
          <>
            <header className="glass rounded-[1.75rem] p-6">
              <p className="font-mono text-xs text-muted">{TEST_NAMES[code]}</p>
              <h1 className="type-page mt-1 text-ink">{code} dashboard</h1>
            </header>

            {needsPro ? (
              <ProUpgradeCard
                title={`See every ${code} set you practise in one place`}
                onActivated={() => setReloadKey((k) => k + 1)}
              />
            ) : error ? (
              <p className="glass rounded-[1.75rem] p-6 text-sm text-red-700">{error}</p>
            ) : !data ? (
              <p className="text-sm text-muted">Loading...</p>
            ) : done.length === 0 ? (
              <div className="glass rounded-[1.75rem] p-8">
                <p className="font-serif text-xl text-ink">No {code} sets analysed yet</p>
                <p className="mt-2 text-sm text-muted">
                  Finish a practice set and submit your answers. Its marking shows up here.
                </p>
                <Link
                  href="/practice"
                  className="mt-5 inline-flex items-center gap-2 rounded-full bg-[#1f3522] px-5 py-2.5 text-xs font-medium text-white hover:bg-[#162718]"
                >
                  Choose a set
                  <ArrowRight className="h-3.5 w-3.5" strokeWidth={1.75} />
                </Link>
              </div>
            ) : (
              <>
                <section className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                  <div className="glass rounded-[1.75rem] p-5">
                    <p className="text-xs text-muted">Sets analysed</p>
                    <p className="mt-1 font-mono text-3xl font-semibold text-ink">{done.length}</p>
                  </div>
                  <div className="glass rounded-[1.75rem] p-5">
                    <p className="text-xs text-muted">Answered</p>
                    <p className="mt-1 font-mono text-3xl font-semibold text-ink">{answeredPct}%</p>
                    <p className="text-xs text-muted">
                      {totals.attempted || 0} of {totals.total || 0} items
                    </p>
                  </div>
                  <div className="glass rounded-[1.75rem] p-5">
                    <p className="text-xs text-muted">All answers</p>
                    <div className="mt-3">
                      <ColorSplit counts={totals} />
                    </div>
                  </div>
                </section>

                <section className="glass rounded-[1.75rem] p-6">
                  <h2 className="font-serif text-xl font-normal text-ink">Set by set</h2>
                  <p className="mt-1 text-xs text-muted">
                    Share of green, yellow and red answers in each set, oldest first.
                  </p>
                  <div className="mt-4">
                    <SetTrend points={trend} />
                  </div>
                </section>

                <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
                  <section className="glass rounded-[1.75rem] p-6">
                    <h2 className="font-serif text-xl font-normal text-ink">OLQ recurrence</h2>
                    <p className="mt-1 text-xs text-muted">Across all analysed {code} sets.</p>
                    <div className="mt-4">
                      <OlqBars
                        rows={data.olq_totals.map((o) => ({
                          olq: o.olq,
                          ticked: o.ticked || 0,
                          needs_work: o.needs_work || 0,
                        }))}
                      />
                    </div>
                  </section>

                  <div className="space-y-6">
                    <section className="glass rounded-[1.75rem] p-6">
                      <h2 className="font-serif text-xl font-normal text-ink">Recurring flags</h2>
                      {data.frequent_flags.length === 0 ? (
                        <p className="mt-3 text-sm text-muted">Nothing flagged so far.</p>
                      ) : (
                        <ul className="mt-4 space-y-2.5">
                          {data.frequent_flags.map((f) => (
                            <li
                              key={f.kind}
                              className={`flex items-baseline justify-between gap-3 border-l-2 pl-3 text-sm ${
                                f.severity === "red" ? "border-red-600" : "border-amber-500"
                              }`}
                            >
                              <span className="text-ink">{f.title}</span>
                              <span className="shrink-0 font-mono text-xs text-muted">
                                {f.sets} of {done.length} sets
                              </span>
                            </li>
                          ))}
                        </ul>
                      )}
                    </section>

                    <section className="glass rounded-[1.75rem] p-6">
                      <h2 className="font-serif text-xl font-normal text-ink">Work on next</h2>
                      <ol className="mt-4 list-decimal space-y-2 pl-5 text-sm leading-relaxed text-ink">
                        {data.improvements.map((note) => (
                          <li key={note}>{note}</li>
                        ))}
                      </ol>
                    </section>
                  </div>
                </div>

                <section className="glass rounded-[1.75rem] p-6">
                  <h2 className="font-serif text-xl font-normal text-ink">All analyses</h2>
                  <ul className="mt-4 divide-y divide-white/60">
                    {data.analyses.map((a) => (
                      <li key={a.analysis_id}>
                        <Link
                          href={`/practice/analysis/${a.analysis_id}`}
                          className="flex items-center justify-between gap-4 py-3 text-sm hover:text-accent"
                        >
                          <span className="text-ink">
                            {a.set_number
                              ? `Set ${a.set_number}`
                              : code === "SDT"
                                ? "Practice"
                                : "Custom test"}
                            <span className="ml-3 text-xs text-muted">
                              {new Date(a.created_at).toLocaleDateString("en-IN", {
                                day: "numeric",
                                month: "short",
                              })}
                            </span>
                          </span>
                          <span className="font-mono text-xs text-muted">
                            {a.status === "completed"
                              ? `${a.counts.green ?? 0} green · ${a.counts.yellow ?? 0} yellow · ${a.counts.red ?? 0} red`
                              : a.status === "pending"
                                ? "In progress"
                                : "Failed"}
                          </span>
                        </Link>
                      </li>
                    ))}
                  </ul>
                </section>
              </>
            )}
          </>
        )}
      </div>
    </WorkspaceShell>
  );
}
