"use client";

import { useState } from "react";
import { ApiError, apiFetch } from "@/lib/api";
import { AuthUser, useAuth } from "@/lib/auth";

const ATTEMPT_OPTIONS = ["Fresher", "Repeater"];
const ENTRY_OPTIONS = [
  "10+2 Entry (NDA, NA, TES)",
  "Graduate Entry (CDS, AFCAT, SSC Tech)",
];

export function isProfileComplete(user: AuthUser | null | undefined): boolean {
  if (!user) return false;
  const gender = (user.gender || "").trim().toLowerCase();
  return Boolean(
    user.full_name?.trim() &&
      (gender === "male" || gender === "female") &&
      user.attempt_status?.trim() &&
      user.target_entry?.trim(),
  );
}

export function ProfileDetailsForm({ onSaved }: { onSaved?: () => void }) {
  const { user, refreshUser } = useAuth();
  const [fullName, setFullName] = useState(user?.full_name || "");
  const [gender, setGender] = useState(user?.gender || "");
  const [attemptStatus, setAttemptStatus] = useState(user?.attempt_status || "");
  const [targetEntry, setTargetEntry] = useState(user?.target_entry || "");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!fullName.trim() || !gender || !attemptStatus || !targetEntry) {
      setError("Fill in all four details to continue.");
      return;
    }
    setSaving(true);
    setError(null);
    try {
      await apiFetch("/api/v1/auth/me", {
        method: "PATCH",
        body: JSON.stringify({
          full_name: fullName.trim(),
          gender,
          attempt_status: attemptStatus,
          target_entry: targetEntry,
        }),
      });
      await refreshUser();
      onSaved?.();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not save your details.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="glass rounded-[1.75rem] p-6 sm:p-8">
      <h2 className="font-serif text-2xl font-normal text-ink">Complete your profile first</h2>
      <p className="mt-2 max-w-[65ch] text-sm leading-relaxed text-muted">
        Before you practise or start a full test, we need all four details. Your name labels
        your evaluation reports, your gender picks the matching Male or Female picture bank
        for TAT, PPDT, and SRT, and your attempt status and target entry tailor your feedback
        and interview questions.
      </p>
      <div className="mt-6 grid grid-cols-1 gap-4 sm:grid-cols-2">
        <label className="block text-xs font-medium text-ink">
          Full name
          <input
            required
            value={fullName}
            onChange={(e) => setFullName(e.target.value)}
            className="field mt-1.5"
          />
        </label>
        <label className="block text-xs font-medium text-ink">
          Gender
          <select
            required
            value={gender}
            onChange={(e) => setGender(e.target.value)}
            className="field mt-1.5"
          >
            <option value="">Select</option>
            <option value="Male">Male</option>
            <option value="Female">Female</option>
          </select>
        </label>
        <label className="block text-xs font-medium text-ink">
          Attempt status
          <select
            required
            value={attemptStatus}
            onChange={(e) => setAttemptStatus(e.target.value)}
            className="field mt-1.5"
          >
            <option value="">Select</option>
            {ATTEMPT_OPTIONS.map((o) => (
              <option key={o} value={o}>
                {o}
              </option>
            ))}
          </select>
        </label>
        <label className="block text-xs font-medium text-ink">
          Target entry
          <select
            required
            value={targetEntry}
            onChange={(e) => setTargetEntry(e.target.value)}
            className="field mt-1.5"
          >
            <option value="">Select entry</option>
            {ENTRY_OPTIONS.map((o) => (
              <option key={o} value={o}>
                {o}
              </option>
            ))}
          </select>
        </label>
      </div>
      {error && <p className="mt-4 text-sm text-red-700">{error}</p>}
      <button type="submit" disabled={saving} className="btn-primary mt-6 disabled:opacity-60">
        {saving ? "Saving..." : "Save and continue"}
      </button>
    </form>
  );
}
