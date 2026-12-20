// Same-origin only. The browser calls this app, and Next rewrites /api and /media
// to the Render backend using the server-side BACKEND_INTERNAL_URL. The backend
// URL is never placed in the client bundle.
export const API_BASE = "";

const TOKEN_STORAGE_KEY = "reflect_access_token";

export class ApiError extends Error {
  status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = "ApiError";
    this.status = status;
  }
}

export function getStoredToken(): string | null {
  if (typeof window === "undefined") return null;
  return window.localStorage.getItem(TOKEN_STORAGE_KEY);
}

export function setStoredToken(token: string | null): void {
  if (typeof window === "undefined") return;
  if (token) {
    window.localStorage.setItem(TOKEN_STORAGE_KEY, token);
  } else {
    window.localStorage.removeItem(TOKEN_STORAGE_KEY);
  }
}

export const AUTH_EXPIRED_EVENT = "reflect:auth-expired";

// The free Render instance can take about a minute to wake, so normal calls get headroom.
const DEFAULT_TIMEOUT_MS = 75_000;

type ApiFetchOptions = RequestInit & { timeoutMs?: number };

function errorDetail(data: unknown): string | null {
  if (typeof data !== "object" || data === null || !("detail" in data)) return null;
  const detail = (data as { detail: unknown }).detail;
  if (typeof detail === "string") return detail;
  if (Array.isArray(detail)) {
    const messages = detail
      .map((entry) =>
        typeof entry === "object" && entry !== null && "msg" in entry
          ? String((entry as { msg: unknown }).msg)
          : null,
      )
      .filter(Boolean);
    if (messages.length) return messages.join(" ");
  }
  return null;
}

export async function apiFetch<T>(
  path: string,
  options: ApiFetchOptions = {},
): Promise<T> {
  const { timeoutMs = DEFAULT_TIMEOUT_MS, ...init } = options;
  const token = getStoredToken();
  const headers = new Headers(init.headers);
  if (!headers.has("Content-Type") && init.body) {
    headers.set("Content-Type", "application/json");
  }
  if (token && !headers.has("Authorization")) {
    headers.set("Authorization", `Bearer ${token}`);
  }

  const controller = new AbortController();
  let timedOut = false;
  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, timeoutMs);
  const callerSignal = init.signal;
  const forwardAbort = () => controller.abort();
  if (callerSignal?.aborted) controller.abort();
  callerSignal?.addEventListener("abort", forwardAbort, { once: true });

  let response: Response;
  let text: string;
  try {
    response = await fetch(`${API_BASE}${path}`, {
      ...init,
      headers,
      signal: controller.signal,
    });
    text = response.status === 204 ? "" : await response.text();
  } catch (err) {
    if (timedOut) {
      throw new ApiError(
        "The server is taking too long to respond. Please check your connection and try again.",
        0,
      );
    }
    if (callerSignal?.aborted) throw err;
    throw new ApiError(
      "We couldn't reach Reflect. Check your internet connection and try again.",
      0,
    );
  } finally {
    clearTimeout(timer);
    callerSignal?.removeEventListener("abort", forwardAbort);
  }

  if (response.status === 204) {
    return undefined as T;
  }

  let data: unknown = null;
  if (text) {
    try {
      data = JSON.parse(text);
    } catch {
      data = text;
    }
  }

  if (!response.ok) {
    if (response.status === 401 && token && typeof window !== "undefined") {
      setStoredToken(null);
      window.dispatchEvent(new Event(AUTH_EXPIRED_EVENT));
    }
    const detail =
      errorDetail(data) ??
      (response.status === 401
        ? "Your session has expired. Please sign in again."
        : response.status >= 502 && response.status <= 504
          ? "The server is waking up or busy. Please try again in a moment."
          : `Something went wrong (error ${response.status}). Please try again.`);
    throw new ApiError(detail, response.status);
  }

  return data as T;
}
