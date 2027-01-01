"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  ArrowLeft,
  Check,
  CheckCircle2,
  ChevronDown,
  Clock,
  Eye,
  EyeOff,
  KeyRound,
  MailCheck,
  X,
} from "lucide-react";
import { Logo } from "@/components/Logo";
import { ApiError, apiFetch } from "@/lib/api";
import { useAuth } from "@/lib/auth";

const GOOGLE_CLIENT_ID = process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID || "";

function inboxEnding(email: string): string {
  const [localRaw, domainRaw] = email.trim().toLowerCase().split("@");
  const local = localRaw || "";
  const domain = domainRaw || "gmail.com";
  const masked = local.length <= 4 ? local || "****" : `****${local.slice(-4)}`;
  return `${masked}@${domain}`;
}

interface PasswordRule {
  id: string;
  label: string;
  met: boolean;
}

function evaluatePassword(value: string): {
  rules: PasswordRule[];
  score: number;
  label: string;
  barClass: string;
  textClass: string;
  isStrong: boolean;
} {
  const rules: PasswordRule[] = [
    { id: "len", label: "8+ characters", met: value.length >= 8 },
    { id: "upper", label: "Uppercase", met: /[A-Z]/.test(value) },
    { id: "lower", label: "Lowercase", met: /[a-z]/.test(value) },
    { id: "num", label: "Number", met: /\d/.test(value) },
    { id: "sym", label: "Symbol", met: /[^A-Za-z0-9\s]/.test(value) },
  ];
  const metCount = rules.filter((r) => r.met).length;
  const isStrong = metCount === rules.length;

  if (!value) {
    return {
      rules,
      score: 0,
      label: "",
      barClass: "bg-ink/10",
      textClass: "text-muted",
      isStrong: false,
    };
  }
  if (metCount <= 2) {
    return {
      rules,
      score: 1,
      label: "Weak",
      barClass: "bg-red-500",
      textClass: "text-red-600",
      isStrong: false,
    };
  }
  if (metCount === 3) {
    return {
      rules,
      score: 2,
      label: "Fair",
      barClass: "bg-amber-500",
      textClass: "text-amber-600",
      isStrong: false,
    };
  }
  if (metCount === 4) {
    return {
      rules,
      score: 3,
      label: "Good",
      barClass: "bg-lime-600",
      textClass: "text-lime-700",
      isStrong: false,
    };
  }
  return {
    rules,
    score: 4,
    label: "Strong",
    barClass: "bg-accent",
    textClass: "text-accent",
    isStrong: true,
  };
}

function PasswordStrengthMeter({ value }: { value: string }) {
  const analysis = useMemo(() => evaluatePassword(value), [value]);

  if (!value) return null;

  return (
    <div className="mt-2 space-y-2 rounded-xl border border-hairline/80 bg-white/60 px-3 py-2.5">
      <div className="flex items-center justify-between gap-2">
        <div className="grid flex-1 grid-cols-4 gap-1.5" aria-hidden="true">
          {[1, 2, 3, 4].map((step) => (
            <div
              key={step}
              className={`h-1.5 rounded-full transition-colors duration-200 ${
                analysis.score >= step ? analysis.barClass : "bg-ink/10"
              }`}
            />
          ))}
        </div>
        <span className={`shrink-0 text-[11px] font-semibold ${analysis.textClass}`}>
          {analysis.label}
        </span>
      </div>
      <div className="flex flex-wrap gap-x-3 gap-y-1">
        {analysis.rules.map((rule) => (
          <span
            key={rule.id}
            className={`inline-flex items-center gap-1 text-[11px] transition-colors ${
              rule.met ? "font-medium text-accent" : "text-muted"
            }`}
          >
            {rule.met ? (
              <Check className="h-3 w-3 shrink-0" strokeWidth={2.5} />
            ) : (
              <span className="inline-block h-1.5 w-1.5 rounded-full bg-ink/20" />
            )}
            {rule.label}
          </span>
        ))}
      </div>
    </div>
  );
}

function OtpCodeInput({
  value,
  onChange,
  disabled,
}: {
  value: string;
  onChange: (next: string) => void;
  disabled?: boolean;
}) {
  const inputsRef = useRef<Array<HTMLInputElement | null>>([]);
  const digits = Array.from({ length: 6 }, (_, i) => value[i] ?? "");

  function focusIndex(idx: number) {
    const clamped = Math.max(0, Math.min(5, idx));
    inputsRef.current[clamped]?.focus();
    inputsRef.current[clamped]?.select();
  }

  function handleChange(idx: number, raw: string) {
    const clean = raw.replace(/\D/g, "");
    if (!clean) {
      const next = [...digits];
      next[idx] = "";
      onChange(next.join(""));
      return;
    }
    if (clean.length > 1) {
      const merged = (value.slice(0, idx) + clean).slice(0, 6);
      onChange(merged);
      focusIndex(Math.min(5, merged.length));
      return;
    }
    const next = [...digits];
    next[idx] = clean;
    onChange(next.join(""));
    if (idx < 5) focusIndex(idx + 1);
  }

  function handleKeyDown(idx: number, e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key === "Backspace") {
      if (digits[idx]) {
        const next = [...digits];
        next[idx] = "";
        onChange(next.join(""));
      } else if (idx > 0) {
        focusIndex(idx - 1);
      }
      e.preventDefault();
    } else if (e.key === "ArrowLeft" && idx > 0) {
      focusIndex(idx - 1);
      e.preventDefault();
    } else if (e.key === "ArrowRight" && idx < 5) {
      focusIndex(idx + 1);
      e.preventDefault();
    }
  }

  function handlePaste(e: React.ClipboardEvent<HTMLInputElement>) {
    const pasted = e.clipboardData.getData("text").replace(/\D/g, "").slice(0, 6);
    if (!pasted) return;
    e.preventDefault();
    onChange(pasted);
    focusIndex(Math.min(5, pasted.length));
  }

  return (
    <div className="grid grid-cols-6 gap-2 sm:gap-2.5" role="group" aria-label="6-digit verification code">
      {digits.map((digit, idx) => (
        <input
          key={idx}
          ref={(el) => {
            inputsRef.current[idx] = el;
          }}
          type="text"
          inputMode="numeric"
          autoComplete={idx === 0 ? "one-time-code" : "off"}
          aria-label={`Digit ${idx + 1}`}
          disabled={disabled}
          value={digit}
          onChange={(e) => handleChange(idx, e.target.value)}
          onKeyDown={(e) => handleKeyDown(idx, e)}
          onPaste={handlePaste}
          onFocus={(e) => e.currentTarget.select()}
          className={`h-[3.25rem] w-full rounded-[12px] border text-center font-mono text-xl font-semibold tabular-nums text-ink transition-all outline-none focus:border-accent focus:bg-white focus:ring-[3px] focus:ring-accent/14 disabled:opacity-50 ${
            digit
              ? "border-accent/55 bg-white shadow-[0_1px_3px_rgb(31_53_34/0.1)]"
              : "border-ink/15 bg-[#f7f8f6] hover:border-ink/25"
          }`}
        />
      ))}
    </div>
  );
}

type GoogleCredentialResponse = { credential?: string };

type GoogleIdentity = {
  initialize: (config: {
    client_id: string;
    callback: (response: GoogleCredentialResponse) => void;
    auto_select?: boolean;
    ux_mode?: "popup" | "redirect";
  }) => void;
  renderButton: (
    parent: HTMLElement,
    options: {
      type: "standard";
      theme: "outline";
      size: "large";
      text: "continue_with";
      shape: "pill";
      logo_alignment: "center";
      width: number;
    },
  ) => void;
};

declare global {
  interface Window {
    google?: {
      accounts?: {
        id?: GoogleIdentity;
      };
    };
  }
}

export type AuthModalMode = "login" | "signup";

interface AuthModalProps {
  mode: AuthModalMode | null;
  onClose: () => void;
  onSwitchMode: (mode: AuthModalMode) => void;
}

export function AuthModal({ mode, onClose, onSwitchMode }: AuthModalProps) {
  const router = useRouter();
  const { login, signup, loginWithGoogle, refreshUser } = useAuth();

  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [gender, setGender] = useState("");
  const [attemptStatus, setAttemptStatus] = useState("");
  const [targetEntry, setTargetEntry] = useState("");
  const [consentAccepted, setConsentAccepted] = useState(false);

  const [submitting, setSubmitting] = useState(false);
  const [resending, setResending] = useState(false);
  const [resendCooldown, setResendCooldown] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [forgotStep, setForgotStep] = useState<"none" | "request" | "reset">("none");
  const [verifyStep, setVerifyStep] = useState(false);
  const [verifyCode, setVerifyCode] = useState("");
  const [verifyMessage, setVerifyMessage] = useState<string | null>(null);
  const [resetCode, setResetCode] = useState("");
  const [resetToken, setResetToken] = useState<string | null>(null);
  const [newPassword, setNewPassword] = useState("");
  const [resetMessage, setResetMessage] = useState<string | null>(null);
  const [showPassword, setShowPassword] = useState(false);
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [parallax, setParallax] = useState({ x: 0, y: 0 });
  const googleButtonRef = useRef<HTMLDivElement>(null);

  const signupStrength = useMemo(() => evaluatePassword(password), [password]);
  const resetStrength = useMemo(() => evaluatePassword(newPassword), [newPassword]);

  useEffect(() => {
    setError(null);
    setForgotStep("none");
    setVerifyStep(false);
    setVerifyCode("");
    setVerifyMessage(null);
    setResetToken(null);
    setResetMessage(null);
    setResendCooldown(0);
    setConsentAccepted(false);
  }, [mode]);

  useEffect(() => {
    if (resendCooldown <= 0) return;
    const id = window.setInterval(() => {
      setResendCooldown((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);
    return () => window.clearInterval(id);
  }, [resendCooldown]);

  const handleGoogleCredential = useCallback(
    async (response: GoogleCredentialResponse) => {
      setError(null);
      if (!response.credential) {
        setError("Google did not return a credential.");
        return;
      }
      if (mode === "signup" && !consentAccepted) {
        setError("Accept the Terms and Privacy Policy before creating an account.");
        return;
      }
      setSubmitting(true);
      try {
        await loginWithGoogle(response.credential);
        onClose();
        router.push("/dashboard");
      } catch (err) {
        setError(
          err instanceof ApiError
            ? err.message
            : "Google Sign-In failed. Please try again.",
        );
      } finally {
        setSubmitting(false);
      }
    },
    [consentAccepted, loginWithGoogle, mode, onClose, router],
  );

  const handleGoogleCredentialRef = useRef(handleGoogleCredential);
  handleGoogleCredentialRef.current = handleGoogleCredential;

  useEffect(() => {
    if (!mode || !GOOGLE_CLIENT_ID || forgotStep !== "none") return;
    let cancelled = false;

    function mountButton() {
      if (cancelled) return;
      const gsi = window.google?.accounts?.id;
      const host = googleButtonRef.current;
      if (!gsi || !host) return;

      gsi.initialize({
        client_id: GOOGLE_CLIENT_ID,
        callback: (response) => {
          void handleGoogleCredentialRef.current(response);
        },
        auto_select: false,
        ux_mode: "popup",
      });

      host.replaceChildren();
      const width = Math.min(
        400,
        Math.max(240, Math.floor(host.getBoundingClientRect().width) || 320),
      );
      gsi.renderButton(host, {
        type: "standard",
        theme: "outline",
        size: "large",
        text: "continue_with",
        shape: "pill",
        logo_alignment: "center",
        width,
      });
      host.querySelectorAll<HTMLElement>("div, iframe").forEach((node) => {
        node.style.width = "100%";
        node.style.height = "100%";
        node.style.maxWidth = "none";
      });
    }

    if (window.google?.accounts?.id) {
      mountButton();
      return () => {
        cancelled = true;
      };
    }

    const existing = document.getElementById("google-gsi-script") as HTMLScriptElement | null;
    const script = existing ?? document.createElement("script");
    if (!existing) {
      script.id = "google-gsi-script";
      script.src = "https://accounts.google.com/gsi/client";
      script.async = true;
      script.defer = true;
      document.head.appendChild(script);
    }
    function onScriptLoad() {
      script.dataset.loaded = "true";
      mountButton();
    }
    script.addEventListener("load", onScriptLoad);
    if (script.dataset.loaded === "true") mountButton();
    return () => {
      cancelled = true;
      script.removeEventListener("load", onScriptLoad);
    };
  }, [mode, forgotStep]);

  if (!mode) return null;

  async function requestResetCode(isResend = false) {
    if (isResend) {
      setResending(true);
    } else {
      setSubmitting(true);
    }
    setError(null);
    if (!isResend) setResetMessage(null);
    try {
      const cleanEmail = email.trim().toLowerCase();
      const res = await apiFetch<{
        message: string;
        email_sent: boolean;
        reset_token?: string;
        dev_code?: string;
      }>("/api/v1/auth/forgot-password", {
        method: "POST",
        body: JSON.stringify({ email: cleanEmail }),
      });
      if (!res.email_sent && !res.dev_code) {
        setError(res.message || "Could not send a reset code. Please try again.");
        return;
      }
      setResetToken(res.reset_token ?? null);
      setResetMessage(
        res.dev_code
          ? `Verification code ready for dev: ${res.dev_code}`
          : isResend
            ? "A fresh 6-digit code has been sent."
            : res.message,
      );
      setResendCooldown(30);
      setForgotStep("reset");
    } catch (err) {
      setError(
        err instanceof ApiError
          ? err.message
          : "Could not send a verification code. Please try again.",
      );
    } finally {
      setSubmitting(false);
      setResending(false);
    }
  }

  async function handleForgotSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (forgotStep === "request") {
      await requestResetCode(false);
      return;
    }

    setError(null);
    if (resetCode.length !== 6) {
      setError("Please enter the complete 6-digit verification code.");
      return;
    }
    if (!resetStrength.isStrong) {
      const missing = resetStrength.rules.filter((r) => !r.met).map((r) => r.label.toLowerCase());
      setError(`Choose a stronger password. Missing: ${missing.join(", ")}.`);
      return;
    }

    setSubmitting(true);
    setResetMessage(null);
    try {
      const res = await apiFetch<{ message: string }>(
        "/api/v1/auth/reset-password",
        {
          method: "POST",
          body: JSON.stringify({
            email: email.trim().toLowerCase(),
            code: resetCode.trim(),
            new_password: newPassword,
            reset_token: resetToken || undefined,
          }),
        },
      );
      setForgotStep("none");
      setResetCode("");
      setResetToken(null);
      setNewPassword("");
      setPassword("");
      setResendCooldown(0);
      setResetMessage(res.message);
    } catch (err) {
      setError(
        err instanceof ApiError
          ? err.message
          : "Could not complete password reset.",
      );
    } finally {
      setSubmitting(false);
    }
  }

  async function handleVerifySubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (verifyCode.length !== 6) {
      setError("Please enter the complete 6-digit verification code.");
      return;
    }
    setSubmitting(true);
    try {
      await apiFetch("/api/v1/auth/verify-email", {
        method: "POST",
        body: JSON.stringify({ code: verifyCode.trim() }),
      });
      await refreshUser();
      onClose();
      router.push("/dashboard");
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not verify that code.");
    } finally {
      setSubmitting(false);
    }
  }

  async function resendSignupCode() {
    setResending(true);
    setError(null);
    try {
      const res = await apiFetch<{ message: string; dev_code?: string }>(
        "/api/v1/auth/resend-verification",
        { method: "POST" },
      );
      setVerifyMessage(
        res.dev_code ? `Verification code ready for dev: ${res.dev_code}` : res.message,
      );
      setResendCooldown(30);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not resend the code.");
    } finally {
      setResending(false);
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);

    if (mode === "signup") {
      if (!signupStrength.isStrong) {
        const missing = signupStrength.rules
          .filter((r) => !r.met)
          .map((r) => r.label.toLowerCase());
        setError(`Choose a stronger password. Missing: ${missing.join(", ")}.`);
        return;
      }
      if (!gender) {
        setError("Please select your gender. It decides which TAT pictures and SRT situations you get.");
        return;
      }
      if (!attemptStatus || !targetEntry.trim()) {
        setError("Please select your attempt status and target entry.");
        return;
      }
      if (!consentAccepted) {
        setError("Accept the Terms and Privacy Policy before creating an account.");
        return;
      }
    }

    setSubmitting(true);
    try {
      if (mode === "login") {
        await login(email, password);
      } else {
        const created = await signup({
          full_name: fullName,
          email,
          password,
          gender: gender || undefined,
          attempt_status: attemptStatus || undefined,
          target_entry: targetEntry.trim() || undefined,
          consent_accepted: consentAccepted,
        });
        if (created.user.email_verified === false) {
          setVerifyStep(true);
          setVerifyMessage(
            created.dev_code
              ? `Verification code ready for dev: ${created.dev_code}`
              : "Enter the 6-digit code we sent to your email.",
          );
          return;
        }
      }
      onClose();
      router.push("/dashboard");
    } catch (err) {
      setError(
        err instanceof ApiError
          ? err.message
          : "Authentication failed. Please try again.",
      );
    } finally {
      setSubmitting(false);
    }
  }

  const isCompactSignup = mode === "signup" && forgotStep === "none";
  const panelLines =
    forgotStep === "request"
      ? ["PAUSE.", "RESET.", "CONTINUE."]
      : forgotStep === "reset"
        ? ["CHECK.", "VERIFY.", "RETURN."]
        : ["OBSERVE.", "THINK.", "LEAD."];

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={
        forgotStep === "request"
          ? "Forgot password"
          : forgotStep === "reset"
            ? "Verify reset code"
            : verifyStep
              ? "Verify email"
              : mode === "login"
                ? "Sign in"
                : "Create account"
      }
      onClick={() => {
        if (!submitting) onClose();
      }}
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#121f14]/45 px-3 py-5 backdrop-blur-md sm:px-5 sm:py-8"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="animate-auth-card relative flex max-h-[92vh] w-full max-w-[54rem] flex-col overflow-hidden rounded-[2rem] border border-white/80 bg-white shadow-[0_36px_90px_rgb(18_31_20/0.3),0_4px_16px_rgb(18_31_20/0.08)] md:flex-row"
      >
        {/* Left Living Art Panel (Desktop) */}
        <div
          onMouseMove={(e) => {
            const rect = e.currentTarget.getBoundingClientRect();
            const nx = (e.clientX - rect.left) / rect.width - 0.5;
            const ny = (e.clientY - rect.top) / rect.height - 0.5;
            setParallax({ x: nx, y: ny });
          }}
          onMouseLeave={() => setParallax({ x: 0, y: 0 })}
          className="relative hidden overflow-hidden bg-[#162718] md:flex md:w-[46%] md:flex-col md:justify-between"
        >
          {/* Breathing base illustration with subtle cursor parallax */}
          <div
            className="absolute -inset-4 transition-transform duration-300 ease-out"
            style={{
              transform: `translate3d(${parallax.x * -14}px, ${parallax.y * -10}px, 0)`,
            }}
          >
            <img
              src="/images/auth-ridge.jpg"
              alt="Reflect SSB aspirant overlooking misty Himalayan peaks at dawn"
              className="animate-ken-burns h-full w-full object-cover object-center"
            />
          </div>

          {/* Warm golden sunrise god-rays sweeping from upper right */}
          <div
            aria-hidden="true"
            className="auth-sunbeam pointer-events-none absolute -top-16 -right-12 h-[130%] w-[95%]"
            style={{
              background:
                "conic-gradient(from 205deg at 88% 12%, transparent 0deg, rgb(255 232 163 / 0.34) 16deg, transparent 34deg, rgb(255 224 140 / 0.24) 48deg, transparent 68deg)",
              filter: "blur(10px)",
            }}
          />

          {/* Rolling Himalayan valley mist layers */}
          <div
            aria-hidden="true"
            className="auth-mist-a pointer-events-none absolute inset-x-[-20%] top-[36%] h-[34%]"
            style={{
              background:
                "radial-gradient(50% 50% at 50% 50%, rgb(255 251 238 / 0.42) 0%, rgb(232 242 235 / 0.18) 52%, transparent 78%)",
              filter: "blur(18px)",
            }}
          />
          <div
            aria-hidden="true"
            className="auth-mist-b pointer-events-none absolute inset-x-[-25%] top-[50%] h-[30%]"
            style={{
              background:
                "radial-gradient(52% 48% at 50% 50%, rgb(255 248 228 / 0.36) 0%, rgb(214 230 220 / 0.16) 56%, transparent 80%)",
              filter: "blur(22px)",
            }}
          />

          {/* Distant soaring birds silhouette */}
          <div aria-hidden="true" className="pointer-events-none absolute inset-x-0 top-[21%] h-16 overflow-hidden">
            <svg viewBox="0 0 24 12" className="auth-bird absolute top-2 left-0 h-3 w-6 text-[#223526]/70">
              <path
                className="auth-bird-wings"
                d="M1 8 Q6 1 12 6 Q18 1 23 8"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.6"
                strokeLinecap="round"
              />
            </svg>
            <svg
              viewBox="0 0 24 12"
              className="auth-bird absolute top-7 left-0 h-2.5 w-5 text-[#223526]/55"
              style={{ animationDelay: "-9s", animationDuration: "29s" }}
            >
              <path
                className="auth-bird-wings"
                d="M1 8 Q6 1 12 6 Q18 1 23 8"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.6"
                strokeLinecap="round"
                style={{ animationDelay: "-0.45s" }}
              />
            </svg>
          </div>

          {/* Floating sunlit dust motes */}
          <div aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden">
            {[
              { left: "18%", top: "68%", delay: "0s", size: "h-1.5 w-1.5" },
              { left: "34%", top: "54%", delay: "-2.1s", size: "h-1 w-1" },
              { left: "58%", top: "46%", delay: "-4.3s", size: "h-1.5 w-1.5" },
              { left: "74%", top: "38%", delay: "-1.4s", size: "h-1 w-1" },
              { left: "46%", top: "76%", delay: "-5.2s", size: "h-1 w-1" },
              { left: "82%", top: "62%", delay: "-3.1s", size: "h-1.5 w-1.5" },
            ].map((mote, i) => (
              <span
                key={i}
                className={`auth-mote absolute rounded-full bg-[#fff6cf] shadow-[0_0_8px_rgb(255_224_140/0.9)] ${mote.size}`}
                style={{ left: mote.left, top: mote.top, animationDelay: mote.delay }}
              />
            ))}
          </div>

          <div
            aria-hidden="true"
            className="absolute inset-0 bg-gradient-to-t from-[#121f14]/88 via-[#121f14]/15 to-[#121f14]/22"
          />
          <div className="relative z-10 p-7">
            <span className="inline-flex items-center gap-2 rounded-full bg-white/92 px-3 py-1.5 text-ink shadow-xs backdrop-blur-md ring-1 ring-white/80">
              <Logo className="h-4 w-4 text-ink" />
              <span className="wordmark text-sm text-ink">Reflect</span>
            </span>
          </div>
          <div
            key={panelLines.join("-")}
            className="relative z-10 p-7 pb-8"
          >
            <p className="font-sans text-[1.95rem] leading-[1.03] font-bold tracking-[-0.03em] text-white drop-shadow-sm lg:text-[2.2rem]">
              {panelLines.map((line, i) => (
                <span
                  key={line}
                  className="auth-line-in block"
                  style={{ animationDelay: `${i * 95}ms` }}
                >
                  {line}
                </span>
              ))}
            </p>
          </div>
        </div>

        {/* Right Form Panel */}
        <div
          className={`relative w-full overflow-y-auto bg-white md:w-[54%] ${
            isCompactSignup ? "p-5 sm:p-7" : "p-6 sm:p-9"
          }`}
        >
          {/* Compact Art Strip on Mobile */}
          <div className="relative mb-5 h-28 overflow-hidden rounded-2xl bg-[#162718] md:hidden">
            <img
              src="/images/auth-ridge.jpg"
              alt=""
              className="animate-ken-burns h-full w-full object-cover object-[center_42%]"
            />
            <div
              aria-hidden="true"
              className="absolute inset-0 bg-gradient-to-t from-[#121f14]/82 via-[#121f14]/20 to-transparent"
            />
            <p className="absolute bottom-3 left-4 font-sans text-base leading-tight font-bold tracking-[-0.02em] text-white">
              {panelLines.join(" ")}
            </p>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="absolute top-5 right-5 z-20 inline-flex h-8 w-8 items-center justify-center rounded-full bg-white/85 text-muted backdrop-blur-sm transition-colors hover:bg-subtle hover:text-ink md:bg-transparent md:backdrop-blur-none"
          >
            <X className="h-4 w-4" />
          </button>

          {/* Card Header */}
          <div className="pr-8">
            {forgotStep === "request" && (
              <div className="mb-3.5 inline-flex h-11 w-11 items-center justify-center rounded-[14px] border border-accent/15 bg-accent/[0.06] text-accent shadow-[inset_0_1px_0_rgb(255_255_255/0.8)]">
                <KeyRound className="h-5 w-5" strokeWidth={1.85} />
              </div>
            )}
            {forgotStep === "reset" && (
              <div className="mb-3.5 inline-flex h-11 w-11 items-center justify-center rounded-[14px] border border-accent/15 bg-accent/[0.06] text-accent shadow-[inset_0_1px_0_rgb(255_255_255/0.8)]">
                <MailCheck className="h-5 w-5" strokeWidth={1.85} />
              </div>
            )}

            <h2 className="font-serif text-[1.7rem] leading-tight font-normal tracking-[-0.025em] text-ink sm:text-[1.9rem]">
              {forgotStep === "request"
                ? "Forgot password?"
                : forgotStep === "reset"
                  ? "Check your inbox."
                  : mode === "login"
                    ? "Welcome back."
                    : "Create your account."}
            </h2>

            {forgotStep === "reset" && (
              <div className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-[13px] text-muted">
                <span>Code sent to</span>
                <span className="font-mono text-[12.5px] font-medium text-ink">
                  {inboxEnding(email)}
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setForgotStep("request");
                    setResetCode("");
                    setError(null);
                    setResetMessage(null);
                  }}
                  className="font-medium text-accent transition-opacity hover:underline"
                >
                  Change
                </button>
              </div>
            )}
          </div>

        {/* Status Alerts */}
        {resetMessage && forgotStep === "none" && (
          <div className="mt-4 flex items-start gap-2.5 rounded-xl border border-accent/25 bg-accent/8 px-3.5 py-2.5 text-xs leading-relaxed text-accent">
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{resetMessage}</span>
          </div>
        )}

        {error && (
          <div
            role="alert"
            className="mt-4 flex items-start gap-2.5 rounded-xl border border-red-200 bg-red-50/90 px-3.5 py-2.5 text-xs leading-relaxed text-red-700"
          >
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {verifyStep ? (
          <form onSubmit={handleVerifySubmit} className="mt-5 space-y-4">
            {verifyMessage && (
              <p className="rounded-[12px] border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">
                {verifyMessage}
              </p>
            )}
            <div className="rounded-[14px] border border-ink/8 bg-[#f7f8f6]/75 p-3.5">
              <div className="mb-2.5 flex items-center justify-between gap-2">
                <span className="text-[12px] font-medium text-ink">6-digit code</span>
                <button
                  type="button"
                  disabled={resending || resendCooldown > 0}
                  onClick={() => void resendSignupCode()}
                  className="text-[12px] font-medium text-accent transition-opacity hover:underline disabled:text-muted disabled:no-underline"
                >
                  {resending
                    ? "Sending..."
                    : resendCooldown > 0
                      ? `Resend in ${resendCooldown}s`
                      : "Resend"}
                </button>
              </div>
              <OtpCodeInput value={verifyCode} onChange={setVerifyCode} disabled={submitting} />
            </div>
            <button
              type="submit"
              disabled={submitting}
              className="btn-primary !min-h-[2.85rem] w-full !rounded-[12px] font-medium disabled:opacity-50"
            >
              {submitting ? "Please wait..." : "Verify email"}
            </button>
            <button
              type="button"
              onClick={() => {
                onClose();
                router.push("/dashboard");
              }}
              className="w-full text-center text-xs font-medium text-muted hover:text-ink"
            >
              Continue and verify later
            </button>
          </form>
        ) : forgotStep !== "none" ? (
          <form onSubmit={handleForgotSubmit} className="mt-5 space-y-4">
            {forgotStep === "request" ? (
              <div>
                <label
                  htmlFor="forgot-email"
                  className="block text-xs font-medium text-ink"
                >
                  Account email
                </label>
                <input
                  id="forgot-email"
                  type="email"
                  required
                  autoFocus
                  autoComplete="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@example.com"
                  className="field mt-1.5 !rounded-[12px] !bg-white !py-2.5"
                />
              </div>
            ) : (
              <>
                {resetMessage && resetMessage.startsWith("Verification code ready") && (
                  <p className="rounded-[12px] border border-amber-200 bg-amber-50 px-3 py-2 font-mono text-xs text-amber-800">
                    {resetMessage}
                  </p>
                )}

                <div className="rounded-[14px] border border-ink/8 bg-[#f7f8f6]/75 p-3.5">
                  <div className="mb-2.5 flex items-center justify-between gap-2">
                    <span className="text-[12px] font-medium text-ink">
                      6-digit code
                    </span>
                    <div className="flex items-center gap-2.5">
                      <span className="inline-flex items-center gap-1 text-[11px] font-medium text-muted">
                        <Clock className="h-3 w-3" />
                        15m
                      </span>
                      <span aria-hidden="true" className="h-3 w-px bg-ink/12" />
                      <button
                        type="button"
                        disabled={resending || resendCooldown > 0}
                        onClick={() => void requestResetCode(true)}
                        className="text-[12px] font-medium text-accent transition-opacity hover:underline disabled:text-muted disabled:no-underline"
                      >
                        {resending
                          ? "Sending..."
                          : resendCooldown > 0
                            ? `Resend in ${resendCooldown}s`
                            : "Resend"}
                      </button>
                    </div>
                  </div>
                  <OtpCodeInput
                    value={resetCode}
                    onChange={setResetCode}
                    disabled={submitting}
                  />
                </div>

                <div>
                  <label
                    htmlFor="new-password"
                    className="block text-[12px] font-medium text-ink"
                  >
                    New password
                  </label>
                  <div className="relative mt-1.5">
                    <input
                      id="new-password"
                      type={showNewPassword ? "text" : "password"}
                      required
                      autoComplete="new-password"
                      value={newPassword}
                      onChange={(e) => setNewPassword(e.target.value)}
                      placeholder="Create a strong password"
                      className="field !rounded-[12px] !bg-white !py-2.5 pr-10"
                    />
                    <button
                      type="button"
                      onClick={() => setShowNewPassword(!showNewPassword)}
                      className="absolute inset-y-0 right-0 flex w-10 items-center justify-center text-muted transition-colors hover:text-ink"
                      aria-label={showNewPassword ? "Hide password" : "Show password"}
                    >
                      {showNewPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    </button>
                  </div>
                  <PasswordStrengthMeter value={newPassword} />
                </div>
              </>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="btn-primary !min-h-[2.85rem] w-full !rounded-[12px] font-medium disabled:opacity-50"
            >
              {submitting
                ? "Please wait..."
                : forgotStep === "request"
                  ? "Send verification code"
                  : "Update password"}
            </button>

            <div className="flex items-center justify-center pt-1 text-xs">
              <button
                type="button"
                onClick={() => {
                  setForgotStep("none");
                  setError(null);
                  setResetMessage(null);
                }}
                className="inline-flex items-center gap-1.5 font-medium text-muted transition-colors hover:text-ink"
              >
                <ArrowLeft className="h-3.5 w-3.5" />
                Back to sign in
              </button>
            </div>
          </form>
        ) : (
          /* Sign In / Sign Up Form */
          <form
            onSubmit={handleSubmit}
            className={isCompactSignup ? "mt-4 space-y-2.5" : "mt-5 space-y-3.5"}
          >
            {mode === "signup" && (
              <div>
                <label
                  htmlFor="modal-name"
                  className="block text-xs font-medium text-ink"
                >
                  Full name
                </label>
                <input
                  id="modal-name"
                  type="text"
                  required
                  autoComplete="name"
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="Aarav Sharma"
                  className="field mt-1 bg-white"
                />
              </div>
            )}

            <div>
              <label
                htmlFor="modal-email"
                className="block text-xs font-medium text-ink"
              >
                Email
              </label>
              <input
                id="modal-email"
                type="email"
                required
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@example.com"
                className="field mt-1 bg-white"
              />
            </div>

            <div>
              <div className="flex items-baseline justify-between gap-3">
                <label
                  htmlFor="modal-password"
                  className="text-xs font-medium text-ink"
                >
                  Password
                </label>
                {mode === "login" && (
                  <button
                    type="button"
                    onClick={() => {
                      setError(null);
                      setResetMessage(null);
                      setForgotStep("request");
                    }}
                    className="shrink-0 text-xs leading-none font-medium text-accent hover:underline"
                  >
                    Forgot password?
                  </button>
                )}
              </div>
              <div className="relative mt-1">
                <input
                  id="modal-password"
                  type={showPassword ? "text" : "password"}
                  required
                  autoComplete={
                    mode === "login" ? "current-password" : "new-password"
                  }
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder={mode === "login" ? "Enter your password" : "Create a strong password"}
                  className="field bg-white pr-10"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  className="absolute inset-y-0 right-0 flex w-10 items-center justify-center text-muted transition-colors hover:text-ink"
                  aria-label={showPassword ? "Hide password" : "Show password"}
                >
                  {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
              {mode === "signup" && <PasswordStrengthMeter value={password} />}
            </div>

            {mode === "signup" && (
              <>
                <div className="grid grid-cols-2 gap-2.5">
                  <div>
                    <label
                      htmlFor="modal-gender"
                      className="block text-xs font-medium text-ink"
                    >
                      Gender
                    </label>
                    <div className="relative mt-1">
                      <select
                        id="modal-gender"
                        value={gender}
                        onChange={(e) => setGender(e.target.value)}
                        required
                        className="field appearance-none bg-white pr-8"
                      >
                        <option value="">Select</option>
                        <option value="Male">Male</option>
                        <option value="Female">Female</option>
                      </select>
                      <ChevronDown className="pointer-events-none absolute top-1/2 right-2.5 h-4 w-4 -translate-y-1/2 text-muted" />
                    </div>
                  </div>

                  <div>
                    <label
                      htmlFor="modal-attempt"
                      className="block text-xs font-medium text-ink"
                    >
                      Attempt status
                    </label>
                    <div className="relative mt-1">
                      <select
                        id="modal-attempt"
                        value={attemptStatus}
                        onChange={(e) => setAttemptStatus(e.target.value)}
                        required
                        className="field appearance-none bg-white pr-8"
                      >
                        <option value="">Select</option>
                        <option value="Fresher">Fresher</option>
                        <option value="Repeater">Repeater</option>
                      </select>
                      <ChevronDown className="pointer-events-none absolute top-1/2 right-2.5 h-4 w-4 -translate-y-1/2 text-muted" />
                    </div>
                  </div>
                </div>

                <div>
                  <label
                    htmlFor="modal-entry"
                    className="block text-xs font-medium text-ink"
                  >
                    Target entry
                  </label>
                  <div className="relative mt-1">
                    <select
                      id="modal-entry"
                      value={targetEntry}
                      onChange={(e) => setTargetEntry(e.target.value)}
                      required
                      className="field appearance-none bg-white pr-9"
                    >
                      <option value="">Select entry</option>
                      <option value="10+2 Entry (NDA, NA, TES)">
                        10+2 Entry (NDA, NA, TES)
                      </option>
                      <option value="Graduate Entry (CDS, AFCAT, SSC Tech)">
                        Graduate Entry (CDS, AFCAT, SSC Tech)
                      </option>
                    </select>
                    <ChevronDown className="pointer-events-none absolute top-1/2 right-3 h-4 w-4 -translate-y-1/2 text-muted" />
                  </div>
                </div>
              </>
            )}

            {mode === "signup" && (
              <div className="flex items-start gap-2.5 text-xs leading-relaxed text-muted">
                <input
                  id="modal-consent"
                  type="checkbox"
                  checked={consentAccepted}
                  onChange={(e) => setConsentAccepted(e.target.checked)}
                  aria-label="I agree to the Terms and Privacy Policy"
                  className="mt-0.5 h-4 w-4 shrink-0 rounded border-hairline accent-accent"
                />
                <p>
                  <label htmlFor="modal-consent">I agree to the </label>
                  <Link href="/terms" className="font-medium text-accent underline-offset-4 hover:underline">
                    Terms
                  </Link>{" "}
                  and{" "}
                  <Link href="/privacy" className="font-medium text-accent underline-offset-4 hover:underline">
                    Privacy Policy
                  </Link>
                  .
                </p>
              </div>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="btn-primary mt-1 w-full disabled:opacity-50"
            >
              {submitting
                ? mode === "login"
                  ? "Signing in..."
                  : "Creating account..."
                : mode === "login"
                  ? "Sign in"
                  : "Create account"}
            </button>
          </form>
        )}

        {/* Google Auth */}
        {forgotStep === "none" && (
          <>
            <div className={isCompactSignup ? "my-3 flex items-center gap-3" : "my-4 flex items-center gap-3"}>
              <div className="h-px flex-1 bg-hairline" />
              <span className="text-xs text-muted">or</span>
              <div className="h-px flex-1 bg-hairline" />
            </div>

            {GOOGLE_CLIENT_ID ? (
              <div className="flex justify-center">
                <div
                  title="Continue with Google"
                  className={`relative h-12 w-12 overflow-hidden rounded-full ${submitting ? "pointer-events-none opacity-50" : ""}`}
                >
                  <div
                    className="pointer-events-none flex h-12 w-12 items-center justify-center rounded-full border border-ink/15 bg-white shadow-xs transition-colors"
                    aria-hidden="true"
                  >
                    <svg className="h-5 w-5 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                      <path
                        fill="#4285F4"
                        d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"
                      />
                      <path
                        fill="#34A853"
                        d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24Z"
                      />
                      <path
                        fill="#FBBC05"
                        d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z"
                      />
                      <path
                        fill="#EA4335"
                        d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z"
                      />
                    </svg>
                  </div>
                  <div ref={googleButtonRef} className="absolute inset-0 z-10 overflow-hidden opacity-0" />
                </div>
              </div>
            ) : (
              <p className="text-center text-xs text-red-700">
                Google Sign-In is not configured yet. Set GOOGLE_CLIENT_ID.
              </p>
            )}

            <p
              className={`border-t border-hairline text-center text-xs text-muted ${
                isCompactSignup ? "mt-3.5 pt-3.5" : "mt-5 pt-4"
              }`}
            >
              {mode === "login" ? (
                <>
                  New to Reflect?{" "}
                  <button
                    type="button"
                    onClick={() => onSwitchMode("signup")}
                    className="font-semibold text-accent hover:underline"
                  >
                    Create an account
                  </button>
                </>
              ) : (
                <>
                  Already have an account?{" "}
                  <button
                    type="button"
                    onClick={() => onSwitchMode("login")}
                    className="font-semibold text-accent hover:underline"
                  >
                    Sign in
                  </button>
                </>
              )}
            </p>
          </>
        )}
        </div>
      </div>
    </div>
  );
}
