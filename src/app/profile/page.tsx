"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Check, FileText, Trash2, Upload } from "lucide-react";
import { WorkspaceShell } from "@/components/WorkspaceShell";
import { API_BASE, ApiError, apiFetch, getStoredToken } from "@/lib/api";
import { useAuth } from "@/lib/auth";

interface PIQProfileOut {
  id: string;
  user_id: string;
  piq_file_name: string | null;
  piq_uploaded_at: string | null;
  education_summary: string | null;
  activities_and_sports: string | null;
  responsibilities_held: string | null;
  achievements: string | null;
  updated_at: string;
}

export default function ProfilePage() {
  const router = useRouter();
  const { user, loading: authLoading, logout, refreshUser } = useAuth();

  // Candidate details state
  const [fullName, setFullName] = useState("");
  const [gender, setGender] = useState("");
  const [attemptStatus, setAttemptStatus] = useState("");
  const [targetEntry, setTargetEntry] = useState("");
  const [savingProfile, setSavingProfile] = useState(false);
  const [profileSaved, setProfileSaved] = useState(false);
  const [editingProfile, setEditingProfile] = useState(true);

  // PIQ PDF state
  const [piq, setPiq] = useState<PIQProfileOut | null>(null);
  const [loadingPiq, setLoadingPiq] = useState(true);
  const [uploadingPiq, setUploadingPiq] = useState(false);
  const [savingPiqDetails, setSavingPiqDetails] = useState(false);
  const [editingPiqDetails, setEditingPiqDetails] = useState(true);
  const [piqNotice, setPiqNotice] = useState<string | null>(null);
  const [educationSummary, setEducationSummary] = useState("");
  const [activitiesAndSports, setActivitiesAndSports] = useState("");
  const [responsibilitiesHeld, setResponsibilitiesHeld] = useState("");
  const [achievements, setAchievements] = useState("");

  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (user) {
      setFullName(user.full_name || "");
      setGender(user.gender || "");
      setAttemptStatus(user.attempt_status || "");
      setTargetEntry(user.target_entry || "");
      if (user.full_name && user.gender && user.attempt_status && user.target_entry) {
        setEditingProfile(false);
      }
    }
  }, [user]);

  useEffect(() => {
    if (authLoading) return;
    if (!user) {
      setLoadingPiq(false);
      return;
    }

    let cancelled = false;
    async function fetchPiq() {
      setLoadingPiq(true);
      try {
        const data = await apiFetch<PIQProfileOut>("/api/v1/piq");
        if (!cancelled) {
          setPiq(data);
          setEducationSummary(data.education_summary || "");
          setActivitiesAndSports(data.activities_and_sports || "");
          setResponsibilitiesHeld(data.responsibilities_held || "");
          setAchievements(data.achievements || "");
          if (
            data.education_summary ||
            data.activities_and_sports ||
            data.responsibilities_held ||
            data.achievements
          ) {
            setEditingPiqDetails(false);
          }
        }
      } catch (err) {
        if (!cancelled && err instanceof ApiError && err.status !== 404) {
          setError(err.message);
        }
      } finally {
        if (!cancelled) setLoadingPiq(false);
      }
    }
    fetchPiq();
    return () => {
      cancelled = true;
    };
  }, [authLoading, user]);

  async function handleSaveDetails(e: React.FormEvent) {
    e.preventDefault();
    if (!fullName.trim()) return;
    setSavingProfile(true);
    setProfileSaved(false);
    setError(null);

    try {
      await apiFetch("/api/v1/auth/me", {
        method: "PATCH",
        body: JSON.stringify({
          full_name: fullName.trim(),
          gender: gender || null,
          attempt_status: attemptStatus || null,
          target_entry: targetEntry.trim() || null,
        }),
      });
      await refreshUser();
      setProfileSaved(true);
      setEditingProfile(false);
    } catch (err) {
      setError(
        err instanceof ApiError ? err.message : "Failed to update profile.",
      );
    } finally {
      setSavingProfile(false);
    }
  }

  async function handlePiqUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;

    setUploadingPiq(true);
    setPiqNotice(null);
    setError(null);

    try {
      const formData = new FormData();
      formData.append("file", file);

      const token = getStoredToken();
      const res = await fetch(`${API_BASE}/api/v1/piq/upload`, {
        method: "POST",
        headers: token ? { Authorization: `Bearer ${token}` } : undefined,
        body: formData,
      });

      const text = await res.text();
      const parsed = text ? JSON.parse(text) : null;
      if (!res.ok) {
        throw new Error(parsed?.detail || `Upload failed (${res.status})`);
      }

      const uploaded = parsed as PIQProfileOut;
      setPiq(uploaded);
      setEducationSummary(uploaded.education_summary || "");
      setActivitiesAndSports(uploaded.activities_and_sports || "");
      setResponsibilitiesHeld(uploaded.responsibilities_held || "");
      setAchievements(uploaded.achievements || "");
      setEditingPiqDetails(true);
      setPiqNotice(
        "PIQ PDF uploaded and details extracted. Please review below and click Submit PIQ Details.",
      );
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to upload PIQ PDF.",
      );
    } finally {
      setUploadingPiq(false);
      e.target.value = "";
    }
  }

  async function handleSavePiqDetails(e: React.FormEvent) {
    e.preventDefault();
    setSavingPiqDetails(true);
    setPiqNotice(null);
    setError(null);
    try {
      const updated = await apiFetch<PIQProfileOut>("/api/v1/piq", {
        method: "PUT",
        body: JSON.stringify({
          education_summary: educationSummary.trim() || null,
          activities_and_sports: activitiesAndSports.trim() || null,
          responsibilities_held: responsibilitiesHeld.trim() || null,
          achievements: achievements.trim() || null,
        }),
      });
      setPiq(updated);
      setEditingPiqDetails(false);
      setPiqNotice("PIQ details saved.");
    } catch (err) {
      setError(
        err instanceof ApiError ? err.message : "Failed to save PIQ details.",
      );
    } finally {
      setSavingPiqDetails(false);
    }
  }

  async function handleViewPiqPdf() {
    setError(null);
    try {
      const token = getStoredToken();
      const res = await fetch(`${API_BASE}/api/v1/piq/file`, {
        headers: token ? { Authorization: `Bearer ${token}` } : undefined,
      });
      if (!res.ok) {
        const body = await res.json().catch(() => null);
        throw new Error(body?.detail || `Failed to load PIQ PDF (${res.status})`);
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      window.open(url, "_blank", "noopener,noreferrer");
      setTimeout(() => URL.revokeObjectURL(url), 60_000);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to open PIQ PDF.",
      );
    }
  }

  async function handleRemovePiq() {
    setError(null);
    setPiqNotice(null);
    try {
      await apiFetch<void>("/api/v1/piq", { method: "DELETE" });
      setPiq(null);
      setEducationSummary("");
      setActivitiesAndSports("");
      setResponsibilitiesHeld("");
      setAchievements("");
      setEditingPiqDetails(true);
      setPiqNotice("PIQ document removed.");
    } catch (err) {
      setError(
        err instanceof ApiError ? err.message : "Failed to remove PIQ PDF.",
      );
    }
  }

  return (
    <WorkspaceShell mainClassName="mx-auto w-full max-w-6xl flex-1 px-6 py-8 sm:px-8">
        <div className="animate-fade-up space-y-6">
          <div className="flex flex-col gap-4 rounded-xl border border-hairline bg-canvas p-6 sm:flex-row sm:items-center sm:justify-between">
            <h1 className="font-serif text-3xl font-normal tracking-tight text-ink sm:text-4xl">
              My Profile
            </h1>

            {user && (
              <button
                type="button"
                onClick={() => {
                  logout();
                  router.push("/");
                }}
                className="w-fit rounded-md bg-[#1f3522] px-4 py-2 text-xs font-medium text-white transition-colors hover:bg-[#162718]"
              >
                Sign out
              </button>
            )}
          </div>

          {!authLoading && !user ? (
            <div className="mt-10 border border-hairline bg-subtle p-8">
              <p className="text-sm text-ink">
                Sign in to manage your profile and upload your PIQ form.
              </p>
              <div className="mt-5 flex gap-3">
                <Link
                  href="/login"
                  className="rounded-sm bg-accent px-4 py-2 text-xs font-medium text-white hover:bg-accent-hover"
                >
                  Sign in
                </Link>
                <Link
                  href="/signup"
                  className="rounded-sm border border-hairline bg-canvas px-4 py-2 text-xs font-medium text-ink hover:bg-subtle"
                >
                  Create account
                </Link>
              </div>
            </div>
          ) : (
            <div className="space-y-6">
              {error && (
                <div className="border border-hairline bg-subtle p-3.5 text-xs text-ink">
                  {error}
                </div>
              )}

              {/* Candidate Details */}
              <section className="rounded-xl border border-hairline bg-canvas p-6 sm:p-8">
                <h2 className="text-base font-medium text-ink">
                  Candidate Details
                </h2>

                {profileSaved && (
                  <div className="mt-4 flex items-center gap-2 border border-accent/30 bg-subtle p-3 text-xs text-accent">
                    <Check className="h-4 w-4" />
                    Saved details.
                  </div>
                )}

                <form
                  onSubmit={handleSaveDetails}
                  className="mt-6 grid grid-cols-1 gap-5 sm:grid-cols-2"
                >
                  <div>
                    <label
                      htmlFor="profile-name"
                      className="block text-xs font-medium text-ink"
                    >
                      Full Name
                    </label>
                    <input
                      id="profile-name"
                      type="text"
                      required
                      disabled={!editingProfile}
                      value={fullName}
                      onChange={(e) => setFullName(e.target.value)}
                      className="mt-1.5 w-full rounded-sm border border-hairline bg-canvas px-3 py-2 text-sm text-ink focus:border-accent focus:outline-none disabled:bg-subtle disabled:text-muted"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="profile-email"
                      className="block text-xs font-medium text-ink"
                    >
                      Email
                    </label>
                    <input
                      id="profile-email"
                      type="email"
                      disabled
                      value={user?.email || ""}
                      className="mt-1.5 w-full rounded-sm border border-hairline bg-subtle px-3 py-2 text-sm text-muted"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="profile-gender"
                      className="block text-xs font-medium text-ink"
                    >
                      Gender
                    </label>
                    <select
                      id="profile-gender"
                      disabled={!editingProfile}
                      value={gender}
                      onChange={(e) => setGender(e.target.value)}
                      className="mt-1.5 w-full rounded-sm border border-hairline bg-canvas px-3 py-2 text-sm text-ink focus:border-accent focus:outline-none disabled:bg-subtle disabled:text-muted"
                    >
                      <option value="">Select</option>
                      <option value="Male">Male</option>
                      <option value="Female">Female</option>
                    </select>
                  </div>

                  <div>
                    <label
                      htmlFor="profile-attempt"
                      className="block text-xs font-medium text-ink"
                    >
                      Fresher / Repeater
                    </label>
                    <select
                      id="profile-attempt"
                      disabled={!editingProfile}
                      value={attemptStatus}
                      onChange={(e) => setAttemptStatus(e.target.value)}
                      className="mt-1.5 w-full rounded-sm border border-hairline bg-canvas px-3 py-2 text-sm text-ink focus:border-accent focus:outline-none disabled:bg-subtle disabled:text-muted"
                    >
                      <option value="">Select</option>
                      <option value="Fresher">Fresher</option>
                      <option value="Repeater">Repeater</option>
                    </select>
                  </div>

                  <div>
                    <label
                      htmlFor="profile-entry"
                      className="block text-xs font-medium text-ink"
                    >
                      Target Entry
                    </label>
                    <select
                      id="profile-entry"
                      disabled={!editingProfile}
                      value={targetEntry}
                      onChange={(e) => setTargetEntry(e.target.value)}
                      className="mt-1.5 w-full rounded-sm border border-hairline bg-canvas px-3 py-2 text-sm text-ink focus:border-accent focus:outline-none disabled:bg-subtle disabled:text-muted"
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

                  <div className="sm:col-span-2">
                    {editingProfile ? (
                      <button
                        key="submit-profile-btn"
                        type="submit"
                        disabled={savingProfile}
                        className="rounded-sm bg-accent px-5 py-2 text-sm font-medium text-white transition-colors hover:bg-accent-hover disabled:opacity-50"
                      >
                        {savingProfile ? "Submitting..." : "Submit"}
                      </button>
                    ) : (
                      <button
                        key="edit-profile-btn"
                        type="button"
                        onClick={(e) => {
                          e.preventDefault();
                          setEditingProfile(true);
                          setProfileSaved(false);
                        }}
                        className="rounded-sm bg-accent px-5 py-2 text-sm font-medium text-white transition-colors hover:bg-accent-hover"
                      >
                        Edit Details
                      </button>
                    )}
                  </div>
                </form>
              </section>

              {/* PIQ PDF Upload */}
              <section className="rounded-xl border border-hairline bg-canvas p-6 sm:p-8">
                <div className="flex flex-col gap-1 border-b border-hairline pb-4">
                  <h2 className="text-base font-medium text-ink">
                    PIQ Form (PDF)
                  </h2>
                  <p className="text-xs text-muted">
                    Upload your Personal Information Questionnaire as a PDF
                    before starting a Psychological Evaluation.
                  </p>
                </div>

                {piqNotice && (
                  <div className="mt-4 flex items-center gap-2 border border-accent/30 bg-subtle p-3 text-xs text-accent">
                    <Check className="h-4 w-4" />
                    {piqNotice}
                  </div>
                )}

                {loadingPiq ? (
                  <p className="mt-5 text-xs text-muted">Checking PIQ status...</p>
                ) : piq?.piq_file_name ? (
                  <div className="mt-5 flex flex-col gap-4 border border-hairline bg-subtle p-5 sm:flex-row sm:items-center sm:justify-between">
                    <div className="flex items-center gap-3">
                      <FileText className="h-5 w-5 text-accent" strokeWidth={1.75} />
                      <div>
                        <button
                          type="button"
                          onClick={handleViewPiqPdf}
                          className="text-left text-sm font-medium text-accent underline underline-offset-2 hover:text-accent-hover"
                        >
                          {piq.piq_file_name}
                        </button>
                        {piq.piq_uploaded_at && (
                          <p className="text-xs text-muted">
                            Uploaded{" "}
                            {new Date(piq.piq_uploaded_at).toLocaleDateString()}
                          </p>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center gap-3">
                      <label className="cursor-pointer rounded-sm border border-hairline bg-canvas px-3.5 py-2 text-xs font-medium text-ink transition-colors hover:bg-subtle">
                        {uploadingPiq ? "Uploading..." : "Replace PDF"}
                        <input
                          type="file"
                          accept=".pdf,application/pdf"
                          onChange={handlePiqUpload}
                          disabled={uploadingPiq}
                          className="sr-only"
                        />
                      </label>
                      <button
                        type="button"
                        onClick={handleRemovePiq}
                        aria-label="Remove PIQ PDF"
                        className="rounded-sm border border-hairline bg-canvas p-2 text-muted transition-colors hover:text-ink"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  </div>
                ) : (
                  <label className="mt-5 flex cursor-pointer flex-col items-center justify-center border border-dashed border-hairline bg-subtle/60 px-6 py-10 text-center transition-colors hover:border-accent/50">
                    <Upload className="h-5 w-5 text-accent" strokeWidth={1.75} />
                    <span className="mt-3 text-sm font-medium text-ink">
                      {uploadingPiq ? "Uploading PDF..." : "Upload PIQ Form (PDF)"}
                    </span>
                    <span className="mt-1 text-xs text-muted">
                      PDF only, up to 10 MB
                    </span>
                    <input
                      type="file"
                      accept=".pdf,application/pdf"
                      onChange={handlePiqUpload}
                      disabled={uploadingPiq}
                      className="sr-only"
                    />
                  </label>
                )}

                {piq && (
                  <form
                    onSubmit={handleSavePiqDetails}
                    className="mt-6 space-y-4 border-t border-hairline pt-6"
                  >
                    <p className="text-xs font-medium text-ink">
                      Extracted PIQ Summary — Review &amp; Submit
                    </p>
                    <div>
                      <label className="mb-1.5 block text-xs font-medium text-muted">
                        Education &amp; Academic Background
                      </label>
                      <textarea
                        rows={8}
                        disabled={!editingPiqDetails}
                        value={educationSummary}
                        onChange={(e) => setEducationSummary(e.target.value)}
                        placeholder="Education details from your PIQ..."
                        className="w-full rounded-sm border border-hairline bg-canvas p-3 text-xs leading-relaxed text-ink focus:border-accent focus:outline-none disabled:bg-subtle disabled:text-muted"
                      />
                    </div>
                    <div>
                      <label className="mb-1.5 block text-xs font-medium text-muted">
                        Games, Sports &amp; Co-curricular Activities
                      </label>
                      <textarea
                        rows={6}
                        disabled={!editingPiqDetails}
                        value={activitiesAndSports}
                        onChange={(e) => setActivitiesAndSports(e.target.value)}
                        placeholder="Sports and activities from your PIQ..."
                        className="w-full rounded-sm border border-hairline bg-canvas p-3 text-xs leading-relaxed text-ink focus:border-accent focus:outline-none disabled:bg-subtle disabled:text-muted"
                      />
                    </div>
                    <div>
                      <label className="mb-1.5 block text-xs font-medium text-muted">
                        Positions of Responsibility Held
                      </label>
                      <textarea
                        rows={3}
                        disabled={!editingPiqDetails}
                        value={responsibilitiesHeld}
                        onChange={(e) => setResponsibilitiesHeld(e.target.value)}
                        placeholder="Responsibilities held from your PIQ..."
                        className="w-full rounded-sm border border-hairline bg-canvas p-3 text-xs leading-relaxed text-ink focus:border-accent focus:outline-none disabled:bg-subtle disabled:text-muted"
                      />
                    </div>
                    <div>
                      <label className="mb-1.5 block text-xs font-medium text-muted">
                        Achievements &amp; Distinctions
                      </label>
                      <textarea
                        rows={4}
                        disabled={!editingPiqDetails}
                        value={achievements}
                        onChange={(e) => setAchievements(e.target.value)}
                        placeholder="Achievements from your PIQ..."
                        className="w-full rounded-sm border border-hairline bg-canvas p-3 text-xs leading-relaxed text-ink focus:border-accent focus:outline-none disabled:bg-subtle disabled:text-muted"
                      />
                    </div>
                    {editingPiqDetails ? (
                      <button
                        key="submit-piq-btn"
                        type="submit"
                        disabled={savingPiqDetails}
                        className="rounded-sm bg-accent px-5 py-2 text-xs font-medium text-white transition-colors hover:bg-accent-hover disabled:opacity-50"
                      >
                        {savingPiqDetails ? "Submitting..." : "Submit PIQ Details"}
                      </button>
                    ) : (
                      <button
                        key="edit-piq-btn"
                        type="button"
                        onClick={(e) => {
                          e.preventDefault();
                          setEditingPiqDetails(true);
                          setPiqNotice(null);
                        }}
                        className="rounded-sm bg-accent px-5 py-2 text-xs font-medium text-white transition-colors hover:bg-accent-hover"
                      >
                        Edit PIQ Details
                      </button>
                    )}
                  </form>
                )}
              </section>
            </div>
          )}
        </div>
    </WorkspaceShell>
  );
}
