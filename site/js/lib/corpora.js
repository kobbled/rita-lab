// The texts the Markov tools can use: ready-made ones, your own writing, and ones you add (kept in this browser).
import { db } from './db.js';
import { load, save } from './store.js';
import { VERSION, Model, clean, guessUnit, hash, pieces } from './markov.js';

export const MAX_CHARS = 4_000_000; // about 700,000 words; more would stall a phone
const GROUPS = { own: 'Your writing', poets: 'Writers you’ve collected', mine: 'Added in this browser', ready: 'Ready-made', authors: 'Whole authors' };
export { GROUPS };

const listing = new Map();
/** Entries of a static folder's index.json; [] if it isn't there. */
function folder(dir) {
  if (!listing.has(dir)) {
    listing.set(dir, fetch(`${dir}/index.json`).then(r => (r.ok ? r.json() : [])).then(a => (Array.isArray(a) ? a : []))
      .catch(() => { listing.delete(dir); return []; }));
  }
  return listing.get(dir);
}

/** Every text: [{ id, name, group, unit, note }]. Whole authors (authors.mjs) have only a model, so ask for them if that’s enough. */
export async function listCorpora({ authors = false } = {}) {
  const [own, poets, ready, whole, mine] = await Promise.all([folder('corpora/own'), folder('corpora/poets'), folder('corpora'), authors ? folder('corpora/authors') : [], db.all('corpora').catch(() => [])]);
  return [
    ...own.map(c => ({ ...c, id: `own-${c.id}`, path: `corpora/own/${c.file}`, group: 'own' })),
    ...poets.map(c => ({ ...c, id: `poet-${c.id}`, path: `corpora/poets/${c.file}`, group: 'poets' })),
    ...mine.sort((a, b) => a.name.localeCompare(b.name)).map(({ text, ...c }) => ({ ...c, group: 'mine' })),
    ...ready.map(c => ({ ...c, path: `corpora/${c.file}`, group: 'ready' })),
    ...whole.map(c => ({ ...c, id: `author-${c.id}`, path: `corpora/authors/${c.file}`, group: 'authors' })),
  ];
}

const texts = new Map(); // static files, once fetched
async function textOf(c) {
  if (c.group === 'mine') return (await db.get('corpora', c.id))?.text ?? '';
  if (!texts.has(c.path)) {
    const r = await fetch(c.path);
    if (!r.ok) throw new Error(`Couldn’t load ${c.name} (HTTP ${r.status}).`);
    texts.set(c.path, await r.text());
  }
  return texts.get(c.path);
}

/** Keep a text in this browser. Returns its entry. */
export async function addCorpus({ name, text, unit, note = '' }) {
  const t = clean(text);
  if (!/\p{L}/u.test(t)) throw new Error('There are no words in this text.');
  if (t.length > MAX_CHARS) throw new Error(`That’s too long: ${(t.length / 1e6).toFixed(1)} million characters, and the most is ${MAX_CHARS / 1e6} million.`);
  const id = `my-${hash(t + name)}`;
  const doc = { id, name: name.trim() || 'Untitled', unit: unit || guessUnit(t), note, text: t, added: Date.now() };
  await db.put('corpora', doc);
  return doc;
}

export async function updateCorpus(id, changes) {
  const doc = await db.get('corpora', id);
  if (doc) await db.put('corpora', { ...doc, ...changes });
}
export const deleteCorpus = id => db.delete('corpora', id);

// ---------- models ----------

const KEEP_MODELS = 12;
const ready = new Map(); // the last few models used, already unpacked
const pause = () => new Promise(r => setTimeout(r)); // let "Reading…" show before the page is busy

/** The model of a list of lines, from memory, IndexedDB, or built now and saved. */
export async function modelOf(units, { chars = false } = {}) {
  const id = `${VERSION}-${chars ? 'c' : 'w'}-${hash(units.join('\n'))}`;
  if (ready.has(id)) return ready.get(id);
  await pause();
  let model = null;
  const saved = await db.get('models', id).catch(() => null);
  if (saved) {
    try { model = Model.unpack(saved); } catch { /* damaged: build it again */ }
  }
  if (!model) {
    model = Model.build(units, { chars });
    if (model.size > 3000) store({ id, ...model.pack(), used: Date.now() });
  } else store({ ...saved, used: Date.now() });
  return remember(id, model);
}

function remember(id, model) {
  ready.set(id, model);
  if (ready.size > 4) ready.delete(ready.keys().next().value);
  return model;
}

/** Save a model and drop the least recently used ones. A full disk only costs speed, so errors are ignored. */
async function store(doc) {
  try {
    await db.put('models', doc);
    const all = await db.all('models');
    for (const old of all.sort((a, b) => b.used - a.used).slice(KEEP_MODELS)) await db.delete('models', old.id);
  } catch { /* it will be built again next time */ }
}

/** A text's entry with its lines or sentences: { ...entry, lines }. Of a whole author you get 3,000, taken evenly from everything. */
export async function readCorpus(id) {
  const authors = String(id).startsWith('author-');
  const c = (await listCorpora({ authors })).find(x => x.id === id);
  if (!c) throw new Error('That text isn’t here any more.');
  if (authors) return { ...c, lines: (await textOf({ ...c, path: `corpora/authors/${c.sample}` })).split('\n') };
  const lines = pieces(await textOf(c), c.unit);
  if (!lines.length) throw new Error(`${c.name} is empty.`);
  return { ...c, lines };
}

async function authorModel(c) {
  if (ready.has(c.path)) return ready.get(c.path);
  const r = await fetch(c.path).catch(() => { throw new Error(`Couldn’t load ${c.name}: wikipi didn’t answer. Check you’re on the home network, then try again.`); });
  if (!r.ok) throw new Error(`Couldn’t load ${c.name} (HTTP ${r.status}).`);
  return remember(c.path, Model.fromBytes(await r.arrayBuffer()));
}

/** The same with its model: { ...entry, lines, model }. A whole author has no lines, but { stats } of them. */
export async function openCorpus(id) {
  if (String(id).startsWith('author-')) {
    const c = (await listCorpora({ authors: true })).find(x => x.id === id);
    if (!c) throw new Error('That author isn’t here any more.');
    return { ...c, model: await authorModel(c) };
  }
  const c = await readCorpus(id);
  return { ...c, model: await modelOf(c.lines) };
}

export const rawText = async id => textOf((await listCorpora()).find(x => x.id === id));

// ---------- the text in use, shared by the pages ----------

export const currentId = () => load('corpora.current', null);
export const setCurrent = id => save('corpora.current', id);

// ---------- names ----------

export const nameLists = () => folder('corpora/names');
export async function namesOf(entry) {
  return (await textOf({ path: `corpora/names/${entry.file}`, name: entry.name })).split('\n').map(s => s.trim()).filter(Boolean);
}
