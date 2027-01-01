"use client";

import { useState } from "react";
import { MailCheck } from "lucide-react";
import { ApiError, apiFetch } from "@/lib/api";
import { useAuth, type AuthUser } from "@/lib/auth";

export function EmailVerifyBanner() {
  const { user, refreshUser } = useAuth();
  const [code, setCode] = useState("");
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  if (!user || user.email_verified !== false) return null;

  async function verify() {
    setBusy(true);
    setError(null);
    try {
      await apiFetch<AuthUser>("/api/v1/auth/verify-email", {
        method: "POST",
        body: JSON.stringify({ code: code.trim() }),
      });
      await refreshUser();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not verify that code.");
    } finally {
      setBusy(false);
    }
  }

  async function resend() {
    setBusy(true);
    setError(null);
    try {
      const res = await apiFetch<{ message: string; dev_code?: string }>(
        "/api/v1/auth/resend-verification",
        { method: "POST" },
      );
      setMessage(
        res.dev_code ? `Verification code ready for dev: ${res.dev_code}` : res.message,
      );
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not resend the code.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mb-4 rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-950">
      <div className="flex items-start gap-2.5">
        <MailCheck className="mt-0.5 h-4 w-4 shrink-0" />
        <div className="min-w-0 flex-1">
          <p className="font-medium">Verify your email to use OCR, evaluations, and interview transcription.</p>
          <p className="mt-1 text-xs text-amber-900/80">
            Enter the 6-digit code sent to {user.email}.
          </p>
          <div className="mt-3 flex flex-col gap-2 sm:flex-row">
            <input
              inputMode="numeric"
              autoComplete="one-time-code"
              maxLength={6}
              value={code}
              onChange={(e) => setCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
              placeholder="6-digit code"
              className="field !rounded-xl !bg-white !py-2 sm:max-w-[10rem]"
            />
            <button
              type="button"
              disabled={busy || code.length !== 6}
              onClick={() => void verify()}
              className="btn-primary !min-h-10 !rounded-xl px-4 text-sm disabled:opacity-50"
            >
              Verify
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => void resend()}
              className="rounded-xl px-3 py-2 text-sm font-medium text-amber-950 underline-offset-2 hover:underline disabled:opacity-50"
            >
              Resend code
            </button>
          </div>
          {message && <p className="mt-2 text-xs">{message}</p>}
          {error && <p className="mt-2 text-xs text-red-700">{error}</p>}
        </div>
      </div>
    </div>
  );
}
