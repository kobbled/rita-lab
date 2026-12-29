// Word pools: named word lists that grammars use as $name.
// Pools text format (one pool per line, # starts a comment):
//   color: crimson, amber, slate        inline list
//   bird: @birds                        a ready-made list (site/pools/birds.txt) or one of yours
//   tree: @trees, rowan, yew            list plus extra words
//   thing: @nature:nn                   every nature list of that part of speech
//   move: @wordnet:travel.v.01          words under a WordNet sense, and
//   soft: @search:pos=jj&palette=soft   words from RiTa's lexicon (see poolsources.js)
// Each pool becomes a context function () => RiTa.random(list), so picks follow the seed.
//
// Lists come from two places: files listed in pools/index.json, and documents of kind "pool" saved in this
// browser and on wikipi. A document is either a list of your own (words) or your changes to a
// ready-made list (removed, added), which apply wherever that list is used.
import { docStore } from './docs.js';
import { SOURCES } from './poolsources.js';

const FIELDS = ['id', 'kind', 'name', 'file', 'theme', 'pos', 'noun', 'words', 'removed', 'added', 'recipe', 'created', 'updated'];
const store = docStore({ kind: 'pool', key: 'pools', fields: FIELDS, label: 'pool' });

export const POS = { nn: 'Nouns', vb: 'Verbs', jj: 'Adjectives', rb: 'Adverbs', ph: 'Phrases' };
/** How a noun list behaves with "a": a heron, but not a fog. */
export const NOUN_KINDS = { count: 'one of each: a heron', mass: 'no “a”: moonlight', mixed: 'some take “a”, some don’t' };

// ---------- lists ----------

let indexPromise = null;
/** pools/index.json: { themes: [{id, title, note}], pools: [{file, title, theme, pos, noun?}] }. */
export function poolIndex() {
  indexPromise ??= fetch('pools/index.json').then(r => { if (!r.ok) throw new Error(); return r.json(); })
    .catch(() => { indexPromise = null; return { themes: [], pools: [] }; });
  return indexPromise;
}

let docsPromise = null;
/** Saved pool documents by list name: { byFile: Map, serverOk, onServer: Set }. Read once, then after each change. */
function poolDocs() {
  docsPromise ??= store.all().then(({ docs, items, serverOk }) => {
    // Changes made while wikipi was unreachable. Lists it has never seen (or that were deleted elsewhere) wait for
    // the "Copy to wikipi" button, so a deleted list doesn't come back by itself.
    for (const i of items) if (i.ahead) store.push(i.id);
    return { byFile: new Map(docs.filter(d => d?.file).map(d => [d.file, d])), serverOk, onServer: new Set(items.filter(i => i.server).map(i => i.id)) };
  });
  return docsPromise;
}
/** Read saved pools again (another device may have changed them). */
export const refreshPools = () => { docsPromise = null; };
/** For the Library: every saved list, and its tags. */
export const poolStore = { all: store.all, tag: async (id, tags) => { const got = await store.tag(id, tags); refreshPools(); return got; } };

/** Every list, ready-made and yours: [{file, title, theme, pos, noun, own, doc, localOnly}], plus serverOk and themes. */
export async function allPools() {
  const [idx, docs] = await Promise.all([poolIndex(), poolDocs()]);
  const ready = new Set(idx.pools.map(p => p.file));
  const localOnly = d => !!d && docs.serverOk && !docs.onServer.has(d.id);
  const own = [...docs.byFile.values()].filter(d => !ready.has(d.file) && Array.isArray(d.words));
  return {
    themes: idx.themes || [], serverOk: docs.serverOk,
    pools: [
      ...own.map(d => ({ file: d.file, title: d.name, theme: d.theme || '', pos: d.pos || 'nn', noun: d.noun, own: true, doc: d, localOnly: localOnly(d) })),
      ...idx.pools.map(p => { const doc = docs.byFile.get(p.file); return { ...p, own: false, doc, localOnly: localOnly(doc) }; }),
    ],
  };
}

const fileCache = new Map();
/** Words of a ready-made list as shipped. */
export async function shipped(file) {
  if (!fileCache.has(file)) {
    fileCache.set(file, fetch(`pools/${encodeURIComponent(file)}.txt`).then(async r => {
      if (!r.ok) throw new Error(`pool file "${file}" not found`);
      return (await r.text()).split('\n').map(l => l.trim()).filter(l => l && !l.startsWith('#'));
    }));
  }
  try {
    return await fileCache.get(file);
  } catch (e) {
    fileCache.delete(file);
    throw e;
  }
}

const uniq = list => [...new Set(list)];

/** Words of a list, with your changes applied. */
export async function wordsOf(file) {
  const [idx, docs] = await Promise.all([poolIndex(), poolDocs()]);
  const doc = docs.byFile.get(file);
  if (!idx.pools.some(p => p.file === file)) {
    if (Array.isArray(doc?.words)) return uniq(doc.words);
    if (!idx.pools.length) return shipped(file); // the index didn't load, but the file may
    throw new Error(`there is no list called "${file}"`);
  }
  const words = await shipped(file);
  if (!doc) return uniq(words);
  const gone = new Set(doc.removed || []);
  return uniq([...words.filter(w => !gone.has(w)), ...(doc.added || [])]);
}

// ---------- saving ----------

/** A list name from a title: lower case, digits and dashes. */
export const slug = s => String(s || '').toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f'’]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60).replace(/-$/, '');

async function write(doc) {
  const { byFile } = await poolDocs();
  const before = byFile.get(doc.file);
  const res = await store.put({ created: Date.now(), ...before, ...doc, kind: 'pool', id: `pool-${doc.file}` });
  docsPromise = null;
  return res;
}

/** Save a list of your own. Returns { doc, local, server }. */
export async function saveOwn({ file, name, theme = '', pos = 'nn', noun, words, removed = [], recipe = null }) {
  if ((await poolIndex()).pools.some(p => p.file === file)) throw new Error(`There is already a ready-made list called “${file}”. Choose another name.`);
  return write({ file, name, theme, pos, noun, words: uniq(words), removed, added: [], recipe });
}

/** Take words out of a list and put words in. Works for ready-made lists and your own. */
export async function changeWords(file, { remove = [], add = [] }) {
  const [idx, docs] = await Promise.all([poolIndex(), poolDocs()]);
  const entry = idx.pools.find(p => p.file === file);
  const doc = docs.byFile.get(file);
  const out = new Set(remove);
  const removed = new Set(doc?.removed || []);
  if (!entry) {
    if (!doc) throw new Error(`There is no list called “${file}”.`);
    for (const w of remove) removed.add(w);
    for (const w of add) removed.delete(w);
    return write({ ...doc, words: uniq([...doc.words.filter(w => !out.has(w)), ...add]), removed: [...removed] });
  }
  const original = new Set(await shipped(file));
  for (const w of remove) if (original.has(w)) removed.add(w);
  for (const w of add) removed.delete(w);
  const added = uniq([...(doc?.added || []).filter(w => !out.has(w)), ...add.filter(w => !original.has(w))]);
  return write({ file, name: entry.title, theme: entry.theme, pos: entry.pos, noun: entry.noun, removed: [...removed], added });
}

/** Forget your changes to a ready-made list. Saved as "no changes" rather than deleted, so other browsers drop theirs too. */
export async function resetPool(file) {
  const entry = (await poolIndex()).pools.find(p => p.file === file);
  return write({ file, name: entry.title, removed: [], added: [] });
}

export async function deleteOwn(file) {
  const res = await store.remove(`pool-${file}`);
  docsPromise = null;
  return res;
}

/** Copy a list that is only in this browser to wikipi. */
export async function copyToServer(file) {
  const ok = await store.push(`pool-${file}`);
  docsPromise = null;
  return ok;
}

export const isChanged = p => !p.own && !!(p.doc?.removed?.length || p.doc?.added?.length);

/** A list as a text file, in the format of site/pools/*.txt. */
export const asFile = (title, words) => `# ${title}\n${words.join('\n')}\n`;

// ---------- pools text ----------

/** One item of a pool line: a word, @list, @theme:pos, @wordnet:… or @search:… */
function parseItem(s) {
  if (!s.startsWith('@')) return { word: s };
  const m = /^@([\w-]+)\s*:\s*(.+)$/.exec(s);
  if (!m) return { file: s.slice(1).trim() };
  return Object.hasOwn(SOURCES, m[1]) ? { source: m[1], spec: m[2] } : { theme: m[1], pos: m[2].trim() };
}
export const itemLabel = it => (it.word ?? (it.file ? `@${it.file}` : it.theme ? `@${it.theme}:${it.pos}` : `@${it.source}:${it.spec}`));

/** The words an item stands for. */
export async function resolveItem(it) {
  if (it.word) return [it.word];
  if (it.source) return SOURCES[it.source](it.spec);
  if (it.theme) {
    const { pools } = await allPools();
    const mine = pools.filter(p => p.theme === it.theme && p.pos === it.pos);
    if (!mine.length) throw new Error(`there are no "${it.pos}" lists in the theme "${it.theme}"`);
    return (await Promise.all(mine.map(p => wordsOf(p.file)))).flat();
  }
  return wordsOf(it.file);
}

/** Words for a list of items written like a pool line, "@birds, phoenix". Returns { words, errors }. */
export async function wordsFor(text) {
  const errors = [];
  const parts = await Promise.all(String(text).split(',').map(s => s.trim()).filter(Boolean).map(async s => {
    try { return await resolveItem(parseItem(s)); } catch (e) { errors.push(e.message); return []; }
  }));
  return { words: uniq(parts.flat()), errors };
}

/** Parse pools text into [{name, items, line}] and errors. */
export function parsePools(text) {
  const pools = [];
  const errors = [];
  String(text || '').split('\n').forEach((raw, i) => {
    const line = raw.replace(/#.*$/, '').trim();
    if (!line) return;
    const m = /^\$?([A-Za-z_]\w*)\s*:\s*(.*)$/.exec(line);
    if (!m) { errors.push(`Line ${i + 1}: expected "name: word, word" or "name: @list"`); return; }
    const items = m[2].split(',').map(s => s.trim()).filter(Boolean).map(parseItem);
    if (!items.length) { errors.push(`Line ${i + 1}: pool "${m[1]}" is empty`); return; }
    pools.push({ name: m[1], items, line: i + 1 });
  });
  return { pools, errors };
}

/** Build the RiScript context. Returns { context, info: [{name, count, sources, sample}], errors }. */
export async function buildContext(text) {
  const { pools, errors } = parsePools(text);
  const context = {};
  const info = [];
  for (const p of pools) {
    const words = [];
    const sources = [];
    for (const it of p.items) {
      try {
        words.push(...await resolveItem(it));
        if (!it.word) sources.push(itemLabel(it));
      } catch (e) {
        errors.push(`Line ${p.line}: ${e.message}`);
      }
    }
    const list = uniq(words);
    if (!list.length) { if (!errors.some(e => e.startsWith(`Line ${p.line}:`))) errors.push(`Line ${p.line}: no words found for "${p.name}"`); continue; }
    context[p.name] = () => RiTa.random(list);
    info.push({ name: p.name, count: list.length, sources, sample: list.slice(0, 6) });
  }
  return { context, info, errors };
}

export const poolNames = text => parsePools(text).pools.map(p => p.name);

/** A $name for a list: birds -> bird, nature-flora -> nature_flora. */
export const poolVar = file => file.replace(/[^A-Za-z0-9]+/g, '_').replace(/^(\d)/, '_$1').replace(/([^s])s$/, '$1');
