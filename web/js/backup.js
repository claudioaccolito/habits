// Backups made by the browser, for serverless mode. Same file format as the
// server's, so data can move from one to the other in either direction.
import { COLLECTIONS, state, settings, saveSettings, replaceLocal } from './store.js';
import { download, todayKey, daysBetween } from './util.js';

const ID = /^[A-Za-z0-9_:-]{1,80}$/;
const MAX_DOC = 256 * 1024;
const fileName = (prefix) => `${prefix}-${todayKey()}.json`;
const dump = () => JSON.stringify({ schema: 1, rev: 0, updatedAt: new Date().toISOString(), collections: state });

/** Returns false if the person closed the share sheet without saving. */
export async function exportBackup() {
  const name = fileName('habits-backup');
  const file = new File([dump()], name, { type: 'application/json' });
  // Phones: the share sheet can save to Files. Elsewhere: a normal download.
  if (matchMedia('(pointer: coarse)').matches && navigator.canShare?.({ files: [file] })) {
    try { await navigator.share({ files: [file] }); } catch (e) {
      if (e.name === 'AbortError') return false;
      download(name, file);
    }
  } else download(name, file);
  saveSettings({ lastBackup: todayKey() });
  return true;
}

/** Checks a backup with the same rules as the server. Throws if it isn't valid. */
export function parseBackup(text) {
  const data = JSON.parse(text);
  const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
  if (!isObj(data) || !isObj(data.collections)) throw new Error('not a Habits backup');
  const out = {};
  for (const c of COLLECTIONS) {
    const docs = data.collections[c] ?? {};
    if (!isObj(docs)) throw new Error(`invalid collection ${c}`);
    out[c] = {};
    for (const [id, doc] of Object.entries(docs)) {
      if (!ID.test(id) || id === '__proto__' || !isObj(doc) || JSON.stringify(doc).length > MAX_DOC) throw new Error(`invalid document in ${c}`);
      out[c][id] = doc;
    }
  }
  return out;
}

export async function importBackup(text) {
  const next = parseBackup(text);
  // Keep a way back: save what is here now before replacing it.
  if (Object.keys(state.habits).length) download(fileName('habits-before-import'), dump(), 'application/json');
  await replaceLocal(next);
}

/** Remind once a month, once there is something worth keeping. */
export function backupDue() {
  const s = settings();
  const today = todayKey();
  if (Object.keys(state.checkins).length < 10) return false;
  if (s.backupSnooze && s.backupSnooze > today) return false;
  return !s.lastBackup || daysBetween(s.lastBackup, today) >= 30;
}
