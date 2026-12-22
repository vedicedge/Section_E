/**
 * Small fetch wrapper for client components: JSON (or a form with files) in, `{ ok, data } | { ok: false, error }` out.
 * `keepalive` lets a tap made just before leaving the page still reach the server.
 */
export type ApiResult<T> = { ok: true; data: T } | { ok: false; error: string; code: string; status: number };

export async function api<T>(
  url: string,
  body?: unknown,
  method = body === undefined ? 'GET' : 'POST',
  { keepalive = false } = {},
): Promise<ApiResult<T>> {
  const isJson = body !== undefined && !(body instanceof FormData);
  try {
    const res = await fetch(url, {
      method,
      headers: isJson ? { 'Content-Type': 'application/json' } : undefined,
      body: isJson ? JSON.stringify(body) : (body as FormData | undefined),
      cache: 'no-store',
      keepalive,
    });
    const json = await res.json().catch(() => null);
    if (!res.ok) {
      // The host's own size limit can answer before our route does, without our message.
      const fallback = res.status === 413 ? 'That file is too large for the server to accept.' : `Request failed (${res.status}).`;
      return {
        ok: false,
        status: res.status,
        code: json?.error?.code ?? 'error',
        error: json?.error?.message ?? fallback,
      };
    }
    return { ok: true, data: json as T };
  } catch {
    return { ok: false, status: 0, code: 'network', error: 'You seem to be offline. Check your connection and try again.' };
  }
}
