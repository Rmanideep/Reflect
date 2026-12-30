"use client";

import { useState } from "react";
import { Check } from "lucide-react";
import { ApiError, apiFetch } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import {
  BillingEntitlement,
  PaymentOrderOut,
  startRazorpayCheckout,
  verifyPathFor,
} from "@/lib/razorpay";

export function ProUpgradeCard({
  priceInr = 299,
  title = "Take Pro only if you need feedback",
  onActivated,
}: {
  priceInr?: number;
  title?: string;
  onActivated?: (updated: BillingEntitlement) => void;
}) {
  const { refreshUser } = useAuth();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sandboxOrder, setSandboxOrder] = useState<PaymentOrderOut | null>(null);

  async function handleBuy() {
    if (busy) return;
    setBusy(true);
    setError(null);
    await startRazorpayCheckout(
      {
        onSandboxOrder: (order) => setSandboxOrder(order),
        onSuccess: (updated) => {
          onActivated?.(updated);
          void refreshUser();
        },
        onError: (msg) => setError(msg),
        onDone: () => setBusy(false),
      },
      "pro",
    );
  }

  async function confirmSandbox() {
    if (!sandboxOrder) return;
    setBusy(true);
    setError(null);
    try {
      const updated = await apiFetch<BillingEntitlement>(verifyPathFor("pro"), {
        method: "POST",
        body: JSON.stringify({ razorpay_order_id: sandboxOrder.order_id }),
      });
      setSandboxOrder(null);
      onActivated?.(updated);
      void refreshUser();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Payment verification failed.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="glass rounded-[1.75rem] border border-accent/30 p-6">
      <div className="flex flex-col gap-5 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <h3 className="font-serif text-2xl font-normal text-ink">{title}</h3>
          <ul className="mt-3 space-y-1.5 text-sm text-muted">
            {[
              "Feedback on every practice set, interview, and lecturette",
              "OLQ profile, a dashboard for each test, and PDF export",
              "3 full evaluations included",
              `Extra evaluations are ₹49 each, only if you have Pro · ₹${priceInr} for 30 days`,
            ].map((line) => (
              <li key={line} className="flex items-start gap-2">
                <Check className="mt-0.5 h-4 w-4 shrink-0 text-accent" strokeWidth={2} />
                {line}
              </li>
            ))}
          </ul>
        </div>
        <button
          type="button"
          onClick={handleBuy}
          disabled={busy}
          className="shrink-0 rounded-full bg-[#1f3522] px-5 py-2.5 text-sm font-medium text-white transition-colors hover:bg-[#162718] disabled:opacity-60"
        >
          {busy && !sandboxOrder ? "Opening Razorpay..." : `Get Pro · ₹${priceInr}`}
        </button>
      </div>
      {error && <p className="mt-3 text-sm text-red-700">{error}</p>}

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
              Get Pro · ₹{sandboxOrder.price_inr}
            </h3>
            {error && <p className="mt-3 text-xs text-red-700">{error}</p>}
            <div className="mt-5 flex items-center gap-3">
              <button
                type="button"
                disabled={busy}
                onClick={confirmSandbox}
                className="flex-1 rounded-full bg-accent px-4 py-2 text-xs font-medium text-white hover:bg-accent-hover disabled:opacity-60"
              >
                {busy ? "Verifying..." : "Pay & Unlock"}
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => setSandboxOrder(null)}
                className="rounded-md border border-hairline px-3 py-2 text-xs text-muted hover:text-ink"
              >
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
