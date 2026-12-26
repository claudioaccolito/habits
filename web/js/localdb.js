// Serverless mode: documents live in this browser's IndexedDB, one record per
// document, so two open tabs never overwrite each other's changes.
const DB = 'habits';
const DOCS = 'docs';

const wrap = (req) => new Promise((res, rej) => { req.onsuccess = () => res(req.result); req.onerror = () => rej(req.error); });
const finished = (tx) => new Promise((res, rej) => {
  tx.oncomplete = () => res();
  tx.onerror = tx.onabort = () => rej(tx.error || new Error('storage error'));
});

let opening = null;
function open() {
  opening ||= new Promise((res, rej) => {
    const req = indexedDB.open(DB, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(DOCS, { keyPath: ['col', 'id'] });
    req.onsuccess = () => {
      const db = req.result;
      // Let other tabs upgrade, and reopen if the browser drops the connection.
      db.onversionchange = () => { db.close(); opening = null; };
      db.onclose = () => { opening = null; };
      res(db);
    };
    req.onerror = () => rej(req.error);
  }).catch((e) => { opening = null; throw e; });
  return opening;
}

const channel = 'BroadcastChannel' in globalThis ? new BroadcastChannel('habits') : null;
/** Called when another tab changes the data. */
export function onOtherTab(fn) { if (channel) channel.onmessage = fn; }

const plain = (doc) => JSON.parse(JSON.stringify(doc));

export async function readAll() {
  const db = await open();
  const out = {};
  for (const { col, id, doc } of await wrap(db.transaction(DOCS).objectStore(DOCS).getAll())) (out[col] ||= {})[id] = doc;
  return out;
}

/** Apply put/del operations in one transaction: all or nothing. */
export async function write(ops) {
  const db = await open();
  const tx = db.transaction(DOCS, 'readwrite');
  const done = finished(tx);
  const s = tx.objectStore(DOCS);
  for (const o of ops) {
    if (o.op === 'put') s.put({ col: o.col, id: o.id, doc: plain(o.doc) });
    else s.delete([o.col, o.id]);
  }
  await done;
  channel?.postMessage('change');
}

/** Replace everything (import), or erase everything with {}. All or nothing. */
export async function replaceAll(collections) {
  const db = await open();
  const tx = db.transaction(DOCS, 'readwrite');
  const done = finished(tx);
  const s = tx.objectStore(DOCS);
  s.clear();
  for (const [col, docs] of Object.entries(collections)) {
    for (const [id, doc] of Object.entries(docs)) s.put({ col, id, doc });
  }
  await done;
  channel?.postMessage('change');
}
