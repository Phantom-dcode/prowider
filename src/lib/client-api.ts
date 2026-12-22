// Small fetch helper for client components. Returns a discriminated result instead of throwing,
// so every screen can show a clear success or error message.
export type ApiResult<T> =
  | { ok: true; data: T; status: number }
  | { ok: false; status: number; code: string; message: string; details?: unknown };

export async function apiFetch<T>(url: string, init?: RequestInit): Promise<ApiResult<T>> {
  try {
    const res = await fetch(url, {
      ...init,
      credentials: "same-origin",
      headers: { "Content-Type": "application/json", ...(init?.headers ?? {}) },
      cache: "no-store",
    });
    const json = await res.json().catch(() => null);
    if (res.ok && json?.ok) return { ok: true, data: json.data as T, status: res.status };
    return {
      ok: false,
      status: res.status,
      code: json?.error?.code ?? "REQUEST_FAILED",
      message: json?.error?.message ?? `Request failed (${res.status})`,
      details: json?.error?.details,
    };
  } catch {
    return { ok: false, status: 0, code: "NETWORK_ERROR", message: "Network error. Check your connection and try again." };
  }
}
