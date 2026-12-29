// Sets of dice tables: ready-made ones in generators/ttrpg/tables, and your own, kept in this browser and on wikipi (see docs.js).
import { docStore } from './docs.js';
import { listsIn, parseTables } from '../gen/engine-table.js';
import { poolIndex, wordsOf } from './pools.js';

const store = docStore({ kind: 'table', key: 'tables', fields: ['id', 'kind', 'name', 'text', 'created', 'updated'], label: 'set of tables' });
export const saveSet = doc => store.put({ created: Date.now(), ...doc, kind: 'table' });
export const deleteSet = store.remove;
export const tableStore = store;

let index = null;
/** generators/ttrpg/index.json: { tables, npcs, clashes, kits } */
export function gameIndex() {
  index ??= fetch('generators/ttrpg/index.json').then(r => { if (!r.ok) throw new Error(`Couldn’t load the tables (HTTP ${r.status})`); return r.json(); })
    .catch(e => { index = null; throw e; });
  return index;
}

/** Every set: [{ id, title, about, own }], yours first. */
export async function listSets() {
  const [shipped, mine] = await Promise.all([gameIndex(), store.list()]);
  return [...mine.items.map(d => ({ id: d.id, title: d.name, about: '', own: true })), ...shipped.tables];
}

const texts = new Map();
/** One set, read: { id, title, about, own, text, gates, tables, problems }, or null. */
export async function openSet(id) {
  const shipped = (await gameIndex()).tables.find(s => s.id === id);
  if (shipped) {
    if (!texts.has(id)) {
      const r = await fetch(`generators/ttrpg/tables/${id}.txt`);
      if (!r.ok) throw new Error(`Couldn’t load “${shipped.title}” (HTTP ${r.status})`);
      texts.set(id, await r.text());
    }
    return { ...shipped, text: texts.get(id), ...parseTables(texts.get(id)) };
  }
  let doc;
  try { doc = await store.open(id); } catch { return null; }
  return { id, title: doc.name, about: '', own: true, text: doc.text, created: doc.created, ...parseTables(doc.text) };
}

/** The word lists a set needs: { words: Map name -> words, titles: Map name -> title }. Lists that aren't there are left out. */
export async function wordsFor(set) {
  const words = new Map(), titles = new Map();
  const names = listsIn(set);
  if (!names.length) return { words, titles };
  const { pools } = await poolIndex();
  await Promise.all(names.map(async n => {
    try { words.set(n, await wordsOf(n)); titles.set(n, pools.find(p => p.file === n)?.title || n); } catch { /* check() names it */ }
  }));
  return { words, titles };
}
