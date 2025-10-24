// apps/web/src/lib/api.ts
const BASE =
  process.env.NEXT_PUBLIC_SERVER_URL?.replace(/\/+$/, '') || 'http://localhost:4000';

type Json = any;

async function request(path: string, init?: RequestInit): Promise<Json> {
  const url = `${BASE}${path}`;
  const res = await fetch(url, {
    ...init,
    headers: {
      'Content-Type': 'application/json',
      ...(init?.headers || {}),
    },
  });

  // Make sure we only ever try to parse JSON; otherwise show a helpful error.
  const contentType = res.headers.get('content-type') || '';
  if (!contentType.includes('application/json')) {
    const text = await res.text().catch(() => '');
    // Common cause: hit Next.js instead of the Express API
    throw new Error(
      `Unexpected non-JSON response from ${url}. ` +
        `Is the server running at ${BASE}? (status ${res.status})`
    );
  }

  const data = await res.json().catch(() => ({} as Json));
  // Our server always returns { ok: boolean, ... } on error paths
  if (!res.ok || data?.ok === false) {
    throw new Error(data?.error || `Request failed (${res.status})`);
  }
  return data;
}

export function get<T = Json>(path: string): Promise<T> {
  return request(path);
}

export function post<T = Json>(path: string, body?: any): Promise<T> {
  return request(path, { method: 'POST', body: JSON.stringify(body ?? {}) });
}
