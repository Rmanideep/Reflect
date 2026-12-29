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

// The backend stores UTC timestamps; some come back without an offset.
export function parseServerDate(value: string): Date {
  const hasZone = /(?:Z|[+-]\d{2}:?\d{2})$/i.test(value);
  return new Date(hasZone ? value : `${value}Z`);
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

export async function apiFetch<T>(
  path: string,
  options: RequestInit = {},
): Promise<T> {
  const token = getStoredToken();
  const headers = new Headers(options.headers);
  if (!headers.has("Content-Type") && options.body) {
    headers.set("Content-Type", "application/json");
  }
  if (token && !headers.has("Authorization")) {
    headers.set("Authorization", `Bearer ${token}`);
  }

  let response: Response;
  try {
    response = await fetch(`${API_BASE}${path}`, {
      ...options,
      headers,
    });
  } catch {
    throw new ApiError(
      "Unable to reach the Reflect backend. Ensure the API rewrite is configured.",
      0,
    );
  }

  if (response.status === 204) {
    return undefined as T;
  }

  const text = await response.text();
  let data: unknown = null;
  if (text) {
    try {
      data = JSON.parse(text);
    } catch {
      data = text;
    }
  }

  if (!response.ok) {
    const detail =
      typeof data === "object" &&
      data !== null &&
      "detail" in data &&
      typeof (data as { detail: unknown }).detail === "string"
        ? (data as { detail: string }).detail
        : `Request failed with status ${response.status}`;
    throw new ApiError(detail, response.status);
  }

  return data as T;
}

/**
 * Downloads an authenticated PDF. Without `filename`, the server's
 * Content-Disposition name is used.
 */
const _PDF_BLOB_CACHE = new Map<string, { blob: Blob; filename: string; token: string }>();
const _PDF_BLOB_CACHE_MAX = 20;

export async function downloadPdf(
  path: string,
  filename?: string,
  failureLabel = "Download failed",
): Promise<void> {
  const token = getStoredToken() || "";
  const triggerDownload = (blob: Blob, name: string) => {
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = name;
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
  };

  const cached = _PDF_BLOB_CACHE.get(path);
  if (cached && cached.token === token) {
    triggerDownload(cached.blob, filename || cached.filename);
    return;
  }

  const response = await fetch(`${API_BASE}${path}`, {
    headers: token ? { Authorization: `Bearer ${token}` } : undefined,
  });
  if (!response.ok) {
    const body = await response.json().catch(() => null);
    const detail = typeof body?.detail === "string" ? body.detail : `${failureLabel} (${response.status})`;
    throw new ApiError(detail, response.status);
  }
  const disposition = response.headers.get("Content-Disposition") || "";
  const name = filename || /filename="([^"]+)"/.exec(disposition)?.[1] || "reflect.pdf";
  const blob = await response.blob();
  if (token) {
    _PDF_BLOB_CACHE.set(path, { blob, filename: name, token });
    while (_PDF_BLOB_CACHE.size > _PDF_BLOB_CACHE_MAX) {
      const oldest = _PDF_BLOB_CACHE.keys().next().value;
      if (!oldest) break;
      _PDF_BLOB_CACHE.delete(oldest);
    }
  }
  triggerDownload(blob, name);
}
