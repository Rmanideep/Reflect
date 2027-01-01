"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";
import { ApiError, apiFetch, getStoredToken, setStoredToken } from "@/lib/api";

export interface AuthUser {
  user_id: string;
  email: string;
  full_name: string;
  gender: string | null;
  attempt_status: string | null;
  target_entry: string | null;
  consent_accepted: boolean;
  email_verified?: boolean;
  pro_active?: boolean;
  avatar_url?: string | null;
}

function readSavedGoogleAvatar(email: string | undefined): string | null {
  if (typeof window === "undefined" || !email) return null;
  return window.localStorage.getItem(`reflect_avatar_${email.toLowerCase()}`);
}

function extractGooglePicture(credential: string): string | null {
  try {
    const part = credential.split(".")[1];
    if (!part) return null;
    const base64 = part.replace(/-/g, "+").replace(/_/g, "/");
    const json = decodeURIComponent(
      atob(base64)
        .split("")
        .map((c) => `%${`00${c.charCodeAt(0).toString(16)}`.slice(-2)}`)
        .join(""),
    );
    const parsed = JSON.parse(json) as { picture?: string };
    return typeof parsed.picture === "string" ? parsed.picture : null;
  } catch {
    return null;
  }
}

interface AuthResponse {
  access_token: string;
  token_type: string;
  user: AuthUser;
  verification_email_sent?: boolean | null;
  dev_code?: string | null;
}

interface SignupPayload {
  email: string;
  password: string;
  full_name: string;
  gender?: string;
  attempt_status?: string;
  target_entry?: string;
  consent_accepted: boolean;
}

interface AuthContextValue {
  user: AuthUser | null;
  loading: boolean;
  login: (email: string, password: string) => Promise<void>;
  signup: (payload: SignupPayload) => Promise<AuthResponse>;
  loginWithGoogle: (credential: string) => Promise<void>;
  logout: () => void;
  refreshUser: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);
const USER_CACHE_KEY = "reflect_user_cache";

function readCachedUser(): AuthUser | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(USER_CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as AuthUser;
    return parsed?.email ? parsed : null;
  } catch {
    return null;
  }
}

function writeCachedUser(next: AuthUser | null): void {
  if (typeof window === "undefined") return;
  if (!next) {
    window.localStorage.removeItem(USER_CACHE_KEY);
    return;
  }
  window.localStorage.setItem(USER_CACHE_KEY, JSON.stringify(next));
}

function rememberUser(next: AuthUser): AuthUser {
  writeCachedUser(next);
  return next;
}

function warmBackend(): void {
  if (typeof window === "undefined") return;
  void fetch("/health", { cache: "no-store", keepalive: true }).catch(() => undefined);
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [loading, setLoading] = useState(true);

  const refreshUser = useCallback(async () => {
    const token = getStoredToken();
    if (!token) {
      writeCachedUser(null);
      setUser(null);
      setLoading(false);
      return;
    }
    try {
      const me = await apiFetch<AuthUser>("/api/v1/auth/me");
      const savedAvatar = me.avatar_url || readSavedGoogleAvatar(me.email);
      setUser(rememberUser({ ...me, avatar_url: savedAvatar }));
    } catch (err) {
      // Only clear the token when the backend explicitly rejects it (401/403),
      // never on transient cold-start/5xx/network errors.
      if (err instanceof ApiError && (err.status === 401 || err.status === 403)) {
        setStoredToken(null);
        writeCachedUser(null);
        setUser(null);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const token = getStoredToken();
    const cached = token ? readCachedUser() : null;
    if (cached) {
      setUser(cached);
      setLoading(false);
    }
    if (token) {
      warmBackend();
    }
    void refreshUser();
    const timer = window.setInterval(() => {
      if (getStoredToken() && document.visibilityState === "visible") warmBackend();
    }, 4 * 60 * 1000);
    return () => window.clearInterval(timer);
  }, [refreshUser]);

  const login = useCallback(async (email: string, password: string) => {
    const res = await apiFetch<AuthResponse>("/api/v1/auth/login", {
      method: "POST",
      body: JSON.stringify({ email, password }),
    });
    setStoredToken(res.access_token);
    const savedAvatar = res.user.avatar_url || readSavedGoogleAvatar(res.user.email);
    setUser(rememberUser({ ...res.user, avatar_url: savedAvatar }));
  }, []);

  const signup = useCallback(async (payload: SignupPayload) => {
    const res = await apiFetch<AuthResponse>("/api/v1/auth/signup", {
      method: "POST",
      body: JSON.stringify(payload),
    });
    setStoredToken(res.access_token);
    setUser(rememberUser(res.user));
    return res;
  }, []);

  const loginWithGoogle = useCallback(async (credential: string) => {
    const picture = extractGooglePicture(credential);
    const res = await apiFetch<AuthResponse>("/api/v1/auth/google", {
      method: "POST",
      body: JSON.stringify({ credential }),
    });
    if (picture && typeof window !== "undefined") {
      window.localStorage.setItem(
        `reflect_avatar_${res.user.email.toLowerCase()}`,
        picture,
      );
    }
    setStoredToken(res.access_token);
    setUser(
      rememberUser({
        ...res.user,
        avatar_url: res.user.avatar_url || picture || readSavedGoogleAvatar(res.user.email),
      }),
    );
  }, []);

  const logout = useCallback(() => {
    setStoredToken(null);
    writeCachedUser(null);
    setUser(null);
  }, []);

  const contextValue = useMemo(
    () => ({ user, loading, login, signup, loginWithGoogle, logout, refreshUser }),
    [user, loading, login, signup, loginWithGoogle, logout, refreshUser],
  );

  return (
    <AuthContext.Provider value={contextValue}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error("useAuth must be used inside AuthProvider");
  }
  return ctx;
}
