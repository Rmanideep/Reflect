"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowRight, Check } from "lucide-react";
import { WorkspaceShell } from "@/components/WorkspaceShell";
import { ApiError, apiFetch } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import {
  BillingEntitlement,
  CheckoutProduct,
  PaymentOrderOut,
  startRazorpayCheckout,
  verifyPathFor,
} from "@/lib/razorpay";

function formatDate(iso: string | null): string {
  if (!iso) return "";
  return new Date(iso).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });
}

function StackedGoldCoins({ className = "h-5 w-5" }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      aria-hidden="true"
      className={className}
    >
      {/* Bottom coin */}
      <path
        d="M4 15.5V18C4 19.6569 7.58172 21 12 21C16.4183 21 20 19.6569 20 18V15.5"
        fill="#d97706"
        stroke="#92400e"
        strokeWidth="1.25"
      />
      <ellipse
        cx="12"
        cy="15.5"
        rx="8"
        ry="2.5"
        fill="#f59e0b"
        stroke="#92400e"
        strokeWidth="1.25"
      />
      {/* Middle coin */}
      <path
        d="M4 11V13.5C4 15.1569 7.58172 16.5 12 16.5C16.4183 16.5 20 15.1569 20 13.5V11"
        fill="#eab308"
        stroke="#92400e"
        strokeWidth="1.25"
      />
      <ellipse
        cx="12"
        cy="11"
        rx="8"
        ry="2.5"
        fill="#fbbf24"
        stroke="#92400e"
        strokeWidth="1.25"
      />
      {/* Top coin */}
      <path
        d="M4 6.5V9C4 10.6569 7.58172 12 12 12C16.4183 12 20 10.6569 20 9V6.5"
        fill="#f59e0b"
        stroke="#92400e"
        strokeWidth="1.25"
      />
      <ellipse
        cx="12"
        cy="6.5"
        rx="8"
        ry="2.5"
        fill="#fde047"
        stroke="#92400e"
        strokeWidth="1.25"
      />
    </svg>
  );
}

export default function PricingPage() {
  const { user, loading: authLoading } = useAuth();
  const [entitlement, setEntitlement] = useState<BillingEntitlement | null>(null);
  const [loading, setLoading] = useState(true);
  const [balanceError, setBalanceError] = useState(false);
  const [payLoading, setPayLoading] = useState(false);
  const [payError, setPayError] = useState<string | null>(null);
  const [paySuccess, setPaySuccess] = useState<string | null>(null);
  const [sandboxOrder, setSandboxOrder] = useState<PaymentOrderOut | null>(null);
  const [checkoutProduct, setCheckoutProduct] = useState<CheckoutProduct>("credit");

  useEffect(() => {
    if (authLoading) return;
    if (!user) {
      setLoading(false);
      return;
    }
    apiFetch<BillingEntitlement>("/api/v1/billing/entitlement")
      .then((res) => {
        setEntitlement(res);
        setBalanceError(false);
      })
      .catch(() => {
        setEntitlement(null);
        setBalanceError(true);
      })
      .finally(() => setLoading(false));
  }, [authLoading, user]);

  function successMessage(product: CheckoutProduct, updated: BillingEntitlement): string {
    if (product === "pro") {
      return `Pro is active until ${formatDate(updated.pro_expires_at)}.`;
    }
    return "1 evaluation credit added to your account.";
  }

  async function handleBuy(product: CheckoutProduct) {
    if (payLoading) return;
    setCheckoutProduct(product);
    setPayLoading(true);
    setPayError(null);
    setPaySuccess(null);
    await startRazorpayCheckout(
      {
        onSandboxOrder: (order) => setSandboxOrder(order),
        onSuccess: (updated) => {
          setEntitlement(updated);
          setPaySuccess(successMessage(product, updated));
        },
        onError: (msg) => setPayError(msg),
        onDone: () => setPayLoading(false),
      },
      product,
    );
  }

  async function handleConfirmSandboxPayment() {
    if (!sandboxOrder) return;
    setPayLoading(true);
    setPayError(null);
    try {
      const updated = await apiFetch<BillingEntitlement>(verifyPathFor(checkoutProduct), {
        method: "POST",
        body: JSON.stringify({ razorpay_order_id: sandboxOrder.order_id }),
      });
      setEntitlement(updated);
      setSandboxOrder(null);
      setPaySuccess(successMessage(checkoutProduct, updated));
    } catch (err) {
      setPayError(err instanceof ApiError ? err.message : "Payment verification failed.");
    } finally {
      setPayLoading(false);
    }
  }

  return (
    <WorkspaceShell>
      <div className="mx-auto max-w-5xl px-6 py-8 sm:px-8 sm:py-10">
        {/* Header + Credit Balance */}
        <div className="glass flex flex-col justify-between gap-5 rounded-[1.75rem] p-6 sm:flex-row sm:items-end">
          <div>
            <h1 className="type-page text-ink">
              Evaluation Pricing
            </h1>
            <p className="mt-2.5 inline-flex flex-wrap items-center gap-2 text-sm text-muted">
              <span className="inline-flex items-center gap-1.5 font-medium text-ink">
                <StackedGoldCoins className="h-4 w-4" />
                1 Credit
              </span>
              <span>=</span>
              <span>1 Full Psychological Evaluation</span>
            </p>
          </div>

          <div className="flex min-w-[15rem] items-center gap-3 glass rounded-[1.75rem] px-4 py-3">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-amber-50">
              <StackedGoldCoins className="h-5 w-5" />
            </span>
            <div className="min-w-0">
              <p className="text-[11px] font-medium text-muted">Your credits</p>
              {authLoading || (user && loading) ? (
                <div className="mt-1 space-y-1.5" aria-label="Loading your credits">
                  <div className="h-5 w-10 animate-pulse rounded bg-ink/10" />
                  <div className="h-3 w-32 animate-pulse rounded bg-ink/10" />
                </div>
              ) : !user ? (
                <p className="mt-0.5 text-sm text-ink">
                  <Link href="/login" className="font-medium text-accent hover:underline">
                    Sign in
                  </Link>{" "}
                  to see your balance.
                </p>
              ) : balanceError || !entitlement ? (
                <p className="mt-0.5 text-sm text-muted">
                  Couldn&apos;t load your balance. Refresh to try again.
                </p>
              ) : (
                <>
                  <p className="font-mono text-2xl font-semibold leading-tight text-ink">
                    {entitlement.total_available}
                    <span className="ml-1.5 font-sans text-xs font-normal text-muted">
                      {entitlement.total_available === 1 ? "evaluation" : "evaluations"} available
                    </span>
                  </p>
                  <p className="mt-1 text-[11px] text-muted">
                    {entitlement.free_remaining} free · {entitlement.paid_credits} paid
                    {entitlement.pro_active
                      ? ` · ${entitlement.pro_full_evaluations_remaining} Pro`
                      : ""}
                  </p>
                  {entitlement.pro_active && (
                    <p className="text-[11px] text-accent">
                      Pro until {formatDate(entitlement.pro_expires_at)}
                    </p>
                  )}
                </>
              )}
            </div>
          </div>
        </div>

        {payError && (
          <div className="mt-6 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-700">
            {payError}
          </div>
        )}
        {paySuccess && (
          <div className="mt-6 rounded-lg border border-accent/30 bg-accent/5 px-4 py-3 text-xs font-medium text-accent">
            {paySuccess}
          </div>
        )}

        {/* Pricing Cards */}
        <div className="mt-8 grid grid-cols-1 items-stretch gap-6 lg:grid-cols-3">
          {/* Free Practice */}
          <div className="flex flex-col justify-between glass rounded-[1.75rem] p-7">
            <div>
              <div className="flex items-start justify-between gap-4">
                <div>
                  <h2 className="font-serif text-2xl font-normal text-ink">
                    Practice Workspace
                  </h2>
                  <p className="mt-1.5 text-sm text-muted">
                    Unlimited practice across all 4 SSB tests.
                  </p>
                </div>
                <span className="font-mono text-2xl font-semibold text-ink">
                  ₹0
                </span>
              </div>

              <ul className="mt-6 space-y-3 border-t border-hairline pt-6 text-sm text-muted">
                {[
                  "Fixed practice sets for every test, matched to your gender",
                  "Each set balanced like the real test",
                  "Timed and untimed practice modes",
                  "SSB bell cues & 15s page-turn intervals",
                ].map((item) => (
                  <li key={item} className="flex items-start gap-2.5">
                    <Check
                      className="mt-0.5 h-4 w-4 shrink-0 text-accent"
                      strokeWidth={2}
                    />
                    <span>{item}</span>
                  </li>
                ))}
              </ul>
            </div>

            <div className="mt-8 pt-2">
              <Link
                href="/practice"
                className="inline-flex w-full items-center justify-center gap-2 rounded-full border border-white/70 bg-white/60 px-4 py-2.5 text-sm font-medium text-ink transition-colors hover:border-ink/30 hover:bg-subtle"
              >
                Open Practice
                <ArrowRight className="h-4 w-4" strokeWidth={1.75} />
              </Link>
            </div>
          </div>

          {/* Pro: practice analysis + monthly full evaluations */}
          <div className="relative flex flex-col justify-between glass rounded-[1.75rem] border border-accent/30 p-7">
            <span className="absolute -top-3 left-7 rounded-full bg-accent px-3 py-1 text-[11px] font-medium text-white">
              Best value
            </span>
            <div>
              <div className="flex items-start justify-between gap-4">
                <div>
                  <h2 className="font-serif text-2xl font-normal text-ink">Pro</h2>
                  <p className="mt-1.5 text-sm text-muted">
                    Every practice set analysed, with a dashboard per test.
                  </p>
                </div>
                <div className="text-right">
                  <span className="font-mono text-2xl font-semibold text-ink">
                    ₹{entitlement?.pro_price_inr ?? 299}
                  </span>
                  <p className="font-mono text-[11px] text-muted">
                    {entitlement?.pro_pass_days ?? 30} days
                  </p>
                </div>
              </div>

              <ul className="mt-6 space-y-3 border-t border-hairline pt-6 text-sm text-muted">
                {[
                  "Unlimited practice set analysis",
                  "Highlighted answers, flags and how to improve",
                  "OLQ recurrence per set and a dashboard per test",
                  `${entitlement?.pro_full_evaluations_per_pass ?? 3} full evaluations included`,
                  "Download any analysis as PDF",
                ].map((item) => (
                  <li key={item} className="flex items-start gap-2.5">
                    <Check className="mt-0.5 h-4 w-4 shrink-0 text-accent" strokeWidth={2} />
                    <span>{item}</span>
                  </li>
                ))}
              </ul>
            </div>

            <div className="mt-8 space-y-2.5 pt-2">
              <button
                type="button"
                disabled={payLoading || !user}
                onClick={() => handleBuy("pro")}
                className="inline-flex w-full items-center justify-center gap-2 rounded-full bg-[#1f3522] px-5 py-2.5 text-sm font-medium text-white transition-colors hover:bg-[#162718] disabled:opacity-60"
              >
                {payLoading && checkoutProduct === "pro"
                  ? "Opening Razorpay..."
                  : entitlement?.pro_active
                    ? `Add 30 days · ₹${entitlement.pro_price_inr}`
                    : `Get Pro · ₹${entitlement?.pro_price_inr ?? 299}`}
              </button>
              {entitlement?.pro_active && (
                <p className="text-center text-[11px] text-muted">
                  Renewing adds 30 days after {formatDate(entitlement.pro_expires_at)}.
                </p>
              )}
            </div>
          </div>

          {/* 1 Credit = 1 Full Psych Evaluation */}
          <div className="flex flex-col justify-between glass-tint rounded-[1.75rem] p-7 text-white">
            <div>
              <div className="flex items-start justify-between gap-4">
                <div>
                  <h2 className="inline-flex items-center gap-2 font-serif text-2xl font-normal text-white">
                    <StackedGoldCoins className="h-5 w-5" />
                    1 Credit
                  </h2>
                  <p className="mt-1.5 text-sm text-white/80">
                    1 Full Psychological Evaluation (1st free).
                  </p>
                </div>
                <div className="text-right">
                  <span className="font-mono text-2xl font-semibold text-white">
                    ₹{entitlement?.price_inr ?? 199}
                  </span>
                  <p className="font-mono text-[11px] text-white/70">
                    per credit
                  </p>
                </div>
              </div>

              <ul className="mt-6 space-y-3 border-t border-white/15 pt-6 text-sm text-white/95">
                {[
                  "Full 2h 30m Psych Test (TAT, WAT, SRT, SDT)",
                  "Live handwritten PDF booklet OCR extraction",
                  "PIQ cross-check & complete profile with strengths and weaknesses",
                  "Line-by-line Red / Amber / Green PDF dossier",
                ].map((item) => (
                  <li key={item} className="flex items-start gap-2.5">
                    <Check
                      className="mt-0.5 h-4 w-4 shrink-0 text-accent-mist"
                      strokeWidth={2}
                    />
                    <span>{item}</span>
                  </li>
                ))}
              </ul>
            </div>

            <div className="mt-8 space-y-2.5 pt-2">
              <button
                type="button"
                disabled={payLoading || !user}
                onClick={() => handleBuy("credit")}
                className="inline-flex w-full items-center justify-center gap-2 rounded-full bg-white px-5 py-2.5 text-sm font-medium text-accent transition-colors hover:bg-white/90 disabled:opacity-60"
              >
                <StackedGoldCoins className="h-4 w-4" />
                {payLoading && checkoutProduct === "credit"
                  ? "Opening Razorpay..."
                  : `Buy 1 Credit · ₹${entitlement?.price_inr ?? 199}`}
              </button>
              {entitlement && (
                <p className="text-center text-[11px] text-white/80">
                  You have {entitlement.total_available}{" "}
                  {entitlement.total_available === 1 ? "evaluation" : "evaluations"} available.
                </p>
              )}
              <Link
                href="/evaluation"
                className="inline-flex w-full items-center justify-center gap-1.5 rounded-full border border-white/25 px-4 py-2 text-xs font-medium text-white/90 transition-colors hover:bg-white/10"
              >
                Go to Evaluation
                <ArrowRight className="h-3.5 w-3.5" strokeWidth={1.75} />
              </Link>
            </div>
          </div>
        </div>
      </div>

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
            {checkoutProduct === "pro" ? (
              <>
                <h3 className="mt-1 font-serif text-2xl font-normal text-ink">
                  Get Pro · ₹{sandboxOrder.price_inr}
                </h3>
                <p className="mt-2 text-xs leading-relaxed text-muted">
                  30 days of practice analysis and test dashboards, with{" "}
                  {entitlement?.pro_full_evaluations_per_pass ?? 3} full evaluations.
                </p>
              </>
            ) : (
              <>
                <h3 className="mt-1 inline-flex items-center gap-2 font-serif text-2xl font-normal text-ink">
                  <StackedGoldCoins className="h-5 w-5" />
                  Buy 1 Credit · ₹{sandboxOrder.price_inr}
                </h3>
                <p className="mt-2 text-xs leading-relaxed text-muted">
                  1 Credit = 1 Full Psychological Evaluation (TAT, WAT, SRT, SDT + AI Dossier PDF).
                </p>
              </>
            )}
            {payError && <p className="mt-3 text-xs text-red-700">{payError}</p>}
            <div className="mt-5 flex items-center gap-3">
              <button
                type="button"
                disabled={payLoading}
                onClick={handleConfirmSandboxPayment}
                className="flex-1 rounded-full bg-accent px-4 py-2 text-xs font-medium text-white hover:bg-accent-hover disabled:opacity-60"
              >
                {payLoading ? "Verifying..." : "Pay & Unlock"}
              </button>
              <button
                type="button"
                disabled={payLoading}
                onClick={() => setSandboxOrder(null)}
                className="rounded-md border border-hairline px-3 py-2 text-xs text-muted hover:text-ink"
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
