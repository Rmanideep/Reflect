"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowRight, Check } from "lucide-react";
import { WorkspaceShell } from "@/components/WorkspaceShell";
import { ApiError, apiFetch } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import {
  BillingEntitlement,
  PaymentOrderOut,
  startRazorpayCheckout,
} from "@/lib/razorpay";

export default function PricingPage() {
  const { user, loading: authLoading } = useAuth();
  const [entitlement, setEntitlement] = useState<BillingEntitlement | null>(null);
  const [loading, setLoading] = useState(true);
  const [payLoading, setPayLoading] = useState(false);
  const [payError, setPayError] = useState<string | null>(null);
  const [paySuccess, setPaySuccess] = useState<string | null>(null);
  const [sandboxOrder, setSandboxOrder] = useState<PaymentOrderOut | null>(null);

  useEffect(() => {
    if (authLoading) return;
    if (!user) {
      setLoading(false);
      return;
    }
    apiFetch<BillingEntitlement>("/api/v1/billing/entitlement")
      .then((res) => setEntitlement(res))
      .catch(() => setEntitlement(null))
      .finally(() => setLoading(false));
  }, [authLoading, user]);

  async function handleBuyCredit() {
    if (payLoading) return;
    setPayLoading(true);
    setPayError(null);
    setPaySuccess(null);
    await startRazorpayCheckout({
      onSandboxOrder: (order) => setSandboxOrder(order),
      onSuccess: (updated) => {
        setEntitlement(updated);
        setPaySuccess("1 evaluation credit added to your account.");
      },
      onError: (msg) => setPayError(msg),
      onDone: () => setPayLoading(false),
    });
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
      setPaySuccess("1 evaluation credit added to your account.");
    } catch (err) {
      setPayError(err instanceof ApiError ? err.message : "Payment verification failed.");
    } finally {
      setPayLoading(false);
    }
  }

  return (
    <WorkspaceShell>
      <div className="mx-auto max-w-6xl px-6 py-10 sm:px-8 sm:py-12">
        <div className="flex flex-wrap items-end justify-between gap-4 border-b border-hairline pb-6">
          <div>
            <h1 className="font-serif text-3xl font-normal tracking-tight text-ink sm:text-4xl">
              Evaluation Pricing
            </h1>
            <p className="mt-2 text-sm text-muted">
              1 Credit = 1 Full Psychological Evaluation (TAT, WAT, SRT, SDT + Booklet OCR + PDF Dossier).
            </p>
          </div>

          {!loading && entitlement && (
            <div className="rounded-lg border border-hairline bg-canvas px-4 py-2.5 text-right">
              <p className="font-mono text-[11px] text-muted uppercase">
                Available Credits
              </p>
              <p className="mt-0.5 font-mono text-lg font-semibold text-ink">
                {entitlement.total_available}{" "}
                <span className="text-xs font-normal text-muted">
                  ({entitlement.free_remaining} free + {entitlement.paid_credits} paid)
                </span>
              </p>
            </div>
          )}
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

        <div className="mt-8 grid grid-cols-1 gap-6 lg:grid-cols-2">
          {/* Free Practice */}
          <div className="flex flex-col justify-between rounded-xl border border-hairline bg-canvas p-7">
            <div>
              <div className="flex items-baseline justify-between gap-4">
                <h2 className="font-serif text-2xl font-normal text-ink">
                  Practice Workspace
                </h2>
                <span className="font-mono text-2xl font-semibold text-ink">
                  ₹0
                </span>
              </div>
              <p className="mt-2 text-sm text-muted">
                Unlimited timed and untimed practice across all 4 tests.
              </p>

              <ul className="mt-6 space-y-3 border-t border-hairline pt-6 text-sm text-muted">
                {[
                  "91 TAT visual prompts + blank slide",
                  "300+ WAT words & 300+ SRT situations",
                  "Timed & untimed practice modes",
                  "Authentic SSB bell chimes & 15s page-turn gaps",
                ].map((item) => (
                  <li key={item} className="flex items-start gap-2.5">
                    <Check className="mt-0.5 h-4 w-4 shrink-0 text-accent" strokeWidth={2} />
                    <span>{item}</span>
                  </li>
                ))}
              </ul>
            </div>

            <div className="mt-8">
              <Link
                href="/practice"
                className="inline-flex w-full items-center justify-center gap-2 rounded-md border border-hairline bg-canvas px-4 py-2.5 text-sm font-medium text-ink transition-colors hover:border-ink/30"
              >
                Open Practice
                <ArrowRight className="h-4 w-4" strokeWidth={1.75} />
              </Link>
            </div>
          </div>

          {/* Evaluation Credit */}
          <div className="flex flex-col justify-between rounded-xl border border-[#1f3522] bg-[#1f3522] p-7 text-white">
            <div>
              <div className="flex items-baseline justify-between gap-4">
                <h2 className="font-serif text-2xl font-normal text-white">
                  1 Evaluation Credit
                </h2>
                <div className="text-right">
                  <span className="font-mono text-2xl font-semibold text-white">
                    ₹{entitlement?.price_inr ?? 199}
                  </span>
                  <p className="font-mono text-[11px] text-white/75">
                    1 credit = 1 evaluation
                  </p>
                </div>
              </div>
              <p className="mt-2 text-sm text-white/80">
                Your 1st full evaluation is free. Each additional credit unlocks one complete evaluation battery and report.
              </p>

              <ul className="mt-6 space-y-3 border-t border-white/15 pt-6 text-sm text-white/95">
                {[
                  "Full 2h 30m SSB battery (TAT, WAT, SRT, SDT)",
                  "Live handwritten PDF booklet OCR extraction",
                  "PIQ cross-check & 15-OLQ spider + factor profile",
                  "Line-by-line Red / Amber / Green PDF dossier",
                ].map((item) => (
                  <li key={item} className="flex items-start gap-2.5">
                    <Check className="mt-0.5 h-4 w-4 shrink-0 text-emerald-300" strokeWidth={2} />
                    <span>{item}</span>
                  </li>
                ))}
              </ul>
            </div>

            <div className="mt-8 space-y-3">
              <button
                type="button"
                disabled={payLoading || !user}
                onClick={handleBuyCredit}
                className="inline-flex w-full items-center justify-center gap-2 rounded-md bg-white px-5 py-2.5 text-sm font-medium text-[#1f3522] transition-colors hover:bg-white/90 disabled:opacity-60"
              >
                {payLoading
                  ? "Opening Razorpay..."
                  : `Buy 1 Credit · ₹${entitlement?.price_inr ?? 199}`}
                <ArrowRight className="h-4 w-4" strokeWidth={1.75} />
              </button>
              <Link
                href="/evaluation"
                className="inline-flex w-full items-center justify-center rounded-md border border-white/25 px-4 py-2 text-xs font-medium text-white/90 transition-colors hover:bg-white/10"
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
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 px-4 backdrop-blur-xs"
        >
          <div className="w-full max-w-sm rounded-xl border border-hairline bg-canvas p-6 shadow-2xl">
            <p className="font-mono text-[10px] font-semibold tracking-wider text-accent uppercase">
              Razorpay Test Checkout
            </p>
            <h3 className="mt-1 font-serif text-2xl font-normal text-ink">
              Buy 1 Credit · ₹{sandboxOrder.price_inr}
            </h3>
            <p className="mt-2 text-xs leading-relaxed text-muted">
              1 Credit = 1 Full Psychological Evaluation (TAT, WAT, SRT, SDT + AI Dossier PDF).
            </p>
            {payError && <p className="mt-3 text-xs text-red-700">{payError}</p>}
            <div className="mt-5 flex items-center gap-3">
              <button
                type="button"
                disabled={payLoading}
                onClick={handleConfirmSandboxPayment}
                className="flex-1 rounded-md bg-accent px-4 py-2 text-xs font-medium text-white hover:bg-accent-hover disabled:opacity-60"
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
