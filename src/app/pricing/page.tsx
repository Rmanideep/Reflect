"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { Check } from "lucide-react";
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
import { DEFAULT_PRICES, EVALUATION_FEATURES, FREE_INCLUDED, PRO_GROUPS } from "@/lib/plans";

function formatDate(iso: string | null): string {
  if (!iso) return "";
  return new Date(iso).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });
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
    return "1 evaluation added to your account.";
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
              Pricing
            </h1>
            <p className="mt-2.5 text-sm text-muted">
              Everything is free, including 1 evaluation. Take Pro only if you need feedback.
            </p>
          </div>

          <div className="min-w-[11rem] sm:text-right">
            <p className="text-[11px] font-medium uppercase tracking-[0.12em] text-muted">Evaluations left</p>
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
          {/* Free */}
          <div className="flex flex-col justify-between glass rounded-[1.75rem] p-7">
            <div>
              <div className="flex items-start justify-between gap-4">
                <div>
                  <h2 className="font-serif text-2xl font-normal text-ink">
                    Free
                  </h2>
                  <p className="mt-1.5 text-sm leading-relaxed text-muted">
                    Everything is free, including 1 evaluation. Take Pro only if you need feedback.
                  </p>
                </div>
                <span className="text-2xl font-semibold text-ink">
                  ₹0
                </span>
              </div>

              <ul className="mt-6 space-y-3 border-t border-hairline pt-6 text-sm text-ink">
                {FREE_INCLUDED.map((item) => (
                  <li key={item} className="flex items-start gap-2.5">
                    <Check className="mt-0.5 h-4 w-4 shrink-0 text-accent" strokeWidth={2} />
                    <span>{item}</span>
                  </li>
                ))}
              </ul>
            </div>

            <div className="mt-8 pt-2">
              <Link
                href="/practice"
                className="inline-flex w-full items-center justify-center gap-2 rounded-full border border-ink/15 bg-white px-4 py-2.5 text-sm font-medium text-ink transition-colors hover:border-ink/30 hover:bg-subtle"
              >
                Start free
              </Link>
            </div>
          </div>

          {/* Pro */}
          <div className="relative flex flex-col justify-between glass rounded-[1.75rem] border border-accent/30 p-7">
            <div>
              <div className="flex items-start justify-between gap-4">
                <div>
                  <h2 className="font-serif text-2xl font-normal text-ink">Pro</h2>
                  <p className="mt-1.5 text-sm leading-relaxed text-muted">
                    Feedback on practice, interview, and lecturette.
                  </p>
                </div>
                <div className="text-right">
                  <span className="text-2xl font-semibold text-ink">
                    ₹{entitlement?.pro_price_inr ?? DEFAULT_PRICES.pro}
                  </span>
                  <p className="text-[11px] text-muted">
                    {entitlement?.pro_pass_days ?? DEFAULT_PRICES.proDays} days
                  </p>
                </div>
              </div>

              <p className="mt-6 rounded-2xl bg-accent/10 px-4 py-3 text-sm leading-relaxed text-ink">
                {entitlement?.pro_full_evaluations_per_pass || DEFAULT_PRICES.proEvaluations} full
                evaluations included. Extra evaluations are ₹
                {entitlement?.pro_extra_price_inr ?? DEFAULT_PRICES.proExtraEvaluation} each, only if
                you have Pro.
              </p>

              <div className="mt-6 space-y-5">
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
                            <Check className="mt-0.5 h-4 w-4 shrink-0 text-accent" strokeWidth={2} />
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

          {/* 1 evaluation */}
          <div className="flex flex-col justify-between glass rounded-[1.75rem] p-7">
            <div>
              <div className="flex items-start justify-between gap-4">
                <div>
                  <h2 className="font-serif text-2xl font-normal text-ink">
                    1 evaluation
                  </h2>
                  <p className="mt-1.5 text-sm leading-relaxed text-muted">
                    {entitlement?.pro_active
                      ? `₹${entitlement.pro_extra_price_inr ?? DEFAULT_PRICES.proExtraEvaluation} each while Pro is active.`
                      : "One full psych evaluation, with your booklet, PIQ, and report."}
                  </p>
                </div>
                <div className="text-right">
                  <span className="text-2xl font-semibold text-ink">
                    ₹{entitlement?.price_inr ?? DEFAULT_PRICES.evaluation}
                  </span>
                </div>
              </div>

              <ul className="mt-6 space-y-3 border-t border-hairline pt-6 text-sm text-ink">
                {EVALUATION_FEATURES.map((item) => (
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

            <div className="mt-8 space-y-2.5 pt-2">
              {user ? (
                <button
                  type="button"
                  disabled={payLoading}
                  onClick={() => handleBuy("credit")}
                  className="inline-flex w-full items-center justify-center gap-2 rounded-full bg-accent px-5 py-2.5 text-sm font-medium text-white transition-colors hover:bg-accent-hover disabled:opacity-60"
                >
                  {payLoading && checkoutProduct === "credit"
                    ? "Opening Razorpay..."
                    : `Get 1 evaluation · ₹${entitlement?.price_inr ?? DEFAULT_PRICES.evaluation}`}
                </button>
              ) : (
                <Link
                  href="/login"
                  className="inline-flex w-full items-center justify-center gap-2 rounded-full bg-accent px-5 py-2.5 text-sm font-medium text-white transition-colors hover:bg-accent-hover"
                >
                  Sign in to get 1 evaluation
                </Link>
              )}
              {entitlement && (
                <p className="text-center text-[11px] text-muted">
                  {entitlement.pro_active
                    ? `You have ${evaluationsAvailableLabel(entitlement).toLowerCase()} available. Extra evaluations are ₹${entitlement.pro_extra_price_inr ?? 49} each with Pro.`
                    : `You have ${evaluationsAvailableLabel(entitlement).toLowerCase()} available.`}
                </p>
              )}
              <Link
                href="/evaluation"
                className="inline-flex w-full items-center justify-center gap-1.5 rounded-full border border-ink/15 px-4 py-2 text-xs font-medium text-ink transition-colors hover:bg-subtle"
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
                <h3 className="mt-1 font-serif text-2xl font-normal text-ink">
                  Get 1 evaluation · ₹{sandboxOrder.price_inr}
                </h3>
                <p className="mt-2 text-xs leading-relaxed text-muted">
                  One full psych evaluation: TAT, WAT, SRT, SDT, and a PDF report.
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
