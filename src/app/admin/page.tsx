"use client";

import { useState } from "react";
import Link from "next/link";
import { API_BASE, parseServerDate } from "@/lib/api";

interface FeedbackRow {
  id: string;
  sender_name: string;
  sender_email: string;
  category: string;
  message: string;
  email_sent: boolean;
  created_at: string;
}

interface AdminUserRow {
  user_id: string;
  email: string;
  full_name: string;
  created_at: string;
  used_evals: number;
  free_remaining: number;
  paid_credits: number;
  total_available: number;
  pro_expires_at: string | null;
}

interface AdminTraceRow {
  id: string;
  email: string;
  stage: string;
  status: string;
  provider: string | null;
  model: string | null;
  latency_ms: number | null;
  retry_count: number;
  created_at: string;
}

export default function AdminPage() {
  const [secret, setSecret] = useState("");
  const [users, setUsers] = useState<AdminUserRow[]>([]);
  const [feedback, setFeedback] = useState<FeedbackRow[]>([]);
  const [traces, setTraces] = useState<AdminTraceRow[]>([]);
  const [loading, setLoading] = useState(false);
  const [granting, setGranting] = useState<{ email: string; kind: "credits" | "pro" } | null>(
    null,
  );
  const [creditsToAdd, setCreditsToAdd] = useState<number>(1);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  async function loadUsers(e?: React.FormEvent) {
    if (e) e.preventDefault();
    if (!secret.trim()) {
      setError("Enter your ADMIN_SECRET first.");
      return;
    }
    setLoading(true);
    setError(null);
    setNotice(null);
    try {
      const [usersRes, notesRes, tracesRes] = await Promise.all([
        fetch(`${API_BASE}/api/v1/billing/admin/users`, {
          headers: { "X-Admin-Secret": secret.trim() },
        }),
        fetch(`${API_BASE}/api/v1/auth/admin/feedback`, {
          headers: { "X-Admin-Secret": secret.trim() },
        }).catch(() => null),
        fetch(`${API_BASE}/api/v1/billing/admin/ai-traces?limit=40`, {
          headers: { "X-Admin-Secret": secret.trim() },
        }).catch(() => null),
      ]);
      if (!usersRes.ok) {
        const body = await usersRes.json().catch(() => ({}));
        throw new Error(body.detail || `Failed (${usersRes.status})`);
      }
      const data = (await usersRes.json()) as AdminUserRow[];
      setUsers(data);
      if (notesRes?.ok) {
        setFeedback((await notesRes.json()) as FeedbackRow[]);
      }
      if (tracesRes?.ok) {
        setTraces((await tracesRes.json()) as AdminTraceRow[]);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load users.");
    } finally {
      setLoading(false);
    }
  }

  type GrantEntitlement = {
    free_remaining: number;
    paid_credits: number;
    total_available: number;
    pro_expires_at: string | null;
  };

  function applyEntitlement(email: string, entitlement: GrantEntitlement) {
    setUsers((prev) =>
      prev.map((u) =>
        u.email === email
          ? {
              ...u,
              free_remaining: entitlement.free_remaining,
              paid_credits: entitlement.paid_credits,
              total_available: entitlement.total_available,
              pro_expires_at: entitlement.pro_expires_at,
            }
          : u,
      ),
    );
  }

  async function handleGrant(email: string, amount: number) {
    if (!secret.trim() || granting) return;
    setGranting({ email, kind: "credits" });
    setError(null);
    setNotice(null);
    try {
      const res = await fetch(`${API_BASE}/api/v1/billing/admin/grant-credits`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-Admin-Secret": secret.trim(),
        },
        body: JSON.stringify({ email, credits: amount }),
      });
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(body.detail || `Failed (${res.status})`);
      }
      const data = (await res.json()) as {
        email: string;
        granted: number;
        entitlement: GrantEntitlement;
      };
      applyEntitlement(data.email, data.entitlement);
      setNotice(
        `Added ${data.granted} credit(s) to ${data.email} (Total: ${data.entitlement.total_available}).`,
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to grant credits.");
    } finally {
      setGranting(null);
    }
  }

  async function handleGrantPro(email: string) {
    if (!secret.trim() || granting) return;
    if (
      !window.confirm(
        `Grant a 30-day Pro pass to ${email}? If they already have Pro, the extra 30 days start when the current pass ends.`,
      )
    ) {
      return;
    }
    setGranting({ email, kind: "pro" });
    setError(null);
    setNotice(null);
    try {
      const res = await fetch(`${API_BASE}/api/v1/billing/admin/grant-pro`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-Admin-Secret": secret.trim(),
        },
        body: JSON.stringify({ email }),
      });
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(body.detail || `Failed (${res.status})`);
      }
      const data = (await res.json()) as {
        email: string;
        entitlement: GrantEntitlement;
      };
      applyEntitlement(data.email, data.entitlement);
      const until = formatProExpiry(data.entitlement.pro_expires_at);
      setNotice(
        until
          ? `Granted 30-day Pro to ${data.email} (until ${until}).`
          : `Granted 30-day Pro to ${data.email}.`,
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to grant Pro.");
    } finally {
      setGranting(null);
    }
  }

  function formatProExpiry(iso: string | null | undefined): string {
    if (!iso) return "";
    return parseServerDate(iso).toLocaleDateString("en-IN", {
      day: "numeric",
      month: "short",
      year: "numeric",
    });
  }

  return (
    <div className="min-h-screen px-6 py-10 text-ink sm:px-10">
      <div className="mx-auto max-w-5xl">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-hairline pb-5">
          <div>
            <h1 className="font-serif text-3xl font-normal text-ink">
              Admin · Users &amp; Credits
            </h1>
            <p className="mt-1 text-xs text-muted">
              Protected by ADMIN_SECRET. Grant evaluation credits or a 30-day Pro pass.
            </p>
          </div>
          <Link
            href="/dashboard"
            className="rounded-full border border-white/70 bg-white/60 px-3.5 py-2 text-xs font-medium text-ink hover:border-ink/30"
          >
            Back to Dashboard
          </Link>
        </div>

        <form
          onSubmit={loadUsers}
          className="mt-6 flex flex-wrap items-end gap-3 glass rounded-[1.75rem] p-5"
        >
          <div className="min-w-[240px] flex-1">
            <label className="block text-xs font-medium text-muted">
              Admin Secret
            </label>
            <input
              type="password"
              value={secret}
              onChange={(e) => setSecret(e.target.value)}
              placeholder="Enter ADMIN_SECRET"
              className="mt-1.5 w-full rounded-full border border-white/70 bg-white/60 px-3 py-2 font-mono text-xs text-ink focus:border-accent focus:outline-none"
            />
          </div>
          <div className="w-28">
            <label className="block text-xs font-medium text-muted">
              Grant Qty
            </label>
            <input
              type="number"
              min={1}
              max={100}
              value={creditsToAdd}
              onChange={(e) => setCreditsToAdd(Math.max(1, Number(e.target.value) || 1))}
              className="mt-1.5 w-full rounded-full border border-white/70 bg-white/60 px-3 py-2 font-mono text-xs text-ink focus:border-accent focus:outline-none"
            />
          </div>
          <button
            type="submit"
            disabled={loading}
            className="rounded-full bg-accent px-5 py-2 text-xs font-medium text-white hover:bg-accent-hover disabled:opacity-60"
          >
            {loading ? "Loading..." : "Load Users"}
          </button>
        </form>

        {error && (
          <div className="mt-4 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-700">
            {error}
          </div>
        )}
        {notice && (
          <div className="mt-4 rounded-lg border border-accent/30 bg-accent/5 px-4 py-3 text-xs font-medium text-accent">
            {notice}
          </div>
        )}

        {feedback.length > 0 && (
          <div className="mt-6 overflow-x-auto glass rounded-[1.75rem]">
            <div className="border-b border-hairline px-4 py-3.5">
              <h2 className="font-serif text-xl font-normal text-ink">Feedback</h2>
            </div>
            <table className="w-full text-left text-xs">
              <thead className="border-b border-hairline bg-subtle text-[11px] font-medium text-muted uppercase">
                <tr>
                  <th className="px-4 py-3">Name</th>
                  <th className="px-4 py-3">Mail ID</th>
                  <th className="px-4 py-3">Type</th>
                  <th className="px-4 py-3">Date</th>
                  <th className="px-4 py-3">Message</th>
                  <th className="px-4 py-3 text-right">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-hairline">
                {feedback.map((note) => (
                  <tr key={note.id} className="align-top hover:bg-subtle/50">
                    <td className="whitespace-nowrap px-4 py-3 font-medium text-ink">
                      {note.sender_name || "—"}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 font-mono text-[11px] text-muted">
                      {note.sender_email || "—"}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3">
                      <span className="rounded-full bg-subtle px-2.5 py-0.5 text-[11px] font-medium text-ink">
                        {note.category || "—"}
                      </span>
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 font-mono text-[11px] text-muted">
                      {note.created_at.slice(0, 16).replace("T", " ")}
                    </td>
                    <td className="max-w-md px-4 py-3 text-ink">
                      {note.message}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 text-right text-[11px] text-muted">
                      {note.email_sent ? "Emailed" : "Saved"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {traces.length > 0 && (
          <div className="mt-6 overflow-x-auto glass rounded-[1.75rem]">
            <div className="border-b border-hairline px-4 py-3.5">
              <h2 className="font-serif text-xl font-normal text-ink">Recent AI traces</h2>
              <p className="mt-1 text-[11px] text-muted">
                Stage, model, latency, and review counts. Candidate answers are not stored.
              </p>
            </div>
            <table className="w-full text-left text-xs">
              <thead className="border-b border-hairline bg-subtle text-[11px] font-medium text-muted uppercase">
                <tr>
                  <th className="px-4 py-3">Time</th>
                  <th className="px-4 py-3">Stage</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3">Model</th>
                  <th className="px-4 py-3">Latency</th>
                  <th className="px-4 py-3">Email</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-hairline">
                {traces.map((trace) => (
                  <tr key={trace.id} className="hover:bg-subtle/50">
                    <td className="whitespace-nowrap px-4 py-3 font-mono text-[11px] text-muted">
                      {trace.created_at.slice(0, 16).replace("T", " ")}
                    </td>
                    <td className="px-4 py-3 font-medium text-ink">{trace.stage}</td>
                    <td className="px-4 py-3 text-ink">{trace.status}</td>
                    <td className="px-4 py-3 font-mono text-[11px] text-muted">
                      {trace.model || trace.provider || "—"}
                    </td>
                    <td className="px-4 py-3 font-mono text-ink">
                      {trace.latency_ms != null ? `${trace.latency_ms} ms` : "—"}
                    </td>
                    <td className="px-4 py-3 font-mono text-muted">{trace.email || "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {users.length > 0 && (
          <div className="mt-6 overflow-x-auto glass rounded-[1.75rem]">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-hairline bg-subtle text-[11px] font-medium text-muted uppercase">
                <tr>
                  <th className="px-4 py-3">Name</th>
                  <th className="px-4 py-3">Email</th>
                  <th className="px-4 py-3">Joined</th>
                  <th className="px-4 py-3">Evals Used</th>
                  <th className="px-4 py-3">Credits</th>
                  <th className="px-4 py-3">Pro</th>
                  <th className="px-4 py-3 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-hairline">
                {users.map((u) => (
                  <tr key={u.user_id} className="hover:bg-subtle/50">
                    <td className="px-4 py-3 font-medium text-ink">
                      {u.full_name || "—"}
                    </td>
                    <td className="px-4 py-3 font-mono text-muted">{u.email}</td>
                    <td className="px-4 py-3 font-mono text-muted">
                      {u.created_at ? u.created_at.slice(0, 10) : "—"}
                    </td>
                    <td className="px-4 py-3 font-mono text-ink">
                      {u.used_evals}
                    </td>
                    <td className="px-4 py-3 font-mono text-ink">
                      <span className="font-semibold text-accent">
                        {u.total_available}
                      </span>{" "}
                      <span className="text-muted">
                        ({u.free_remaining}F + {u.paid_credits}P)
                      </span>
                    </td>
                    <td className="px-4 py-3 font-mono text-ink">
                      {formatProExpiry(u.pro_expires_at) || (
                        <span className="text-muted">—</span>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex flex-wrap justify-end gap-1.5">
                        <button
                          type="button"
                          disabled={granting !== null}
                          onClick={() => handleGrant(u.email, creditsToAdd)}
                          className="rounded-full bg-accent px-3 py-1.5 text-[11px] font-medium text-white hover:bg-accent-hover disabled:opacity-50"
                        >
                          {granting?.email === u.email && granting.kind === "credits"
                            ? "Adding..."
                            : `+${creditsToAdd} Credit`}
                        </button>
                        <button
                          type="button"
                          disabled={granting !== null}
                          onClick={() => handleGrantPro(u.email)}
                          className="rounded-full border border-white/70 bg-white/60 px-3 py-1.5 text-[11px] font-medium text-ink hover:border-ink/30 disabled:opacity-50"
                        >
                          {granting?.email === u.email && granting.kind === "pro"
                            ? "Granting..."
                            : "Grant Pro"}
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
