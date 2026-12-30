"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { Check, Lock, Sparkles } from "lucide-react";
import { WorkspaceShell } from "@/components/WorkspaceShell";
import { ApiError, apiFetch } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import {
  BillingEntitlement,
  CheckoutProduct,
  PaymentOrderOut,
  evaluationsAvailableLabel,
  evaluationsBreakdown,
  startRazorpayCheckout,
  verifyPathFor,
} from "@/lib/razorpay";
import { EVALUATION_FEATURES, FREE_EXCLUDED, FREE_INCLUDED, PRO_GROUPS } from "@/lib/plans";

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
  const { user, loading: authLoading, refreshUser } = useAuth();
  const [entitlement, setEntitlement] = useState<BillingEntitlement | null>(null);
  const [loading, setLoading] = useState(true);
  const [balanceError, setBalanceError] = useState(false);
  const [payLoading, setPayLoading] = useState(false);
  const [payError, setPayError] = useState<string | null>(null);
  const [paySuccess, setPaySuccess] = useState<string | null>(null);
  const [sandboxOrder, setSandboxOrder] = useState<PaymentOrderOut | null>(null);
  const [checkoutProduct, setCheckoutProduct] = useState<CheckoutProduct>("credit");

  const fetchEntitlement = useCallback(() => {
    setLoading(true);
    setBalanceError(false);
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
  }, []);

  useEffect(() => {
    if (authLoading) return;
    if (!user) {
      setLoading(false);
      return;
    }
    fetchEntitlement();
  }, [authLoading, user, fetchEntitlement]);

  useEffect(() => {
    if (!sandboxOrder) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape" && !payLoading) {
        setSandboxOrder(null);
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [sandboxOrder, payLoading]);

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
          if (product === "pro") void refreshUser();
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
      if (checkoutProduct === "pro") void refreshUser();
    } catch (err) {
      setPayError(err instanceof ApiError ? err.message : "Payment verification failed.");
    } finally {
      setPayLoading(false);
    }
  }

  return (
    <WorkspaceShell>
      <div className="mx-auto max-w-5xl px-4 pt-4 pb-24 sm:px-6 sm:py-10 lg:px-8 lg:pb-10">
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

          <div className="min-w-[11rem] sm:text-right">
            <p className="text-[11px] font-medium uppercase tracking-[0.12em] text-muted">Credits</p>
            {authLoading || (user && loading) ? (
              <div className="mt-2 space-y-1.5 sm:ml-auto sm:w-fit" aria-label="Loading your credits">
                <div className="h-7 w-12 animate-pulse rounded bg-ink/10 sm:ml-auto" />
                <div className="h-3 w-24 animate-pulse rounded bg-ink/10" />
              </div>
            ) : !user ? (
              <p className="mt-1 text-sm text-muted">
                <Link href="/login" className="font-medium text-accent hover:underline">
                  Sign in
                </Link>{" "}
                to see yours
              </p>
            ) : balanceError || !entitlement ? (
              <p className="mt-1 text-sm text-muted">
                Couldn&apos;t load.{" "}
                <button
                  type="button"
                  onClick={fetchEntitlement}
                  className="font-medium text-accent hover:underline"
                >
                  Retry
                </button>
              </p>
            ) : (
              <>
                <p className="mt-1 text-3xl font-semibold leading-none tracking-tight text-ink tabular-nums">
                  {entitlement.pro_unlimited ? "Unlimited" : entitlement.total_available}
                </p>
                <p className="mt-1.5 text-xs text-muted">
                  {entitlement.pro_active
                    ? `Pro until ${formatDate(entitlement.pro_expires_at)}`
                    : evaluationsBreakdown(entitlement)}
                </p>
              </>
            )}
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
                    Hall practice, screening, interview, and lecturette.
                  </p>
                </div>
                <span className="font-mono text-2xl font-semibold text-ink">
                  ₹0
                </span>
              </div>

              <ul className="mt-6 space-y-3 border-t border-hairline pt-6 text-sm text-muted">
                {FREE_INCLUDED.map((item) => (
                  <li key={item} className="flex items-start gap-2.5">
                    <Check className="mt-0.5 h-4 w-4 shrink-0 text-accent" strokeWidth={2} />
                    <span>{item}</span>
                  </li>
                ))}
              </ul>

              <p className="mt-6 text-[11px] font-medium uppercase tracking-[0.12em] text-muted">
                Not included
              </p>
              <ul className="mt-3 space-y-2.5 text-sm text-muted/70">
                {FREE_EXCLUDED.map((item) => (
                  <li key={item} className="flex items-start gap-2.5">
                    <Lock className="mt-0.5 h-3.5 w-3.5 shrink-0 text-muted/60" strokeWidth={2} />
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
              </Link>
            </div>
          </div>

          {/* Pro: analysis across every module + monthly full evaluations */}
          <div className="relative flex flex-col justify-between rounded-[1.75rem] border-2 border-[#d4a024]/70 bg-white/80 p-7 shadow-[0_24px_60px_rgb(31_53_34_/_0.16)] backdrop-blur-xl lg:-my-3 lg:py-10">
            <span className="absolute -top-3.5 left-7 inline-flex items-center gap-1.5 rounded-full bg-[#d4a024] px-3 py-1 text-[11px] font-semibold text-[#121f14] shadow-sm">
              <Sparkles className="h-3 w-3" strokeWidth={2.25} />
              Best value
            </span>
            <div>
              <div className="flex items-start justify-between gap-4">
                <div>
                  <h2 className="font-serif text-2xl font-normal text-ink">Pro</h2>
                  <p className="mt-1.5 text-sm text-muted">
                    Line-by-line feedback on psych, interview, and lecturette.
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

              <div className="mt-6 rounded-2xl bg-[#d4a024]/12 px-4 py-3 text-sm text-ink">
                <span className="font-semibold">
                  {entitlement?.pro_full_evaluations_per_pass || 3} full evaluations
                </span>{" "}
                per month. Extra evaluations:{" "}
                <span className="font-semibold">
                  ₹{entitlement?.pro_extra_price_inr ?? 49}
                </span>{" "}
                each (Pro only).
              </div>

              <p className="mt-6 text-[11px] font-medium uppercase tracking-[0.12em] text-muted">
                Everything in Practice, plus
              </p>
              <div className="mt-3 space-y-5">
                {PRO_GROUPS.map((group) => {
                  const Icon = group.icon;
                  return (
                    <div key={group.title}>
                      <p className="inline-flex items-center gap-2 text-sm font-medium text-ink">
                        <Icon className="h-4 w-4 text-accent" strokeWidth={1.85} />
                        {group.title}
                      </p>
                      <ul className="mt-2 space-y-2 text-sm text-muted">
                        {group.items.map((item) => (
                          <li key={item} className="flex items-start gap-2.5">
                            <Check className="mt-0.5 h-4 w-4 shrink-0 text-[#b8860b]" strokeWidth={2.25} />
                            <span>{item}</span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  );
                })}
              </div>
            </div>

            <div className="mt-8 space-y-2.5 pt-2">
              {user ? (
                <button
                  type="button"
                  disabled={payLoading}
                  onClick={() => handleBuy("pro")}
                  className="inline-flex w-full items-center justify-center gap-2 rounded-full bg-[#1f3522] px-5 py-3 text-sm font-medium text-white shadow-[0_8px_20px_rgb(31_53_34_/_0.22)] transition-all hover:-translate-y-0.5 hover:bg-[#162718] disabled:opacity-60 disabled:hover:translate-y-0"
                >
                  {payLoading && checkoutProduct === "pro"
                    ? "Opening Razorpay..."
                    : entitlement?.pro_active
                      ? `Add 30 days · ₹${entitlement.pro_price_inr}`
                      : `Get Pro · ₹${entitlement?.pro_price_inr ?? 299}`}
                </button>
              ) : (
                <Link
                  href="/login"
                  className="inline-flex w-full items-center justify-center gap-2 rounded-full bg-[#1f3522] px-5 py-3 text-sm font-medium text-white shadow-[0_8px_20px_rgb(31_53_34_/_0.22)] transition-all hover:-translate-y-0.5 hover:bg-[#162718]"
                >
                  Sign in to get Pro
                </Link>
              )}
              {entitlement?.pro_active ? (
                <p className="text-center text-[11px] text-muted">
                  Renewing adds 30 days after {formatDate(entitlement.pro_expires_at)}.
                </p>
              ) : (
                <p className="text-center text-[11px] text-muted">
                  One-time payment. No auto-renewal.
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
                    {entitlement?.pro_active
                      ? "Extra evaluation rate for Pro members."
                      : "1 Full Psychological Evaluation (1st free)."}
                  </p>
                </div>
                <div className="text-right">
                  <span className="font-mono text-2xl font-semibold text-white">
                    ₹{entitlement?.price_inr ?? 149}
                  </span>
                  <p className="font-mono text-[11px] text-white/70">
                    per credit
                  </p>
                </div>
              </div>

              <ul className="mt-6 space-y-3 border-t border-white/15 pt-6 text-sm text-white/95">
                {EVALUATION_FEATURES.map((item) => (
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
              {user ? (
                <button
                  type="button"
                  disabled={payLoading}
                  onClick={() => handleBuy("credit")}
                  className="inline-flex w-full items-center justify-center gap-2 rounded-full bg-white px-5 py-2.5 text-sm font-medium text-accent transition-colors hover:bg-white/90 disabled:opacity-60"
                >
                  <StackedGoldCoins className="h-4 w-4" />
                  {payLoading && checkoutProduct === "credit"
                    ? "Opening Razorpay..."
                    : `Buy 1 Credit · ₹${entitlement?.price_inr ?? 149}`}
                </button>
              ) : (
                <Link
                  href="/login"
                  className="inline-flex w-full items-center justify-center gap-2 rounded-full bg-white px-5 py-2.5 text-sm font-medium text-accent transition-colors hover:bg-white/90"
                >
                  <StackedGoldCoins className="h-4 w-4" />
                  Sign in to buy credit
                </Link>
              )}
              {entitlement && (
                <p className="text-center text-[11px] text-white/80">
                  {entitlement.pro_active
                    ? `You have ${evaluationsAvailableLabel(entitlement).toLowerCase()} available. Extra: ₹${entitlement.pro_extra_price_inr ?? 49} each.`
                    : `You have ${evaluationsAvailableLabel(entitlement).toLowerCase()} available. Pro extra: ₹${entitlement.pro_extra_price_inr ?? 49}.`}
                </p>
              )}
              <Link
                href="/evaluation"
                className="inline-flex w-full items-center justify-center gap-1.5 rounded-full border border-white/25 px-4 py-2 text-xs font-medium text-white/90 transition-colors hover:bg-white/10"
              >
                Go to Evaluation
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
          onClick={(e) => {
            if (e.target === e.currentTarget && !payLoading) setSandboxOrder(null);
          }}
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
                  30 days of practice analysis and test dashboards, with {entitlement?.pro_full_evaluations_per_pass || 3} full evaluations.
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
