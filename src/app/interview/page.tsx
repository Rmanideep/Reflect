"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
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
  locked: boolean;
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
  locked: boolean;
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

interface TrailPoint {
  x: number;
  y: number;
}

function buildTrailPath(points: TrailPoint[]): string {
  if (points.length < 2) return "";
  let d = `M ${points[0].x} ${points[0].y}`;
  for (let i = 1; i < points.length; i += 1) {
    const a = points[i - 1];
    const b = points[i];
    const pull = (b.y - a.y) * 0.55;
    d += ` C ${a.x} ${a.y + pull}, ${b.x} ${b.y - pull}, ${b.x} ${b.y}`;
  }
  return d;
}

const NODE_SHELL_CLASS =
  "group flex flex-col items-center text-center focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-accent";

function NodeShell({ lesson, children }: { lesson: LessonSummary; children: React.ReactNode }) {
  if (lesson.locked) {
    return (
      <div
        role="link"
        aria-disabled="true"
        aria-label={`${lesson.title} (locked)`}
        title="Complete the previous lesson to unlock"
        className={`${NODE_SHELL_CLASS} cursor-not-allowed`}
      >
        {children}
      </div>
    );
  }
  return (
    <Link href={`/interview/${lesson.id}`} className={NODE_SHELL_CLASS}>
      {children}
    </Link>
  );
}

function JourneyTrail({ lessons }: { lessons: LessonSummary[] }) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [points, setPoints] = useState<TrailPoint[]>([]);
  const [size, setSize] = useState({ w: 0, h: 0 });

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const measure = () => {
      const box = el.getBoundingClientRect();
      const nodes = el.querySelectorAll<HTMLElement>("[data-trail-node]");
      setPoints(
        Array.from(nodes).map((node) => {
          const r = node.getBoundingClientRect();
          return { x: r.left - box.left + r.width / 2, y: r.top - box.top + r.height / 2 };
        }),
      );
      setSize({ w: box.width, h: box.height });
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, [lessons.length]);

  const currentIdx = lessons.findIndex((l) => l.is_current);
  let progressIdx = currentIdx;
  if (progressIdx < 0) {
    for (let i = lessons.length - 1; i >= 0; i -= 1) {
      if (lessons[i].completed) {
        progressIdx = i;
        break;
      }
    }
  }

  const fullPath = buildTrailPath(points);
  const progressPath = progressIdx > 0 ? buildTrailPath(points.slice(0, progressIdx + 1)) : "";

  return (
    <div
      ref={containerRef}
      className="relative px-6 py-12 [--trail-amp:52px] sm:px-10 sm:[--trail-amp:96px]"
    >
      {fullPath && (
        <svg
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 overflow-visible"
          width={size.w}
          height={size.h}
          viewBox={`0 0 ${size.w} ${size.h}`}
        >
          <defs>
            <linearGradient id="trail-gold" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#e7b93a" />
              <stop offset="100%" stopColor="#c28f16" />
            </linearGradient>
          </defs>
          <path
            d={fullPath}
            fill="none"
            stroke="rgb(31 53 34 / 0.06)"
            strokeWidth={18}
            strokeLinecap="round"
          />
          <path
            d={fullPath}
            fill="none"
            stroke="rgb(31 53 34 / 0.28)"
            strokeWidth={4}
            strokeLinecap="round"
            strokeDasharray="0.1 14"
            className="journey-march"
          />
          {progressPath && (
            <>
              <path
                d={progressPath}
                fill="none"
                stroke="url(#trail-gold)"
                strokeWidth={6}
                strokeLinecap="round"
                pathLength={1}
                className="journey-draw"
              />
              <circle r={5} fill="#fff6dc" stroke="#d4a024" strokeWidth={2} className="journey-traveler">
                <animateMotion dur="3.6s" repeatCount="indefinite" path={progressPath} rotate="auto" />
              </circle>
            </>
          )}
        </svg>
      )}

      <div className="relative z-10 flex flex-col items-center gap-10">
        {lessons.map((lesson, idx) => {
          const isCurrent = lesson.is_current;
          const isDone = lesson.completed;
          const isLocked = lesson.locked;
          const wave = Math.sin((idx * Math.PI) / 3).toFixed(3);

          return (
            <div
              key={lesson.id}
              className="flex w-full max-w-md flex-col items-center"
              style={{ transform: `translateX(calc(${wave} * var(--trail-amp)))` }}
            >
              <div
                className="interview-pop-in flex flex-col items-center"
                style={{ animationDelay: `${idx * 70}ms` }}
              >
                {isCurrent && (
                  <span className="interview-float-cta relative mb-3.5 rounded-xl bg-[#d4a024] px-3.5 py-1.5 text-xs font-semibold text-[#121f14] shadow-sm after:absolute after:top-full after:left-1/2 after:-translate-x-1/2 after:border-x-[6px] after:border-t-[7px] after:border-x-transparent after:border-t-[#d4a024] after:content-['']">
                    Start next
                  </span>
                )}

                <NodeShell lesson={lesson}>
                  <div
                    data-trail-node
                    className={`journey-node relative flex h-20 w-20 items-center justify-center rounded-full border-4 transition-[transform,box-shadow] duration-200 ease-out ${
                      isLocked ? "" : "group-hover:-translate-y-1 group-active:translate-y-1"
                    } ${
                      isDone
                        ? "journey-node-done border-accent-mist bg-accent text-white"
                        : isCurrent
                          ? "interview-node-current border-[#d4a024] bg-accent text-white"
                          : isLocked
                            ? "journey-node-locked border-[#eceee9] bg-[#f1f2ee] text-muted/60"
                            : "journey-node-idle border-white bg-white text-accent group-hover:border-accent/30"
                    }`}
                  >
                    {isLocked ? (
                      <Lock className="h-6 w-6" strokeWidth={1.85} />
                    ) : isDone ? (
                      <Check className="h-8 w-8 transition-transform duration-300 group-hover:scale-110" strokeWidth={2.5} />
                    ) : isCurrent ? (
                      <Play className="h-7 w-7 translate-x-0.5 fill-current transition-transform duration-300 group-hover:scale-110" />
                    ) : (
                      <Mic className="h-6 w-6 transition-transform duration-300 group-hover:-rotate-12 group-hover:scale-110" strokeWidth={1.85} />
                    )}

                    <span
                      className={`absolute -bottom-3 rounded-full px-2.5 py-0.5 text-xs font-medium tabular-nums shadow-xs ${
                        isDone
                          ? "bg-accent-mist text-accent"
                          : isLocked
                            ? "bg-white/80 text-muted"
                            : "bg-white text-ink"
                      }`}
                    >
                      +{lesson.xp} XP
                    </span>
                  </div>

                  <div
                    className={`mt-6 max-w-[260px] rounded-2xl border border-white/70 bg-white/75 px-4 py-2.5 shadow-xs backdrop-blur-md transition-colors ${
                      isLocked ? "opacity-60" : "group-hover:border-accent/20"
                    }`}
                  >
                    <h3
                      className={`text-[15px] font-medium text-ink transition-colors ${
                        isLocked ? "" : "group-hover:text-accent"
                      }`}
                    >
                      {lesson.title}
                    </h3>
                    <p className="mt-0.5 text-sm tabular-nums text-muted">
                      {isLocked
                        ? "Complete the previous lesson to unlock"
                        : `${lesson.answered_count}/${lesson.question_count} saved · ${lesson.estimated_minutes} min`}
                    </p>
                  </div>
                </NodeShell>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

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
    router.push("/interview/piq-session");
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
    <WorkspaceShell mainClassName="mx-auto w-full max-w-5xl flex-1 px-5 pt-8 pb-24 sm:px-8 sm:pt-8 lg:pb-8">
      <div className="animate-fade-up space-y-6">
        {/* Glass Journey Header */}
        <section className="glass rounded-[1.75rem] p-5 sm:p-8">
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

        {course && !course.piq_lesson.has_piq && !course.piq_lesson.generated && (
          <section className="glass flex flex-col gap-3 rounded-[1.75rem] p-6 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h2 className="font-serif text-xl font-normal text-ink">Add your PIQ first</h2>
              <p className="mt-1 text-sm leading-relaxed text-muted">
                Interview practice is stronger when the officer can ask about your real PIQ.
              </p>
            </div>
            <Link href="/profile" className="btn-primary shrink-0">
              Complete PIQ
            </Link>
          </section>
        )}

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
                  </button>
                ) : (
                  <Link href="/profile" className="btn-secondary">
                    Add PIQ in Profile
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
              const unitIdx = course?.units.findIndex((u) => u.id === unit.id) ?? -1;
              const prevUnit = unitIdx > 0 ? course?.units[unitIdx - 1] : undefined;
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
                      {unit.locked && (
                        <p className="mt-2 inline-flex items-center gap-1.5 rounded-full bg-white/12 px-3 py-1 text-xs font-medium text-accent-mist">
                          <Lock className="h-3 w-3" />
                          {prevUnit ? `Complete ${prevUnit.code} to unlock` : "Locked"}
                        </p>
                      )}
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

                  <JourneyTrail lessons={unit.lessons} />
                </section>
              );
            })}
          </div>
        )}
      </div>
    </WorkspaceShell>
  );
}
