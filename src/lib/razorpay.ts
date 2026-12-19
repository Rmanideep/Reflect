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
  phone_verified?: boolean;
  phone_verification_required?: boolean;
  free_blocked_reason?: string | null;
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

export async function startRazorpayCheckout(callbacks: {
  onSandboxOrder: (order: PaymentOrderOut) => void;
  onSuccess: (updated: BillingEntitlement) => void;
  onError: (message: string) => void;
  onDone: () => void;
}): Promise<void> {
  try {
    const order = await apiFetch<PaymentOrderOut>("/api/v1/billing/orders", {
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
      description: "1 Evaluation Credit = 1 Full Psychological Evaluation",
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
