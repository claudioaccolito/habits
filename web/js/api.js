// Thin fetch wrapper. Every request stays on the app's own origin.

export class ApiError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}

export async function api(method, path, body, { raw = false } = {}) {
  const opts = {
    method,
    credentials: 'same-origin',
    headers: { 'X-Habits': '1' },
    cache: 'no-store',
  };
  if (body !== undefined) {
    if (raw) opts.body = body;
    else { opts.body = JSON.stringify(body); opts.headers['Content-Type'] = 'application/json'; }
  }
  let res;
  try {
    res = await fetch(path, opts);
  } catch {
    throw new ApiError(0, 'offline');
  }
  let data = null;
  const ct = res.headers.get('Content-Type') || '';
  if (ct.includes('json')) data = await res.json().catch(() => null);
  if (!res.ok) {
    const err = new ApiError(res.status, (data && data.error) || res.statusText);
    if (res.status === 401 && !path.startsWith('/api/auth/')) dispatchEvent(new CustomEvent('habits:unauthorized'));
    throw err;
  }
  return data;
}

export const get = (p) => api('GET', p);
export const post = (p, b = {}) => api('POST', p, b);
export const del = (p) => api('DELETE', p);
