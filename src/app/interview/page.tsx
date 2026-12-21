"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  ArrowRight,
  Check,
  Flame,
  Mic,
  Play,
  Sparkles,
  Trophy,
} from "lucide-react";
import { WorkspaceShell } from "@/components/WorkspaceShell";
import { ApiError, apiFetch } from "@/lib/api";
import { useAuth } from "@/lib/auth";

interface LessonSummary {
  id: string;
  title: string;
  subtitle: string;
  estimated_minutes: number;
  xp: number;
  question_count: number;
  answered_count: number;
  completed: boolean;
  completed_at: string | null;
  is_current: boolean;
  olqs: string[];
}

interface UnitSummary {
  id: string;
  number: number;
  code: string;
  title: string;
  subtitle: string;
  olqs: string[];
  completed_count: number;
  total_lessons: number;
  lessons: LessonSummary[];
}

interface CourseResponse {
  stats: {
    xp: number;
    streak_days: number;
    completed_lessons: number;
    total_lessons: number;
    answers_saved: number;
    current_lesson_id: string | null;
  };
  units: UnitSummary[];
}

// Alternating horizontal offsets for the Duolingo-style winding lesson path
const NODE_OFFSETS = ["translate-x-0", "-translate-x-10 sm:-translate-x-16", "translate-x-10 sm:translate-x-16"];

export default function InterviewCoursePage() {
  const { user, loading: authLoading } = useAuth();
  const [course, setCourse] = useState<CourseResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selectedUnitId, setSelectedUnitId] = useState<string>("ALL");

  useEffect(() => {
    if (authLoading) return;
    if (!user) {
      setLoading(false);
      return;
    }

    let cancelled = false;
    apiFetch<CourseResponse>("/api/v1/interview/course")
      .then((data) => {
        if (!cancelled) setCourse(data);
      })
      .catch((err) => {
        if (!cancelled) {
          setError(
            err instanceof ApiError
              ? err.message
              : "Could not load the Interview Practice course.",
          );
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [authLoading, user]);

  const progressPct = useMemo(() => {
    if (!course || course.stats.total_lessons === 0) return 0;
    return Math.round(
      (course.stats.completed_lessons / course.stats.total_lessons) * 100,
    );
  }, [course]);

  const ringCirc = 2 * Math.PI * 24;
  const ringOffset = ringCirc - (progressPct / 100) * ringCirc;

  const visibleUnits = useMemo(() => {
    if (!course) return [];
    if (selectedUnitId === "ALL") return course.units;
    return course.units.filter((u) => u.id === selectedUnitId);
  }, [course, selectedUnitId]);

  const currentLessonId = course?.stats.current_lesson_id ?? course?.units[0]?.lessons[0]?.id;

  return (
    <WorkspaceShell mainClassName="mx-auto w-full max-w-5xl flex-1 px-5 py-8 sm:px-8">
      <div className="animate-fade-up space-y-6">
        {/* Hero Header + Stats Bar */}
        <section className="glass rounded-[1.75rem] p-6 sm:p-8">
          <div className="flex flex-col gap-6 md:flex-row md:items-center md:justify-between">
            <div className="max-w-xl">
              <div className="inline-flex items-center gap-1.5 rounded-full border border-accent/20 bg-accent-mist/60 px-3 py-1 text-[11px] font-semibold tracking-[0.12em] text-accent uppercase">
                <Mic className="h-3 w-3" strokeWidth={2} />
                Personal Interview Course
              </div>
              <h1 className="mt-3 font-serif text-3xl font-normal tracking-tight text-ink sm:text-4xl">
                Master every CIQ, one lesson at a time.
              </h1>
              <p className="mt-2 text-sm leading-relaxed text-muted">
                Structured around real SSB Interviewing Officer rounds. Draft or
                upload your own answers to each prompt, check them against the
                OLQ rubric, and keep your streak alive.
              </p>
            </div>

            {course && (
              <div className="flex items-center gap-4 self-start rounded-2xl border border-hairline bg-white/60 px-5 py-4 md:self-auto">
                <div className="relative flex h-14 w-14 shrink-0 items-center justify-center">
                  <svg className="h-14 w-14 -rotate-90" viewBox="0 0 58 58">
                    <circle
                      cx="29"
                      cy="29"
                      r="24"
                      fill="none"
                      stroke="#e5e9e4"
                      strokeWidth="5"
                    />
                    <circle
                      cx="29"
                      cy="29"
                      r="24"
                      fill="none"
                      stroke="#1f3522"
                      strokeWidth="5"
                      strokeLinecap="round"
                      strokeDasharray={ringCirc}
                      strokeDashoffset={ringOffset}
                      className="transition-all duration-700 ease-out"
                    />
                  </svg>
                  <span className="absolute font-mono text-xs font-semibold text-ink">
                    {progressPct}%
                  </span>
                </div>
                <div>
                  <p className="text-xs font-medium text-muted">Course progress</p>
                  <p className="font-mono text-sm font-semibold text-ink">
                    {course.stats.completed_lessons}/{course.stats.total_lessons} lessons
                  </p>
                </div>
              </div>
            )}
          </div>

          {course && (
            <div className="mt-6 grid grid-cols-2 gap-3 border-t border-hairline pt-5 sm:grid-cols-4">
              <div className="flex items-center gap-3 rounded-2xl bg-white/55 px-4 py-3">
                <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-amber-100 text-amber-700">
                  <Flame className="h-4 w-4" strokeWidth={2} />
                </span>
                <div>
                  <p className="text-[11px] text-muted">Streak</p>
                  <p className="font-mono text-sm font-semibold text-ink">
                    {course.stats.streak_days}{" "}
                    {course.stats.streak_days === 1 ? "day" : "days"}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-3 rounded-2xl bg-white/55 px-4 py-3">
                <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-accent-mist text-accent">
                  <Sparkles className="h-4 w-4" strokeWidth={2} />
                </span>
                <div>
                  <p className="text-[11px] text-muted">Total XP</p>
                  <p className="font-mono text-sm font-semibold text-ink">
                    {course.stats.xp} XP
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-3 rounded-2xl bg-white/55 px-4 py-3">
                <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-accent-mist text-accent">
                  <Trophy className="h-4 w-4" strokeWidth={2} />
                </span>
                <div>
                  <p className="text-[11px] text-muted">Answers Saved</p>
                  <p className="font-mono text-sm font-semibold text-ink">
                    {course.stats.answers_saved}
                  </p>
                </div>
              </div>

              <div className="flex items-center justify-center sm:justify-end">
                {currentLessonId ? (
                  <Link
                    href={`/interview/${currentLessonId}`}
                    className="btn-primary w-full sm:w-auto"
                  >
                    {course.stats.completed_lessons === 0
                      ? "Start Lesson 1"
                      : "Continue Path"}
                    <ArrowRight className="h-4 w-4" strokeWidth={1.75} />
                  </Link>
                ) : (
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-accent-mist px-4 py-2 text-xs font-semibold text-accent">
                    <Check className="h-4 w-4" />
                    All lessons complete
                  </span>
                )}
              </div>
            </div>
          )}
        </section>

        {/* Unit Filter Pills */}
        {course && (
          <div className="flex items-center gap-2 overflow-x-auto pb-1">
            <button
              type="button"
              onClick={() => setSelectedUnitId("ALL")}
              className={`shrink-0 rounded-full px-3.5 py-1.5 text-xs font-medium transition-colors ${
                selectedUnitId === "ALL"
                  ? "bg-accent text-white"
                  : "border border-white/70 bg-white/60 text-muted hover:text-ink"
              }`}
            >
              All Units ({course.units.length})
            </button>
            {course.units.map((u) => (
              <button
                key={u.id}
                type="button"
                onClick={() => setSelectedUnitId(u.id)}
                className={`shrink-0 rounded-full px-3.5 py-1.5 text-xs font-medium transition-colors ${
                  selectedUnitId === u.id
                    ? "bg-accent text-white"
                    : "border border-white/70 bg-white/60 text-muted hover:text-ink"
                }`}
              >
                {u.code} · {u.completed_count}/{u.total_lessons}
              </button>
            ))}
          </div>
        )}

        {/* Loading / Error / Unauth states */}
        {!authLoading && !user ? (
          <div className="glass rounded-[1.75rem] p-8 text-center">
            <p className="text-sm text-ink">
              Sign in to start the SSB Personal Interview course and save your answers.
            </p>
            <div className="mt-5 flex justify-center gap-3">
              <Link href="/login" className="btn-primary">
                Sign in
              </Link>
              <Link href="/signup" className="btn-secondary">
                Create account
              </Link>
            </div>
          </div>
        ) : loading ? (
          <div className="glass rounded-[1.75rem] p-12 text-center text-sm text-muted">
            Loading your interview path...
          </div>
        ) : error ? (
          <div className="rounded-2xl border border-red-200 bg-red-50 p-5 text-xs text-red-700">
            {error}
          </div>
        ) : (
          /* Winding Unit Paths */
          <div className="space-y-8">
            {visibleUnits.map((unit) => {
              const unitPct =
                unit.total_lessons > 0
                  ? Math.round((unit.completed_count / unit.total_lessons) * 100)
                  : 0;
              return (
                <section
                  key={unit.id}
                  className="glass overflow-hidden rounded-[1.75rem]"
                >
                  {/* Unit Banner */}
                  <div className="glass-tint flex flex-col gap-4 px-6 py-5 text-white sm:flex-row sm:items-center sm:justify-between sm:px-8">
                    <div>
                      <p className="font-mono text-[11px] font-semibold tracking-[0.14em] text-accent-mist uppercase">
                        Unit {unit.number} · {unit.code}
                      </p>
                      <h2 className="mt-1 font-serif text-2xl font-normal tracking-tight text-white">
                        {unit.title}
                      </h2>
                      <p className="mt-1 text-xs text-white/75">{unit.subtitle}</p>
                    </div>
                    <div className="flex flex-col items-start gap-2 sm:items-end">
                      <span className="font-mono text-xs font-medium text-accent-mist">
                        {unit.completed_count} / {unit.total_lessons} completed
                      </span>
                      <div className="h-2 w-36 overflow-hidden rounded-full bg-white/15">
                        <div
                          className="h-full rounded-full bg-[#d4a024] transition-all duration-500"
                          style={{ width: `${unitPct}%` }}
                        />
                      </div>
                    </div>
                  </div>

                  {/* Winding Lesson Nodes */}
                  <div className="relative px-6 py-10 sm:px-10">
                    {/* Subtle central vertical path line */}
                    <div
                      aria-hidden="true"
                      className="pointer-events-none absolute top-14 bottom-14 left-1/2 hidden w-px -translate-x-1/2 border-l-2 border-dashed border-accent/20 sm:block"
                    />

                    <div className="relative z-10 flex flex-col items-center gap-8">
                      {unit.lessons.map((lesson, idx) => {
                        const offsetClass = NODE_OFFSETS[idx % NODE_OFFSETS.length];
                        const isCurrent = lesson.is_current;
                        const isDone = lesson.completed;
                        const answeredRatio = `${lesson.answered_count}/${lesson.question_count}`;

                        return (
                          <div
                            key={lesson.id}
                            className={`flex w-full max-w-md flex-col items-center transition-transform duration-300 ${offsetClass}`}
                          >
                            {isCurrent && (
                              <span className="interview-float-cta mb-2 inline-flex items-center gap-1 rounded-full bg-[#d4a024] px-3 py-1 text-[10px] font-bold tracking-[0.12em] text-[#121f14] uppercase shadow-sm">
                                Start Next
                              </span>
                            )}

                            <Link
                              href={`/interview/${lesson.id}`}
                              className="group flex flex-col items-center text-center focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-accent"
                            >
                              {/* Stepping-stone Circle Node */}
                              <div
                                className={`relative flex h-20 w-20 items-center justify-center rounded-full border-4 transition-all duration-200 group-hover:scale-105 group-active:scale-95 ${
                                  isDone
                                    ? "border-accent-mist bg-accent text-white shadow-md"
                                    : isCurrent
                                      ? "interview-node-current border-[#d4a024] bg-accent text-white"
                                      : "border-white/90 bg-white/80 text-accent shadow-sm hover:border-accent/40"
                                }`}
                              >
                                {isDone ? (
                                  <Check className="h-8 w-8" strokeWidth={2.5} />
                                ) : isCurrent ? (
                                  <Play className="h-7 w-7 translate-x-0.5 fill-current" />
                                ) : (
                                  <Mic className="h-6 w-6" strokeWidth={1.85} />
                                )}

                                {/* Small XP pill badge */}
                                <span
                                  className={`absolute -bottom-2 rounded-full px-2 py-0.5 font-mono text-[10px] font-semibold shadow-xs ${
                                    isDone
                                      ? "bg-accent-mist text-accent"
                                      : "bg-white text-ink"
                                  }`}
                                >
                                  +{lesson.xp} XP
                                </span>
                              </div>

                              {/* Lesson Label */}
                              <div className="mt-4 max-w-[260px]">
                                <h3 className="text-sm font-semibold text-ink transition-colors group-hover:text-accent">
                                  {lesson.title}
                                </h3>
                                <p className="mt-0.5 text-xs text-muted">
                                  {lesson.subtitle}
                                </p>
                                <div className="mt-1.5 flex items-center justify-center gap-2 font-mono text-[11px] text-muted">
                                  <span>{answeredRatio} saved</span>
                                  <span>·</span>
                                  <span>{lesson.estimated_minutes} min</span>
                                </div>
                              </div>
                            </Link>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                </section>
              );
            })}
          </div>
        )}
      </div>
    </WorkspaceShell>
  );
}
