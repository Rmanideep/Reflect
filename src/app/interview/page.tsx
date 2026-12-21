"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowRight,
  Check,
  Flame,
  Lock,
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

interface PiqLessonSummary {
  id: string;
  locked: boolean;
  has_piq: boolean;
  generated: boolean;
  question_count: number;
  answered_count: number;
  completed: boolean;
}

interface CourseResponse {
  pro_active: boolean;
  piq_lesson: PiqLessonSummary;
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

const NODE_OFFSETS = [
  "translate-x-0",
  "-translate-x-10 sm:-translate-x-16",
  "translate-x-10 sm:translate-x-16",
];

export default function InterviewCoursePage() {
  const router = useRouter();
  const { user, loading: authLoading } = useAuth();
  const [course, setCourse] = useState<CourseResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [generatingPiq, setGeneratingPiq] = useState(false);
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

  async function handleOpenPiqLesson() {
    if (!course || course.piq_lesson.locked || generatingPiq) return;
    if (course.piq_lesson.generated) {
      router.push("/interview/piq-personal");
      return;
    }
    setGeneratingPiq(true);
    setError(null);
    try {
      await apiFetch("/api/v1/interview/piq-lesson/generate", {
        method: "POST",
      });
      router.push("/interview/piq-personal");
    } catch (err) {
      setError(
        err instanceof ApiError
          ? err.message
          : "Could not generate personalized PIQ questions.",
      );
    } finally {
      setGeneratingPiq(false);
    }
  }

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

  const currentLessonId =
    course?.stats.current_lesson_id ?? course?.units[0]?.lessons[0]?.id;

  return (
    <WorkspaceShell mainClassName="mx-auto w-full max-w-5xl flex-1 px-5 py-8 sm:px-8">
      <div className="animate-fade-up space-y-6">
        {/* Glass Journey Header */}
        <section className="glass rounded-[1.75rem] p-7 sm:p-8">
          <div className="flex flex-col gap-6 md:flex-row md:items-center md:justify-between">
            <div className="max-w-xl">
              <h1 className="type-page text-ink">Interview Practice</h1>
              <p className="mt-2.5 text-[15px] leading-relaxed text-muted">
                Follow the CIQ journey step by step, save your own answers, and export any lesson to PDF.
              </p>
            </div>

            {course && (
              <div className="flex items-center gap-4 self-start rounded-2xl bg-white/60 px-5 py-4 md:self-auto">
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
                  <span className="absolute text-xs font-semibold tabular-nums text-ink">
                    {progressPct}%
                  </span>
                </div>
                <div>
                  <p className="text-xs text-muted">Journey progress</p>
                  <p className="text-sm font-semibold tabular-nums text-ink">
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
                  <p className="text-xs text-muted">Streak</p>
                  <p className="text-sm font-semibold tabular-nums text-ink">
                    {course.stats.streak_days} {course.stats.streak_days === 1 ? "day" : "days"}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-3 rounded-2xl bg-white/55 px-4 py-3">
                <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-accent-mist text-accent">
                  <Sparkles className="h-4 w-4" strokeWidth={2} />
                </span>
                <div>
                  <p className="text-xs text-muted">Total XP</p>
                  <p className="text-sm font-semibold tabular-nums text-ink">
                    {course.stats.xp} XP
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-3 rounded-2xl bg-white/55 px-4 py-3">
                <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-accent-mist text-accent">
                  <Trophy className="h-4 w-4" strokeWidth={2} />
                </span>
                <div>
                  <p className="text-xs text-muted">Saved</p>
                  <p className="text-sm font-semibold tabular-nums text-ink">
                    {course.stats.answers_saved} answers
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
                      : "Continue"}
                    <ArrowRight className="h-4 w-4" strokeWidth={1.75} />
                  </Link>
                ) : (
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-accent-mist px-4 py-2 text-sm font-medium text-accent">
                    <Check className="h-4 w-4" />
                    Complete
                  </span>
                )}
              </div>
            </div>
          )}
        </section>

        {/* Pro Personalized PIQ Lesson Card */}
        {course && (
          <section className="glass rounded-[1.75rem] p-6 sm:p-7">
            <div className="flex flex-col gap-5 sm:flex-row sm:items-center sm:justify-between">
              <div className="max-w-xl">
                <div className="flex items-center gap-2.5">
                  <h2 className="font-serif text-2xl font-normal tracking-tight text-ink">
                    Personalized PIQ Questionnaire
                  </h2>
                  <span
                    className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-medium ${
                      course.piq_lesson.locked
                        ? "bg-white/70 text-muted"
                        : "bg-accent-mist text-accent"
                    }`}
                  >
                    {course.piq_lesson.locked && <Lock className="h-3 w-3" />}
                    Pro
                  </span>
                </div>
                <p className="mt-1.5 text-sm leading-relaxed text-muted">
                  {course.piq_lesson.locked
                    ? "Unlock custom interview questions generated directly from your uploaded PIQ form."
                    : course.piq_lesson.generated
                      ? `${course.piq_lesson.answered_count} of ${course.piq_lesson.question_count} custom PIQ questions answered.`
                      : course.piq_lesson.has_piq
                        ? "Generate 5 tailored IO questions from your saved PIQ."
                        : "Add your PIQ details in My Profile to unlock custom questions."}
                </p>
              </div>

              <div className="shrink-0">
                {course.piq_lesson.locked ? (
                  <Link href="/pricing" className="btn-secondary">
                    <Lock className="h-4 w-4" />
                    Unlock with Pro
                  </Link>
                ) : course.piq_lesson.has_piq || course.piq_lesson.generated ? (
                  <button
                    type="button"
                    disabled={generatingPiq}
                    onClick={() => void handleOpenPiqLesson()}
                    className="btn-primary disabled:opacity-60"
                  >
                    {generatingPiq
                      ? "Generating..."
                      : course.piq_lesson.generated
                        ? "Open lesson"
                        : "Generate questions"}
                    <ArrowRight className="h-4 w-4" />
                  </button>
                ) : (
                  <Link href="/profile" className="btn-secondary">
                    Add PIQ in Profile
                    <ArrowRight className="h-4 w-4" />
                  </Link>
                )}
              </div>
            </div>
          </section>
        )}

        {/* Unit Filters */}
        {course && (
          <div className="flex items-center gap-2 overflow-x-auto pb-1">
            <button
              type="button"
              onClick={() => setSelectedUnitId("ALL")}
              className={`shrink-0 rounded-full px-4 py-1.5 text-sm font-medium transition-colors ${
                selectedUnitId === "ALL"
                  ? "bg-accent text-white"
                  : "glass text-muted hover:text-ink"
              }`}
            >
              All units
            </button>
            {course.units.map((u) => (
              <button
                key={u.id}
                type="button"
                onClick={() => setSelectedUnitId(u.id)}
                className={`shrink-0 rounded-full px-4 py-1.5 text-sm font-medium tabular-nums transition-colors ${
                  selectedUnitId === u.id
                    ? "bg-accent text-white"
                    : "glass text-muted hover:text-ink"
                }`}
              >
                {u.code} · {u.completed_count}/{u.total_lessons}
              </button>
            ))}
          </div>
        )}

        {/* Content */}
        {!authLoading && !user ? (
          <div className="glass rounded-[1.75rem] p-10 text-center">
            <p className="text-[15px] text-ink">
              Sign in to start the Interview Practice journey and save your answers.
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
            Loading your interview journey...
          </div>
        ) : error ? (
          <div className="rounded-2xl border border-red-200 bg-red-50 px-5 py-4 text-sm text-red-700">
            {error}
          </div>
        ) : (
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
                  <div className="glass-tint flex flex-col gap-4 px-6 py-5 text-white sm:flex-row sm:items-center sm:justify-between sm:px-8">
                    <div>
                      <h2 className="font-serif text-2xl font-normal tracking-tight text-white">
                        {unit.code} · {unit.title}
                      </h2>
                      <p className="mt-1 text-sm text-white/75">{unit.subtitle}</p>
                    </div>
                    <div className="flex flex-col items-start gap-2 sm:items-end">
                      <span className="text-sm tabular-nums text-accent-mist">
                        {unit.completed_count}/{unit.total_lessons} completed
                      </span>
                      <div className="h-2 w-36 overflow-hidden rounded-full bg-white/15">
                        <div
                          className="h-full rounded-full bg-[#d4a024] transition-all duration-500"
                          style={{ width: `${unitPct}%` }}
                        />
                      </div>
                    </div>
                  </div>

                  <div className="relative px-6 py-10 sm:px-10">
                    <div
                      aria-hidden="true"
                      className="pointer-events-none absolute top-14 bottom-14 left-1/2 hidden w-px -translate-x-1/2 border-l-2 border-dashed border-accent/20 sm:block"
                    />

                    <div className="relative z-10 flex flex-col items-center gap-8">
                      {unit.lessons.map((lesson, idx) => {
                        const offsetClass = NODE_OFFSETS[idx % NODE_OFFSETS.length];
                        const isCurrent = lesson.is_current;
                        const isDone = lesson.completed;

                        return (
                          <div
                            key={lesson.id}
                            className={`flex w-full max-w-md flex-col items-center transition-transform duration-300 ${offsetClass}`}
                          >
                            {isCurrent && (
                              <span className="interview-float-cta mb-2.5 rounded-full bg-[#d4a024] px-3 py-1 text-xs font-semibold text-[#121f14] shadow-sm">
                                Start next
                              </span>
                            )}

                            <Link
                              href={`/interview/${lesson.id}`}
                              className="group flex flex-col items-center text-center focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-accent"
                            >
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

                                <span
                                  className={`absolute -bottom-2.5 rounded-full px-2.5 py-0.5 text-xs font-medium tabular-nums shadow-xs ${
                                    isDone
                                      ? "bg-accent-mist text-accent"
                                      : "bg-white text-ink"
                                  }`}
                                >
                                  +{lesson.xp} XP
                                </span>
                              </div>

                              <div className="mt-5 max-w-[260px]">
                                <h3 className="text-[15px] font-medium text-ink transition-colors group-hover:text-accent">
                                  {lesson.title}
                                </h3>
                                <p className="mt-1 text-sm tabular-nums text-muted">
                                  {lesson.answered_count}/{lesson.question_count} saved · {lesson.estimated_minutes} min
                                </p>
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
