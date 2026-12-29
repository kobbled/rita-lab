// The Library's shelf (M13.2): everything you've saved, in one list to search and tag.
// Results are your starred ones, kept in this browser, and the ones you've put on wikipi (kind "output" in its library).
import { docStore } from './docs.js';
import { allFavourites, changeFavourite, removeFavourite } from './favourites.js';
import { grammarStore } from './library.js';
import { poolIndex, poolStore } from './pools.js';
import { tableStore } from './tables.js';
import { route } from './dom.js';

const results = docStore({ kind: 'output', key: 'outputs', fields: ['id', 'kind', 'name', 'text', 'seed', 'generator', 'fixed', 'date', 'created', 'updated'], label: 'result' });
const STORES = { result: results, grammar: grammarStore, pool: poolStore, table: tableStore };
export const KINDS = [['result', 'Results'], ['grammar', 'Grammars'], ['pool', 'Word lists'], ['table', 'Dice tables']];

const idOf = fav => `result-${fav.id}`;
/** The first line with words in it, without Markdown's marks. */
export function titleOf(text) {
  const line = String(text).split('\n').map(l => l.replace(/^[#>*\-\s\d.]*(?=\S)/, '').replace(/[*_`]/g, '').trim()).find(l => /[\p{L}\p{N}]/u.test(l)) || 'Untitled';
  return line.length > 70 ? `${line.slice(0, 69).replace(/\s+\S*$/, '')}…` : line;
}

/** A tag as it's kept: lower case, dashes for spaces, as Obsidian wants. */
export const cleanTag = t => String(t).trim().toLowerCase().replace(/^#+/, '').replace(/\s+/g, '-').replace(/[^\p{L}\p{N}/_-]/gu, '').replace(/^-+|-+$/g, '').slice(0, 40);
export const readTags = text => [...new Set(String(text).split(/[,\n]|\s+(?=#)/).map(cleanTag).filter(Boolean))].slice(0, 12);
const tagsOf = x => (Array.isArray(x?.tags) ? x.tags.filter(t => typeof t === 'string' && t) : []);

/**
 * Everything saved: { items, serverOk, missing: kinds that couldn't be read }.
 * An item: { key, kind, id, title, text, by, tags, when, here, there, href?, fav?, doc? }. there: null when wikipi can't be asked.
 */
export async function loadShelf() {
  const kinds = Object.keys(STORES);
  const got = await Promise.allSettled(kinds.map(k => STORES[k].all()));
  const items = [], missing = [];
  let serverOk = true;
  const { pools: ready } = await poolIndex();
  kinds.forEach((kind, i) => {
    if (got[i].status === 'rejected') { missing.push(kind); return; }
    const { docs, items: listed, serverOk: ok } = got[i].value;
    serverOk &&= ok;
    const at = new Map(listed.map(x => [x.id, x]));
    // changed here while wikipi couldn't be reached (pools.js sends its own)
    for (const x of listed) if (x.ahead) STORES[kind].push?.(x.id);
    if (ok && docs.length < listed.length) missing.push(kind);
    for (const d of docs) {
      if (!d?.id) continue;
      const place = at.get(d.id);
      const item = { key: `${kind} ${d.id}`, kind, id: d.id, title: d.name || 'Untitled', text: '', by: '', tags: tagsOf(d), when: d.updated || 0, here: !!place?.local, there: ok ? !!place?.server : null, doc: d };
      if (kind === 'result') Object.assign(item, { text: String(d.text ?? ''), by: d.generator || '', when: d.created || d.updated || 0 });
      if (kind === 'grammar') Object.assign(item, { text: [d.text, d.pools, d.notes].filter(Boolean).join('\n'), href: route('workbench', 'open', d.id) });
      if (kind === 'table') Object.assign(item, { text: d.text || '', href: route('ttrpg', 'tables', d.id) });
      if (kind === 'pool') {
        const own = Array.isArray(d.words), list = ready.find(p => p.file === d.file);
        // changes to a ready-made list that have all been undone
        if (!own && !d.added?.length && !d.removed?.length && !item.tags.length) continue;
        const words = own ? d.words : [...(d.added || []), ...(d.removed || [])];
        Object.assign(item, { text: words.join(', '), by: own ? `${words.length} words` : `your changes: ${(d.added || []).length} added, ${(d.removed || []).length} taken out`, title: own ? item.title : list?.title || d.name || d.file, href: route('pools', 'list', d.file) });
      }
      items.push(item);
    }
  });
  // a starred result that's on wikipi as well is one item
  const byId = new Map(items.filter(x => x.kind === 'result').map(x => [x.id, x]));
  for (const f of allFavourites()) {
    const both = byId.get(idOf(f));
    if (both) { both.fav = f; both.here = true; continue; }
    items.push({ key: `result ${idOf(f)}`, kind: 'result', id: idOf(f), title: titleOf(f.text), text: f.text, by: f.generator || '', tags: tagsOf(f), when: f.ts || 0, here: true, there: serverOk ? false : null, fav: f });
  }
  return { items, serverOk, missing };
}

// ---------- finding ----------

const plain = s => String(s).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[’‘]/g, "'").replace(/[“”]/g, '"');
/** The words to look for: every one has to be there. "in quotes" is looked for as it is, and #tag only in the tags. */
export const readQuery = q => [...plain(q).matchAll(/"([^"]+)"|(\S+)/g)].map(m => (m[1] ?? m[2]).trim()).filter(x => x && x !== '"' && x !== '#');

const haystacks = new WeakMap();
function hay(item) {
  if (!haystacks.has(item)) haystacks.set(item, { all: plain([item.title, item.by, item.text, item.tags.join(' ')].join('\n')), tags: item.tags.map(plain) });
  return haystacks.get(item);
}
/** Items of a kind ('' for all) with these tags and words, newest first or by name. */
export function find(items, { kind = '', query = '', tags = [], sort = 'new' } = {}) {
  const words = readQuery(query);
  return items.filter(x => (!kind || x.kind === kind) && tags.every(t => x.tags.includes(t)) && words.every(w => (w[0] === '#' ? hay(x).tags.some(t => t.startsWith(cleanTag(w))) : hay(x).all.includes(w))))
    .sort((a, b) => (sort === 'name' ? a.title.localeCompare(b.title) : b.when - a.when) || a.title.localeCompare(b.title));
}
/** [tag, how many] in these items, the most used first. */
export function tagCounts(items) {
  const m = new Map();
  for (const x of items) for (const t of x.tags) m.set(t, (m.get(t) || 0) + 1);
  return [...m].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
}

// ---------- changing ----------

/** Returns whether wikipi has it, or null if it isn't kept there. */
export async function setTags(item, tags) {
  if (item.fav) changeFavourite(item.fav.id, { tags });
  if (!item.doc) return null;
  return (await STORES[item.kind].tag(item.id, tags)).server;
}

/** Put a result on wikipi, so every device sees it. */
export async function share(item) {
  const f = item.fav || item.doc;
  const got = await results.put({ id: item.id, kind: 'output', name: item.title, text: item.text, seed: f.seed, generator: item.by, fixed: f.fixed, date: f.date, created: item.when }, item.tags);
  // without this it would look saved, and be a second copy in this browser
  if (!got.server && item.fav && !item.doc) results.forget(item.id);
  return got.server;
}

/** Delete a result: from this browser, and from wikipi if it's there. Returns false if wikipi still has it. */
export async function drop(item) {
  if (item.fav) removeFavourite(item.fav.id);
  if (!item.doc) return true;
  if (item.there === false) { results.forget(item.id); return true; }
  return (await results.remove(item.id)).server;
}
