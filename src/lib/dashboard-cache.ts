"use client";

export interface DashboardReportHistoryItem {
  report_id: string | null;
  evaluation_id: string;
  session_id: string;
  status: string;
  summary: string;
  created_at: string;
}

export interface DashboardHighlight {
  test_type: string;
  color: "green" | "yellow" | "red";
  potential_olqs?: string[];
}

export interface DashboardReportDetail {
  report_id: string;
  summary: string;
  created_at: string;
  booklet_highlights?: DashboardHighlight[];
}

interface CacheEntry<T> {
  data: T;
  fetchedAt: number;
}

const STALE_MS = 60_000; // Treat cached data as fresh for 60s; revalidate silently after.

const reportsCache = new Map<string, CacheEntry<DashboardReportHistoryItem[]>>();
const detailCache = new Map<string, CacheEntry<DashboardReportDetail>>();

export function getCachedReports(userId: string): {
  data: DashboardReportHistoryItem[] | null;
  isStale: boolean;
} {
  const entry = reportsCache.get(userId);
  if (!entry) return { data: null, isStale: true };
  return { data: entry.data, isStale: Date.now() - entry.fetchedAt > STALE_MS };
}

export function setCachedReports(userId: string, data: DashboardReportHistoryItem[]): void {
  reportsCache.set(userId, { data, fetchedAt: Date.now() });
}

export function getCachedReportDetail(reportId: string): {
  data: DashboardReportDetail | null;
  isStale: boolean;
} {
  const entry = detailCache.get(reportId);
  if (!entry) return { data: null, isStale: true };
  return { data: entry.data, isStale: Date.now() - entry.fetchedAt > STALE_MS };
}

export function setCachedReportDetail(reportId: string, data: DashboardReportDetail): void {
  detailCache.set(reportId, { data, fetchedAt: Date.now() });
}

export function clearDashboardCache(): void {
  reportsCache.clear();
  detailCache.clear();
}
