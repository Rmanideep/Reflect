import { ApiError, apiFetch } from "@/lib/api";

export interface BillingEntitlement {
  free_used: boolean;
  free_remaining: number;
  paid_credits: number;
  total_available: number;
  can_start_evaluation: boolean;
  price_inr: number;
  razorpay_key_id: string | null;
  razorpay_configured: boolean;
  pro_active: boolean;
  pro_expires_at: string | null;
  pro_price_inr: number;
  pro_pass_days: number;
  pro_full_evaluations_per_pass: number;
  pro_full_evaluations_remaining: number;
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
  razorpay_key_id: string | null;
  is_sandbox: boolean;
  candidate_name: string;
  candidate_email: string;
}

export const PAID_BUT_UNCONFIRMED =
  "We couldn't confirm your payment yet. If money was deducted, it will be added to your account automatically within a few minutes. Refresh this page, and don't pay again.";

export function loadRazorpayScript(): Promise<void> {
  return new Promise<void>((resolve, reject) => {
    if ((window as unknown as { Razorpay?: unknown }).Razorpay) {
      resolve();
      return;
    }
    const script = document.createElement("script");
    script.src = "https://checkout.razorpay.com/v1/checkout.js";
    const failed = () => {
      script.remove();
      reject(new Error("Couldn't open Razorpay. Check your connection, turn off any ad blocker, and try again."));
    };
    const timer = window.setTimeout(failed, 20_000);
    script.onload = () => {
      window.clearTimeout(timer);
      resolve();
    };
    script.onerror = () => {
      window.clearTimeout(timer);
      failed();
    };
    document.body.appendChild(script);
  });
}

/** Confirm a completed checkout, retrying while the server wakes; the webhook is the backstop. */
export async function verifyPayment(
  path: string,
  resp: { razorpay_order_id: string; razorpay_payment_id: string; razorpay_signature: string },
): Promise<BillingEntitlement> {
  for (let attempt = 0; ; attempt += 1) {
    try {
      return await apiFetch<BillingEntitlement>(path, { method: "POST", body: JSON.stringify(resp) });
    } catch (err) {
      const transient = !(err instanceof ApiError) || err.status === 0 || err.status >= 500;
      if (!transient) throw err;
      if (attempt >= 3) throw new Error(PAID_BUT_UNCONFIRMED, { cause: err });
      await new Promise((r) => setTimeout(r, 3000 * (attempt + 1)));
    }
  }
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

    await loadRazorpayScript();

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
          callbacks.onSuccess(await verifyPayment(checkout.verify, resp));
        } catch (err) {
          callbacks.onError(err instanceof Error ? err.message : PAID_BUT_UNCONFIRMED);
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
