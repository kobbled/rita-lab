// Grammar library: saved in this browser (localStorage) and, when wordtools is reachable,
// on wikipi (/srv/apps/wordtools/library, backed up nightly) so every device sees them.
// Merge rule: the copy with the newest `updated` wins.
import { load, save } from './store.js';
import { api } from './api.js';

const KEY = 'grammars';
const local = () => load(KEY, {});
const putLocal = doc => { const all = local(); all[doc.id] = doc; save(KEY, all); };
const dropLocal = id => { const all = local(); delete all[id]; save(KEY, all); };

export const FIELDS = ['id', 'kind', 'name', 'mode', 'text', 'pools', 'notes', 'created', 'updated'];

export function newId(name) {
  const slug = String(name || 'grammar').toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 48) || 'grammar';
  return `${slug}-${Date.now().toString(36).slice(-5)}${Math.random().toString(36).slice(2, 4)}`;
}

export function blankDoc(overrides = {}) {
  const now = Date.now();
  return { id: null, kind: 'grammar', name: 'Untitled', mode: 'json', text: '', pools: '', notes: '', created: now, updated: now, ...overrides };
}

/** Clean a doc to the stored fields. */
export function tidy(doc) {
  const out = {};
  for (const f of FIELDS) if (doc[f] !== undefined) out[f] = doc[f];
  return out;
}

/** Merged list: [{id, name, updated, local, server}], plus whether the server answered. */
export async function listGrammars() {
  const map = new Map();
  for (const d of Object.values(local())) map.set(d.id, { id: d.id, name: d.name, updated: d.updated || 0, local: true, server: false });
  let serverOk = false;
  try {
    const { items } = await api.libList('grammar');
    serverOk = true;
    for (const it of items) {
      const m = map.get(it.id);
      if (m) {
        m.server = true;
        if ((it.updated || 0) > m.updated) Object.assign(m, { name: it.name, updated: it.updated });
      } else {
        map.set(it.id, { id: it.id, name: it.name, updated: it.updated || 0, local: false, server: true });
      }
    }
  } catch { /* offline: local only */ }
  return { items: [...map.values()].sort((a, b) => a.name.localeCompare(b.name)), serverOk };
}

export async function openGrammar(id) {
  const loc = local()[id];
  try {
    const remote = await api.libGet(id);
    if (!loc || (remote.updated || 0) > (loc.updated || 0)) {
      const doc = tidy(remote);
      putLocal(doc);
      return doc;
    }
  } catch { /* use the local copy */ }
  if (loc) return loc;
  throw new Error('That grammar was not found in this browser or on wikipi.');
}

/** Save locally, then to wikipi. Returns { server: bool, error? }. */
export async function saveGrammar(doc) {
  const d = tidy({ ...doc, updated: Date.now() });
  putLocal(d);
  try {
    await api.libPut(d.id, d);
    return { doc: d, server: true };
  } catch (e) {
    return { doc: d, server: false, error: e.message };
  }
}

export async function deleteGrammar(id) {
  dropLocal(id);
  try {
    await api.libDelete(id);
    return { server: true };
  } catch (e) {
    return { server: false, error: e.message };
  }
}

/** All grammars as full docs (for "export all"). */
export async function allGrammars() {
  const { items } = await listGrammars();
  const out = [];
  for (const it of items) {
    try { out.push(await openGrammar(it.id)); } catch { /* skip */ }
  }
  return out;
}

/**
 * Turn imported JSON into lab docs. Accepts a lab doc, an array of lab docs,
 * {grammars: [...]}, or a plain RiTa rules object ({"start": ...}).
 */
export function fromImport(data, filename = 'imported') {
  const list = Array.isArray(data) ? data : Array.isArray(data?.grammars) ? data.grammars : [data];
  return list.map(d => {
    if (d && typeof d.text === 'string' && (d.mode === 'json' || d.mode === 'script')) {
      return blankDoc({ ...tidy(d), id: null, name: d.name || filename });
    }
    if (d && typeof d === 'object' && Object.values(d).every(v => typeof v === 'string')) {
      return blankDoc({ name: filename.replace(/\.json$/i, ''), mode: 'json', text: JSON.stringify(d, null, 2) });
    }
    throw new Error('Not a RiTa Lab grammar or a RiTa rules object.');
  });
}
