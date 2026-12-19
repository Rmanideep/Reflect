"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowRight, CheckCircle2, Lock, Sparkles, Timer } from "lucide-react";
import { WorkspaceShell } from "@/components/WorkspaceShell";
import { ApiError, apiFetch } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { BillingEntitlement, PaymentOrderOut } from "@/lib/razorpay";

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
  "Follow the Sample Booklet numbering (TAT 1–12, WAT 1–60, SRT 1–60, SDT 1–5) on paper for accurate OCR and evaluation.",
  "Includes 3-minute breaks after TAT and SRT, and a 7-minute break after WAT.",
  "PIQ form is optional—upload it in your Profile for deeper cross-test analysis.",
];

export default function EvaluationPage() {
  const { user, loading: authLoading } = useAuth();
  const [piqReady, setPiqReady] = useState(false);
  const [checkingPiq, setCheckingPiq] = useState(true);
  const [isTimed, setIsTimed] = useState(true);
  const [activeEvalRoute, setActiveEvalRoute] = useState<string | null>(null);
  const [entitlement, setEntitlement] = useState<BillingEntitlement | null>(null);
  const [payLoading, setPayLoading] = useState(false);
  const [payError, setPayError] = useState<string | null>(null);
  const [sandboxOrder, setSandboxOrder] = useState<PaymentOrderOut | null>(null);
  const [phone, setPhone] = useState("");
  const [otp, setOtp] = useState("");
  const [otpSent, setOtpSent] = useState(false);
  const [otpMessage, setOtpMessage] = useState<string | null>(null);
  const [otpLoading, setOtpLoading] = useState(false);
  const [otpAction, setOtpAction] = useState<"send" | "verify" | null>(null);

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
        const [piqRes, entRes] = await Promise.allSettled([
          apiFetch<{ piq_file_name: string | null }>("/api/v1/piq"),
          apiFetch<BillingEntitlement>("/api/v1/billing/entitlement"),
        ]);
        if (!cancelled) {
          if (piqRes.status === "fulfilled") {
            setPiqReady(Boolean(piqRes.value.piq_file_name));
          } else {
            setPiqReady(false);
          }
          if (entRes.status === "fulfilled") {
            setEntitlement(entRes.value);
          }
        }
      } finally {
        if (!cancelled) setCheckingPiq(false);
      }
    }
    checkPiq();
    if (typeof window !== "undefined") {
      const savedRoute = window.localStorage.getItem("reflect_eval_active_route");
      if (savedRoute) setActiveEvalRoute(savedRoute);
    }
    return () => {
      cancelled = true;
    };
  }, [authLoading, user]);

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

  async function handleSendOtp() {
    setOtpLoading(true);
    setOtpAction("send");
    setPayError(null);
    try {
      const res = await apiFetch<{
        message: string;
        phone_e164: string;
        dev_otp?: string;
      }>("/api/v1/billing/phone/send", {
        method: "POST",
        body: JSON.stringify({ phone }),
      });
      setOtpSent(true);
      setOtpMessage(res.dev_otp ? `${res.message} (Code: ${res.dev_otp})` : res.message);
    } catch (err) {
      setPayError(err instanceof ApiError ? err.message : "Could not send the OTP.");
    } finally {
      setOtpLoading(false);
      setOtpAction(null);
    }
  }

  async function handleVerifyOtp() {
    setOtpLoading(true);
    setOtpAction("verify");
    setPayError(null);
    try {
      const updated = await apiFetch<BillingEntitlement>("/api/v1/billing/phone/verify", {
        method: "POST",
        body: JSON.stringify({ phone, code: otp }),
      });
      setEntitlement(updated);
      setOtp("");
      setOtpMessage(null);
    } catch (err) {
      setPayError(err instanceof ApiError ? err.message : "Could not verify that OTP.");
    } finally {
      setOtpLoading(false);
      setOtpAction(null);
    }
  }

  return (
    <WorkspaceShell mainClassName="mx-auto w-full max-w-6xl flex-1 px-6 py-8 sm:px-8">
      <div className="animate-fade-up space-y-6">
        <div className="flex flex-col gap-6 glass rounded-[1.75rem] p-6 sm:flex-row sm:items-center sm:justify-between">
          <div className="max-w-2xl">
            <h1 className="type-page text-ink">
              Comprehensive Assessment Overview
            </h1>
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
                  <ArrowRight className="h-3.5 w-3.5" />
                </Link>
                {!piqReady && (
                  <Link
                    href="/profile"
                    className="inline-flex items-center gap-1.5 text-xs font-medium text-ink transition-colors hover:text-accent hover:underline hover:underline-offset-4"
                  >
                    Upload PIQ (Optional)
                    <ArrowRight className="h-3.5 w-3.5" />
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
                    <ArrowRight className="h-3.5 w-3.5" />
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
                    <ArrowRight className="h-4 w-4" strokeWidth={1.75} />
                  </Link>
                </div>
              ) : entitlement?.phone_verification_required ? (
                <div className="mt-3 space-y-4">
                  <div className="rounded-lg border border-hairline bg-subtle p-4">
                    <p className="text-xs font-semibold text-ink">
                      Verify your mobile number
                    </p>
                    <p className="mt-1.5 text-xs leading-relaxed text-muted">
                      The first full evaluation is free, once per Indian mobile number. Login and paid evaluations do not need another OTP.
                    </p>
                  </div>
                  <div>
                    <label htmlFor="free-phone" className="block text-xs font-medium text-ink">
                      Mobile number
                    </label>
                    <input
                      id="free-phone"
                      type="tel"
                      inputMode="numeric"
                      autoComplete="tel"
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                      placeholder="10-digit Indian mobile"
                      className="field mt-1.5"
                    />
                  </div>
                  {otpSent && (
                    <div>
                      <label htmlFor="free-otp" className="block text-xs font-medium text-ink">
                        OTP
                      </label>
                      <input
                        id="free-otp"
                        type="text"
                        inputMode="numeric"
                        autoComplete="one-time-code"
                        value={otp}
                        onChange={(e) => setOtp(e.target.value.replace(/\D/g, "").slice(0, 6))}
                        placeholder="Enter the code"
                        className={`field mt-1.5 text-center font-mono ${otp ? "tracking-[0.45em]" : ""}`}
                      />
                    </div>
                  )}
                  {otpMessage && (
                    <p className="text-xs leading-relaxed text-muted">{otpMessage}</p>
                  )}
                  {payError && (
                    <p className="text-xs text-red-700">{payError}</p>
                  )}
                  {!otpSent ? (
                    <button
                      type="button"
                      disabled={otpLoading || phone.replace(/\D/g, "").length < 10}
                      onClick={() => void handleSendOtp()}
                      className="inline-flex w-full items-center justify-center gap-2 rounded-full bg-accent px-5 py-2.5 text-sm font-medium text-white transition-colors hover:bg-accent-hover disabled:opacity-60"
                    >
                      {otpAction === "send" ? "Sending..." : "Send OTP"}
                    </button>
                  ) : (
                    <div className="space-y-2">
                      <button
                        type="button"
                        disabled={otpLoading || otp.length !== 6}
                        onClick={() => void handleVerifyOtp()}
                        className="inline-flex w-full items-center justify-center gap-2 rounded-full bg-accent px-5 py-2.5 text-sm font-medium text-white transition-colors hover:bg-accent-hover disabled:opacity-60"
                      >
                        {otpAction === "verify" ? "Verifying..." : "Verify and continue"}
                      </button>
                      <button
                        type="button"
                        disabled={otpLoading}
                        onClick={() => void handleSendOtp()}
                        className="inline-flex w-full items-center justify-center rounded-full px-5 py-2 text-sm font-medium text-ink transition-colors hover:bg-subtle disabled:opacity-60"
                      >
                        {otpAction === "send" ? "Sending..." : "Resend code"}
                      </button>
                    </div>
                  )}
                </div>
              ) : entitlement && !entitlement.can_start_evaluation ? (
                <div className="mt-3 space-y-4">
                  <div className="rounded-lg border border-hairline bg-subtle p-4">
                    <div className="flex items-center gap-2 text-xs font-semibold text-ink">
                      <Lock className="h-3.5 w-3.5 text-accent" />
                      {entitlement.free_blocked_reason
                        ? "Free evaluation unavailable"
                        : "1 Free Evaluation Used"}
                    </div>
                    <p className="mt-1.5 text-xs leading-relaxed text-muted">
                      {entitlement.free_blocked_reason
                        ? `${entitlement.free_blocked_reason} Unlock a full evaluation (TAT, WAT, SRT, SDT + PDF dossier) for `
                        : "Your first full psychological evaluation was free. Unlock another full evaluation (TAT, WAT, SRT, SDT + PDF dossier) for "}
                      <span className="font-mono font-semibold text-ink">
                        ₹{entitlement.price_inr}
                      </span>
                      . Practice remains free.
                    </p>
                  </div>
                  {payError && (
                    <p className="text-xs text-red-700">{payError}</p>
                  )}
                  <button
                    type="button"
                    disabled={payLoading}
                    onClick={handleStartPayment}
                    className="inline-flex w-full items-center justify-center gap-2 rounded-full bg-accent px-5 py-2.5 text-sm font-medium text-white transition-colors hover:bg-accent-hover disabled:opacity-60"
                  >
                    {payLoading
                      ? "Opening Razorpay..."
                      : `Unlock Evaluation · ₹${entitlement.price_inr}`}
                    <ArrowRight className="h-4 w-4" strokeWidth={1.75} />
                  </button>
                </div>
              ) : (
                <div className="space-y-4">
                  {piqReady && (
                    <div className="flex items-center gap-2 text-xs font-medium text-accent">
                      <CheckCircle2 className="h-4 w-4" />
                      PIQ profile attached
                    </div>
                  )}
                  {entitlement && (
                    <div className="flex items-center justify-between border-b border-hairline pb-3">
                      <span className="text-xs font-medium text-muted">
                        Available Credits
                      </span>
                      <span className="font-mono text-xs font-semibold text-accent">
                        {entitlement.total_available}{" "}
                        <span className="font-normal text-muted">
                          ({entitlement.free_remaining} Free · {entitlement.paid_credits} Paid)
                        </span>
                      </span>
                    </div>
                  )}
                  {payError && (
                    <p className="text-xs text-red-700">{payError}</p>
                  )}
                  <Link
                    href={`/tests/tat?mode=evaluation&timed=${isTimed}`}
                    className="inline-flex w-full items-center justify-center gap-2 rounded-full bg-accent px-5 py-2.5 text-sm font-medium text-white transition-colors hover:bg-accent-hover"
                  >
                    Begin Evaluation
                    <ArrowRight className="h-4 w-4" strokeWidth={1.75} />
                  </Link>
                  {entitlement && (
                    <button
                      type="button"
                      disabled={payLoading}
                      onClick={handleStartPayment}
                      className="inline-flex w-full items-center justify-center rounded-md border border-accent/25 bg-canvas px-4 py-2 text-xs font-medium text-accent transition-colors hover:border-accent hover:bg-accent/5 disabled:opacity-60"
                    >
                      {payLoading
                        ? "Opening Razorpay..."
                        : `Buy Evaluation Credits · ₹${entitlement.price_inr}`}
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
              Unlock Evaluation · ₹{sandboxOrder.price_inr}
            </h3>
            <p className="mt-2 text-xs leading-relaxed text-muted">
              Grants 1 full Psychological Evaluation credit (TAT, WAT, SRT, SDT + AI Dossier PDF). Add{" "}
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
