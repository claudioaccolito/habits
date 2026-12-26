// Local-first state: every change is applied instantly. Without a server it is
// written to this browser's database; with one it is cached on the device and
// synced through an outbox (works offline too).
import { api, ApiError } from './api.js';
import { LOCAL } from './mode.js';
import * as db from './localdb.js';
import { debounce } from './util.js';

export const COLLECTIONS = ['identities', 'habits', 'checkins', 'scorecard', 'reviews', 'pacts', 'settings'];
const CACHE_KEY = 'habits.cache.v1';
const OUTBOX_KEY = 'habits.outbox.v1';

export const state = Object.fromEntries(COLLECTIONS.map((c) => [c, {}]));
export const sync = { status: 'idle', lastSync: null, pending: 0 };

let outbox = [];
const listeners = new Set();

export function subscribe(fn) { listeners.add(fn); return () => listeners.delete(fn); }
function emit(kind) { listeners.forEach((fn) => fn(kind)); }

function persistLocal() {
  if (LOCAL) return; // the database already has it
  try {
    localStorage.setItem(CACHE_KEY, JSON.stringify(state));
    localStorage.setItem(OUTBOX_KEY, JSON.stringify(outbox));
  } catch { /* storage full or disabled: the server copy is the source of truth */ }
}
const persistSoon = debounce(persistLocal, 250);

function applyServer(collections) {
  for (const c of COLLECTIONS) state[c] = { ...(collections?.[c] || {}) };
  // Re-apply anything not yet acknowledged by the server.
  for (const op of outbox) {
    if (op.op === 'put') state[op.col][op.id] = op.doc;
    else delete state[op.col][op.id];
  }
}

/** Load cached state immediately (fast start, offline) and then the server's. */
export async function load() {
  if (LOCAL) {
    applyServer(await db.readAll());
    if (Object.keys(state.habits).length) keepStorage();
    emit('load');
    return;
  }
  try {
    const cached = JSON.parse(localStorage.getItem(CACHE_KEY) || 'null');
    outbox = JSON.parse(localStorage.getItem(OUTBOX_KEY) || '[]');
    if (cached) for (const c of COLLECTIONS) state[c] = cached[c] || {};
  } catch { outbox = []; }
  sync.pending = outbox.length;
  try {
    await flush();
    await refresh();
  } catch (e) {
    if (e instanceof ApiError && e.status === 401) throw e;
    sync.status = 'offline';
  }
  emit('load');
}

export async function refresh() {
  if (outbox.length) return; // never overwrite local edits that have not synced yet
  const data = LOCAL ? { collections: await db.readAll() } : await api('GET', '/api/state');
  applyServer(data.collections);
  sync.status = 'ok';
  sync.lastSync = new Date();
  persistLocal();
  emit('refresh');
}

export function put(col, doc) {
  doc = { ...doc, updatedAt: new Date().toISOString() };
  state[col][doc.id] = doc;
  if (LOCAL && col === 'habits') keepStorage();
  queue({ op: 'put', col, id: doc.id, doc });
  return doc;
}

export function remove(col, id) {
  delete state[col][id];
  queue({ op: 'del', col, id });
}

/** Apply several changes as one atomic batch. */
export function batch(fn) {
  batching = true;
  try { fn(); } finally { batching = false; emit('change'); save(); }
}
let batching = false;

function queue(op) {
  // Collapse repeated writes to the same document.
  outbox = outbox.filter((o) => !(o.col === op.col && o.id === op.id));
  outbox.push(op);
  sync.pending = outbox.length;
  if (!batching) { emit('change'); save(); }
}

let flushing = null;
let retryDelay = 2000;
let retryTimer = null;
const flushSoon = debounce(() => flush().catch(() => {}), 300);

function save() {
  // No server: write at once, so closing the app right after a tap loses nothing.
  if (LOCAL) flush().catch(() => {});
  else { flushSoon(); persistSoon(); }
}

async function flushLocal() {
  while (outbox.length) {
    const sending = outbox;
    try {
      await db.write(sending);
    } catch (e) {
      sync.status = 'error';
      emit('sync');
      throw e;
    }
    const sent = new Set(sending);
    outbox = outbox.filter((o) => !sent.has(o));
    sync.pending = outbox.length;
  }
  if (sync.status === 'error') { sync.status = 'idle'; emit('sync'); }
}

/** Ask the browser not to evict the data when space runs low. */
let asked = false;
function keepStorage() {
  if (asked) return;
  asked = true;
  navigator.storage?.persist?.().catch(() => {});
}

/** Serverless mode: swap all data for another set ({} erases everything). */
export async function replaceLocal(collections) {
  await flush().catch(() => {});
  await db.replaceAll(collections);
  outbox = [];
  sync.pending = 0;
  applyServer(collections);
}

export async function flush() {
  if (flushing) return flushing;
  if (!outbox.length) return;
  if (LOCAL) {
    flushing = flushLocal().finally(() => { flushing = null; });
    return flushing;
  }
  const sending = outbox.slice(0, 2000);
  flushing = (async () => {
    try {
      sync.status = 'syncing';
      emit('sync');
      await api('POST', '/api/batch', { ops: sending });
      const sent = new Set(sending);
      outbox = outbox.filter((o) => !sent.has(o));
      sync.pending = outbox.length;
      sync.status = 'ok';
      sync.lastSync = new Date();
      retryDelay = 2000;
      persistLocal();
      emit('sync');
      if (outbox.length) flushSoon();
    } catch (e) {
      if (e instanceof ApiError && e.status === 400) {
        // The server refused these ops for good: drop them rather than retry forever.
        console.error('Sync rejected', e.message);
        const sent = new Set(sending);
        outbox = outbox.filter((o) => !sent.has(o));
        sync.pending = outbox.length;
        persistLocal();
      }
      sync.status = e instanceof ApiError && e.status === 401 ? 'auth' : 'offline';
      emit('sync');
      clearTimeout(retryTimer);
      if (sync.status === 'offline') {
        retryTimer = setTimeout(() => flush().catch(() => {}), retryDelay);
        retryDelay = Math.min(retryDelay * 2, 60000);
      }
      throw e;
    } finally {
      flushing = null;
    }
  })();
  return flushing;
}

export function hasPending() { return outbox.length > 0; }

/**
 * The session is no longer valid (expired, or revoked from another device):
 * drop the local copy of the data. Only edits that have not reached the server
 * yet are kept, so they can be sent after the next login.
 */
export function forgetCache() {
  localStorage.removeItem(CACHE_KEY);
  for (const c of COLLECTIONS) state[c] = {};
}

/** Forget everything stored on this device (used on logout). */
export function clearLocal() {
  localStorage.removeItem(CACHE_KEY);
  localStorage.removeItem(OUTBOX_KEY);
  outbox = [];
  for (const c of COLLECTIONS) state[c] = {};
}

if (LOCAL) {
  db.onOtherTab(() => flush().then(refresh).catch(() => {}));
} else {
  addEventListener('online', () => flush().then(refresh).catch(() => {}));
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') flush().then(refresh).catch(() => {});
  });
}

// ---- convenience accessors ----
export const settings = () => state.settings.main || { id: 'main' };
export function saveSettings(patch) { return put('settings', { ...settings(), ...patch, id: 'main' }); }
