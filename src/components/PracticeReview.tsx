"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Upload } from "lucide-react";
import { ProUpgradeCard } from "@/components/ProUpgradeCard";
import { API_BASE, ApiError, apiFetch, getStoredToken } from "@/lib/api";
import { PracticeAnalysis, clearPracticeReview, updatePracticeReviewAnswers } from "@/lib/practice";
import { BillingEntitlement } from "@/lib/razorpay";

export interface ReviewSessionItem {
  session_item_id: string;
  sequence_order: number;
  prompt_text: string | null;
  media_url: string | null;
}

export interface ReviewSession {
  session_id: string;
  test_type: "TAT" | "WAT" | "SRT" | "SDT";
  items: ReviewSessionItem[];
}

const NUMBERED_LINE = /^\s*(\d{1,2})\s*[.):\-]\s*(.*)$/;

function parseNumberedText(text: string, max: number): Record<number, string> {
  const out: Record<number, string> = {};
  let current: number | null = null;
  for (const line of text.split(/\r?\n/)) {
    const match = NUMBERED_LINE.exec(line);
    const n = match ? Number(match[1]) : NaN;
    if (match && n >= 1 && n <= max) {
      current = n;
      out[n] = match[2].trim();
    } else if (current !== null && line.trim()) {
      out[current] = `${out[current]} ${line.trim()}`.trim();
    }
  }
  return out;
}

const MAX_UPLOAD_BYTES = 25 * 1024 * 1024;

// A sleeping server answers the first upload with a 502-504 or a dropped connection.
async function postWithWakeRetry(url: string, token: string | null, form: FormData): Promise<Response> {
  for (let attempt = 0; ; attempt += 1) {
    try {
      const res = await fetch(url, {
        method: "POST",
        headers: token ? { Authorization: `Bearer ${token}` } : {},
        body: form,
      });
      if (res.status >= 502 && res.status <= 504 && attempt < 3) {
        await new Promise((r) => setTimeout(r, 4000));
        continue;
      }
      return res;
    } catch (err) {
      if (attempt >= 3) {
        throw new Error("We couldn't reach Reflect. Check your connection and try again.", { cause: err });
      }
      await new Promise((r) => setTimeout(r, 4000));
    }
  }
}

function itemLabel(testType: ReviewSession["test_type"], item: ReviewSessionItem): string {
  if (testType === "TAT") return item.media_url ? `Picture ${item.sequence_order}` : "Blank slide";
  return item.prompt_text || `Item ${item.sequence_order}`;
}

export function PracticeReview({
  session,
  initialAnswers,
  setNumber,
}: {
  session: ReviewSession;
  initialAnswers: Record<number, string>;
  setNumber: number | null;
}) {
  const router = useRouter();
  const [entitlement, setEntitlement] = useState<BillingEntitlement | null>(null);
  const [loadingEnt, setLoadingEnt] = useState(true);
  const [answers, setAnswers] = useState<Record<number, string>>(initialAnswers);
  const [uploading, setUploading] = useState(false);
  const [uploadNote, setUploadNote] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const submitRef = useRef(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    apiFetch<BillingEntitlement>("/api/v1/billing/entitlement")
      .then((ent) => {
        setEntitlement(ent);
        if (!ent.pro_active) clearPracticeReview();
      })
      .catch(() => setEntitlement(null))
      .finally(() => setLoadingEnt(false));
  }, []);

  useEffect(() => {
    updatePracticeReviewAnswers(session.session_id, answers);
  }, [answers, session.session_id]);

  const items = useMemo(
    () => [...session.items].sort((a, b) => a.sequence_order - b.sequence_order),
    [session.items],
  );
  const filled = items.filter((i) => (answers[i.sequence_order] || "").trim()).length;
  const title = `${session.test_type}${setNumber ? ` Set ${setNumber}` : ""} complete`;

  function mergeAnswers(next: Record<number, string>) {
    const count = Object.values(next).filter((v) => v.trim()).length;
    setAnswers((prev) => ({ ...prev, ...next }));
    setUploadNote(
      count
        ? `Filled ${count} answers from your sheet. Check them before you submit.`
        : "No numbered answers were found. Type them in, or try a clearer scan.",
    );
  }

  async function handlePdf(file: File) {
    const token = getStoredToken();
    const form = new FormData();
    form.append("file", file);
    const res = await postWithWakeRetry(`${API_BASE}/api/v1/ocr/extract-booklet-stream`, token, form);
    if (!res.ok || !res.body) {
      const body = await res.json().catch(() => ({}));
      throw new Error(body.detail || "Could not read that PDF.");
    }
    const bySection: Record<string, Record<number, string>> = {};
    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buffer = "";
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split("\n");
      buffer = lines.pop() ?? "";
      for (const line of lines) {
        if (!line.trim()) continue;
        const event = JSON.parse(line) as {
          error?: string;
          page?: number;
          total_pages?: number;
          section?: string;
          items?: Record<string, string>;
        };
        if (event.error) throw new Error(event.error);
        if (event.page && event.total_pages) {
          setUploadNote(`Reading page ${event.page} of ${event.total_pages}...`);
        }
        if (event.section && event.items) {
          const bucket = (bySection[event.section] ||= {});
          for (const [k, v] of Object.entries(event.items)) {
            const n = Number(k);
            if (!Number.isNaN(n) && v.trim()) bucket[n] = v.trim();
          }
        }
      }
    }
    const sections = Object.keys(bySection);
    const own = bySection[session.test_type] ?? (sections.length === 1 ? bySection[sections[0]] : {});
    mergeAnswers(own);
  }

  async function handleImage(file: File) {
    const token = getStoredToken();
    const form = new FormData();
    form.append("file", file);
    form.append("test_type", session.test_type);
    const res = await postWithWakeRetry(`${API_BASE}/api/v1/ocr/extract`, token, form);
    if (!res.ok) {
      const body = await res.json().catch(() => ({}));
      throw new Error(body.detail || "Could not read that image.");
    }
    const data = (await res.json()) as { extracted_text: string };
    mergeAnswers(parseNumberedText(data.extracted_text || "", items.length));
  }

  async function handleUpload(file: File) {
    if (uploading) return;
    if (file.size > MAX_UPLOAD_BYTES) {
      setError("That file is larger than 25 MB. Upload a smaller scan or fewer pages.");
      return;
    }
    setUploading(true);
    setError(null);
    setUploadNote("Reading your answer sheet...");
    try {
      if (file.type === "application/pdf" || file.name.toLowerCase().endsWith(".pdf")) {
        await handlePdf(file);
      } else {
        await handleImage(file);
      }
    } catch (err) {
      setUploadNote(null);
      setError(err instanceof Error ? err.message : "Could not read the answer sheet.");
    } finally {
      setUploading(false);
    }
  }

  async function handleSubmit() {
    if (submitting || submitRef.current) return;
    if (filled === 0) {
      setError("Add at least one answer before you submit.");
      return;
    }
    submitRef.current = true;
    setSubmitting(true);
    setError(null);
    try {
      const payload: Record<number, string> = {};
      for (const item of items) payload[item.sequence_order] = answers[item.sequence_order] || "";
      const analysis = await apiFetch<PracticeAnalysis>(
        `/api/v1/practice/sessions/${session.session_id}/analyze`,
        { method: "POST", body: JSON.stringify({ answers: payload }) },
      );
      clearPracticeReview();
      router.push(`/practice/analysis/${analysis.analysis_id}`);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not submit your answers.");
      setSubmitting(false);
      submitRef.current = false;
    }
  }

  if (loadingEnt) {
    return <p className="px-6 py-16 text-center text-sm text-muted">Loading...</p>;
  }

  if (!entitlement?.pro_active) {
    return (
      <div className="mx-auto max-w-3xl space-y-6 px-6 py-12">
        <div className="glass rounded-[1.75rem] p-8">
          <h1 className="font-serif text-3xl font-normal text-ink">{title}</h1>
          <p className="mt-2 text-sm text-muted">
            Practice is free. Compare your paper answers with the tips for this test, or get Pro to
            have this set marked the same way as the full evaluation.
          </p>
          <Link
            href="/practice"
            className="mt-6 inline-flex rounded-full bg-[#1f3522] px-5 py-2.5 text-sm font-medium text-white transition-colors hover:bg-[#162718]"
          >
            Back to practice
          </Link>
        </div>
        <ProUpgradeCard
          priceInr={entitlement?.pro_price_inr ?? 299}
          title="Get this set analysed"
          onActivated={setEntitlement}
        />
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-4xl space-y-6 px-6 py-10">
      <div className="glass rounded-[1.75rem] p-6 sm:p-8">
        <h1 className="font-serif text-3xl font-normal text-ink">{title}</h1>
        <p className="mt-2 text-sm text-muted">
          Type your answers, or upload a photo or PDF of your handwritten sheet. Number each answer
          the same way as the test ({session.test_type} 1, 2, 3...).
        </p>
        <div className="mt-5 flex flex-wrap items-center gap-3">
          <label className="inline-flex cursor-pointer items-center gap-2 rounded-full border border-white/70 bg-white/60 px-4 py-2 text-sm font-medium text-ink hover:border-ink/30">
            <Upload className="h-4 w-4 text-accent" strokeWidth={1.75} />
            {uploading ? "Reading..." : "Upload answer sheet"}
            <input
              type="file"
              accept="application/pdf,image/*"
              className="sr-only"
              disabled={uploading}
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) void handleUpload(file);
                e.target.value = "";
              }}
            />
          </label>
          <span className="font-mono text-xs text-muted">
            {filled} of {items.length} answered
          </span>
        </div>
        {uploadNote && <p className="mt-3 text-xs text-accent">{uploadNote}</p>}
      </div>

      <ol className="space-y-3">
        {items.map((item) => (
          <li key={item.session_item_id} className="glass rounded-2xl p-4">
            <div className="flex items-start gap-3">
              <span className="mt-0.5 font-mono text-xs font-semibold text-accent">
                {item.sequence_order}
              </span>
              <div className="min-w-0 flex-1">
                <div className="flex items-start gap-3">
                  {session.test_type === "TAT" && item.media_url && (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={item.media_url}
                      alt={`TAT picture ${item.sequence_order}`}
                      className="h-16 w-20 shrink-0 rounded-lg object-cover"
                    />
                  )}
                  <p className="text-sm text-ink">{itemLabel(session.test_type, item)}</p>
                </div>
                <textarea
                  aria-label={`Answer ${item.sequence_order}`}
                  rows={session.test_type === "TAT" || session.test_type === "SDT" ? 6 : 2}
                  value={answers[item.sequence_order] || ""}
                  onChange={(e) =>
                    setAnswers((prev) => ({ ...prev, [item.sequence_order]: e.target.value }))
                  }
                  className="field mt-2 text-sm leading-relaxed"
                />
              </div>
            </div>
          </li>
        ))}
      </ol>

      <div className="glass sticky bottom-3 flex flex-wrap items-center justify-between gap-3 rounded-full px-5 py-3">
        <span className="text-xs text-muted">
          Blank answers are marked as skipped, the same as in the real test.
        </span>
        <button
          type="button"
          onClick={handleSubmit}
          disabled={submitting || uploading}
          className="rounded-full bg-[#1f3522] px-5 py-2.5 text-sm font-medium text-white hover:bg-[#162718] disabled:opacity-60"
        >
          {submitting ? "Submitting..." : "Analyse my answers"}
        </button>
      </div>
      {error && <p className="text-sm text-red-700">{error}</p>}
    </div>
  );
}
