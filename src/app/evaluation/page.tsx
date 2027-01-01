"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { CheckCircle2, Lock, Sparkles, Timer } from "lucide-react";
import { ProfileDetailsForm, isProfileComplete } from "@/components/ProfileDetailsForm";
import { WorkspaceShell } from "@/components/WorkspaceShell";
import { ApiError, apiFetch } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import {
  applyEvaluationStorageEntries,
  fetchServerBatteryProgress,
} from "@/lib/eval-progress";
import { BillingEntitlement, PaymentOrderOut, evaluationOfferPriceInr, evaluationsBreakdown } from "@/lib/razorpay";
import { isPiqReady, type PiqSnapshot } from "@/lib/piq";

interface SectionInfo {
  code: string;
  name: string;
  duration: string;
  detail: string;
  breakNote: string;
  focusOlqs: string[];
}

const sections: SectionInfo[] = [
  {
    code: "01 · TAT",
    name: "Thematic Apperception Test",
    duration: "~48 min",
    detail: "12 visual prompts (approx. 4 minutes per story).",
    breakNote: "Followed by a 3-minute instruction break before WAT.",
    focusOlqs: ["Effective Intelligence", "Organizing Ability", "Initiative"],
  },
  {
    code: "02 · WAT",
    name: "Word Association Test",
    duration: "~15 min",
    detail: "60 timed word prompts (15 seconds per word).",
    breakNote: "Followed by a 7-minute fatigue break before SRT.",
    focusOlqs: ["Speed of Decision", "Power of Expression", "Liveliness"],
  },
  {
    code: "03 · SRT",
    name: "Situation Reaction Test",
    duration: "~30 min",
    detail: "60 practical dilemma items (30 minutes total).",
    breakNote: "Followed by a 3-minute instruction break before SDT.",
    focusOlqs: ["Sense of Responsibility", "Social Adaptability", "Courage"],
  },
  {
    code: "04 · SDT",
    name: "Self Description Test",
    duration: "~15 min",
    detail: "Structured written reflections across 5 perspectives.",
    breakNote: "Final stage — leads straight to dossier upload & AI analysis.",
    focusOlqs: ["Self-Confidence", "Cooperation", "Reasoning Ability"],
  },
];

const guidelines = [
  "Take the full 2 hr 30 min battery in one quiet, uninterrupted sitting.",
  "Write on the Sample Booklet and number every answer: TAT 1–12, WAT 1–60, SRT 1–60, SDT 1–5.",
  "Start each answer with its number, then leave a clear gap before the next number so OCR can separate every response.",
  "In TAT and SDT, keep paragraph breaks inside the story or self-description. Do not run two numbered answers into one block.",
  "After SDT, scan every booklet page, including continuation pages, so no written answer is left out.",
  "Includes 3-minute breaks after TAT and SRT, and a 7-minute break after WAT.",
  "Add your PIQ in Profile so the later interview can use your real background.",
];

export default function EvaluationPage() {
  const router = useRouter();
  const { user, loading: authLoading } = useAuth();
  const [piqReady, setPiqReady] = useState(false);
  const [checkingPiq, setCheckingPiq] = useState(true);
  const [isTimed, setIsTimed] = useState(true);
  const [activeEvalRoute, setActiveEvalRoute] = useState<string | null>(null);
  const [entitlement, setEntitlement] = useState<BillingEntitlement | null>(null);
  const [payLoading, setPayLoading] = useState(false);
  const [payError, setPayError] = useState<string | null>(null);
  const [sandboxOrder, setSandboxOrder] = useState<PaymentOrderOut | null>(null);
  const extraEvalPrice = evaluationOfferPriceInr(entitlement, Boolean(user?.pro_active));
  const isPro = Boolean(entitlement?.pro_active || user?.pro_active);
  useEffect(() => {
    if (authLoading) return;
    if (!user) {
      setPiqReady(false);
      setCheckingPiq(false);
      return;
    }

    let cancelled = false;
    async function checkPiq() {
      setCheckingPiq(true);
      try {
        const [piqRes, entRes, progRes] = await Promise.allSettled([
          apiFetch<PiqSnapshot>("/api/v1/piq"),
          apiFetch<BillingEntitlement>("/api/v1/billing/entitlement"),
          fetchServerBatteryProgress(),
        ]);
        if (!cancelled) {
          if (piqRes.status === "fulfilled") {
            setPiqReady(isPiqReady(piqRes.value));
          } else {
            setPiqReady(false);
          }
          if (entRes.status === "fulfilled") {
            setEntitlement(entRes.value);
          }
          if (progRes.status === "fulfilled" && progRes.value?.entries) {
            applyEvaluationStorageEntries(progRes.value.entries);
            setActiveEvalRoute(progRes.value.active_route);
          } else if (typeof window !== "undefined") {
            const savedRoute = window.localStorage.getItem("reflect_eval_active_route");
            if (savedRoute) setActiveEvalRoute(savedRoute);
          }
        }
      } finally {
        if (!cancelled) setCheckingPiq(false);
      }
    }
    checkPiq();
    return () => {
      cancelled = true;
    };
  }, [authLoading, user]);

  function handleBeginEvaluation() {
    router.push(`/tests/tat?mode=evaluation&timed=${isTimed}`);
  }

  async function handleStartPayment() {
    setPayLoading(true);
    setPayError(null);
    try {
      const order = await apiFetch<PaymentOrderOut>("/api/v1/billing/orders", {
        method: "POST",
      });
      if (order.is_sandbox || !order.razorpay_key_id) {
        setSandboxOrder(order);
        setPayLoading(false);
        return;
      }

      // Load Razorpay Checkout script dynamically
      await new Promise<void>((resolve, reject) => {
        if ((window as unknown as { Razorpay?: unknown }).Razorpay) {
          resolve();
          return;
        }
        const script = document.createElement("script");
        script.src = "https://checkout.razorpay.com/v1/checkout.js";
        script.onload = () => resolve();
        script.onerror = () => reject(new Error("Failed to load Razorpay Checkout."));
        document.body.appendChild(script);
      });

      const RazorpayCtor = (window as unknown as {
        Razorpay: new (opts: Record<string, unknown>) => {
          open: () => void;
          on: (
            event: string,
            cb: (resp: { error?: { description?: string; reason?: string } }) => void,
          ) => void;
        };
      }).Razorpay;

      const rzp = new RazorpayCtor({
        key: order.razorpay_key_id,
        amount: order.amount_paise,
        currency: order.currency,
        name: "Reflect SSB",
        description: "1 Full Psychological Evaluation (TAT, WAT, SRT, SDT)",
        order_id: order.order_id,
        prefill: {
          name: order.candidate_name,
          email: order.candidate_email,
        },
        theme: { color: "#1f3522" },
        handler: async (resp: {
          razorpay_order_id: string;
          razorpay_payment_id: string;
          razorpay_signature: string;
        }) => {
          try {
            const updated = await apiFetch<BillingEntitlement>("/api/v1/billing/verify", {
              method: "POST",
              body: JSON.stringify(resp),
            });
            setEntitlement(updated);
          } catch (err) {
            setPayError(
              err instanceof ApiError ? err.message : "Payment verification failed.",
            );
          } finally {
            setPayLoading(false);
          }
        },
        modal: {
          ondismiss: () => setPayLoading(false),
        },
      });
      rzp.on("payment.failed", (resp) => {
        setPayError(
          resp.error?.description ||
            resp.error?.reason ||
            "Payment failed. Please try again.",
        );
        setPayLoading(false);
      });
      rzp.open();
    } catch (err) {
      setPayError(err instanceof ApiError ? err.message : "Unable to start payment.");
      setPayLoading(false);
    }
  }

  async function handleConfirmSandboxPayment() {
    if (!sandboxOrder) return;
    setPayLoading(true);
    setPayError(null);
    try {
      const updated = await apiFetch<BillingEntitlement>("/api/v1/billing/verify", {
        method: "POST",
        body: JSON.stringify({ razorpay_order_id: sandboxOrder.order_id }),
      });
      setEntitlement(updated);
      setSandboxOrder(null);
    } catch (err) {
      setPayError(err instanceof ApiError ? err.message : "Payment verification failed.");
    } finally {
      setPayLoading(false);
    }
  }

  return (
    <WorkspaceShell mainClassName="mx-auto w-full max-w-6xl flex-1 px-4 pt-4 pb-24 sm:px-6 sm:py-8 lg:px-8 lg:pb-8">
      <div className="animate-fade-up space-y-6">
        <div className="flex flex-col gap-6 glass rounded-[1.75rem] p-6 sm:flex-row sm:items-center sm:justify-between">
          <div className="max-w-2xl">
            <h1 className="type-page text-ink">Full Psychology Battery</h1>
            <p className="mt-2 text-sm leading-relaxed text-muted">
              TAT, WAT, SRT, and SDT in one sitting. Add your PIQ first so the later interview can use your real background.
            </p>
          </div>

          {/* Timed vs Untimed Toggle */}
          <div
            role="group"
            aria-label="Evaluation timing mode"
            className="inline-flex shrink-0 self-start rounded-full border border-white/70 bg-white/45 p-1 sm:self-auto"
          >
            <button
              type="button"
              onClick={() => setIsTimed(true)}
              className={`inline-flex items-center gap-1.5 rounded-md px-3.5 py-1.5 text-xs font-medium transition-all ${isTimed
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
              className={`inline-flex items-center gap-1.5 rounded-md px-3.5 py-1.5 text-xs font-medium transition-all ${!isTimed
                ? "bg-[#1f3522] text-white shadow-xs"
                : "text-muted hover:text-ink"
                }`}
            >
              <Sparkles className="h-3.5 w-3.5" />
              Untimed
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 lg:items-start">
          {/* Test Sections */}
          <div className="overflow-hidden glass rounded-[1.75rem] lg:col-span-7">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-accent bg-accent px-7 py-5 text-white">
              <h2 className="text-lg font-semibold tracking-tight text-white sm:text-xl">
                Test Sections
              </h2>
              <span className="font-mono text-xs font-medium text-white/90">
                Total Duration: 2 hrs 30 mins
              </span>
            </div>

            <div className="divide-y divide-hairline">
              {sections.map((sec) => (
                <div
                  key={sec.code}
                  className="px-7 py-6"
                >
                  <span className="text-xs font-bold tracking-[0.14em] text-accent uppercase">
                    {sec.code}
                  </span>
                  <h3 className="mt-1.5 font-serif text-xl font-medium tracking-tight text-ink sm:text-2xl">
                    {sec.name}
                  </h3>
                </div>
              ))}
            </div>
          </div>

          {/* Guidelines, PIQ Requirement & Begin */}
          <div className="space-y-6 lg:col-span-5">
            <div className="glass rounded-[1.75rem] p-6">
              <h2 className="font-serif text-xl font-normal tracking-tight text-ink">
                Instructions &amp; Guidelines
              </h2>
              <ul className="mt-4 space-y-2.5 text-[13px] leading-relaxed text-muted">
                {guidelines.map((g) => (
                  <li key={g} className="flex gap-2.5">
                    <span className="font-medium text-accent">—</span>
                    <span>{g}</span>
                  </li>
                ))}
              </ul>
              <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-hairline pt-4">
                <Link
                  href="/sample-booklet"
                  className="inline-flex items-center gap-1.5 text-xs font-medium text-accent transition-colors hover:text-accent-hover hover:underline hover:underline-offset-4"
                >
                  Sample Psychology Booklet
                </Link>
                {!piqReady && (
                  <Link
                    href="/profile"
                    className="inline-flex items-center gap-1.5 text-xs font-medium text-ink transition-colors hover:text-accent hover:underline hover:underline-offset-4"
                  >
                    Add your PIQ before the interview
                  </Link>
                )}
              </div>
            </div>

            <div className="glass rounded-[1.75rem] p-6">
              {authLoading || checkingPiq ? (
                <p className="mt-3 text-xs text-muted">
                  Checking PIQ status...
                </p>
              ) : !user ? (
                <div className="mt-3 space-y-4">
                  <p className="text-xs leading-relaxed text-muted">
                    Sign in to begin a Psychological Evaluation.
                  </p>
                  <Link
                    href="/login"
                    className="inline-flex items-center gap-2 rounded-full bg-accent px-4 py-2 text-xs font-medium text-white hover:bg-accent-hover"
                  >
                    Sign in to continue
                  </Link>
                </div>
              ) : !isProfileComplete(user) ? (
                <div className="mt-2 space-y-3">
                  <p className="text-sm leading-relaxed text-muted">
                    Complete your profile before starting the full battery so your name labels
                    the report, your gender picks the matching TAT and SRT bank, and your entry
                    details tailor your feedback.
                  </p>
                  <Link
                    href="/profile"
                    className="inline-flex w-full items-center justify-center rounded-full bg-accent px-5 py-2.5 text-sm font-medium text-white transition-colors hover:bg-accent-hover"
                  >
                    Complete profile to start
                  </Link>
                </div>
              ) : activeEvalRoute ? (
                <div className="mt-3 space-y-4">
                  <p className="text-xs leading-relaxed text-ink">
                    An evaluation is currently in progress. You cannot
                    reattempt completed sections — resume from where you left
                    off (your timer continued running).
                  </p>
                  <Link
                    href={activeEvalRoute}
                    className="inline-flex w-full items-center justify-center gap-2 rounded-full bg-accent px-5 py-2.5 text-sm font-medium text-white transition-colors hover:bg-accent-hover"
                  >
                    Resume Evaluation
                  </Link>
                </div>
              ) : entitlement && entitlement.pro_block_reason ? (
                <div className="mt-3 rounded-lg border border-hairline bg-subtle p-4">
                  <div className="flex items-center gap-2 text-xs font-semibold text-ink">
                    <Lock className="h-3.5 w-3.5 text-accent" />
                    Pro evaluation paused
                  </div>
                  <p className="mt-1.5 text-xs leading-relaxed text-muted">
                    {entitlement.pro_block_reason}
                  </p>
                </div>
              ) : entitlement && !entitlement.can_start_evaluation ? (
                <div className="mt-3 space-y-4">
                  <div className="rounded-lg border border-hairline bg-subtle p-4">
                    <div className="flex items-center gap-2 text-xs font-semibold text-ink">
                      <Lock className="h-3.5 w-3.5 text-accent" />
                      1 Free Evaluation Used
                    </div>
                    <p className="mt-1.5 text-xs leading-relaxed text-muted">
                      {isPro
                        ? `Extra evaluations are ₹${extraEvalPrice} each with Pro. Practice stays free.`
                        : `Your first evaluation was free. Another evaluation is ₹${extraEvalPrice}. Practice stays free.`}
                    </p>
                  </div>
                  {payError && (
                    <p className="text-xs text-red-700">{payError}</p>
                  )}
                  <button
                    type="button"
                    disabled={payLoading}
                    onClick={() => void handleStartPayment()}
                    className="inline-flex w-full items-center justify-center gap-2 rounded-full bg-accent px-5 py-2.5 text-sm font-medium text-white transition-colors hover:bg-accent-hover disabled:opacity-60"
                  >
                    {payLoading
                      ? "Opening Razorpay..."
                      : `Get 1 evaluation · ₹${extraEvalPrice}`}
                  </button>
                </div>
              ) : (
                <div className="space-y-4">
                  {piqReady ? (
                    <div className="flex items-center gap-2 text-xs font-medium text-accent">
                      <CheckCircle2 className="h-4 w-4" />
                      PIQ profile attached
                    </div>
                  ) : (
                    <Link
                      href="/profile"
                      className="flex items-center gap-2 text-xs font-medium text-ink hover:text-accent hover:underline"
                    >
                      Add your PIQ so interview practice can use your real background
                    </Link>
                  )}
                  {entitlement && (
                    <div className="flex items-center justify-between border-b border-hairline pb-3">
                      <span className="text-xs font-medium text-muted">
                        Evaluations left
                      </span>
                      <span className="font-mono text-xs font-semibold text-accent">
                        {entitlement.pro_unlimited ? "Unlimited" : entitlement.total_available}{" "}
                        <span className="font-normal text-muted">
                          ({evaluationsBreakdown(entitlement)})
                        </span>
                      </span>
                    </div>
                  )}
                  {payError && (
                    <p className="text-xs text-red-700">{payError}</p>
                  )}
                  <button
                    type="button"
                    onClick={handleBeginEvaluation}
                    className="inline-flex w-full items-center justify-center gap-2 rounded-full bg-accent px-5 py-2.5 text-sm font-medium text-white transition-colors hover:bg-accent-hover"
                  >
                    Start test
                  </button>
                  {entitlement && !entitlement.pro_unlimited && (
                    <button
                      type="button"
                      disabled={payLoading}
                      onClick={() => void handleStartPayment()}
                      className="inline-flex w-full items-center justify-center rounded-md border border-accent/25 bg-canvas px-4 py-2 text-xs font-medium text-accent transition-colors hover:border-accent hover:bg-accent/5 disabled:opacity-60"
                    >
                      {payLoading
                        ? "Opening Razorpay..."
                        : `Get 1 evaluation · ₹${extraEvalPrice}`}
                    </button>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Dev Sandbox Checkout Modal (when live Razorpay keys are not yet configured) */}
      {sandboxOrder && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Razorpay test checkout"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 px-4 backdrop-blur-xs"
        >
          <div className="w-full max-w-sm glass rounded-[1.75rem] p-6 shadow-2xl">
            <p className="font-mono text-[10px] font-semibold tracking-wider text-accent uppercase">
              Razorpay Test Checkout
            </p>
            <h3 className="mt-1 font-serif text-2xl font-normal text-ink">
              Get 1 evaluation · ₹{sandboxOrder.price_inr}
            </h3>
            <p className="mt-2 text-xs leading-relaxed text-muted">
              Adds 1 full evaluation (TAT, WAT, SRT, SDT, and a PDF report). Add{" "}
              <code className="font-mono text-[11px] text-ink">RAZORPAY_KEY_ID</code> &amp;{" "}
              <code className="font-mono text-[11px] text-ink">RAZORPAY_KEY_SECRET</code> in{" "}
              <code className="font-mono text-[11px] text-ink">backend/.env</code> for live UPI/Card payments.
            </p>
            {payError && <p className="mt-3 text-xs text-red-700">{payError}</p>}
            <div className="mt-5 flex items-center gap-3">
              <button
                type="button"
                disabled={payLoading}
                onClick={handleConfirmSandboxPayment}
                className="flex-1 rounded-full bg-accent px-4 py-2.5 text-xs font-medium text-white hover:bg-accent-hover disabled:opacity-60"
              >
                {payLoading ? "Verifying..." : `Pay ₹${sandboxOrder.price_inr} (Test)`}
              </button>
              <button
                type="button"
                onClick={() => setSandboxOrder(null)}
                className="rounded-md border border-hairline px-4 py-2.5 text-xs font-medium text-ink hover:bg-subtle"
              >
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}
    </WorkspaceShell>
  );
}
