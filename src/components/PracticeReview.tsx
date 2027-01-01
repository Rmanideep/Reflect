"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Upload } from "lucide-react";
import { ProUpgradeCard } from "@/components/ProUpgradeCard";
import { API_BASE, ApiError, apiFetch, getStoredToken } from "@/lib/api";
import { PracticeAnalysis, TEST_SLUGS } from "@/lib/practice";
import { BillingEntitlement } from "@/lib/razorpay";

interface ReviewSessionItem {
  session_item_id: string;
  sequence_order: number;
  prompt_text: string | null;
  media_url: string | null;
}

interface ReviewSession {
  session_id: string;
  test_type: "TAT" | "WAT" | "SRT" | "SDT";
  items: ReviewSessionItem[];
}

const PAGE_MARKER = /^---\s*page\s+\d+\s*---$/i;
const NUMBERED_LINE =
  /^\s*(?:(?:q(?:uestion)?|srt|item|ans(?:wer)?|no)\s*[.:)\-]?\s*)?0*(\d{1,2})\s*(?:[.):\-]|[.:])\s*(.*)$/i;
const NUMBERED_SPACE = /^\s*(0\d{1,2}|\d{1,2})\s+([A-Z"'].*)$/;

const SELF_REVIEW: Record<ReviewSession["test_type"], string[]> = {
  TAT: [
    "Who is the hero, and what practical action did they take?",
    "Did the story show initiative, and how did it end?",
  ],
  WAT: [
    "Is this your first natural thought?",
    "Does the sentence show a practical or positive response?",
  ],
  SRT: [
    "Did you take responsibility for the situation?",
    "Is the action practical, complete, and timely?",
  ],
  SDT: [
    "Did you give a specific example from your life?",
    "Would a parent, teacher, or friend recognise this description?",
  ],
};

function joinAnswerLines(lines: string[]): string {
  const paragraphs: string[] = [];
  let current: string[] = [];
  for (const line of lines) {
    if (!line.trim()) {
      if (current.length) {
        paragraphs.push(current.join(" ").trim());
        current = [];
      }
      continue;
    }
    current.push(line.trim());
  }
  if (current.length) paragraphs.push(current.join(" ").trim());
  return paragraphs.filter(Boolean).join("\n\n");
}

function parseNumberedText(text: string, max: number): Record<number, string> {
  const buffers: Record<number, string[]> = {};
  let current: number | null = null;
  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (PAGE_MARKER.test(line)) continue;
    const punctuated: RegExpExecArray | null = NUMBERED_LINE.exec(rawLine);
    let spaced: RegExpExecArray | null = null;
    if (!punctuated && (current !== null || /^0*1\b/.test(line))) {
      spaced = NUMBERED_SPACE.exec(rawLine);
    }
    const match: RegExpExecArray | null = punctuated || spaced;
    const n = match ? Number(match[1]) : NaN;
    const spacedStartsNew =
      Boolean(spaced) &&
      n >= 1 &&
      n <= max &&
      (current === null ||
        /^0\d/.test(line) ||
        (n === current + 1 && joinAnswerLines(buffers[current] || []).length <= 80));
    if (punctuated && n >= 1 && n <= max) {
      current = n;
      buffers[n] = match?.[2]?.trim() ? [match[2].trim()] : [];
    } else if (spacedStartsNew) {
      current = n;
      buffers[n] = match?.[2]?.trim() ? [match[2].trim()] : [];
    } else if (current !== null) {
      if (!line) {
        if (buffers[current]?.length && buffers[current][buffers[current].length - 1] !== "") {
          buffers[current].push("");
        }
        continue;
      }
      buffers[current] = [...(buffers[current] || []), line];
    }
  }
  const out: Record<number, string> = {};
  for (const [key, lines] of Object.entries(buffers)) {
    out[Number(key)] = joinAnswerLines(lines);
  }
  return out;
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
      .then(setEntitlement)
      .catch(() => setEntitlement(null))
      .finally(() => setLoadingEnt(false));
  }, []);

  const items = useMemo(
    () => [...session.items].sort((a, b) => a.sequence_order - b.sequence_order),
    [session.items],
  );
  const filled = items.filter((i) => (answers[i.sequence_order] || "").trim()).length;
  const title = `${session.test_type}${setNumber ? ` Set ${setNumber}` : ""} complete`;
  const slug = TEST_SLUGS[session.test_type];
  const nextSetHref =
    slug && setNumber ? `/tests/${slug}?mode=practice&set=${setNumber + 1}` : "/practice";
  const isPro = Boolean(entitlement?.pro_active);

  function mergeAnswers(next: Record<number, string>) {
    const count = Object.values(next).filter((v) => v.trim()).length;
    const numbered = Object.keys(next).length;
    setAnswers((prev) => ({ ...prev, ...next }));
    setUploadNote(
      count
        ? `Filled ${count} answers from your sheet. Blank numbers were kept blank. Check them before you submit.`
        : numbered
          ? "Sheet read. Blank numbers were kept blank."
          : "No numbered answers were found. Type them in, or try a clearer scan.",
    );
  }

  async function handleSheet(file: File) {
    const token = getStoredToken();
    const form = new FormData();
    form.append("file", file);
    form.append("test_type", session.test_type);
    const res = await fetch(`${API_BASE}/api/v1/ocr/extract`, {
      method: "POST",
      headers: token ? { Authorization: `Bearer ${token}` } : {},
      body: form,
    });
    if (!res.ok) {
      const body = await res.json().catch(() => ({}));
      throw new Error(
        (typeof body.detail === "string" && body.detail) ||
          "Could not read that answer sheet.",
      );
    }
    const data = (await res.json()) as { extracted_text: string };
    mergeAnswers(parseNumberedText(data.extracted_text || "", items.length));
  }

  async function handleUpload(file: File) {
    setUploading(true);
    setError(null);
    setUploadNote("Reading your answer sheet...");
    try {
      await handleSheet(file);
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

  return (
    <div className="mx-auto max-w-4xl space-y-6 px-6 py-10">
      <div className="glass rounded-[1.75rem] p-6 sm:p-8">
        <h1 className="font-serif text-3xl font-normal text-ink">{title}</h1>
        <p className="mt-2 text-sm text-muted">
          {isPro
            ? "Type your answers, or upload a photo or PDF of your handwritten sheet. Number the booklet first. If a number is left blank, keep it blank."
            : "Practice is free. Read each answer, check it against the prompts below, then take the next set. Pro marks this set the same way as the full evaluation."}
        </p>
        <div className="mt-5 flex flex-wrap items-center gap-3">
          <label className="inline-flex cursor-pointer items-center gap-2 rounded-full border border-white/70 bg-white/60 px-4 py-2 text-sm font-medium text-ink hover:border-ink/30">
            <Upload className="h-4 w-4 text-accent" strokeWidth={1.75} />
            {uploading ? "Reading..." : "Upload answer sheet"}
            <input
              type="file"
              accept="application/pdf,.pdf,image/*"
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
                {!isPro && (
                  <ul className="mt-2 space-y-1 text-xs leading-relaxed text-muted">
                    {SELF_REVIEW[session.test_type].map((prompt) => (
                      <li key={prompt}>{prompt}</li>
                    ))}
                  </ul>
                )}
              </div>
            </div>
          </li>
        ))}
      </ol>

      <div className="glass sticky bottom-3 flex flex-wrap items-center justify-between gap-3 rounded-full px-5 py-3">
        <span className="text-xs text-muted">
          {isPro
            ? "Blank answers are marked as skipped, the same as in the real test."
            : "Use these prompts to rewrite weak answers before the next set."}
        </span>
        <div className="flex flex-wrap gap-2">
          {setNumber ? (
            <Link
              href={nextSetHref}
              className="rounded-full border border-white/70 bg-white/60 px-4 py-2.5 text-sm font-medium text-ink hover:border-ink/30"
            >
              Next set
            </Link>
          ) : (
            <Link
              href="/practice"
              className="rounded-full border border-white/70 bg-white/60 px-4 py-2.5 text-sm font-medium text-ink hover:border-ink/30"
            >
              Back to practice
            </Link>
          )}
          {isPro && (
            <button
              type="button"
              onClick={handleSubmit}
              disabled={submitting || uploading}
              className="rounded-full bg-[#1f3522] px-5 py-2.5 text-sm font-medium text-white hover:bg-[#162718] disabled:opacity-60"
            >
              {submitting ? "Submitting..." : "Analyse my answers"}
            </button>
          )}
        </div>
      </div>
      {error && <p className="text-sm text-red-700">{error}</p>}

      {!isPro && (
        <ProUpgradeCard
          priceInr={entitlement?.pro_price_inr ?? 299}
          title="Take Pro only if you need feedback"
          onActivated={setEntitlement}
        />
      )}
    </div>
  );
}
