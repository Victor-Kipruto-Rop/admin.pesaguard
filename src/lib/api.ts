const API_BASE = (import.meta.env.VITE_ADMIN_API_BASE_URL || "").replace(/\/$/, "");

export function adminApiUrl(path: string) {
  return API_BASE && path.startsWith("/api/v1/") ? API_BASE + path : "";
}

export type ApiResult<T> = { data: T | null; error: string | null; configured: boolean; status?: number; code?: string };

export async function adminRequest<T>(path: string, init: RequestInit = {}): Promise<ApiResult<T>> {
  if (!API_BASE) return { data: null, error: "Admin API is not configured.", configured: false };
  try {
    const response = await fetch(`${API_BASE}${path.startsWith("/") ? path : `/${path}`}`, {
      ...init,
      credentials: "include",
      headers: { Accept: "application/json", ...(init.body ? { "Content-Type": "application/json" } : {}), ...init.headers },
    });
    if (response.status === 204) return { data: null, error: null, configured: true, status: response.status };
    const payload = await response.json().catch(() => null);
    if (!response.ok) return { data: null, error: typeof payload?.message === "string" ? payload.message : typeof payload?.detail === "string" ? payload.detail : `Request failed (${response.status})`, code: typeof payload?.error === "string" ? payload.error : undefined, status: response.status, configured: true };
    return { data: payload as T, error: null, configured: true };
  } catch {
    return { data: null, error: "Unable to reach the PesaGuard admin API.", configured: true };
  }
}

export const adminApi = {
  health: () => adminRequest<Record<string, unknown>>("/livez"),
  overview: () => adminRequest<Record<string, unknown>>("/api/v1/admin/overview"),
  list: (resource: string, query = "") => adminRequest<{ items?: unknown[]; total?: number }>(`/api/v1/admin/${resource}${query}`),
};
