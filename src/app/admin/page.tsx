"use client";

import { useState } from "react";
import Link from "next/link";
import { API_BASE } from "@/lib/api";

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
}

export default function AdminPage() {
  const [secret, setSecret] = useState("");
  const [users, setUsers] = useState<AdminUserRow[]>([]);
  const [feedback, setFeedback] = useState<FeedbackRow[]>([]);
  const [loading, setLoading] = useState(false);
  const [grantingEmail, setGrantingEmail] = useState<string | null>(null);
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
      const res = await fetch(`${API_BASE}/api/v1/billing/admin/users`, {
        headers: { "X-Admin-Secret": secret.trim() },
      });
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(body.detail || `Failed (${res.status})`);
      }
      const data = (await res.json()) as AdminUserRow[];
      setUsers(data);
      const notesRes = await fetch(`${API_BASE}/api/v1/auth/admin/feedback`, {
        headers: { "X-Admin-Secret": secret.trim() },
      });
      if (notesRes.ok) {
        setFeedback((await notesRes.json()) as FeedbackRow[]);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load users.");
    } finally {
      setLoading(false);
    }
  }

  async function handleGrant(email: string, amount: number) {
    if (!secret.trim() || grantingEmail) return;
    setGrantingEmail(email);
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
        entitlement: {
          free_remaining: number;
          paid_credits: number;
          total_available: number;
        };
      };
      setUsers((prev) =>
        prev.map((u) =>
          u.email === data.email
            ? {
                ...u,
                free_remaining: data.entitlement.free_remaining,
                paid_credits: data.entitlement.paid_credits,
                total_available: data.entitlement.total_available,
              }
            : u,
        ),
      );
      setNotice(
        `Added ${data.granted} credit(s) to ${data.email} (Total: ${data.entitlement.total_available}).`,
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to grant credits.");
    } finally {
      setGrantingEmail(null);
    }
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
              Protected by ADMIN_SECRET. View registered users and grant evaluation credits.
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
          <div className="mt-6 glass rounded-[1.75rem] p-5">
            <h2 className="font-serif text-xl font-normal text-ink">Feedback</h2>
            <ul className="mt-4 space-y-4">
              {feedback.map((note) => (
                <li key={note.id} className="border-t border-hairline pt-4 first:border-t-0 first:pt-0">
                  <p className="text-xs font-medium text-ink">
                    {note.sender_name} · {note.category}
                    <span className="ml-2 font-normal text-muted">
                      {note.created_at.slice(0, 16).replace("T", " ")}
                      {note.email_sent ? "" : " · saved"}
                    </span>
                  </p>
                  <p className="mt-1 font-mono text-[11px] text-muted">{note.sender_email}</p>
                  <p className="mt-2 text-sm text-ink">{note.message}</p>
                </li>
              ))}
            </ul>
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
                    <td className="px-4 py-3 text-right">
                      <button
                        type="button"
                        disabled={grantingEmail === u.email}
                        onClick={() => handleGrant(u.email, creditsToAdd)}
                        className="rounded-full bg-accent px-3 py-1.5 text-[11px] font-medium text-white hover:bg-accent-hover disabled:opacity-50"
                      >
                        {grantingEmail === u.email
                          ? "Adding..."
                          : `+${creditsToAdd} Credit`}
                      </button>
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
