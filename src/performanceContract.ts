export interface PerformanceMetrics {
  as_of: string;
  window_start: string;
  days: number;
  reconciliation: { records: number; average_ms: string | null; maximum_ms: string | null; outcomes: Record<string, number> };
  imports: Record<string, number>;
}

export function parsePerformance(value: unknown): PerformanceMetrics {
  const record = (v: unknown): v is Record<string, unknown> => Boolean(v) && typeof v === "object" && !Array.isArray(v);
  const count = (v: unknown): v is number => typeof v === "number" && Number.isSafeInteger(v) && v >= 0;
  const date = (v: unknown) => typeof v === "string" && Number.isFinite(Date.parse(v));
  const duration = (v: unknown) => v === null || (typeof v === "string" && /^\d+(\.\d{1,3})?$/.test(v));
  const counts = (v: unknown) => record(v) && Object.values(v).every(count);
  if (!record(value) || !date(value.as_of) || !date(value.window_start)
    || !count(value.days) || value.days < 1 || value.days > 90
    || !record(value.reconciliation) || !count(value.reconciliation.records)
    || !duration(value.reconciliation.average_ms) || !duration(value.reconciliation.maximum_ms)
    || !counts(value.reconciliation.outcomes) || !counts(value.imports)) {
    throw new Error("Processing metrics returned an invalid response. Try refreshing this page.");
  }
  return value as unknown as PerformanceMetrics;
}
