"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { ArrowRight, Loader2 } from "lucide-react";
import { ApiError, apiFetch } from "@/lib/api";

// The last full-evaluation request body, kept until a report exists so a failed run can be resent.
export const PENDING_SUBMISSION_KEY = "reflect_eval_pending_submission";

const POLL_MS = 6000;

interface EvaluationStatus {
  status: "pending" | "completed" | "failed";
  report_id: string | null;
  message: string | null;
  submitted_at: string | null;
}

function readPendingSubmission(): string | null {
  if (typeof window === "undefined") return null;
  return window.localStorage.getItem(PENDING_SUBMISSION_KEY);
}

export function EvaluationJobStatus({
  variant,
  onCompleted,
}: {
  /** "submitted" always renders; "banner" only renders while running or after a failure. */
  variant: "submitted" | "banner";
  onCompleted?: () => void;
}) {
  const [job, setJob] = useState<EvaluationStatus | null>(null);
  const [checked, setChecked] = useState(false);
  const [retrying, setRetrying] = useState(false);
  const [retryError, setRetryError] = useState<string | null>(null);
  const [canRetry, setCanRetry] = useState(false);
  const retryingRef = useRef(false);
  const completedRef = useRef(false);

  const load = useCallback(async () => {
    try {
      const data = await apiFetch<EvaluationStatus | null>("/api/v1/evaluations/latest-status");
      setJob(data);
      if (data?.status === "completed") {
        window.localStorage.removeItem(PENDING_SUBMISSION_KEY);
        if (!completedRef.current) {
          completedRef.current = true;
          onCompleted?.();
        }
      }
      setCanRetry(Boolean(readPendingSubmission()));
    } catch {
      // A missed poll is retried on the next tick.
    } finally {
      setChecked(true);
    }
  }, [onCompleted]);

  useEffect(() => {
    void load();
  }, [load]);

  const running = job?.status === "pending";
  useEffect(() => {
    if (!running) return;
    const timer = window.setInterval(() => void load(), POLL_MS);
    return () => window.clearInterval(timer);
  }, [running, load]);

  async function handleRetry() {
    const body = readPendingSubmission();
    if (!body || retryingRef.current) return;
    retryingRef.current = true;
    setRetrying(true);
    setRetryError(null);
    try {
      await apiFetch("/api/v1/evaluations/battery", { method: "POST", body });
      completedRef.current = false;
      await load();
    } catch (err) {
      setRetryError(err instanceof ApiError ? err.message : "Could not resend your evaluation.");
    } finally {
      retryingRef.current = false;
      setRetrying(false);
    }
  }

  const staleFailure =
    job?.status === "failed" &&
    job.submitted_at !== null &&
    Date.now() - new Date(job.submitted_at).getTime() > 3 * 24 * 60 * 60 * 1000;
  if (variant === "banner" && (!job || job.status === "completed" || staleFailure)) return null;

  if (!checked || running || (variant === "submitted" && !job)) {
    return (
      <div className="flex items-start gap-3 rounded-2xl border border-white/70 bg-white/60 p-4 text-sm text-ink">
        <Loader2 className="mt-0.5 h-4 w-4 shrink-0 animate-spin text-accent" aria-hidden />
        <div>
          <p className="font-medium">Your evaluation is being assessed</p>
          <p className="mt-1 text-xs leading-relaxed text-muted">
            This usually takes 3 to 8 minutes. You can close this page; the report appears under
            Evaluations and we email you when it is ready.
          </p>
        </div>
      </div>
    );
  }

  if (job?.status === "completed" && job.report_id) {
    return (
      <div className="flex flex-col gap-3 rounded-2xl border border-white/70 bg-white/60 p-4 text-sm text-ink sm:flex-row sm:items-center sm:justify-between">
        <p className="font-medium">Your report is ready.</p>
        <Link
          href={`/reports/${job.report_id}`}
          className="inline-flex items-center gap-2 self-start rounded-full bg-accent px-4 py-2 text-xs font-medium text-white transition-colors hover:bg-accent-hover"
        >
          Open report
          <ArrowRight className="h-3.5 w-3.5" />
        </Link>
      </div>
    );
  }

  if (job?.status === "failed") {
    return (
      <div className="rounded-2xl border border-red-200 bg-red-50/80 p-4 text-sm text-ink">
        <p className="font-medium">Your last evaluation did not finish</p>
        <p className="mt-1 text-xs leading-relaxed text-muted">
          {job.message || "Something went wrong while marking it. No credit was used."}
        </p>
        {canRetry ? (
          <button
            type="button"
            onClick={handleRetry}
            disabled={retrying}
            className="mt-3 inline-flex items-center gap-2 rounded-full bg-accent px-4 py-2 text-xs font-medium text-white transition-colors hover:bg-accent-hover disabled:opacity-60"
          >
            {retrying ? <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden /> : null}
            {retrying ? "Sending again..." : "Try again"}
          </button>
        ) : null}
        {retryError ? <p className="mt-2 text-xs text-red-700">{retryError}</p> : null}
      </div>
    );
  }

  return null;
}
