import { apiFetch } from "@/lib/api";

export type BatteryProgressPayload = {
  timed: boolean;
  entries: Record<string, string>;
  active_route: string | null;
  updated_at: string;
};

const EVAL_KEY_PREFIX = "reflect_";

export function collectEvaluationStorageEntries(): Record<string, string> {
  if (typeof window === "undefined") return {};
  const entries: Record<string, string> = {};
  for (let i = 0; i < window.localStorage.length; i += 1) {
    const key = window.localStorage.key(i);
    if (!key || !key.startsWith(EVAL_KEY_PREFIX)) continue;
    const value = window.localStorage.getItem(key);
    if (value !== null) entries[key] = value;
  }
  return entries;
}

export function applyEvaluationStorageEntries(entries: Record<string, string>): void {
  if (typeof window === "undefined") return;
  for (const [key, value] of Object.entries(entries)) {
    if (key.startsWith(EVAL_KEY_PREFIX) && typeof value === "string") {
      window.localStorage.setItem(key, value);
    }
  }
}

export async function fetchServerBatteryProgress(): Promise<BatteryProgressPayload | null> {
  try {
    return await apiFetch<BatteryProgressPayload | null>("/api/v1/evaluations/battery/progress");
  } catch {
    return null;
  }
}

export async function pushBatteryProgressToServer(timed: boolean): Promise<void> {
  const entries = collectEvaluationStorageEntries();
  if (Object.keys(entries).length === 0) return;
  await apiFetch<BatteryProgressPayload>("/api/v1/evaluations/battery/progress", {
    method: "PUT",
    body: JSON.stringify({ timed, entries }),
  });
}

export async function abandonServerBatteryProgress(): Promise<void> {
  await apiFetch<void>("/api/v1/evaluations/battery/progress", { method: "DELETE" });
}

/** Restore server snapshot when local progress is missing (refresh / new device). */
export async function hydrateEvaluationFromServer(timed: boolean): Promise<string | null> {
  const remote = await fetchServerBatteryProgress();
  if (!remote?.entries || Object.keys(remote.entries).length === 0) {
    return null;
  }
  const local = collectEvaluationStorageEntries();
  if (Object.keys(local).length === 0) {
    applyEvaluationStorageEntries(remote.entries);
    return remote.active_route;
  }
  const remoteAt = Date.parse(remote.updated_at);
  if (!Number.isNaN(remoteAt)) {
    applyEvaluationStorageEntries(remote.entries);
    return remote.active_route;
  }
  await pushBatteryProgressToServer(timed);
  return local["reflect_eval_active_route"] ?? null;
}

export async function syncSessionAnswersToServer(
  sessionId: string,
  answers: Record<string, string>,
): Promise<void> {
  const tasks = Object.entries(answers)
    .map(([sessionItemId, text]) => ({ sessionItemId, text: text.trim() }))
    .filter((row) => row.text.length > 0)
    .map((row) =>
      apiFetch(`/api/v1/test-engine/sessions/${sessionId}/responses`, {
        method: "POST",
        body: JSON.stringify({
          session_item_id: row.sessionItemId,
          response_text: row.text,
        }),
      }).catch(() => undefined),
    );
  await Promise.all(tasks);
}