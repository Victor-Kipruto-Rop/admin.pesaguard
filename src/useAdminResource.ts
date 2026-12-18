import { useEffect, useState } from "react";
import { AdminApiError, adminRequest } from "./api";

import { useToastOutcome } from "./ToastNotifications";

export function adminFailure(error: unknown): string {
  if (error instanceof AdminApiError && error.status === 401) return "Your session has expired. Sign in again.";
  if (error instanceof AdminApiError && error.status === 403) return "A verified Super Admin session is required.";
  if (error instanceof AdminApiError && error.status === 404) return "This record is no longer available.";
  return "Data could not be loaded. Try again.";
}
export function useAdminResource<T>(path: string | null, token: string, refresh: number, parse: (raw: unknown) => T) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    setData(null); setError(""); setLoading(!!path);
    if (path) void adminRequest<unknown>(path, token, controller.signal).then(raw => {
      const parsed = parse(raw);
      if (!controller.signal.aborted) setData(parsed);
    }).catch(failure => {
      if (!controller.signal.aborted) setError(adminFailure(failure));
    }).finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [path, token, refresh, retry, parse]);
  useToastOutcome({ error });
  return { data, error, loading, retry: () => setRetry(value => value + 1) };
}
