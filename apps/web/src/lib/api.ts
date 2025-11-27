// apps/web/src/lib/api.ts
/* API helpers used across the app */

export type PublicCard = {
  id?: string;
  shape: string;           // 'star' | 'circle' | 'square' | 'triangle' | 'plus' | others from engine
  value: number | string;  // engine can send number or string
};

/** Base URL of the API (no trailing slash). Example: https://cardclash.site */
const API_BASE = (process.env.NEXT_PUBLIC_API_BASE || '').replace(/\/+$/, '');

/** Build an absolute URL to our backend */
function url(path: string) {
  const p = path.startsWith('/') ? path : `/${path}`;
  return `${API_BASE}${p}`;
}

/** Parse response as JSON if possible, otherwise return text */
async function parseMaybeJson(res: Response) {
  const ct = res.headers.get('content-type') || '';
  const isJson = ct.includes('application/json');
  const body = await res.text();
  try {
    return isJson ? JSON.parse(body) : JSON.parse(body);
  } catch {
    // Not JSON – return plain text so callers can show a helpful message
    return body;
  }
}

/** Throw helpful errors (avoids “Unexpected token '<' …”) */
function throwHttp(path: string, res: Response, body: any): never {
  const snippet =
    typeof body === 'string' ? body.slice(0, 300) : JSON.stringify(body).slice(0, 300);
  const detail = snippet.replace(/\s+/g, ' ').trim();
  const msg = `HTTP ${res.status} ${res.statusText} @ ${path} — ${detail || 'No body'}`;
  const err = new Error(msg);
  // @ts-expect-error attach debug bits
  err.status = res.status;
  // @ts-expect-error
  err.body = body;
  throw err;
}

export async function get<T = any>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url(path), {
    method: 'GET',
    ...init,
  });
  const body = await parseMaybeJson(res);
  if (!res.ok) throwHttp(path, res, body);
  return body as T;
}

export async function post<T = any>(
  path: string,
  data?: any,
  init?: RequestInit,
): Promise<T> {
  const res = await fetch(url(path), {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      ...(init?.headers || {}),
    },
    body: data !== undefined ? JSON.stringify(data) : undefined,
    ...init,
  });
  const body = await parseMaybeJson(res);
  if (!res.ok) throwHttp(path, res, body);
  return body as T;
}

/** Convenience: small delay */
export const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Re-export the base for debugging */
export const API_BASE_URL = API_BASE;
