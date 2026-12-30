import { ApiError, apiFetch } from "@/lib/api";

export interface BillingEntitlement {
  free_used: boolean;
  free_remaining: number;
  paid_credits: number;
  total_available: number;
  can_start_evaluation: boolean;
  price_inr: number;
  pro_extra_price_inr?: number;
  razorpay_key_id: string | null;
  razorpay_configured: boolean;
  pro_active: boolean;
  pro_expires_at: string | null;
  pro_price_inr: number;
  pro_pass_days: number;
  pro_full_evaluations_per_pass: number;
  pro_full_evaluations_remaining: number;
  pro_unlimited: boolean;
  pro_block_reason: string | null;
}

/** Extra evaluation price: ₹49 with Pro, ₹149 otherwise. */
export function evaluationOfferPriceInr(
  entitlement: BillingEntitlement | null | undefined,
  proActive = false,
): number {
  if (entitlement?.pro_active || proActive) {
    return entitlement?.pro_extra_price_inr ?? 49;
  }
  return entitlement?.price_inr ?? 149;
}

/** Headline balance: "Unlimited" while unlimited Pro is active, otherwise the count. */
export function evaluationsAvailableLabel(ent: BillingEntitlement): string {
  if (ent.pro_unlimited) return "Unlimited";
  return `${ent.total_available} ${ent.total_available === 1 ? "evaluation" : "evaluations"}`;
}

/** Breakdown under the headline, e.g. "1 free · 2 paid · Pro unlimited". */
export function evaluationsBreakdown(ent: BillingEntitlement): string {
  const parts = [`${ent.free_remaining} free`, `${ent.paid_credits} paid`];
  if (ent.pro_active) {
    parts.push(ent.pro_unlimited ? "Pro unlimited" : `${ent.pro_full_evaluations_remaining} Pro`);
  }
  return parts.join(" · ");
}

export type CheckoutProduct = "credit" | "pro";

const CHECKOUT: Record<CheckoutProduct, { order: string; verify: string; description: string }> = {
  credit: {
    order: "/api/v1/billing/orders",
    verify: "/api/v1/billing/verify",
    description: "1 Evaluation Credit = 1 Full Psychological Evaluation",
  },
  pro: {
    order: "/api/v1/billing/pro/orders",
    verify: "/api/v1/billing/pro/verify",
    description: "Reflect Pro · 30 days of practice analysis",
  },
};

export function verifyPathFor(product: CheckoutProduct): string {
  return CHECKOUT[product].verify;
}

export interface PaymentOrderOut {
  order_id: string;
  amount_paise: number;
  currency: string;
  price_inr: number;
  pro_extra_price_inr?: number;
  razorpay_key_id: string | null;
  is_sandbox: boolean;
  candidate_name: string;
  candidate_email: string;
}

export async function startRazorpayCheckout(
  callbacks: {
    onSandboxOrder: (order: PaymentOrderOut) => void;
    onSuccess: (updated: BillingEntitlement) => void;
    onError: (message: string) => void;
    onDone: () => void;
  },
  product: CheckoutProduct = "credit",
): Promise<void> {
  const checkout = CHECKOUT[product];
  try {
    const order = await apiFetch<PaymentOrderOut>(checkout.order, {
      method: "POST",
    });

    if (order.is_sandbox || !order.razorpay_key_id) {
      callbacks.onSandboxOrder(order);
      callbacks.onDone();
      return;
    }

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
      description: checkout.description,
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
          const updated = await apiFetch<BillingEntitlement>(checkout.verify, {
            method: "POST",
            body: JSON.stringify(resp),
          });
          callbacks.onSuccess(updated);
        } catch (err) {
          callbacks.onError(
            err instanceof ApiError ? err.message : "Payment verification failed.",
          );
        } finally {
          callbacks.onDone();
        }
      },
      modal: {
        ondismiss: () => callbacks.onDone(),
      },
    });

    rzp.on("payment.failed", (resp) => {
      callbacks.onError(
        resp.error?.description || resp.error?.reason || "Payment failed. Please try again.",
      );
      callbacks.onDone();
    });

    rzp.open();
  } catch (err) {
    callbacks.onError(err instanceof ApiError ? err.message : "Unable to start payment.");
    callbacks.onDone();
  }
}
