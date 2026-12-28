// IndexedDB for things too big for localStorage: your texts and the models built from them.
// Falls back to memory (lost on reload) if the browser blocks it.
const STORES = ['corpora', 'models'];
let opening = null;
const memory = Object.fromEntries(STORES.map(s => [s, new Map()]));

function open() {
  return opening ??= new Promise(resolve => {
    let req;
    try { req = indexedDB.open('ritalab', 1); } catch { resolve(null); return; }
    req.onupgradeneeded = () => { for (const s of STORES) if (!req.result.objectStoreNames.contains(s)) req.result.createObjectStore(s, { keyPath: 'id' }); };
    req.onsuccess = () => { req.result.onversionchange = () => { req.result.close(); opening = null; }; resolve(req.result); };
    req.onerror = req.onblocked = () => resolve(null);
  });
}

async function run(store, mode, act, fallback) {
  const db = await open();
  if (!db) return fallback(memory[store]);
  return new Promise((resolve, reject) => {
    const tx = db.transaction(store, mode);
    const req = act(tx.objectStore(store));
    tx.oncomplete = () => resolve(req.result);
    tx.onerror = tx.onabort = () => reject(tx.error || new Error('Browser storage failed'));
  });
}

export const db = {
  get: (store, id) => run(store, 'readonly', s => s.get(id), m => m.get(id)),
  all: store => run(store, 'readonly', s => s.getAll(), m => [...m.values()]),
  put: (store, value) => run(store, 'readwrite', s => s.put(value), m => { m.set(value.id, value); }),
  delete: (store, id) => run(store, 'readwrite', s => s.delete(id), m => { m.delete(id); }),
  /** False if texts won't survive a reload. */
  persistent: async () => !!(await open()),
};
