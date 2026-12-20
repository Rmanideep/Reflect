"use client";

import { useEffect, useState } from "react";
import { X } from "lucide-react";
import { ApiError, apiFetch } from "@/lib/api";

interface SendCodeResponse {
  phone: string;
  retry_after_seconds: number;
  dev_code?: string | null;
}

interface PhoneStatus {
  verified: boolean;
  phone?: string | null;
}

function displayPhone(phone: string): string {
  const local = phone.replace(/^91/, "");
  return `+91 ${local.slice(0, 5)} ${local.slice(5)}`;
}

export function PhoneVerify({
  reason,
  onVerified,
  onClose,
}: {
  reason: string;
  onVerified: () => void;
  onClose: () => void;
}) {
  const [step, setStep] = useState<"phone" | "code">("phone");
  const [phone, setPhone] = useState("");
  const [sentTo, setSentTo] = useState("");
  const [code, setCode] = useState("");
  const [devCode, setDevCode] = useState<string | null>(null);
  const [resendIn, setResendIn] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (resendIn <= 0) return;
    const timer = window.setTimeout(() => setResendIn((s) => s - 1), 1000);
    return () => window.clearTimeout(timer);
  }, [resendIn]);

  async function run(action: () => Promise<void>, fallback: string) {
    setBusy(true);
    setError(null);
    try {
      await action();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : fallback);
    } finally {
      setBusy(false);
    }
  }

  function sendCode(target: string) {
    return run(async () => {
      const res = await apiFetch<SendCodeResponse>("/api/v1/auth/phone/send-code", {
        method: "POST",
        body: JSON.stringify({ phone: target }),
      });
      setSentTo(res.phone);
      setDevCode(res.dev_code ?? null);
      setResendIn(res.retry_after_seconds);
      setCode("");
      setStep("code");
    }, "Could not send the code. Try again.");
  }

  function verify(e: React.FormEvent) {
    e.preventDefault();
    return run(async () => {
      await apiFetch<PhoneStatus>("/api/v1/auth/phone/verify", {
        method: "POST",
        body: JSON.stringify({ phone: sentTo, code }),
      });
      onVerified();
    }, "Could not check the code. Try again.");
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Verify your mobile number"
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#1c1c1e]/35 px-4 py-8 backdrop-blur-md"
    >
      <div className="glass-modal animate-fade-up relative w-full max-w-md rounded-[1.75rem] p-8 sm:p-9">
        <button
          type="button"
          onClick={onClose}
          aria-label="Close"
          className="absolute top-5 right-5 rounded-full p-1.5 text-muted transition-colors hover:bg-white/60 hover:text-ink"
        >
          <X className="h-4 w-4" />
        </button>

        <h2 className="pr-8 font-serif text-2xl font-normal tracking-tight text-ink sm:text-3xl">
          Verify your mobile number.
        </h2>
        <p className="mt-3 text-sm leading-relaxed text-muted">{reason}</p>

        {error && (
          <div role="alert" className="mt-5 rounded-2xl border border-white/70 bg-white/50 p-3 text-xs text-ink">
            {error}
          </div>
        )}

        {step === "phone" ? (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void sendCode(phone);
            }}
            className="mt-6 space-y-4"
          >
            <div>
              <label htmlFor="verify-phone" className="block text-xs font-medium text-ink">
                Mobile number
              </label>
              <div className="mt-1.5 flex w-full items-center gap-3 rounded-2xl border border-ink/10 bg-white/70 transition focus-within:border-[rgb(31_53_34_/_0.45)] focus-within:bg-white/90 focus-within:shadow-[0_0_0_4px_rgb(31_53_34_/_0.1)]">
                <span
                  aria-hidden="true"
                  className="border-r border-ink/10 py-[0.7rem] pl-[0.9rem] pr-3 text-sm text-muted"
                >
                  +91
                </span>
                <input
                  id="verify-phone"
                  type="tel"
                  inputMode="numeric"
                  autoComplete="tel-national"
                  required
                  value={phone}
                  onChange={(e) => setPhone(e.target.value.replace(/[^\d\s]/g, "").slice(0, 12))}
                  placeholder="98765 43210"
                  className="min-w-0 flex-1 bg-transparent py-[0.7rem] pr-[0.9rem] text-sm text-ink outline-none placeholder:text-muted/70"
                />
              </div>
            </div>
            <button type="submit" disabled={busy} className="btn-primary w-full disabled:opacity-50">
              {busy ? "Sending code..." : "Send WhatsApp code"}
            </button>
          </form>
        ) : (
          <form onSubmit={verify} className="mt-6 space-y-4">
            <p className="text-sm text-muted">
              {devCode ? "Enter the code for" : "We sent a 6-digit WhatsApp code to"}{" "}
              <span className="font-medium text-ink">{displayPhone(sentTo)}</span>.{" "}
              <button
                type="button"
                onClick={() => setStep("phone")}
                className="font-medium text-accent hover:underline"
              >
                Change
              </button>
            </p>
            {devCode && (
              <p className="rounded-2xl border border-accent/25 bg-accent-mist/70 px-4 py-3 text-xs text-ink">
                Test mode, no WhatsApp message sent. Your code is{" "}
                <span className="font-mono font-semibold tracking-widest">{devCode}</span>
              </p>
            )}
            <div>
              <label htmlFor="verify-code" className="block text-xs font-medium text-ink">
                Code
              </label>
              <input
                id="verify-code"
                type="text"
                inputMode="numeric"
                autoComplete="one-time-code"
                required
                minLength={6}
                maxLength={6}
                value={code}
                onChange={(e) => setCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
                className={`field mt-1.5 text-center font-mono text-lg ${code ? "tracking-[0.45em]" : ""}`}
              />
            </div>
            <button
              type="submit"
              disabled={busy || code.length !== 6}
              className="btn-primary w-full disabled:opacity-50"
            >
              {busy ? "Checking..." : "Verify and continue"}
            </button>
            <button
              type="button"
              disabled={busy || resendIn > 0}
              onClick={() => void sendCode(sentTo)}
              className="w-full text-xs font-medium text-accent hover:underline disabled:text-muted disabled:no-underline"
            >
              {resendIn > 0 ? `Resend code in ${resendIn}s` : "Resend code"}
            </button>
          </form>
        )}
      </div>
    </div>
  );
}

export function needsPhoneForFreeEvaluation(ent: {
  phone_verified?: boolean;
  free_remaining: number;
  pro_full_evaluations_remaining: number;
} | null): boolean {
  if (!ent || ent.phone_verified) return false;
  return ent.pro_full_evaluations_remaining === 0 && ent.free_remaining > 0;
}

