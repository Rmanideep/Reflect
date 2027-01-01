"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import { ArrowLeft, Clock, Printer, Upload, Volume2, X } from "lucide-react";
import { DashboardNav } from "@/components/DashboardNav";
import { EditableAnswerBooklet } from "@/components/EditableAnswerBooklet";
import { PracticeReview } from "@/components/PracticeReview";
import { ProfileDetailsForm, isProfileComplete } from "@/components/ProfileDetailsForm";
import { API_BASE, ApiError, apiFetch, getStoredToken } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import {
  abandonServerBatteryProgress,
  hydrateEvaluationFromServer,
  pushBatteryProgressToServer,
  syncSessionAnswersToServer,
} from "@/lib/eval-progress";
import { CUSTOM_COUNT_RANGE } from "@/lib/practice";

type ValidTest = "TAT" | "WAT" | "SRT" | "SDT";

interface SessionItemOut {
  session_item_id: string;
  sequence_order: number;
  stimulus_id: string;
  prompt_text: string | null;
  media_url: string | null;
  default_duration_seconds: number | null;
  has_response: boolean;
}

interface SessionOut {
  session_id: string;
  user_id: string;
  test_type: ValidTest;
  mode: string;
  status: string;
  items: SessionItemOut[];
}

const VALID_TESTS: Record<string, ValidTest> = {
  tat: "TAT",
  wat: "WAT",
  srt: "SRT",
  sdt: "SDT",
};

const NEXT_EVAL_TEST: Record<ValidTest, string | null> = {
  TAT: "wat",
  WAT: "srt",
  SRT: "sdt",
  SDT: null,
};

interface BreakConfig {
  nextSlug: string;
  nextCode: string;
  seconds: number;
  title: string;
  description: string;
  instructions: string[];
}

const EVAL_BREAK_CONFIG: Partial<Record<ValidTest, BreakConfig>> = {
  TAT: {
    nextSlug: "wat",
    nextCode: "WAT",
    seconds: 180,
    title: "3-Minute Instruction Break",
    description:
      "TAT is complete. Take 3 minutes to rest and read the Word Association Test (WAT) instructions.",
    instructions: [
      "60 words will be shown one by one for 15 seconds each.",
      "Write the first natural, meaningful sentence that comes to mind.",
      "Number the booklet before starting. Follow the Sample Booklet format. If a number is left blank, keep it blank.",
      "Each slide advances automatically with a desk-bell chime.",
    ],
  },
  WAT: {
    nextSlug: "srt",
    nextCode: "SRT",
    seconds: 420,
    title: "7-Minute Fatigue Recovery Break",
    description:
      "WAT is complete. Take a 7-minute break to rest your eyes and hands before the Situation Reaction Test (SRT).",
    instructions: [
      "60 practical situations are displayed across 2 pages (30 per page).",
      "You have 30 minutes total to write crisp, realistic reactions.",
      "Address the problem directly with calm, practical action.",
      "Number the booklet before starting. Follow the Sample Booklet format. If a number is left blank, keep it blank.",
    ],
  },
  SRT: {
    nextSlug: "sdt",
    nextCode: "SDT",
    seconds: 180,
    title: "3-Minute Instruction Break",
    description:
      "SRT is complete. Take 3 minutes to review the Self Description Test (SDT) instructions.",
    instructions: [
      "All 5 self-description questions are displayed together.",
      "You have 15 minutes total to write honest, balanced reflections.",
      "Cover parents', teachers'/employers', friends', and your own perspective.",
      "Number the booklet before starting. Follow the Sample Booklet format. If a number is left blank, keep it blank.",
    ],
  },
};

const TEST_APPROACH_DETAILS: Record<
  ValidTest,
  { tip: string; instructions: string[] }
> = {
  TAT: {
    tip: "Ground your hero, setting, and core action strictly in what is visible in the picture—never substitute a pre-memorised story.",
    instructions: [
      "Observe the slide carefully for 30 seconds (characters, mood, and surrounding objects).",
      "Write what led to the situation, what is happening now, and how the hero resolves it constructively.",
      "Keep one clear protagonist and realistic actions within the 4-minute writing window.",
      "Number the booklet before starting. Follow the Sample Booklet format. If a number is left blank, keep it blank.",
    ],
  },
  WAT: {
    tip: "Respond quickly within 15 seconds with a natural, realistic thought; avoid leaving blanks even on negative or challenging words.",
    instructions: [
      "Each word displays briefly and advances automatically with a sound cue.",
      "Write the first concise, meaningful, action-oriented sentence that comes to mind.",
      "Maintain steady pacing across all 60 words rather than aiming for poetic phrasing.",
      "Number the booklet before starting. Follow the Sample Booklet format. If a number is left blank, keep it blank.",
    ],
  },
  SRT: {
    tip: "Read every detail of the dilemma carefully and write a direct, practical resolution tailored to that exact situation.",
    instructions: [
      "60 practical situations are shown across 2 pages (30 per page) with a 30-minute total timer.",
      "State clear, immediate, actionable steps rather than vague advice or waiting for someone else.",
      "Number the booklet before starting. Follow the Sample Booklet format. If a number is left blank, keep it blank.",
    ],
  },
  SDT: {
    tip: "Be balanced and honest across all 5 perspectives—include real strengths alongside genuine areas you want to improve.",
    instructions: [
      "All 5 questions (Parents, Teachers/Employers, Friends, Self-View, Future Goals) appear together for 15 minutes.",
      "Write specific, grounded observations that reflect your actual daily behaviour and responsibilities.",
      "Avoid exaggerated self-praise or copied templates.",
      "Number the booklet before starting. Follow the Sample Booklet format. If a number is left blank, keep it blank.",
    ],
  },
};

const DEFAULT_ITEM_COUNT: Record<ValidTest, number> = {
  TAT: 12,
  WAT: 60,
  SRT: 60,
  SDT: 5,
};

const TAT_PICTURE_SECONDS = 30;
const TAT_WRITE_SECONDS = 240;
const WAT_WORD_SECONDS = 15;
const WAT_PAGE_TURN_SECONDS = 15;
const SRT_TOTAL_SECONDS = 1800; // 30 min
const SDT_TOTAL_SECONDS = 900; // 15 min

const CUSTOM_ITEM_NOUN: Partial<Record<ValidTest, string>> = {
  TAT: "pictures",
  WAT: "words",
  SRT: "situations",
};

function srtTotalSeconds(itemCount: number): number {
  return Math.round((SRT_TOTAL_SECONDS / DEFAULT_ITEM_COUNT.SRT) * itemCount);
}

function parseCustomCount(test: ValidTest | undefined, raw: string | null): number | null {
  if (!test || test === "SDT" || !raw) return null;
  const value = Number.parseInt(raw, 10);
  if (!Number.isFinite(value)) return null;
  const { min, max } = CUSTOM_COUNT_RANGE[test];
  return Math.min(max, Math.max(min, value));
}

function formatClock(totalSeconds: number): string {
  const safe = Math.max(0, totalSeconds);
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

function playTransitionTone(): void {
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext })
        .webkitAudioContext;
    if (!AudioCtx) return;

    const ctx = new AudioCtx();
    const now = ctx.currentTime;

    // Warm brass desk-bell "ding" (fundamental + inharmonic bell partials + crisp tap)
    const partials: Array<{ freq: number; peak: number; decay: number }> = [
      { freq: 880, peak: 0.28, decay: 0.95 },
      { freq: 1760, peak: 0.14, decay: 0.65 },
      { freq: 2435, peak: 0.08, decay: 0.42 },
      { freq: 3160, peak: 0.04, decay: 0.22 },
    ];

    for (const p of partials) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(p.freq, now);

      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.exponentialRampToValueAtTime(p.peak, now + 0.004);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + p.decay);

      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + p.decay + 0.02);
    }

    window.setTimeout(() => {
      void ctx.close();
    }, 1100);
  } catch {
    // Ignore audio errors if blocked by browser policy
  }
}

export default function TestRunnerPage() {
  const params = useParams<{ testType: string }>();
  const searchParams = useSearchParams();
  const router = useRouter();
  const { user, loading: authLoading } = useAuth();

  const rawSlug = (params.testType || "").toLowerCase();
  const testCode: ValidTest | undefined = VALID_TESTS[rawSlug];
  const mode = searchParams.get("mode") === "evaluation" ? "evaluation" : "practice";
  const isPracticeDisplayOnly = mode === "practice";
  const isTimed = searchParams.get("timed") !== "false";
  const isPaperDisplayOnly = isPracticeDisplayOnly || !isTimed;
  const practiceSet =
    mode === "practice" ? Number.parseInt(searchParams.get("set") || "", 10) || null : null;
  const customCount =
    mode === "practice" && !practiceSet ? parseCustomCount(testCode, searchParams.get("count")) : null;

  const [session, setSession] = useState<SessionOut | null>(null);
  const [ended, setEnded] = useState(false);
  const [currentIndex, setCurrentIndex] = useState(0);
  const [tatPhase, setTatPhase] = useState<"picture" | "write">("picture");
  const [watPageTurnGap, setWatPageTurnGap] = useState(false);
  const [srtPage, setSrtPage] = useState(0);

  const [answers, setAnswers] = useState<Record<string, string>>({});
  const answersRef = useRef<Record<string, string>>({});
  answersRef.current = answers;

  const [secondsLeft, setSecondsLeft] = useState(0);
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const elapsedSecondsRef = useRef(0);
  const advancingRef = useRef(false);
  const modeRef = useRef(mode);
  const [phaseDeadlineMs, setPhaseDeadlineMs] = useState<number>(0);
  const [startedAtMs, setStartedAtMs] = useState<number>(0);
  const [starting, setStarting] = useState(false);
  const [profileRejected, setProfileRejected] = useState(false);
  const [practiceReview, setPracticeReview] = useState<{
    session: SessionOut;
    answers: Record<number, string>;
  } | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [activeBreak, setActiveBreak] = useState<
    (BreakConfig & { deadlineMs: number }) | null
  >(null);
  const [breakSecondsLeft, setBreakSecondsLeft] = useState(0);
  const [timeExpired, setTimeExpired] = useState(false);
  const timeExpiredRef = useRef(false);
  useEffect(() => {
    elapsedSecondsRef.current = elapsedSeconds;
  }, [elapsedSeconds]);
  useEffect(() => {
    timeExpiredRef.current = timeExpired;
  }, [timeExpired]);
  useEffect(() => {
    modeRef.current = mode;
  }, [mode]);
  const [showOcrStep, setShowOcrStep] = useState(false);
  const [ocrSessionIds, setOcrSessionIds] = useState<string[]>([]);
  const [ocrTexts, setOcrTexts] = useState<Partial<Record<ValidTest, string>>>({});
  const [ocrEngines, setOcrEngines] = useState<Partial<Record<ValidTest, string>>>({});
  const [bookletResponses, setBookletResponses] = useState<
    Record<ValidTest, Record<number, string>>
  >({ TAT: {}, WAT: {}, SRT: {}, SDT: {} });
  const [bookletReview, setBookletReview] = useState<
    Partial<Record<ValidTest, Record<number, string>>>
  >({});
  const [bookletUploading, setBookletUploading] = useState(false);
  const [bookletMeta, setBookletMeta] = useState<string | null>(null);
  const [chestNo, setChestNo] = useState("");
  const [batchNo, setBatchNo] = useState("");
  const [evaluatingBattery, setEvaluatingBattery] = useState(false);
  const batterySubmitRef = useRef(false);
  const [submittedNotice, setSubmittedNotice] = useState<string | null>(null);
  const [uploadedBookletUrl, setUploadedBookletUrl] = useState<string | null>(null);
  const [uploadedBookletName, setUploadedBookletName] = useState<string | null>(null);
  useEffect(() => {
    return () => {
      if (uploadedBookletUrl) URL.revokeObjectURL(uploadedBookletUrl);
    };
  }, [uploadedBookletUrl]);
  const [showEscEndPrompt, setShowEscEndPrompt] = useState(false);
  const [evalLock, setEvalLock] = useState<{ price: number; proReason: string | null; proActive: boolean } | null>(null);
  const [evalProgressReady, setEvalProgressReady] = useState(mode !== "evaluation");
  const serverProgressTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const answerSyncTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => {
    if (mode !== "evaluation" || authLoading || !user) {
      setEvalLock(null);
      return;
    }
    let cancelled = false;
    apiFetch<{
      can_start_evaluation: boolean;
      price_inr: number;
      pro_active?: boolean;
      pro_extra_price_inr?: number;
      pro_block_reason?: string | null;
    }>("/api/v1/billing/entitlement")
      .then((ent) => {
        if (!cancelled) {
          const price = ent.pro_active
            ? (ent.pro_extra_price_inr ?? 49)
            : ent.price_inr;
          setEvalLock(
            ent.can_start_evaluation
              ? null
              : { price, proReason: ent.pro_block_reason ?? null, proActive: Boolean(ent.pro_active) },
          );
        }
      })
      .catch(() => {
        if (!cancelled) setEvalLock(null);
      });
    return () => {
      cancelled = true;
    };
  }, [mode, authLoading, user]);

  useEffect(() => {
    if (mode !== "evaluation" || authLoading || !user) {
      setEvalProgressReady(mode !== "evaluation");
      return;
    }
    let cancelled = false;
    void hydrateEvaluationFromServer(isTimed).finally(() => {
      if (!cancelled) setEvalProgressReady(true);
    });
    return () => {
      cancelled = true;
    };
  }, [authLoading, isTimed, mode, user]);

  const scheduleServerProgressSync = useCallback(() => {
    if (mode !== "evaluation") return;
    if (serverProgressTimerRef.current) {
      clearTimeout(serverProgressTimerRef.current);
    }
    serverProgressTimerRef.current = setTimeout(() => {
      void pushBatteryProgressToServer(isTimed).catch(() => {});
    }, 1200);
  }, [isTimed, mode]);

  const scheduleAnswerSync = useCallback(
    (activeSession: SessionOut, draftAnswers: Record<string, string>) => {
      if (mode !== "evaluation" || isPracticeDisplayOnly) return;
      if (answerSyncTimerRef.current) clearTimeout(answerSyncTimerRef.current);
      answerSyncTimerRef.current = setTimeout(() => {
        void syncSessionAnswersToServer(activeSession.session_id, draftAnswers).catch(() => {});
      }, 4000);
    },
    [isPracticeDisplayOnly, mode],
  );

  const storageKey = testCode
    ? `reflect_active_test_${testCode}_${mode}_${isTimed ? "timed" : "untimed"}`
    : null;

  const clearPersistedSession = useCallback(() => {
    if (storageKey && typeof window !== "undefined") {
      window.localStorage.removeItem(storageKey);
    }
  }, [storageKey]);

  const clearAllEvaluationState = useCallback(() => {
    if (typeof window === "undefined") return;
    window.localStorage.removeItem("reflect_eval_active_route");
    window.localStorage.removeItem("reflect_eval_battery_sessions");
    window.localStorage.removeItem("reflect_eval_ocr_state");
    for (const code of ["TAT", "WAT", "SRT", "SDT"] as ValidTest[]) {
      window.localStorage.removeItem(`reflect_eval_active_break_${code}`);
      window.localStorage.removeItem(`reflect_active_test_${code}_evaluation_timed`);
      window.localStorage.removeItem(`reflect_active_test_${code}_evaluation_untimed`);
    }
  }, []);

  // Enforce single continuous evaluation path (prevent going back to reattempt earlier papers)
  useEffect(() => {
    if (mode !== "evaluation" || !rawSlug || typeof window === "undefined") return;
    const activeRoute = window.localStorage.getItem("reflect_eval_active_route");
    if (activeRoute) {
      const match = activeRoute.match(/^\/tests\/([^?]+)/);
      if (match && match[1].toLowerCase() !== rawSlug) {
        router.replace(activeRoute);
        return;
      }
    }
  }, [mode, rawSlug, router]);

  // Prevent accidental browser-back navigation during an active evaluation
  useEffect(() => {
    if (
      mode !== "evaluation" ||
      submittedNotice ||
      (!session && !activeBreak && !showOcrStep) ||
      typeof window === "undefined"
    ) {
      return;
    }
    window.history.pushState(null, "", window.location.href);
    const onPopState = () => {
      window.history.pushState(null, "", window.location.href);
    };
    window.addEventListener("popstate", onPopState);
    return () => window.removeEventListener("popstate", onPopState);
  }, [activeBreak, mode, session, showOcrStep, submittedNotice]);

  // Keep screen awake during active tests & timed breaks (prevents phone/laptop sleep)
  useEffect(() => {
    if (
      typeof window === "undefined" ||
      !("wakeLock" in navigator) ||
      showOcrStep ||
      submittedNotice ||
      (!session && !activeBreak)
    ) {
      return;
    }

    let wakeLock: WakeLockSentinel | null = null;
    let cancelled = false;

    async function acquireWakeLock() {
      try {
        if (!cancelled && document.visibilityState === "visible") {
          wakeLock = await navigator.wakeLock.request("screen");
        }
      } catch {
        // Ignore if browser/OS rejects wake lock (e.g. low battery mode)
      }
    }

    void acquireWakeLock();
    const onVisibilityChange = () => {
      if (document.visibilityState === "visible") {
        void acquireWakeLock();
      }
    };
    document.addEventListener("visibilitychange", onVisibilityChange);

    return () => {
      cancelled = true;
      document.removeEventListener("visibilitychange", onVisibilityChange);
      if (wakeLock) {
        void wakeLock.release().catch(() => {});
      }
    };
  }, [session, activeBreak, showOcrStep, submittedNotice]);

  // Restore active session (or break / post-SDT OCR review) & catch up wall-clock timer
  useEffect(() => {
    if (!evalProgressReady || typeof window === "undefined") return;
    if (mode === "evaluation" && testCode === "SDT") {
      const rawOcr = window.localStorage.getItem("reflect_eval_ocr_state");
      if (rawOcr) {
        try {
          const parsedOcr = JSON.parse(rawOcr) as {
            ocrSessionIds: string[];
            ocrTexts: Partial<Record<ValidTest, string>>;
            ocrEngines: Partial<Record<ValidTest, string>>;
            bookletResponses?: Record<ValidTest, Record<number, string>>;
            bookletReview?: Partial<Record<ValidTest, Record<number, string>>>;
          };
          setEnded(true);
          setOcrSessionIds(parsedOcr.ocrSessionIds || []);
          setOcrTexts(parsedOcr.ocrTexts || {});
          setOcrEngines(parsedOcr.ocrEngines || {});
          if (parsedOcr.bookletResponses) {
            setBookletResponses(parsedOcr.bookletResponses);
          }
          if (parsedOcr.bookletReview) {
            setBookletReview(parsedOcr.bookletReview);
          }
          setShowOcrStep(true);
          return;
        } catch {
          window.localStorage.removeItem("reflect_eval_ocr_state");
        }
      }
    }
    if (testCode) {
      const rawBreak = window.localStorage.getItem(`reflect_eval_active_break_${testCode}`);
      if (rawBreak) {
        try {
          const parsedBreak = JSON.parse(rawBreak) as BreakConfig & { deadlineMs: number };
          setEnded(true);
          setActiveBreak(parsedBreak);
          setBreakSecondsLeft(Math.max(0, Math.ceil((parsedBreak.deadlineMs - Date.now()) / 1000)));
          return;
        } catch {
          window.localStorage.removeItem(`reflect_eval_active_break_${testCode}`);
        }
      }
    }
    if (!storageKey) return;
    const raw = window.localStorage.getItem(storageKey);
    if (!raw) return;
    try {
      const saved = JSON.parse(raw) as {
        session: SessionOut;
        currentIndex: number;
        tatPhase: "picture" | "write";
        srtPage: number;
        answers: Record<string, string>;
        startedAtMs: number;
        phaseDeadlineMs: number;
        watPageTurnGap?: boolean;
      };
      const now = Date.now();
      let idx = saved.currentIndex;
      let phase = saved.tatPhase;
      let deadline =
        isTimed && (!saved.phaseDeadlineMs || saved.phaseDeadlineMs <= 0)
          ? (saved.startedAtMs || now) +
            (testCode === "SRT"
              ? srtTotalSeconds(saved.session.items.length)
              : testCode === "SDT"
                ? SDT_TOTAL_SECONDS
                : 0) *
              1000
          : saved.phaseDeadlineMs;
      let expired = false;

      if (isTimed && deadline > 0 && now >= deadline) {
        const totalItems = saved.session.items.length;
        if (testCode === "TAT") {
          while (now >= deadline) {
            if (phase === "picture") {
              phase = "write";
              deadline += TAT_WRITE_SECONDS * 1000;
            } else if (idx < totalItems - 1) {
              idx += 1;
              phase = "picture";
              deadline += TAT_PICTURE_SECONDS * 1000;
            } else {
              expired = true;
              break;
            }
          }
        } else if (testCode === "WAT") {
          while (now >= deadline) {
            if (idx < totalItems - 1) {
              idx += 1;
              deadline += WAT_WORD_SECONDS * 1000;
            } else {
              expired = true;
              break;
            }
          }
        } else {
          expired = true;
        }
      }

      setSession(saved.session);
      setCurrentIndex(idx);
      setTatPhase(phase);
      setWatPageTurnGap(Boolean(saved.watPageTurnGap));
      setSrtPage(saved.srtPage);
      setAnswers(saved.answers || {});
      setStartedAtMs(saved.startedAtMs);
      setPhaseDeadlineMs(deadline);
      setTimeExpired(expired);
      setElapsedSeconds(Math.max(0, Math.floor((now - saved.startedAtMs) / 1000)));
      setSecondsLeft(expired ? 0 : Math.max(0, Math.ceil((deadline - now) / 1000)));
    } catch {
      window.localStorage.removeItem(storageKey);
    }
  }, [evalProgressReady, isTimed, storageKey, testCode]);

  const writeProgress = useCallback(
    (nextAnswers: Record<string, string>) => {
      if (!storageKey || !session || ended || typeof window === "undefined") return;
      window.localStorage.setItem(
        storageKey,
        JSON.stringify({
          session,
          currentIndex,
          tatPhase,
          srtPage,
          watPageTurnGap,
          answers: nextAnswers,
          startedAtMs,
          phaseDeadlineMs,
        }),
      );
      scheduleServerProgressSync();
      scheduleAnswerSync(session, nextAnswers);
    },
    [
      currentIndex,
      ended,
      phaseDeadlineMs,
      scheduleAnswerSync,
      scheduleServerProgressSync,
      session,
      srtPage,
      startedAtMs,
      storageKey,
      tatPhase,
      watPageTurnGap,
    ],
  );

  const recordAnswer = useCallback(
    (sessionItemId: string, value: string) => {
      setAnswers((prev) => {
        const next = { ...prev, [sessionItemId]: value };
        answersRef.current = next;
        writeProgress(next);
        return next;
      });
    },
    [writeProgress],
  );

  // Persist the slide, timer, and answers. A refresh reads this back.
  // The copy is removed only when the candidate clicks End Test.
  useEffect(() => {
    writeProgress(answersRef.current);
  }, [writeProgress]);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const flush = () => writeProgress(answersRef.current);
    window.addEventListener("pagehide", flush);
    return () => window.removeEventListener("pagehide", flush);
  }, [writeProgress]);

  const handleEndTest = useCallback(() => {
    setShowEscEndPrompt(false);
    setEnded(true);
    setSession(null);
    setActiveBreak(null);
    setShowOcrStep(false);
    clearPersistedSession();
    if (mode === "evaluation") {
      void abandonServerBatteryProgress().catch(() => {});
      clearAllEvaluationState();
    }
    if (typeof document !== "undefined" && document.fullscreenElement) {
      void document.exitFullscreen().catch(() => {});
    }
    router.push(mode === "evaluation" ? "/evaluation" : "/practice");
  }, [clearAllEvaluationState, clearPersistedSession, mode, router]);

  // Show "End Test" prompt when exiting fullscreen (evaluation) or pressing Escape during an active test
  useEffect(() => {
    if (!session || ended || submittedNotice) return;

    const handleFullscreenChange = () => {
      if (!document.fullscreenElement) {
        setShowEscEndPrompt(true);
      } else if (document.fullscreenElement) {
        setShowEscEndPrompt(false);
      }
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setShowEscEndPrompt(true);
      }
    };

    document.addEventListener("fullscreenchange", handleFullscreenChange);
    window.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("fullscreenchange", handleFullscreenChange);
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [mode, session, ended, submittedNotice]);

  const isTestLocked =
    !ended && !submittedNotice && (Boolean(session) || Boolean(activeBreak) || showOcrStep);

  useEffect(() => {
    if (!isTestLocked || typeof window === "undefined") return;

    const handleBeforeUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = "";
    };

    window.history.pushState({ testLocked: true }, "", window.location.href);
    const handlePopState = () => {
      window.history.pushState({ testLocked: true }, "", window.location.href);
      setError(
        mode === "evaluation"
          ? "Please tap 'End Evaluation' only if you want to quit — your progress is saved if you refresh."
          : "Please tap 'End Test' to exit the active test.",
      );
    };

    window.addEventListener("beforeunload", handleBeforeUnload);
    window.addEventListener("popstate", handlePopState);
    return () => {
      window.removeEventListener("beforeunload", handleBeforeUnload);
      window.removeEventListener("popstate", handlePopState);
    };
  }, [isTestLocked]);

  const finalizeSessionOnce = useCallback(
    async (activeSession: SessionOut) => {
      if (submitting) return;
      setSubmitting(true);
      setError(null);

      // Practice is written on paper; answers are typed or uploaded on the review screen
      if (isPracticeDisplayOnly) {
        const typed: Record<number, string> = {};
        for (const item of activeSession.items) {
          const text = (answersRef.current[item.session_item_id] || "").trim();
          if (text) typed[item.sequence_order] = text;
        }
        setEnded(true);
        setSession(null);
        clearPersistedSession();
        if (typeof document !== "undefined" && document.fullscreenElement) {
          void document.exitFullscreen().catch(() => {});
        }
        setPracticeReview({ session: activeSession, answers: typed });
        setSubmitting(false);
        return;
      }

      try {
        const batchResponses = activeSession.items
          .map((item) => ({
            session_item_id: item.session_item_id,
            response_text: (answersRef.current[item.session_item_id] || "").trim(),
          }))
          .filter((row) => row.response_text.length > 0);
        if (batchResponses.length > 0) {
          await apiFetch(
            `/api/v1/test-engine/sessions/${activeSession.session_id}/responses/batch`,
            {
              method: "POST",
              body: JSON.stringify({ responses: batchResponses }),
            },
          );
        }

        await apiFetch(
          `/api/v1/test-engine/sessions/${activeSession.session_id}/complete`,
          { method: "POST" },
        );

        const batteryKey = "reflect_eval_battery_sessions";
        let batteryMap: Partial<Record<ValidTest, string>> = {};
        if (typeof window !== "undefined") {
          try {
            batteryMap = JSON.parse(window.localStorage.getItem(batteryKey) || "{}") as Partial<
              Record<ValidTest, string>
            >;
          } catch {
            batteryMap = {};
          }
          if (testCode) {
            batteryMap[testCode] = activeSession.session_id;
            window.localStorage.setItem(batteryKey, JSON.stringify(batteryMap));
            scheduleServerProgressSync();
          }
        }

        clearPersistedSession();
        if (typeof document !== "undefined" && document.fullscreenElement) {
          void document.exitFullscreen().catch(() => {});
        }

        if (mode === "evaluation" && testCode && NEXT_EVAL_TEST[testCode]) {
          const breakCfg = EVAL_BREAK_CONFIG[testCode];
          if (breakCfg) {
            const breakState = {
              ...breakCfg,
              deadlineMs: Date.now() + breakCfg.seconds * 1000,
            };
            if (typeof window !== "undefined") {
              window.localStorage.setItem(
                `reflect_eval_active_break_${testCode}`,
                JSON.stringify(breakState),
              );
              scheduleServerProgressSync();
            }
            setEnded(true);
            setSession(null);
            setSubmitting(false);
            setBreakSecondsLeft(breakCfg.seconds);
            setActiveBreak(breakState);
            return;
          }
          router.push(
            `/tests/${NEXT_EVAL_TEST[testCode]}?mode=evaluation&timed=${isTimed}`,
          );
          return;
        }

        const sessionIds = Array.from(
          new Set([
            ...Object.values(batteryMap).filter((id): id is string => Boolean(id)),
            activeSession.session_id,
          ]),
        );

        // At the end of SDT in evaluation mode, present the OCR Engine & Response Sheet Review
        if (mode === "evaluation" && testCode === "SDT") {
          if (typeof window !== "undefined") {
            window.localStorage.setItem(
              "reflect_eval_active_route",
              `/tests/sdt?mode=evaluation&timed=${isTimed}`,
            );
            window.localStorage.setItem(
              "reflect_eval_ocr_state",
              JSON.stringify({
                ocrSessionIds: sessionIds,
                ocrTexts: {},
                ocrEngines: {},
              }),
            );
            scheduleServerProgressSync();
          }
          setEnded(true);
          setSession(null);
          setSubmitting(false);
          setOcrSessionIds(sessionIds);
          setShowOcrStep(true);
          return;
        }

        const evalRes = await apiFetch<{ status?: string; message?: string; report_id?: string }>(
          "/api/v1/evaluations/battery",
          {
            method: "POST",
            body: JSON.stringify({
              session_ids: sessionIds,
              use_ai: true,
              fallback_to_deterministic: true,
              async_mode: true,
            }),
          },
        );

        if (typeof window !== "undefined") {
          window.localStorage.removeItem(batteryKey);
        }

        if (evalRes.report_id) {
          router.push(`/reports/${evalRes.report_id}/analysis`);
        } else {
          router.push("/reports");
        }
      } catch (err) {
        setError(
          err instanceof ApiError ? err.message : "Failed to complete session.",
        );
        setSubmitting(false);
      }
    },
    [isPracticeDisplayOnly, mode, router, scheduleServerProgressSync, submitting, testCode],
  );

  // State updates land after the next render, so a ref stops a second click in the same frame.
  const finalizingRef = useRef(false);
  const finalizeSession = useCallback(
    async (activeSession: SessionOut) => {
      if (finalizingRef.current) return;
      finalizingRef.current = true;
      try {
        await finalizeSessionOnce(activeSession);
      } finally {
        finalizingRef.current = false;
      }
    },
    [finalizeSessionOnce],
  );

  const goToPreviousSequentialItem = useCallback(() => {
    if (isTimed || submitting) return;
    if (testCode === "TAT" && tatPhase === "write") {
      playTransitionTone();
      setTatPhase("picture");
      return;
    }
    if (currentIndex <= 0) return;
    playTransitionTone();
    setTatPhase(testCode === "TAT" ? "write" : "picture");
    setCurrentIndex((prev) => Math.max(0, prev - 1));
  }, [currentIndex, isTimed, submitting, tatPhase, testCode]);

  const advanceSequentialItem = useCallback(
    async (activeSession: SessionOut, idx: number) => {
      if (advancingRef.current) return;
      const item = activeSession.items[idx];
      if (!item) return;

      advancingRef.current = true;
      try {
        if (!isTimed && testCode === "TAT" && tatPhase === "picture") {
          playTransitionTone();
          setTatPhase("write");
          setPhaseDeadlineMs(Date.now() + TAT_WRITE_SECONDS * 1000);
          return;
        }

        if (!isPracticeDisplayOnly) {
          const text = (answersRef.current[item.session_item_id] || "").trim();
          if (text) {
            try {
              await apiFetch(
                `/api/v1/test-engine/sessions/${activeSession.session_id}/responses`,
                {
                  method: "POST",
                  body: JSON.stringify({
                    session_item_id: item.session_item_id,
                    response_text: text,
                    response_duration_seconds: elapsedSecondsRef.current,
                  }),
                },
              );
            } catch (err) {
              setError(
                err instanceof ApiError ? err.message : "Failed to save response.",
              );
              return;
            }
          }
        }

        const isLast = idx >= activeSession.items.length - 1;
        if (!isLast) {
          playTransitionTone();
          const now = Date.now();
          // In timed evaluation WAT, pause 15s after word 20 (idx 19) and word 40 (idx 39) to turn booklet page
          if (
            testCode === "WAT" &&
            modeRef.current === "evaluation" &&
            isTimed &&
            (idx === 19 || idx === 39) &&
            !watPageTurnGap
          ) {
            setWatPageTurnGap(true);
            setSecondsLeft(WAT_PAGE_TURN_SECONDS);
            setPhaseDeadlineMs(now + WAT_PAGE_TURN_SECONDS * 1000);
            return;
          }
          setWatPageTurnGap(false);
          setCurrentIndex(idx + 1);
          setElapsedSeconds(0);
          elapsedSecondsRef.current = 0;
          if (testCode === "TAT") {
            setTatPhase("picture");
            setSecondsLeft(TAT_PICTURE_SECONDS);
            setPhaseDeadlineMs(now + TAT_PICTURE_SECONDS * 1000);
          } else if (testCode === "WAT") {
            setSecondsLeft(WAT_WORD_SECONDS);
            setPhaseDeadlineMs(now + WAT_WORD_SECONDS * 1000);
          }
        } else {
          playTransitionTone();
          await finalizeSession(activeSession);
        }
      } finally {
        advancingRef.current = false;
      }
    },
    [finalizeSession, isPracticeDisplayOnly, isTimed, tatPhase, testCode, watPageTurnGap],
  );

  // Preload the next TAT picture while candidate writes/views the current slide
  useEffect(() => {
    if (testCode !== "TAT" || !session) return;
    const nextMediaUrl = session.items[currentIndex + 1]?.media_url;
    if (!nextMediaUrl) return;
    const img = new window.Image();
    img.src = `${API_BASE}${nextMediaUrl}`;
  }, [currentIndex, session, testCode]);

  // Wall-clock timer — keeps running accurately even if user navigated away and returned
  useEffect(() => {
    if (!session || ended || submitting) return;

    const tick = () => {
      const now = Date.now();
      if (startedAtMs > 0) {
        setElapsedSeconds(Math.max(0, Math.floor((now - startedAtMs) / 1000)));
      }
      if (!isTimed || phaseDeadlineMs <= 0) return;

      const remaining = Math.ceil((phaseDeadlineMs - now) / 1000);
      if (remaining > 0) {
        setSecondsLeft(remaining);
        return;
      }

      setSecondsLeft(0);
      if (testCode === "TAT") {
        if (tatPhase === "picture") {
          playTransitionTone();
          setTatPhase("write");
          setSecondsLeft(TAT_WRITE_SECONDS);
          setPhaseDeadlineMs(Date.now() + TAT_WRITE_SECONDS * 1000);
          return;
        }
        void advanceSequentialItem(session, currentIndex);
        return;
      }
      if (testCode === "WAT") {
        if (watPageTurnGap) {
          playTransitionTone();
          setWatPageTurnGap(false);
          setCurrentIndex(currentIndex + 1);
          setSecondsLeft(WAT_WORD_SECONDS);
          setPhaseDeadlineMs(Date.now() + WAT_WORD_SECONDS * 1000);
          return;
        }
        void advanceSequentialItem(session, currentIndex);
        return;
      }
      if (testCode === "SRT" || testCode === "SDT") {
        if (modeRef.current === "evaluation") {
          playTransitionTone();
          void finalizeSession(session);
          return;
        }
        if (!timeExpiredRef.current) {
          timeExpiredRef.current = true;
          playTransitionTone();
          setTimeExpired(true);
        }
      }
    };

    tick();
    const timer = window.setInterval(tick, 1000);

    return () => window.clearInterval(timer);
  }, [
    advanceSequentialItem,
    currentIndex,
    ended,
    finalizeSession,
    isTimed,
    phaseDeadlineMs,
    session,
    startedAtMs,
    submitting,
    tatPhase,
    testCode,
    watPageTurnGap,
  ]);

  // Inter-test break countdown timer
  useEffect(() => {
    if (!activeBreak) return;
    const tickBreak = () => {
      const remaining = Math.ceil((activeBreak.deadlineMs - Date.now()) / 1000);
      if (remaining > 0) {
        setBreakSecondsLeft(remaining);
        return;
      }
      setBreakSecondsLeft(0);
      playTransitionTone();
      const target = activeBreak.nextSlug;
      if (testCode && typeof window !== "undefined") {
        window.localStorage.removeItem(`reflect_eval_active_break_${testCode}`);
        window.localStorage.setItem(
          "reflect_eval_active_route",
          `/tests/${target}?mode=evaluation&timed=${isTimed}`,
        );
        scheduleServerProgressSync();
      }
      setActiveBreak(null);
      router.push(`/tests/${target}?mode=evaluation&timed=${isTimed}`);
    };
    tickBreak();
    const interval = window.setInterval(tickBreak, 1000);
    return () => window.clearInterval(interval);
  }, [activeBreak, isTimed, router, scheduleServerProgressSync, testCode]);

  // SRT 2-page pagination (30 situations per page)
  const srtPages = useMemo(() => {
    if (!session || testCode !== "SRT") return [];
    const perPage = 30;
    const pages: SessionItemOut[][] = [];
    for (let i = 0; i < session.items.length; i += perPage) {
      pages.push(session.items.slice(i, i + perPage));
    }
    return pages;
  }, [session, testCode]);

  // Keyboard navigation (Left/Right arrows) for untimed tests
  useEffect(() => {
    if (isTimed || !session || ended || submittedNotice || showEscEndPrompt) return;

    const handleNavKeys = (e: KeyboardEvent) => {
      if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
      const target = e.target as HTMLElement | null;
      const isTypingField =
        target?.tagName === "INPUT" ||
        target?.tagName === "TEXTAREA" ||
        target?.isContentEditable;
      if (isTypingField && !e.altKey) return;

      if (testCode === "TAT" || testCode === "WAT") {
        const canGoPrev =
          currentIndex > 0 || (testCode === "TAT" && tatPhase === "write");
        const canGoNext =
          currentIndex < session.items.length - 1 ||
          (testCode === "TAT" && tatPhase === "picture");
        if (e.key === "ArrowLeft" && canGoPrev) {
          e.preventDefault();
          goToPreviousSequentialItem();
        } else if (e.key === "ArrowRight" && canGoNext) {
          e.preventDefault();
          void advanceSequentialItem(session, currentIndex);
        }
      } else if (testCode === "SRT" && srtPages.length > 1) {
        if (e.key === "ArrowLeft") {
          e.preventDefault();
          setSrtPage((p) => {
            const next = Math.max(0, p - 1);
            if (next !== p) window.scrollTo({ top: 0, behavior: "smooth" });
            return next;
          });
        } else if (e.key === "ArrowRight") {
          e.preventDefault();
          setSrtPage((p) => {
            const next = Math.min(srtPages.length - 1, p + 1);
            if (next !== p) window.scrollTo({ top: 0, behavior: "smooth" });
            return next;
          });
        }
      }
    };

    window.addEventListener("keydown", handleNavKeys);
    return () => window.removeEventListener("keydown", handleNavKeys);
  }, [
    advanceSequentialItem,
    currentIndex,
    ended,
    goToPreviousSequentialItem,
    isTimed,
    session,
    showEscEndPrompt,
    srtPages.length,
    submittedNotice,
    tatPhase,
    testCode,
  ]);

  const needsProfile = !!user && (profileRejected || !isProfileComplete(user));

  async function handleStartSession() {
    if (!user || !testCode) return;
    if (needsProfile) {
      setError("Complete your profile to start.");
      return;
    }
    setStarting(true);
    setEnded(false);
    setTimeExpired(false);
    setWatPageTurnGap(false);
    setError(null);
    if (
      typeof document !== "undefined" &&
      document.documentElement?.requestFullscreen &&
      !document.fullscreenElement
    ) {
      void document.documentElement.requestFullscreen().catch(() => {});
    }
    try {
      const created = await apiFetch<SessionOut>("/api/v1/test-engine/sessions", {
        method: "POST",
        body: JSON.stringify({
          user_id: user.user_id,
          test_type: testCode,
          mode,
          item_count: customCount ?? DEFAULT_ITEM_COUNT[testCode],
          ...(practiceSet ? { practice_set: practiceSet } : {}),
        }),
      });
      // Unlock audio & signal start
      playTransitionTone();
      if (mode === "evaluation" && typeof window !== "undefined") {
        window.localStorage.setItem(
          "reflect_eval_active_route",
          `/tests/${rawSlug}?mode=evaluation&timed=${isTimed}`,
        );
        scheduleServerProgressSync();
      }
      const now = Date.now();
      setSession(created);
      setAnswers({});
      setCurrentIndex(0);
      setSrtPage(0);
      setStartedAtMs(now);
      setElapsedSeconds(0);

      if (testCode === "TAT") {
        setTatPhase("picture");
        setSecondsLeft(TAT_PICTURE_SECONDS);
        setPhaseDeadlineMs(now + TAT_PICTURE_SECONDS * 1000);
      } else if (testCode === "WAT") {
        setSecondsLeft(WAT_WORD_SECONDS);
        setPhaseDeadlineMs(now + WAT_WORD_SECONDS * 1000);
      } else if (testCode === "SRT") {
        const srtSeconds = srtTotalSeconds(created.items.length);
        setSecondsLeft(srtSeconds);
        setPhaseDeadlineMs(now + srtSeconds * 1000);
      } else if (testCode === "SDT") {
        setSecondsLeft(SDT_TOTAL_SECONDS);
        setPhaseDeadlineMs(now + SDT_TOTAL_SECONDS * 1000);
      }
    } catch (err) {
      if (typeof document !== "undefined" && document.fullscreenElement) {
        void document.exitFullscreen().catch(() => {});
      }
      if (err instanceof ApiError && err.status === 409) {
        setProfileRejected(true);
      }
      setError(
        err instanceof ApiError ? err.message : "Could not start test session.",
      );
    } finally {
      setStarting(false);
    }
  }

  if (mode === "evaluation" && !evalProgressReady) {
    return (
      <div className="flex min-h-screen flex-col text-ink">
        <DashboardNav />
        <main className="mx-auto max-w-6xl px-6 py-20 sm:px-8">
          <p className="text-sm text-muted">Restoring your saved evaluation…</p>
        </main>
      </div>
    );
  }

  if (!testCode) {
    return (
      <div className="flex min-h-screen flex-col text-ink">
        <DashboardNav />
        <main className="mx-auto max-w-6xl px-6 py-20 sm:px-8">
          <p className="text-sm text-muted">Unknown test module.</p>
          <Link
            href="/practice"
            className="mt-4 inline-block text-xs font-medium text-accent underline"
          >
            Return to Practice
          </Link>
        </main>
      </div>
    );
  }

  if (practiceReview) {
    return (
      <div className="min-h-screen text-ink">
        <PracticeReview
          session={practiceReview.session}
          initialAnswers={practiceReview.answers}
          setNumber={practiceSet}
        />
      </div>
    );
  }

  const currentItem = session?.items[currentIndex] || null;
  const isLastItem = session ? currentIndex >= session.items.length - 1 : false;

  // ---------------------------------------------------------------------------
  // POST-SDT BOOKLET UPLOAD & FINAL EVALUATION TRIGGER
  // ---------------------------------------------------------------------------
  async function handleFullBookletPdfUpload(file: File) {
    setBookletUploading(true);
    setError(null);
    try {
      if (file.size > 20 * 1024 * 1024) {
        throw new Error("PDF file exceeds the 20 MB limit. Please compress or split it.");
      }
      const token = getStoredToken();
      if (!token) {
        throw new Error(
          "Authentication required: please sign in again so your session token is attached.",
        );
      }
      const form = new FormData();
      form.append("file", file);
      setBookletMeta("Reading your booklet page by page...");

      let res: Response | null = null;
      for (let attempt = 0; attempt < 3; attempt++) {
        try {
          const candidateRes = await fetch(
            `${API_BASE}/api/v1/ocr/extract-booklet-stream`,
            {
              method: "POST",
              headers: { Authorization: `Bearer ${token}` },
              body: form,
            },
          );
          if (candidateRes.status >= 502 && candidateRes.status <= 504 && attempt < 2) {
            setBookletMeta("Server busy — retrying upload automatically...");
            await new Promise((r) => setTimeout(r, 4000));
            continue;
          }
          res = candidateRes;
          break;
        } catch (netErr) {
          if (attempt < 2) {
            setBookletMeta("Connection interrupted — retrying upload automatically...");
            await new Promise((r) => setTimeout(r, 4000));
            continue;
          }
          throw netErr;
        }
      }
      if (!res) {
        throw new Error("Booklet upload could not reach the server.");
      }
      if (!res.ok) {
        const body = (await res.json().catch(() => ({}))) as { detail?: string };
        throw new Error(body.detail || "Booklet upload failed. Please try again.");
      }
      if (!res.body) {
        throw new Error("Booklet transcription did not start. Please try again.");
      }

      const nextResponses: Record<ValidTest, Record<number, string>> = {
        TAT: {},
        WAT: {},
        SRT: {},
        SDT: {},
      };
      const nextReview: Partial<Record<ValidTest, Record<number, string>>> = {};
      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";
      let pagesDone = 0;
      let totalPages = 0;

      const applyEvent = (event: {
        status?: string;
        error?: string;
        page?: number;
        total_pages?: number;
        section?: string;
        items?: Record<string, string>;
        review?: Record<string, string>;
      }) => {
        if (event.error) throw new Error(event.error);
        if (event.status === "queued") {
          setBookletMeta("OCR is busy — waiting for a free slot...");
          return;
        }
        const section = event.section as ValidTest | undefined;
        if (!section || !["TAT", "WAT", "SRT", "SDT"].includes(section)) return;
        pagesDone = event.page || pagesDone;
        totalPages = event.total_pages || totalPages;
        for (const [rawNum, text] of Object.entries(event.items || {})) {
          const num = Number(rawNum);
          if (!Number.isFinite(num)) continue;
          const incoming = text.trim() ? text : "";
          const existing = nextResponses[section][num];
          if (incoming) {
            nextResponses[section][num] = incoming;
          } else if (!existing) {
            nextResponses[section][num] = "";
          }
        }
        if (event.review) {
          const sectionReview = { ...(nextReview[section] || {}) };
          for (const [rawNum, reason] of Object.entries(event.review)) {
            const num = Number(rawNum);
            if (Number.isFinite(num) && reason) sectionReview[num] = reason;
          }
          nextReview[section] = sectionReview;
        }
        setBookletResponses({
          TAT: { ...nextResponses.TAT },
          WAT: { ...nextResponses.WAT },
          SRT: { ...nextResponses.SRT },
          SDT: { ...nextResponses.SDT },
        });
        setBookletReview({ ...nextReview });
        setBookletMeta(
          totalPages
            ? `Transcribed page ${pagesDone} of ${totalPages}. Check highlighted lines before submitting.`
            : "Transcribing booklet pages...",
        );
      };

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split("\n");
        buffer = lines.pop() || "";
        for (const line of lines) {
          const trimmed = line.trim();
          if (!trimmed) continue;
          applyEvent(JSON.parse(trimmed) as Parameters<typeof applyEvent>[0]);
        }
      }
      if (buffer.trim()) {
        applyEvent(JSON.parse(buffer.trim()) as Parameters<typeof applyEvent>[0]);
      }

      const filled = (["TAT", "WAT", "SRT", "SDT"] as ValidTest[]).reduce(
        (count, code) => count + Object.keys(nextResponses[code]).length,
        0,
      );
      if (filled === 0) {
        throw new Error("No answers could be read from this booklet. Try a clearer scan.");
      }

      setUploadedBookletUrl((prev) => {
        if (prev) URL.revokeObjectURL(prev);
        return URL.createObjectURL(file);
      });
      setUploadedBookletName(file.name || "answer-booklet.pdf");
      if (typeof window !== "undefined") {
        window.localStorage.setItem(
          "reflect_eval_ocr_state",
          JSON.stringify({
            ocrSessionIds,
            ocrTexts,
            ocrEngines,
            bookletResponses: nextResponses,
            bookletReview: nextReview,
          }),
        );
      }
      const reviewCount = (["TAT", "WAT", "SRT", "SDT"] as ValidTest[]).reduce(
        (count, code) => count + Object.keys(nextReview[code] || {}).length,
        0,
      );
      setBookletMeta(
        reviewCount
          ? `Booklet ready. ${reviewCount} line(s) need a check before you submit.`
          : "Booklet ready. Review the answers, then submit.",
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Booklet upload failed.");
    } finally {
      setBookletUploading(false);
    }
  }

  async function handleRunBatteryEvaluation() {
    if (evaluatingBattery || batterySubmitRef.current) return;
    batterySubmitRef.current = true;
    setEvaluatingBattery(true);
    setError(null);
    try {
      const supplements: Record<string, string> = {};
      for (const code of ["TAT", "WAT", "SRT", "SDT"] as ValidTest[]) {
        const val = (ocrTexts[code] || "").trim();
        if (val) supplements[code] = val;
      }
      const evalRes = await apiFetch<{ status?: string; message?: string; report_id?: string }>(
        "/api/v1/evaluations/battery",
        {
          method: "POST",
          body: JSON.stringify({
            session_ids: ocrSessionIds,
            ocr_supplements: supplements,
            booklet_responses: bookletResponses,
            use_ai: true,
            fallback_to_deterministic: true,
            async_mode: true,
          }),
        },
      );
      void abandonServerBatteryProgress().catch(() => {});
      clearAllEvaluationState();
      setShowOcrStep(false);
      setSubmittedNotice(
        evalRes.message ||
          `Responses submitted. Your report will be ready soon — we will notify you through email (${user?.email || "your registered email"}) and you can check it anytime under Reports.`,
      );
    } catch (err) {
      setError(
        err instanceof ApiError ? err.message : "Failed to submit responses.",
      );
      setEvaluatingBattery(false);
      batterySubmitRef.current = false;
    }
  }

  if (submittedNotice) {
    return (
      <div className="flex min-h-screen flex-col text-ink">
        <DashboardNav />
        <main className="flex flex-1 items-center justify-center px-6 py-14 sm:px-8">
          <div className="glass w-full max-w-md rounded-[1.75rem] p-8 text-center sm:p-10">
            <h1 className="font-serif text-3xl font-normal tracking-tight text-ink">
              Test completed
            </h1>
            <p className="mt-3 text-sm leading-relaxed text-muted">
              Your report will be reflected in the Evaluations section.
            </p>
            <div className="mt-8 flex justify-center">
              <Link
                href="/dashboard"
                className="btn-primary min-h-11 px-6"
              >
                Dashboard
              </Link>
            </div>
          </div>
        </main>
      </div>
    );
  }

  if (showOcrStep) {
    return (
      <div className="flex min-h-screen flex-col text-ink">
        <style jsx global>{`
          @page {
            size: A4 portrait;
            margin: 0;
          }
        `}</style>
        <header className="flex items-center justify-between glass-nav border-b border-white/40 px-6 py-4 print:hidden sm:px-8">
          <span className="text-xs font-medium tracking-[0.14em] text-muted uppercase">
            Evaluation · Answer Booklet Review
          </span>
          <button
            type="button"
            onClick={handleEndTest}
            className="inline-flex items-center gap-1.5 rounded-full border border-white/70 bg-white/60 px-3 py-1.5 text-xs font-medium text-ink transition-colors hover:border-accent hover:bg-accent hover:text-white"
          >
            <X className="h-3.5 w-3.5" />
            End Evaluation
          </button>
        </header>
        <main className="mx-auto w-full max-w-[210mm] flex-1 px-4 py-10 sm:px-0 print:max-w-none print:px-0 print:py-0">
          <div className="print:hidden">
            <div>
              <h1 className="font-serif text-3xl font-normal tracking-tight text-ink">
                Review &amp; Edit Your Answer Booklet
              </h1>
              <p className="mt-2 max-w-2xl text-sm leading-relaxed text-muted">
                Upload your filled Psychology Answer Booklet PDF. Number the
                booklet first. OCR places each numbered answer in the same
                slot. If a number was left blank, it stays blank. Check the
                booklet, then edit any slip before submitting.
              </p>
            </div>

            {error && (
              <div className="mt-6 border border-hairline bg-subtle p-4 text-xs text-ink">
                {error}
              </div>
            )}

            <div className="mt-8 border border-hairline bg-subtle p-6">
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div>
                  <p className="text-xs font-semibold tracking-[0.12em] text-accent uppercase">
                    Upload Scanned Booklet PDF
                  </p>
                  <p className="mt-1 text-xs text-muted">
                    Scan every page. Blank numbers stay blank after upload.
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-3">
                  <label className="inline-flex cursor-pointer items-center gap-2 rounded-full bg-accent px-4 py-2.5 text-xs font-medium text-white transition-colors hover:bg-accent-hover">
                    <Upload className="h-3.5 w-3.5" />
                    {bookletUploading ? "Processing Booklet..." : "Upload Full Booklet PDF"}
                    <input
                      type="file"
                      accept="application/pdf"
                      className="hidden"
                      disabled={bookletUploading}
                      onChange={(e) => {
                        const file = e.target.files?.[0];
                        if (file) void handleFullBookletPdfUpload(file);
                        e.target.value = "";
                      }}
                    />
                  </label>
                  <button
                    type="button"
                    onClick={() => window.print()}
                    className="inline-flex items-center gap-2 rounded-full border border-white/70 bg-white/60 px-4 py-2.5 text-xs font-medium text-ink transition-colors hover:bg-subtle"
                  >
                    <Printer className="h-3.5 w-3.5" />
                    Save Edited PDF
                  </button>
                </div>
              </div>
              {bookletMeta && (
                <p className="mt-3 text-xs font-medium text-ink">{bookletMeta}</p>
              )}
              {(["TAT", "WAT", "SRT", "SDT"] as ValidTest[]).some(
                (code) => Object.keys(bookletReview[code] || {}).length > 0,
              ) && (
                <p className="mt-2 text-xs font-medium text-amber-800">
                  Highlighted answers may have unclear handwriting. Edit them
                  before submitting so the report quotes your real words.
                </p>
              )}
            </div>
          </div>

          {/* Actual A4 Psychology Answer Booklet pasted with OCR results for inline editing */}
          <div className="mt-8 print:mt-0">
            <EditableAnswerBooklet
              bookletResponses={bookletResponses}
              reviewFlags={bookletReview}
              chestNo={chestNo}
              batchNo={batchNo}
              onChestNoChange={setChestNo}
              onBatchNoChange={setBatchNo}
              onChangeItem={(code, num, val) => {
                setBookletResponses((prev) => {
                  const next = {
                    ...prev,
                    [code]: { ...prev[code], [num]: val },
                  };
                  setBookletReview((prevReview) => {
                    const section = { ...(prevReview[code] || {}) };
                    delete section[num];
                    const nextReview = { ...prevReview, [code]: section };
                    if (typeof window !== "undefined") {
                      window.localStorage.setItem(
                        "reflect_eval_ocr_state",
                        JSON.stringify({
                          ocrSessionIds,
                          ocrTexts,
                          ocrEngines,
                          bookletResponses: next,
                          bookletReview: nextReview,
                        }),
                      );
                    }
                    return nextReview;
                  });
                  return next;
                });
              }}
            />
          </div>

          <div className="mt-8 flex items-center justify-end gap-4 print:hidden">
            <button
              type="button"
              disabled={evaluatingBattery}
              onClick={() => void handleRunBatteryEvaluation()}
              className="inline-flex items-center gap-2 rounded-full bg-accent px-6 py-3 text-sm font-medium text-white transition-colors hover:bg-accent-hover disabled:opacity-50"
            >
              {evaluatingBattery ? "Submitting..." : "Submit Responses"}
            </button>
          </div>
        </main>
      </div>
    );
  }

  // ---------------------------------------------------------------------------
  // INTER-TEST BREAK SCREEN (3 MIN / 7 MIN)
  // ---------------------------------------------------------------------------
  if (activeBreak) {
    return (
      <div className="flex min-h-screen flex-col text-ink">
        <header className="flex items-center justify-between glass-nav border-b border-white/40 px-6 py-4 sm:px-8">
          <span className="text-xs font-medium tracking-[0.14em] text-muted uppercase">
            Evaluation · Inter-Test Break
          </span>
          <button
            type="button"
            onClick={handleEndTest}
            className="inline-flex items-center gap-1.5 rounded-full border border-white/70 bg-white/60 px-3 py-1.5 text-xs font-medium text-ink transition-colors hover:border-accent hover:bg-accent hover:text-white"
          >
            <X className="h-3.5 w-3.5" />
            End Evaluation
          </button>
        </header>
        <main className="flex flex-1 items-center justify-center px-6 py-14 sm:px-8">
          <div className="glass w-full max-w-2xl rounded-[1.75rem] p-8 sm:p-10">
            <div className="flex items-center justify-between gap-4">
              <p className="text-xs font-medium tracking-[0.14em] text-accent uppercase">
                Next Section · {activeBreak.nextCode}
              </p>
              <span className="inline-flex items-center gap-1.5 font-mono text-sm font-semibold text-ink">
                <Clock className="h-4 w-4 text-accent" />
                {formatClock(breakSecondsLeft)}
              </span>
            </div>

            <h1 className="mt-4 font-serif text-3xl font-normal tracking-tight text-ink">
              {activeBreak.title}
            </h1>
            <p className="mt-2.5 text-sm leading-relaxed text-muted">
              {activeBreak.description}
            </p>

            <div className="mt-6 border-t border-hairline pt-6">
              <p className="text-xs font-medium tracking-[0.12em] text-ink uppercase">
                Instructions for {activeBreak.nextCode}
              </p>
              <ul className="mt-3 space-y-2.5 text-xs leading-relaxed text-muted">
                {activeBreak.instructions.map((line) => (
                  <li key={line} className="flex gap-2.5">
                    <span className="text-accent">—</span>
                    <span>{line}</span>
                  </li>
                ))}
              </ul>
            </div>

            <div className="mt-8 flex flex-wrap items-center justify-between gap-4">
              <button
                type="button"
                onClick={() => {
                  playTransitionTone();
                  const target = activeBreak.nextSlug;
                  if (testCode && typeof window !== "undefined") {
                    window.localStorage.removeItem(`reflect_eval_active_break_${testCode}`);
                    window.localStorage.setItem(
                      "reflect_eval_active_route",
                      `/tests/${target}?mode=evaluation&timed=${isTimed}`,
                    );
                  }
                  setActiveBreak(null);
                  router.push(`/tests/${target}?mode=evaluation&timed=${isTimed}`);
                }}
                className="inline-flex items-center gap-2 rounded-full bg-accent px-5 py-2.5 text-sm font-medium text-white transition-colors hover:bg-accent-hover"
              >
                Skip Break &amp; Start {activeBreak.nextCode}
              </button>
              <span className="text-xs text-muted">
                Starts automatically when the timer reaches 00:00
              </span>
            </div>
          </div>
        </main>
      </div>
    );
  }

  const escEndModal = showEscEndPrompt ? (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="End evaluation confirmation"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 px-4 backdrop-blur-xs"
    >
      <div className="w-full max-w-sm glass rounded-[1.75rem] p-6 text-ink shadow-2xl">
        <h3 className="font-serif text-xl font-normal text-ink">
          End Evaluation?
        </h3>
        <p className="mt-2 text-xs leading-relaxed text-muted">
          {mode === "evaluation"
            ? "Your progress is saved on the server. Refreshing is safe. Choose End Evaluation only if you want to quit the full battery — no credit is used."
            : "Choose End Test to leave practice. Your in-progress answers on this page are not submitted."}
        </p>
        <div className="mt-5 flex items-center gap-3">
          <button
            type="button"
            onClick={handleEndTest}
            className="flex-1 rounded-md bg-red-700 px-4 py-2.5 text-xs font-medium text-white transition-colors hover:bg-red-800"
          >
            {mode === "evaluation" ? "End Evaluation" : "End Test"}
          </button>
          <button
            type="button"
            onClick={() => {
              setShowEscEndPrompt(false);
              if (typeof document !== "undefined" && document.documentElement?.requestFullscreen) {
                void document.documentElement.requestFullscreen().catch(() => {});
              }
            }}
            className="flex-1 rounded-full border border-white/70 bg-white/60 px-4 py-2.5 text-xs font-medium text-ink transition-colors hover:border-accent"
          >
            Resume
          </button>
        </div>
      </div>
    </div>
  ) : null;

  // ---------------------------------------------------------------------------
  // ACTIVE BLACK SCREEN FOR TAT & WAT
  // ---------------------------------------------------------------------------
  if (session && (testCode === "TAT" || testCode === "WAT") && currentItem) {
    return (
      <div className="flex min-h-screen flex-col bg-[#0A0A0A] text-white">
        {escEndModal}
        {/* Minimal top bar with timer + End Test */}
        <header className="flex items-center justify-between border-b border-white/10 px-6 py-4">
          <span className="text-xs font-medium tracking-[0.16em] text-white/70 uppercase">
            {testCode} · {currentIndex + 1} / {session.items.length}
            {testCode === "TAT" &&
              (tatPhase === "picture" ? " · Picture" : " · Write Story")}
          </span>

          <div className="flex items-center gap-5">
            {isTimed && (
              <span className="inline-flex items-center gap-1.5 font-mono text-xs text-white/80">
                <Clock className="h-3.5 w-3.5" />
                {formatClock(secondsLeft)}
              </span>
            )}
            <span className="text-xs text-white/55">
              Press <kbd className="rounded-xs border border-white/25 px-1.5 py-0.5 font-mono text-[10px] text-white/80">Esc</kbd> to end test
            </span>
          </div>
        </header>

        <main className="flex flex-1 flex-col items-center justify-center px-6 py-10">
          {error && (
            <div className="mb-6 w-full max-w-2xl border border-white/20 bg-white/5 p-3 text-xs text-white">
              {error}
            </div>
          )}

          {/* TAT: Picture Phase (ONLY picture on black screen, uniform size) */}
          {testCode === "TAT" && tatPhase === "picture" && (
            <div className="flex w-full max-w-3xl flex-col items-center">
              {currentItem.media_url ? (
                <div className="flex h-[62vh] w-full items-center justify-center">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={`${API_BASE}${currentItem.media_url}`}
                    alt={`TAT Picture ${currentItem.sequence_order}`}
                    className="h-full w-full object-contain"
                  />
                </div>
              ) : (
                <div className="flex h-[62vh] w-full flex-col items-center justify-center rounded-[1.5rem] border border-white/15 bg-white text-center text-[#0A0A0A]">
                  <p className="text-xs font-semibold tracking-[0.16em] text-neutral-500 uppercase">
                    Slide {currentItem.sequence_order} · Blank Slide
                  </p>
                  <p className="mt-3 font-serif text-2xl text-neutral-900">
                    Imagine your own story
                  </p>
                </div>
              )}

              {!isTimed && (
                <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
                  {currentIndex > 0 && (
                    <button
                      type="button"
                      onClick={goToPreviousSequentialItem}
                      className="inline-flex items-center gap-2 rounded-full border border-white/25 px-5 py-2 text-xs font-medium text-white/85 transition-colors hover:bg-white hover:text-[#0A0A0A]"
                    >
                      <ArrowLeft className="h-3.5 w-3.5" />
                      Previous
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      playTransitionTone();
                      setTatPhase("write");
                      setPhaseDeadlineMs(Date.now() + TAT_WRITE_SECONDS * 1000);
                    }}
                    className="inline-flex items-center gap-2 rounded-full border border-white/30 px-5 py-2 text-xs font-medium text-white transition-colors hover:bg-white hover:text-[#0A0A0A]"
                  >
                    Write Story
                  </button>
                </div>
              )}
            </div>
          )}

          {/* TAT: Story Writing Phase */}
          {testCode === "TAT" && tatPhase === "write" && (
            isPaperDisplayOnly ? (
              <div className="flex max-w-md flex-col items-center text-center">
                <p className="font-serif text-2xl text-white">
                  Write your story on paper.
                </p>
                <p className="mt-2 text-xs text-white/50">
                  {isTimed
                    ? "The next picture will appear automatically when time ends."
                    : "Click Next Picture when you finish writing."}
                </p>
                {(!isTimed || (isLastItem && timeExpired)) && (
                  <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
                    {!isTimed && (
                      <button
                        type="button"
                        onClick={goToPreviousSequentialItem}
                        className="inline-flex items-center gap-2 rounded-full border border-white/25 px-5 py-2.5 text-xs font-medium text-white/85 transition-colors hover:bg-white hover:text-[#0A0A0A]"
                      >
                        <ArrowLeft className="h-3.5 w-3.5" />
                        View Picture
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => void advanceSequentialItem(session, currentIndex)}
                      className="inline-flex items-center gap-2 rounded-full border border-white/30 px-5 py-2.5 text-xs font-medium text-white transition-colors hover:bg-white hover:text-[#0A0A0A]"
                    >
                      {isLastItem
                        ? isPracticeDisplayOnly
                          ? "Finish Practice"
                          : "Finish TAT"
                        : "Next Picture"}
                    </button>
                  </div>
                )}
              </div>
            ) : (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void advanceSequentialItem(session, currentIndex);
                }}
                className="w-full max-w-2xl space-y-5"
              >
                <textarea
                  autoFocus
                  rows={10}
                  value={answers[currentItem.session_item_id] || ""}
                  onChange={(e) => recordAnswer(currentItem.session_item_id, e.target.value)}
                  placeholder="Write your story..."
                  className="w-full rounded-2xl border border-white/15 bg-[#121212] p-4 text-sm leading-relaxed text-white placeholder:text-white/35 focus:border-white/40 focus:outline-none"
                />
                <div className="flex items-center justify-between">
                  {!isTimed && currentIndex > 0 ? (
                    <button
                      type="button"
                      onClick={goToPreviousSequentialItem}
                      className="inline-flex items-center gap-2 rounded-full border border-white/20 px-4 py-2.5 text-sm font-medium text-white/85 transition-colors hover:bg-white/10"
                    >
                      <ArrowLeft className="h-4 w-4" />
                      Previous
                    </button>
                  ) : (
                    <div />
                  )}
                  <button
                    type="submit"
                    disabled={submitting}
                    className="inline-flex items-center gap-2 rounded-full bg-accent px-5 py-2.5 text-sm font-medium text-white transition-colors hover:bg-accent-hover disabled:opacity-50"
                  >
                    {submitting
                      ? "Evaluating..."
                      : isLastItem
                        ? "Finish & Evaluate"
                        : "Next Picture"}
                  </button>
                </div>
              </form>
            )
          )}

          {/* WAT: Black screen displaying ONLY the word (or 15s page-turn gap) */}
          {testCode === "WAT" && (
            watPageTurnGap ? (
              <div className="flex max-w-md flex-col items-center text-center">
                <p className="font-serif text-3xl text-white sm:text-4xl">
                  Turn the Page
                </p>
                <p className="mt-3 text-xs tracking-[0.08em] text-white/60 uppercase">
                  Words {currentIndex + 2}–{Math.min(currentIndex + 21, session.items.length)} begin in {secondsLeft}s
                </p>
              </div>
            ) : isPaperDisplayOnly ? (
              <div className="flex flex-col items-center">
                <p className="text-center text-4xl font-medium tracking-[0.14em] text-white uppercase sm:text-6xl">
                  {currentItem.prompt_text}
                </p>
                {(!isTimed || (isLastItem && timeExpired)) && (
                  <div className="mt-12 flex flex-wrap items-center justify-center gap-3">
                    {!isTimed && currentIndex > 0 && (
                      <button
                        type="button"
                        onClick={goToPreviousSequentialItem}
                        className="inline-flex items-center gap-2 rounded-full border border-white/25 px-5 py-2 text-xs font-medium text-white/85 transition-colors hover:bg-white hover:text-[#0A0A0A]"
                      >
                        <ArrowLeft className="h-3.5 w-3.5" />
                        Previous Word
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => void advanceSequentialItem(session, currentIndex)}
                      className="inline-flex items-center gap-2 rounded-full border border-white/25 px-5 py-2 text-xs font-medium text-white transition-colors hover:bg-white hover:text-[#0A0A0A]"
                    >
                      {isLastItem
                        ? isPracticeDisplayOnly
                          ? "Finish Practice"
                          : "Finish WAT"
                        : "Next Word"}
                    </button>
                  </div>
                )}
              </div>
            ) : (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void advanceSequentialItem(session, currentIndex);
                }}
                className="flex w-full max-w-xl flex-col items-center space-y-10"
              >
                <p className="text-center text-4xl font-medium tracking-[0.12em] text-white uppercase sm:text-5xl">
                  {currentItem.prompt_text}
                </p>

                <input
                  type="text"
                  autoFocus
                  value={answers[currentItem.session_item_id] || ""}
                  onChange={(e) => recordAnswer(currentItem.session_item_id, e.target.value)}
                  placeholder="Write your response..."
                  className="w-full border-b border-white/25 bg-transparent px-2 py-3 text-center text-base text-white placeholder:text-white/30 focus:border-white focus:outline-none"
                />

                {!isTimed && (
                  <div className="flex items-center gap-3">
                    {currentIndex > 0 && (
                      <button
                        type="button"
                        onClick={goToPreviousSequentialItem}
                        className="inline-flex items-center gap-2 rounded-full border border-white/25 px-5 py-2 text-xs font-medium text-white/85 transition-colors hover:bg-white hover:text-[#0A0A0A]"
                      >
                        <ArrowLeft className="h-3.5 w-3.5" />
                        Previous Word
                      </button>
                    )}
                    <button
                      type="submit"
                      disabled={submitting}
                      className="inline-flex items-center gap-2 rounded-full border border-white/25 px-5 py-2 text-xs font-medium text-white transition-colors hover:bg-white hover:text-[#0A0A0A]"
                    >
                      {submitting
                        ? "Evaluating..."
                        : isLastItem
                          ? "Finish & Evaluate"
                          : "Next Word"}
                    </button>
                  </div>
                )}
              </form>
            )
          )}
        </main>
      </div>
    );
  }

  // ---------------------------------------------------------------------------
  // ACTIVE SRT (4 PAGES) OR SDT (5 QUESTIONS TOGETHER)
  // ---------------------------------------------------------------------------
  if (session && (testCode === "SRT" || testCode === "SDT")) {
    const visibleItems =
      testCode === "SRT" ? srtPages[srtPage] || [] : session.items.slice(0, 5);
    const totalSrtPages = srtPages.length;

    return (
      <div className="flex min-h-screen flex-col text-ink">
        <header className="sticky top-0 z-30 flex items-center justify-between glass-nav border-b border-white/40 px-6 py-4 sm:px-8">
          <span className="text-xs font-semibold tracking-[0.14em] text-accent uppercase">
            {testCode}
            {testCode === "SRT"
              ? ` · Page ${srtPage + 1} of ${totalSrtPages}`
              : ` · ${visibleItems.length} Questions`}
          </span>

          <div className="flex items-center gap-5">
            {isTimed && (
              <span className="inline-flex items-center gap-1.5 font-mono text-sm font-medium text-ink">
                <Clock className="h-4 w-4 text-accent" />
                {formatClock(secondsLeft)}
              </span>
            )}
            <span className="text-xs text-muted">
              Press <kbd className="rounded-xs border border-hairline bg-subtle px-1.5 py-0.5 font-mono text-[10px] text-ink">Esc</kbd> to end test
            </span>
          </div>
        </header>

        <main className="mx-auto w-full max-w-4xl flex-1 px-6 py-10 sm:px-8">
          {escEndModal}
          {error && (
            <div className="mb-6 border border-hairline bg-subtle p-4 text-xs text-ink">
              {error}
            </div>
          )}

          <div className="divide-y divide-hairline border-y border-hairline">
            {visibleItems.map((item) => (
              <div key={item.session_item_id} className="py-6">
                <p className="text-sm font-medium text-ink">
                  <span className="mr-2.5 text-xs font-semibold text-accent">
                    {String(item.sequence_order).padStart(2, "0")}.
                  </span>
                  {item.prompt_text}
                </p>

                {!isPaperDisplayOnly &&
                  (testCode === "SRT" ? (
                    <input
                      type="text"
                      value={answers[item.session_item_id] || ""}
                      onChange={(e) => recordAnswer(item.session_item_id, e.target.value)}
                      placeholder="Write your reaction..."
                      className="mt-3 w-full rounded-full border border-white/70 bg-white/60 px-3.5 py-2.5 text-sm text-ink focus:border-accent focus:outline-none"
                    />
                  ) : (
                    <textarea
                      rows={4}
                      value={answers[item.session_item_id] || ""}
                      onChange={(e) => recordAnswer(item.session_item_id, e.target.value)}
                      placeholder="Write your response..."
                      className="mt-3 w-full rounded-full border border-white/70 bg-white/60 p-3.5 text-sm leading-relaxed text-ink focus:border-accent focus:outline-none"
                    />
                  ))}
              </div>
            ))}
          </div>

          <div className="mt-8 flex items-center justify-between">
            {testCode === "SRT" && srtPage > 0 ? (
              <button
                type="button"
                onClick={() => {
                  setSrtPage((p) => p - 1);
                  window.scrollTo({ top: 0, behavior: "smooth" });
                }}
                className="inline-flex items-center gap-2 rounded-full border border-white/70 bg-white/60 px-4 py-2 text-sm font-medium text-ink hover:bg-subtle"
              >
                <ArrowLeft className="h-4 w-4" />
                Previous Page
              </button>
            ) : (
              <div />
            )}

            {testCode === "SRT" && srtPage < totalSrtPages - 1 ? (
              <button
                type="button"
                onClick={() => {
                  setSrtPage((p) => p + 1);
                  window.scrollTo({ top: 0, behavior: "smooth" });
                }}
                className="inline-flex items-center gap-2 rounded-full bg-accent px-5 py-2.5 text-sm font-medium text-white hover:bg-accent-hover"
              >
                Next Page
              </button>
            ) : (
              <button
                type="button"
                disabled={submitting}
                onClick={() => void finalizeSession(session)}
                className="inline-flex items-center gap-2 rounded-full bg-accent px-5 py-2.5 text-sm font-medium text-white hover:bg-accent-hover disabled:opacity-50"
              >
                {submitting
                  ? "Saving..."
                  : isPracticeDisplayOnly
                    ? "Finish Practice"
                    : "Complete & Evaluate"}
              </button>
            )}
          </div>
        </main>
      </div>
    );
  }

  // ---------------------------------------------------------------------------
  // PRE-START SCREEN
  // ---------------------------------------------------------------------------
  return (
    <div className="flex min-h-screen flex-col text-ink">
      <main className="flex-1">
        <div className="mx-auto max-w-4xl px-6 py-10 sm:px-8 sm:py-12">
          <Link
            href={mode === "evaluation" ? "/evaluation" : "/practice"}
            className="inline-flex items-center rounded-full bg-[#1f3522] px-4 py-2 text-xs font-medium text-white transition-colors hover:bg-[#162718]"
          >
            Back
          </Link>

          {!authLoading && !user ? (
            <div className="mt-8 border border-hairline bg-subtle p-8">
              <h1 className="font-serif text-2xl font-normal text-ink">
                Sign in to start {testCode}
              </h1>
              <p className="mt-2 text-sm text-muted">
                Sign in to begin your {testCode} session.
              </p>
              <div className="mt-5 flex gap-3">
                <Link
                  href="/login"
                  className="rounded-full bg-accent px-4 py-2 text-xs font-medium text-white hover:bg-accent-hover"
                >
                  Sign in
                </Link>
                <Link
                  href="/signup"
                  className="rounded-full border border-white/70 bg-white/60 px-4 py-2 text-xs font-medium text-ink"
                >
                  Create account
                </Link>
              </div>
            </div>
          ) : (
            <div className="glass mt-8 rounded-[1.75rem] p-8 sm:p-10">
              <div className="flex items-center justify-between">
                <h1 className="font-serif text-3xl font-normal tracking-tight text-ink">
                  Ready to begin {testCode}
                  {practiceSet
                    ? ` Set ${practiceSet}`
                    : customCount
                      ? ` · ${customCount} ${CUSTOM_ITEM_NOUN[testCode] ?? "questions"}`
                      : ""}
                </h1>
                <span className="font-mono text-xs text-muted uppercase">
                  {isTimed ? "Timed" : "Untimed"}
                </span>
              </div>
              <p className="mt-3 text-sm leading-relaxed text-muted">
                {testCode === "TAT" &&
                  (isTimed
                    ? "Black screen mode: each picture displays for 30 seconds, followed by 4 minutes to write on paper with a sound cue on change."
                    : "Black screen mode: view each picture and advance at your own pace.")}
                {testCode === "WAT" &&
                  (isTimed
                    ? "Black screen mode: each word displays for 15 seconds and advances automatically with a sound cue."
                    : "Black screen mode: each word displays on its own at your own pace.")}
                {testCode === "SRT" &&
                  (isTimed
                    ? "Situations are displayed across 2 pages (30 per page) with a 30-minute total timer."
                    : "Situations are displayed across 2 pages (30 per page) at your own pace.")}
                {testCode === "SDT" &&
                  (isTimed
                    ? "All 5 self-description questions are displayed together with a 15-minute timer."
                    : "All 5 self-description questions are displayed together at your own pace.")}
              </p>

              {(testCode === "TAT" || testCode === "WAT") && (
                <p className="mt-4 inline-flex items-center gap-2 text-xs text-muted">
                  <Volume2 className="h-3.5 w-3.5 text-accent" />
                  Sound chime plays automatically when a slide changes.
                </p>
              )}

              <div className="mt-6 border-l-2 border-accent bg-subtle px-4 py-3 text-xs leading-relaxed text-ink">
                <strong className="text-accent">Approach Tip:</strong>{" "}
                {TEST_APPROACH_DETAILS[testCode].tip}
              </div>

              <ul className="mt-4 space-y-2 text-xs leading-relaxed text-muted">
                {(mode === "evaluation"
                  ? TEST_APPROACH_DETAILS[testCode].instructions
                  : [
                      "Number the booklet before starting. Follow the Sample Booklet format. If a number is left blank, keep it blank.",
                    ]
                ).map((line) => (
                  <li key={line} className="flex gap-2.5">
                    <span className="text-accent">—</span>
                    <span>{line}</span>
                  </li>
                ))}
              </ul>

              <p className="mt-4 text-xs text-muted">
                The test opens in fullscreen. Press Esc at any time to exit fullscreen and end the test.
              </p>

              {needsProfile && (
                <div className="mt-6">
                  <ProfileDetailsForm
                    onSaved={() => {
                      setProfileRejected(false);
                      setError(null);
                    }}
                  />
                </div>
              )}

              {error && (
                <div className="mt-6 border border-hairline bg-subtle p-4 text-xs text-ink">
                  {error}
                </div>
              )}

              <div className="mt-8">
                {mode === "evaluation" && evalLock?.proReason ? (
                  <div className="rounded-lg border border-hairline bg-subtle p-5">
                    <p className="text-xs font-medium text-ink">{evalLock.proReason}</p>
                  </div>
                ) : mode === "evaluation" && evalLock !== null ? (
                  <div className="space-y-3 rounded-lg border border-hairline bg-subtle p-5">
                    <p className="text-xs font-medium text-ink">
                      {evalLock.proActive
                        ? `Extra evaluations are ₹${evalLock.price} each with Pro. Practice stays free.`
                        : `Your first evaluation was free. Another evaluation is ₹${evalLock.price}. Practice stays free.`}
                    </p>
                    <Link
                      href="/evaluation"
                      className="inline-flex items-center gap-2 rounded-full bg-accent px-5 py-2.5 text-sm font-medium text-white transition-colors hover:bg-accent-hover"
                    >
                      Get 1 evaluation · ₹{evalLock.price}
                    </Link>
                  </div>
                ) : (
                  <button
                    type="button"
                    disabled={starting || authLoading || needsProfile}
                    onClick={handleStartSession}
                    className="inline-flex items-center gap-2 rounded-full bg-accent px-5 py-2.5 text-sm font-medium text-white transition-colors hover:bg-accent-hover disabled:opacity-50"
                  >
                    {starting ? "Preparing session..." : `Start ${testCode}`}
                  </button>
                )}
              </div>
            </div>
          )}
        </div>
      </main>
    </div>
  );
}
