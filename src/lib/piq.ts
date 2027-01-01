export interface PiqSnapshot {
  piq_file_name?: string | null;
  education_summary?: string | null;
  activities_and_sports?: string | null;
  responsibilities_held?: string | null;
  achievements?: string | null;
}

export function isPiqReady(piq: PiqSnapshot | null | undefined): boolean {
  if (!piq) return false;
  return Boolean(
    piq.piq_file_name?.trim() ||
      piq.education_summary?.trim() ||
      piq.activities_and_sports?.trim() ||
      piq.responsibilities_held?.trim() ||
      piq.achievements?.trim(),
  );
}
