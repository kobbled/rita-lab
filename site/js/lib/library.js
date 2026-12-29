// Grammar library: saved in this browser and on wikipi (see docs.js).
import { docStore } from './docs.js';

export const FIELDS = ['id', 'kind', 'name', 'mode', 'text', 'pools', 'notes', 'created', 'updated'];
const store = docStore({ kind: 'grammar', key: 'grammars', fields: FIELDS });
export const tidy = store.tidy;
export const listGrammars = store.list;
export const openGrammar = store.open;
export const saveGrammar = store.put;
export const deleteGrammar = store.remove;
export const grammarStore = store;

export function newId(name) {
  const slug = String(name || 'grammar').toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 48) || 'grammar';
  return `${slug}-${Date.now().toString(36).slice(-5)}${Math.random().toString(36).slice(2, 4)}`;
}

export function blankDoc(overrides = {}) {
  const now = Date.now();
  return { id: null, kind: 'grammar', name: 'Untitled', mode: 'json', text: '', pools: '', notes: '', created: now, updated: now, ...overrides };
}

/** All grammars as full docs (for "export all"). */
export const allGrammars = async () => (await store.all()).docs;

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
