"use client";

import { useEffect, useState } from "react";
import { ApiError, apiFetch } from "@/lib/api";
import { AuthResponse, useAuth } from "@/lib/auth";

type Step = "phone" | "code" | "email";

interface SendCodeResponse {
  phone: string;
  retry_after_seconds: number;
  dev_code?: string | null;
}

interface VerifyResponse {
  status: "signed_in" | "needs_email";
  access_token?: string;
  user?: AuthResponse["user"];
  phone_token?: string;
}

function displayPhone(phone: string): string {
  const local = phone.replace(/^91/, "");
  return `+91 ${local.slice(0, 5)} ${local.slice(5)}`;
}

export function PhoneLogin({ onDone, onBack }: { onDone: () => void; onBack: () => void }) {
  const { completeAuth } = useAuth();
  const [step, setStep] = useState<Step>("phone");
  const [phone, setPhone] = useState("");
  const [sentTo, setSentTo] = useState("");
  const [code, setCode] = useState("");
  const [devCode, setDevCode] = useState<string | null>(null);
  const [phoneToken, setPhoneToken] = useState("");
  const [email, setEmail] = useState("");
  const [fullName, setFullName] = useState("");
  const [consent, setConsent] = useState(false);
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
      const res = await apiFetch<VerifyResponse>("/api/v1/auth/phone/verify", {
        method: "POST",
        body: JSON.stringify({ phone: sentTo, code }),
      });
      if (res.status === "signed_in" && res.access_token && res.user) {
        completeAuth({ access_token: res.access_token, user: res.user } as AuthResponse);
        onDone();
        return;
      }
      setPhoneToken(res.phone_token ?? "");
      setStep("email");
    }, "Could not check the code. Try again.");
  }

  function finish(e: React.FormEvent) {
    e.preventDefault();
    if (!consent) {
      setError("Please accept the consent to create your account.");
      return;
    }
    return run(async () => {
      const res = await apiFetch<AuthResponse>("/api/v1/auth/phone/complete", {
        method: "POST",
        body: JSON.stringify({
          phone_token: phoneToken,
          email,
          full_name: fullName,
          consent_accepted: consent,
        }),
      });
      completeAuth(res);
      onDone();
    }, "Could not create your account. Try again.");
  }

  return (
    <div className="mt-6 space-y-4">
      {error && (
        <div role="alert" className="rounded-2xl border border-white/70 bg-white/50 p-3 text-xs text-ink">
          {error}
        </div>
      )}

      {step === "phone" && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void sendCode(phone);
          }}
          className="space-y-4"
        >
          <div>
            <label htmlFor="phone-number" className="block text-xs font-medium text-ink">
              Mobile number
            </label>
            <div className="relative mt-1.5">
              <span
                aria-hidden="true"
                className="pointer-events-none absolute inset-y-0 left-4 flex items-center text-sm text-muted"
              >
                +91
              </span>
              <input
                id="phone-number"
                type="tel"
                inputMode="numeric"
                autoComplete="tel-national"
                required
                value={phone}
                onChange={(e) => setPhone(e.target.value.replace(/[^\d\s]/g, "").slice(0, 12))}
                placeholder="98765 43210"
                className="field pl-12"
              />
            </div>
          </div>
          <button type="submit" disabled={busy} className="btn-primary w-full disabled:opacity-50">
            {busy ? "Sending code..." : "Send code"}
          </button>
        </form>
      )}

      {step === "code" && (
        <form onSubmit={verify} className="space-y-4">
          <p className="text-sm text-muted">
            {devCode ? "Enter the code for" : "We sent a 6-digit code to"} <span className="font-medium text-ink">{displayPhone(sentTo)}</span>.{" "}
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
              Test mode, no SMS sent. Your code is{" "}
              <span className="font-mono font-semibold tracking-widest">{devCode}</span>
            </p>
          )}
          <div>
            <label htmlFor="phone-code" className="block text-xs font-medium text-ink">
              Code
            </label>
            <input
              id="phone-code"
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

      {step === "email" && (
        <form onSubmit={finish} className="space-y-4">
          <p className="text-sm text-muted">
            Number verified. Add your name and email once to finish creating your account.
          </p>
          <div>
            <label htmlFor="phone-name" className="block text-xs font-medium text-ink">
              Full name
            </label>
            <input
              id="phone-name"
              type="text"
              required
              autoComplete="name"
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              placeholder="Aarav Sharma"
              className="field mt-1.5"
            />
          </div>
          <div>
            <label htmlFor="phone-email" className="block text-xs font-medium text-ink">
              Email
            </label>
            <input
              id="phone-email"
              type="email"
              required
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@example.com"
              className="field mt-1.5"
            />
          </div>
          <label className="flex items-start gap-2.5 rounded-2xl border border-white/70 bg-white/45 p-3 text-xs leading-relaxed text-muted">
            <input
              type="checkbox"
              checked={consent}
              onChange={(e) => setConsent(e.target.checked)}
              className="mt-0.5 h-4 w-4 accent-accent"
            />
            <span>I consent to storing my responses for practice and reflection.</span>
          </label>
          <button type="submit" disabled={busy} className="btn-primary w-full disabled:opacity-50">
            {busy ? "Creating account..." : "Create account"}
          </button>
        </form>
      )}

      <button type="button" onClick={onBack} className="btn-secondary w-full">
        Use email instead
      </button>
    </div>
  );
}
