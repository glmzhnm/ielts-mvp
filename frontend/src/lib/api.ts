// Тонкий клиент к бэкенду. Токен сессии лежит в localStorage (работает и в вебе, и в Mini App).

const TOKEN_KEY = "ielts_token";

export function getToken(): string | null {
  if (typeof window === "undefined") return null;
  return localStorage.getItem(TOKEN_KEY);
}

export function setToken(token: string | null) {
  if (token) localStorage.setItem(TOKEN_KEY, token);
  else localStorage.removeItem(TOKEN_KEY);
}

export class ApiError extends Error {
  constructor(public status: number, public detail: unknown) {
    super(`API ${status}`);
  }
}

async function handle<T>(r: Response): Promise<T> {
  if (!r.ok) {
    let detail: unknown = null;
    try {
      detail = (await r.json()).detail;
    } catch {}
    throw new ApiError(r.status, detail);
  }
  return (await r.json()) as T;
}

function authHeaders(extra?: Record<string, string>, token?: string | null): Record<string, string> {
  const tok = token ?? getToken();
  return { ...(extra ?? {}), ...(tok ? { Authorization: `Bearer ${tok}` } : {}) };
}

export async function api<T>(path: string, init?: { method?: string; body?: unknown; token?: string | null }): Promise<T> {
  const r = await fetch(path, {
    method: init?.method ?? (init?.body !== undefined ? "POST" : "GET"),
    headers: authHeaders(init?.body !== undefined ? { "Content-Type": "application/json" } : undefined, init?.token),
    body: init?.body !== undefined ? JSON.stringify(init.body) : undefined,
  });
  return handle<T>(r);
}

export async function apiUpload<T>(path: string, form: FormData): Promise<T> {
  const r = await fetch(path, { method: "POST", headers: authHeaders(), body: form });
  return handle<T>(r);
}
