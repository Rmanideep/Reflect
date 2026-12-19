"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { X, Eye, EyeOff } from "lucide-react";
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
  const { login, signup, verifyEmail, resendVerification, loginWithGoogle } = useAuth();

  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [gender, setGender] = useState("");
  const [attemptStatus, setAttemptStatus] = useState("");
  const [targetEntry, setTargetEntry] = useState("");
  const [consentAccepted, setConsentAccepted] = useState(false);

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [forgotStep, setForgotStep] = useState<"none" | "request" | "reset">("none");
  const [verifyStep, setVerifyStep] = useState(false);
  const [verifyCode, setVerifyCode] = useState("");
  const [verifyMessage, setVerifyMessage] = useState<string | null>(null);
  const [resetCode, setResetCode] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [resetMessage, setResetMessage] = useState<string | null>(null);
  const [showPassword, setShowPassword] = useState(false);
  const [showNewPassword, setShowNewPassword] = useState(false);
  const googleButtonRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setError(null);
    setForgotStep("none");
    setResetMessage(null);
    setVerifyStep(false);
    setVerifyCode("");
    setVerifyMessage(null);
  }, [mode]);

  const handleGoogleCredential = useCallback(
    async (response: GoogleCredentialResponse) => {
      setError(null);
      if (!response.credential) {
        setError("Google did not return a credential.");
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
    [loginWithGoogle, onClose, router],
  );

  const handleGoogleCredentialRef = useRef(handleGoogleCredential);
  handleGoogleCredentialRef.current = handleGoogleCredential;

  useEffect(() => {
    if (!mode || !GOOGLE_CLIENT_ID || forgotStep !== "none" || verifyStep) return;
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
  }, [mode, forgotStep, verifyStep]);

  if (!mode) return null;

  async function handleForgotSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setResetMessage(null);
    setSubmitting(true);
    try {
      if (forgotStep === "request") {
        const res = await apiFetch<{
          message: string;
          email_sent: boolean;
          dev_code?: string;
        }>("/api/v1/auth/forgot-password", {
          method: "POST",
          body: JSON.stringify({ email }),
        });
        if (!res.email_sent) {
          setError(res.message || "No account uses that email.");
          return;
        }
        setResetMessage(
          res.dev_code
            ? `${res.message} (Code: ${res.dev_code})`
            : res.message,
        );
        setForgotStep("reset");
      } else {
        const res = await apiFetch<{ message: string }>(
          "/api/v1/auth/reset-password",
          {
            method: "POST",
            body: JSON.stringify({
              email,
              code: resetCode,
              new_password: newPassword,
            }),
          },
        );
        setForgotStep("none");
        setResetCode("");
        setNewPassword("");
        setPassword("");
        setResetMessage(res.message);
      }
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

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);

    if (mode === "signup" && !consentAccepted) {
      setError("Please accept the consent notice to continue.");
      return;
    }
    if (mode === "signup" && !gender) {
      setError("Please select your gender. It decides which TAT pictures and SRT situations you get.");
      return;
    }

    setSubmitting(true);
    try {
      if (mode === "login") {
        await login(email, password);
        onClose();
        router.push("/dashboard");
        return;
      }
      const pending = await signup({
        full_name: fullName,
        email,
        password,
        gender: gender || undefined,
        attempt_status: attemptStatus || undefined,
        target_entry: targetEntry.trim() || undefined,
        consent_accepted: consentAccepted,
      });
      setVerifyStep(true);
      setVerifyMessage(
        pending.dev_code
          ? `${pending.message} (Code: ${pending.dev_code})`
          : pending.message,
      );
    } catch (err) {
      const message =
        err instanceof ApiError
          ? err.message
          : "Authentication failed. Please try again.";
      if (mode === "login" && message === "Verify your email before signing in.") {
        setVerifyStep(true);
        setVerifyMessage("Enter the verification code sent to your email.");
        try {
          const pending = await resendVerification(email);
          setVerifyMessage(
            pending.dev_code
              ? `${pending.message} (Code: ${pending.dev_code})`
              : pending.message,
          );
        } catch {
          // Keep the verification step even if the resend fails.
        }
        return;
      }
      setError(message);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={mode === "login" ? "Sign in" : "Create account"}
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#1c1c1e]/35 px-4 py-8 backdrop-blur-md"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="glass-modal animate-fade-up relative max-h-[90vh] w-full max-w-md overflow-y-auto rounded-[1.75rem] p-8 sm:p-9"
      >
        <button
          type="button"
          onClick={onClose}
          aria-label="Close modal"
          className="absolute top-5 right-5 rounded-full p-1.5 text-muted transition-colors hover:bg-white/60 hover:text-ink"
        >
          <X className="h-4 w-4" />
        </button>

        <h2 className="font-serif text-2xl font-normal tracking-tight text-ink sm:text-3xl">
          {forgotStep !== "none"
            ? "Recover your account."
            : verifyStep
              ? "Verify your email."
              : mode === "login"
                ? "Welcome back."
                : "Create your account."}
        </h2>

        {resetMessage && !resetMessage.startsWith("A reset code was sent") && (
          <div className="mt-5 rounded-2xl border border-accent/25 bg-accent-mist/70 px-4 py-3 text-sm leading-relaxed text-ink">
            {resetMessage}
          </div>
        )}

        {error && (
          <div
            role="alert"
            className="mt-5 rounded-2xl border border-white/70 bg-white/50 p-3 text-xs text-ink"
          >
            {error}
          </div>
        )}

        {verifyStep ? (
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              setError(null);
              setSubmitting(true);
              try {
                await verifyEmail(email, verifyCode);
                onClose();
                router.push("/dashboard");
              } catch (err) {
                setError(
                  err instanceof ApiError
                    ? err.message
                    : "Could not verify that code.",
                );
              } finally {
                setSubmitting(false);
              }
            }}
            className="mt-6 space-y-5"
          >
            <div className="rounded-2xl border border-hairline bg-white/70 px-4 py-4">
              <p className="text-sm text-muted">Code sent to</p>
              <p className="mt-1 font-mono text-base font-medium tracking-wide text-ink">
                {inboxEnding(email)}
              </p>
              <p className="mt-1 text-sm text-muted">Expires in 15 minutes.</p>
              {verifyMessage && (
                <p className="mt-2 text-sm leading-relaxed text-ink">{verifyMessage}</p>
              )}
            </div>
            <div>
              <label
                htmlFor="verify-code"
                className="block text-sm font-medium text-ink"
              >
                Verification code
              </label>
              <input
                id="verify-code"
                type="text"
                inputMode="numeric"
                autoComplete="one-time-code"
                required
                minLength={6}
                maxLength={6}
                value={verifyCode}
                onChange={(e) => setVerifyCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
                placeholder="Enter the code"
                className={`field mt-2 text-center font-mono text-lg ${verifyCode ? "tracking-[0.45em]" : ""}`}
              />
            </div>
            <button
              type="submit"
              disabled={submitting}
              className="btn-primary w-full disabled:opacity-50"
            >
              {submitting ? "Please wait..." : "Verify email"}
            </button>
            <button
              type="button"
              disabled={submitting}
              onClick={async () => {
                setError(null);
                setSubmitting(true);
                try {
                  const pending = await resendVerification(email);
                  setVerifyMessage(
                    pending.dev_code
                      ? `${pending.message} (Code: ${pending.dev_code})`
                      : pending.message,
                  );
                } catch (err) {
                  setError(
                    err instanceof ApiError
                      ? err.message
                      : "Could not resend the verification code.",
                  );
                } finally {
                  setSubmitting(false);
                }
              }}
              className="btn-secondary w-full"
            >
              Resend code
            </button>
          </form>
        ) : forgotStep !== "none" ? (
          <form onSubmit={handleForgotSubmit} className="mt-6 space-y-5">
            {forgotStep === "request" ? (
              <div>
                <label
                  htmlFor="forgot-email"
                  className="block text-sm font-medium text-ink"
                >
                  Account email
                </label>
                <input
                  id="forgot-email"
                  type="email"
                  required
                  autoComplete="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@example.com"
                  className="field mt-2"
                />
              </div>
            ) : (
              <div className="rounded-2xl border border-hairline bg-white/70 px-4 py-4">
                <p className="text-sm text-muted">Code sent to</p>
                <p className="mt-1 font-mono text-base font-medium tracking-wide text-ink">
                  {inboxEnding(email)}
                </p>
                <p className="mt-1 text-sm text-muted">Expires in 15 minutes.</p>
              </div>
            )}

            {forgotStep === "reset" && (
              <>
                <div>
                  <label
                    htmlFor="reset-code"
                    className="block text-sm font-medium text-ink"
                  >
                    Reset code
                  </label>
                  <input
                    id="reset-code"
                    type="text"
                    inputMode="numeric"
                    autoComplete="one-time-code"
                    required
                    minLength={6}
                    maxLength={6}
                    value={resetCode}
                    onChange={(e) => setResetCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
                    placeholder="Enter the code"
                    className={`field mt-2 text-center font-mono text-lg ${resetCode ? "tracking-[0.45em]" : ""}`}
                  />
                </div>
                <div>
                  <label
                    htmlFor="new-password"
                    className="block text-sm font-medium text-ink"
                  >
                    New password
                  </label>
                  <div className="relative mt-2">
                    <input
                      id="new-password"
                      type={showNewPassword ? "text" : "password"}
                      required
                      minLength={8}
                      autoComplete="new-password"
                      value={newPassword}
                      onChange={(e) => setNewPassword(e.target.value)}
                      placeholder="At least 8 characters"
                      className="field pr-10"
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
                </div>
              </>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="btn-primary w-full disabled:opacity-50"
            >
              {submitting
                ? "Please wait..."
                : forgotStep === "request"
                  ? "Send reset code"
                  : "Reset password"}
            </button>

            <button
              type="button"
              onClick={() => {
                setForgotStep("none");
                setError(null);
                setResetMessage(null);
              }}
              className="btn-secondary w-full"
            >
              Back to sign in
            </button>
          </form>
        ) : (
        <form onSubmit={handleSubmit} className="mt-6 space-y-4">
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
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder="Aarav Sharma"
                className="field mt-1.5"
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
                className="field mt-1.5"
            />
          </div>

          <div>
            <div className="flex items-baseline justify-between gap-3">
              <label
                htmlFor="modal-password"
                className="text-xs font-medium text-ink"
              >
                {mode === "signup" ? "Password (min 8 characters)" : "Password"}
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
            <div className="relative mt-1.5">
              <input
                id="modal-password"
                type={showPassword ? "text" : "password"}
                required
                minLength={mode === "signup" ? 8 : 1}
                autoComplete={
                  mode === "login" ? "current-password" : "new-password"
                }
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••"
                className="field pr-10"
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
          </div>

          {mode === "signup" && (
            <>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label
                    htmlFor="modal-gender"
                    className="block text-xs font-medium text-ink"
                  >
                    Gender
                  </label>
                  <select
                    id="modal-gender"
                    value={gender}
                    onChange={(e) => setGender(e.target.value)}
                    required
                    className="field mt-1.5"
                  >
                    <option value="">Select</option>
                    <option value="Male">Male</option>
                    <option value="Female">Female</option>
                  </select>
                </div>

                <div>
                  <label
                    htmlFor="modal-attempt"
                    className="block text-xs font-medium text-ink"
                  >
                    Attempt Status
                  </label>
                  <select
                    id="modal-attempt"
                    value={attemptStatus}
                    onChange={(e) => setAttemptStatus(e.target.value)}
                    className="field mt-1.5"
                  >
                    <option value="">Select</option>
                    <option value="Fresher">Fresher</option>
                    <option value="Repeater">Repeater</option>
                  </select>
                </div>
              </div>

              <div>
                <label
                  htmlFor="modal-entry"
                  className="block text-xs font-medium text-ink"
                >
                  Target entry (optional)
                </label>
                <select
                  id="modal-entry"
                  value={targetEntry}
                  onChange={(e) => setTargetEntry(e.target.value)}
                  className="field mt-1.5"
                >
                  <option value="">Select entry</option>
                  <option value="10+2 Entry (NDA, NA, TES)">
                    10+2 Entry (NDA, NA, TES)
                  </option>
                  <option value="Graduate Entry (CDS, AFCAT, SSC Tech)">
                    Graduate Entry (CDS, AFCAT, SSC Tech)
                  </option>
                </select>
              </div>

              <label className="flex items-start gap-2.5 rounded-2xl border border-white/70 bg-white/45 p-3 text-xs leading-relaxed text-muted">
                <input
                  type="checkbox"
                  checked={consentAccepted}
                  onChange={(e) => setConsentAccepted(e.target.checked)}
                  className="mt-0.5 h-4 w-4 accent-accent"
                />
                <span>
                  I consent to storing my responses for practice and reflection.
                </span>
              </label>
            </>
          )}

          <button
            type="submit"
            disabled={submitting}
            className="btn-primary w-full disabled:opacity-50"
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

        {forgotStep === "none" && !verifyStep && (
          <>
            <div className="my-5 flex items-center gap-3">
              <div className="h-px flex-1 bg-hairline" />
              <span className="text-xs text-muted">or</span>
              <div className="h-px flex-1 bg-hairline" />
            </div>

            {GOOGLE_CLIENT_ID ? (
              <div className={`relative min-h-11 w-full ${submitting ? "pointer-events-none opacity-50" : ""}`}>
                <div className="btn-secondary pointer-events-none w-full" aria-hidden="true">
                  <svg className="h-4 w-4" viewBox="0 0 24 24" aria-hidden="true">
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
                  Continue with Google
                </div>
                <div ref={googleButtonRef} className="absolute inset-0 z-10 overflow-hidden opacity-0" />
              </div>
            ) : (
              <p className="text-center text-xs text-red-700">
                Google Sign-In is not configured yet. Set NEXT_PUBLIC_GOOGLE_CLIENT_ID and
                GOOGLE_CLIENT_ID.
              </p>
            )}
          </>
        )}

        {forgotStep === "none" && !verifyStep && (
        <p className="mt-5 border-t border-hairline pt-5 text-xs text-muted">
          {mode === "login" ? (
            <>
              New to Reflect?{" "}
              <button
                type="button"
                onClick={() => onSwitchMode("signup")}
                className="font-medium text-ink hover:underline"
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
                className="font-medium text-ink hover:underline"
              >
                Sign in
              </button>
            </>
          )}
        </p>
        )}
      </div>
    </div>
  );
}
