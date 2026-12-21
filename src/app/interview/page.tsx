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
  "-translate-x-8 sm:-translate-x-14",
  "translate-x-8 sm:translate-x-14",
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

  const visibleUnits = useMemo(() => {
    if (!course) return [];
    if (selectedUnitId === "ALL") return course.units;
    return course.units.filter((u) => u.id === selectedUnitId);
  }, [course, selectedUnitId]);

  const currentLessonId =
    course?.stats.current_lesson_id ?? course?.units[0]?.lessons[0]?.id;

  return (
    <WorkspaceShell mainClassName="mx-auto w-full max-w-4xl flex-1 px-5 py-10 sm:px-8 sm:py-12">
      <div className="space-y-10">
        {/* Page Header */}
        <header className="space-y-6">
          <div className="flex flex-col gap-5 sm:flex-row sm:items-end sm:justify-between">
            <div className="max-w-xl">
              <h1 className="type-page text-ink">Interview Practice</h1>
              <p className="mt-2.5 text-[15px] leading-relaxed text-muted">
                Work through every CIQ round, record your own answers, and export any lesson to PDF.
              </p>
            </div>

            {course && currentLessonId && (
              <Link
                href={`/interview/${currentLessonId}`}
                className="btn-primary shrink-0 self-start sm:self-auto"
              >
                {course.stats.completed_lessons === 0
                  ? "Start lesson 1"
                  : "Continue"}
                <ArrowRight className="h-4 w-4" strokeWidth={1.75} />
              </Link>
            )}
          </div>

          {course && (
            <div className="space-y-3 border-y border-hairline py-4">
              <div className="flex flex-wrap items-center gap-x-6 gap-y-2 text-sm tabular-nums text-muted">
                <span className="inline-flex items-center gap-1.5 text-ink">
                  <Flame className="h-4 w-4 text-amber-700" strokeWidth={2} />
                  {course.stats.streak_days} day streak
                </span>
                <span className="inline-flex items-center gap-1.5 text-ink">
                  <Sparkles className="h-4 w-4 text-accent" strokeWidth={2} />
                  {course.stats.xp} XP
                </span>
                <span>
                  {course.stats.completed_lessons} of {course.stats.total_lessons} lessons completed
                </span>
                <span className="sm:ml-auto">
                  {course.stats.answers_saved} answers saved
                </span>
              </div>
              <div className="h-1.5 w-full overflow-hidden rounded-full bg-accent/10">
                <div
                  className="h-full rounded-full bg-accent transition-all duration-500 ease-out"
                  style={{ width: `${progressPct}%` }}
                />
              </div>
            </div>
          )}
        </header>

        {/* Pro-only Personalized PIQ Lesson */}
        {course && (
          <section className="rounded-2xl border border-hairline bg-white/80 p-6 sm:p-7">
            <div className="flex flex-col gap-5 sm:flex-row sm:items-center sm:justify-between">
              <div className="max-w-lg space-y-1.5">
                <div className="flex items-center gap-2.5">
                  <h2 className="font-serif text-2xl font-normal tracking-tight text-ink">
                    Personalized PIQ Questionnaire
                  </h2>
                  {course.piq_lesson.locked ? (
                    <span className="inline-flex items-center gap-1 rounded-full bg-subtle px-2.5 py-0.5 text-xs font-medium text-muted">
                      <Lock className="h-3 w-3" />
                      Pro
                    </span>
                  ) : (
                    <span className="rounded-full bg-accent-mist px-2.5 py-0.5 text-xs font-medium text-accent">
                      Pro
                    </span>
                  )}
                </div>
                <p className="text-sm leading-relaxed text-muted">
                  {course.piq_lesson.locked
                    ? "Unlock custom interview questions built directly from your uploaded PIQ form."
                    : course.piq_lesson.generated
                      ? `${course.piq_lesson.answered_count} of ${course.piq_lesson.question_count} custom PIQ questions answered.`
                      : course.piq_lesson.has_piq
                        ? "Generate 5 tailored IO questions from your saved PIQ details."
                        : "Add your PIQ details in My Profile to generate custom questions."}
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
          <nav
            aria-label="Filter interview units"
            className="flex items-center gap-2 overflow-x-auto pb-1"
          >
            <button
              type="button"
              onClick={() => setSelectedUnitId("ALL")}
              className={`shrink-0 rounded-full px-4 py-1.5 text-sm font-medium transition-colors ${
                selectedUnitId === "ALL"
                  ? "bg-accent text-white"
                  : "bg-white/60 text-muted hover:bg-white hover:text-ink"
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
                    : "bg-white/60 text-muted hover:bg-white hover:text-ink"
                }`}
              >
                {u.code}
              </button>
            ))}
          </nav>
        )}

        {/* Content States */}
        {!authLoading && !user ? (
          <div className="rounded-2xl border border-hairline bg-white/80 p-10 text-center">
            <p className="text-[15px] text-ink">
              Sign in to start the Interview Practice course and save your answers.
            </p>
            <div className="mt-6 flex justify-center gap-3">
              <Link href="/login" className="btn-primary">
                Sign in
              </Link>
              <Link href="/signup" className="btn-secondary">
                Create account
              </Link>
            </div>
          </div>
        ) : loading ? (
          <div className="py-16 text-center text-sm text-muted">
            Loading course...
          </div>
        ) : error ? (
          <div className="rounded-2xl border border-red-200 bg-red-50 px-5 py-4 text-sm text-red-700">
            {error}
          </div>
        ) : (
          <div className="space-y-14">
            {visibleUnits.map((unit) => (
              <section key={unit.id} className="space-y-6">
                <div className="flex flex-col gap-2 border-b border-hairline pb-4 sm:flex-row sm:items-end sm:justify-between">
                  <div>
                    <h2 className="font-serif text-[1.75rem] font-normal tracking-tight text-ink">
                      {unit.code} · {unit.title}
                    </h2>
                    <p className="mt-1 text-sm text-muted">{unit.subtitle}</p>
                  </div>
                  <span className="text-sm tabular-nums text-muted">
                    {unit.completed_count}/{unit.total_lessons} done
                  </span>
                </div>

                {/* Winding Course Path */}
                <div className="relative py-4">
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute top-12 bottom-12 left-1/2 hidden w-px -translate-x-1/2 border-l-2 border-dashed border-accent/18 sm:block"
                  />

                  <div className="relative z-10 flex flex-col items-center gap-9">
                    {unit.lessons.map((lesson, idx) => {
                      const offsetClass = NODE_OFFSETS[idx % NODE_OFFSETS.length];
                      const isCurrent = lesson.is_current;
                      const isDone = lesson.completed;

                      return (
                        <div
                          key={lesson.id}
                          className={`flex w-full max-w-sm flex-col items-center transition-transform duration-300 ${offsetClass}`}
                        >
                          {isCurrent && (
                            <span className="interview-float-cta mb-2.5 rounded-full bg-accent px-3 py-1 text-xs font-medium text-white shadow-sm">
                              Start next
                            </span>
                          )}

                          <Link
                            href={`/interview/${lesson.id}`}
                            className="group flex flex-col items-center text-center focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-accent"
                          >
                            <div
                              className={`flex h-[4.5rem] w-[4.5rem] items-center justify-center rounded-full border-2 transition-all duration-200 group-hover:scale-105 group-active:scale-95 ${
                                isDone
                                  ? "border-accent bg-accent text-white shadow-sm"
                                  : isCurrent
                                    ? "interview-node-current border-[#d4a024] bg-accent text-white"
                                    : "border-hairline bg-white text-accent shadow-xs hover:border-accent/40"
                              }`}
                            >
                              {isDone ? (
                                <Check className="h-7 w-7" strokeWidth={2.4} />
                              ) : isCurrent ? (
                                <Play className="h-6 w-6 translate-x-0.5 fill-current" />
                              ) : (
                                <Mic className="h-6 w-6" strokeWidth={1.75} />
                              )}
                            </div>

                            <div className="mt-3.5 max-w-[260px]">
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
            ))}
          </div>
        )}
      </div>
    </WorkspaceShell>
  );
}
