// Story engine (M11): a set of linked cards, from the premise to the ending.
//
// A world (generators/story/everyday.json) has two kinds of rules, in RiScript:
//   "#name": a fact. Picked once per story and shared, so names, wants and places agree from card to card.
//   "name":  a rule. Picked afresh wherever it's used.
// Each fact belongs to a card (cards.json: owns), and is picked with that card's seed. Re-rolling a card changes its own facts
// and its wording; other cards keep their choices and are written again round the new facts. A locked card holds
// every fact it was written from, so nothing that changes elsewhere can contradict it.
//
// A rule is a list of choices, or an object of lists: { by: 'aim', keep: [...], find: [...], any: [...], all: [...] }.
// The list for the fact's value is used, or any if there isn't one; all is always added. unlike: facts it can't repeat.
// A choice is text, or an object: { text, w (weight), other fields }. The fields of fact "goal" are $goal (its text), $goalThing...
// or, with as: 'r', $rthey, $rthem...
// Any list can be another rule object, or { from: 'women' } or { from: ['women', 'men'] }: the choices of other rules.
//
// A genre (literary.json...) is laid over the everyday world: its rules replace those of the same name, "+name" adds choices to one,
// pools: rules made from word lists (site/pools), cards: new or changed card types (also: lines to add), add: cards put into every structure, after the first card it has of those named.
// choose: facts the reader can pick, like the era. extras: cards that can be added to a story.
import { dice } from '../lib/render.js';
import { shipped, wordsOf } from '../lib/pools.js';

const CASE_SMALL = new Set('a an and as at but by for from in into nor of off on or out over past the to up with'.split(' '));
const upper = s => s.charAt(0).toUpperCase() + s.slice(1);
/** The Trouble with the Pool */
export const titleCase = s => s.split(' ').map((w, i, all) => (i && i < all.length - 1 && CASE_SMALL.has(w.toLowerCase()) ? w.toLowerCase() : w.replace(/\p{L}/u, c => c.toUpperCase()))).join(' ');
/** Tidy a written line: single spaces, and a capital to start each sentence. */
const tidy = s => s.replace(/\s+/g, ' ').replace(/ ([,.;:!?])/g, '$1').replace(/([.!?])\.(?=\s|$)/g, '$1').trim()
  .replace(/(^|[.!?][”’]?\s+)([“‘]?)(\p{Ll})/gu, (_, a, q, c) => a + q + c.toUpperCase());

/** A number from a seed and a name: every card and fact has random numbers of its own. */
export function mix(seed, name) {
  let n = 2166136261 ^ seed;
  for (const c of name) n = Math.imul(n ^ c.codePointAt(0), 16777619);
  // stir well, so that seeds next to each other tell different stories
  n = Math.imul(n ^ (n >>> 16), 0x85ebca6b);
  n = Math.imul(n ^ (n >>> 13), 0xc2b2ae35);
  return (n ^ (n >>> 16)) >>> 0;
}

const listOf = v => (Array.isArray(v) ? v : v == null ? [] : [v]);
const textOf = c => (typeof c === 'string' ? c : c.text ?? '');
const NOT_LISTS = new Set(['by', 'as', 'unlike', 'apart', 'from']);
const isRule = v => v && typeof v === 'object' && !Array.isArray(v) && ('by' in v || 'from' in v || 'any' in v || 'all' in v);

/** Every choice a rule could give, whatever the story. rules: the plain rules, for from. */
function everyChoice(rule, rules) {
  if (Array.isArray(rule)) return rule;
  return [...listOf(rule.from).flatMap(n => everyChoice(rules.get(n), rules)), ...Object.entries(rule).filter(([k]) => !NOT_LISTS.has(k)).flatMap(([, v]) => everyChoice(isRule(v) ? v : listOf(v), rules))];
}

/** The names a fact's choices give: goal -> goal, goalThing, goalStake */
function fieldNames(name, rule, rules) {
  const keys = new Set(everyChoice(rule, rules).flatMap(c => (typeof c === 'string' ? [] : Object.keys(c).filter(k => k !== 'text' && k !== 'w'))));
  return [name, ...[...keys].map(k => fieldName(name, rule, k))];
}
const fieldName = (name, rule, key) => (rule.as !== undefined ? rule.as + key : name + upper(key));

/** Lay a genre over the everyday world. */
export function overlay(base, genre) {
  const join = (a, b) => {
    if (a == null) return b;
    if (Array.isArray(a) && Array.isArray(b)) return [...a, ...b];
    if (Array.isArray(a)) return join({ all: a }, b);
    if (Array.isArray(b)) return { ...a, all: [...listOf(a.all), ...b] };
    const out = { ...a };
    for (const [k, v] of Object.entries(b)) out[k] = NOT_LISTS.has(k) ? v : join(out[k], v);
    return out;
  };
  const rules = { ...base.rules };
  for (const [k, v] of Object.entries(genre.rules || {})) {
    if (k.startsWith('+')) rules[k.slice(1)] = join(rules[k.slice(1)], v);
    else rules[k] = v;
  }
  return { ...genre, rules };
}

/** The facts in an order where each only uses the ones before it. */
function inOrder(facts, rules, factOf) {
  const byName = new Map(facts.map(f => [f.name, f]));
  const uses = rule => {
    const out = new Set(), seen = new Set();
    const name = k => { if (factOf.has(k)) out.add(factOf.get(k)); else if (rules.has(k) && !seen.has(k)) { seen.add(k); walk(rules.get(k)); } };
    const walk = v => {
      if (typeof v === 'string') for (const [, k] of v.matchAll(/\$([A-Za-z_]\w*)/g)) name(k);
      else if (Array.isArray(v)) v.forEach(walk);
      else if (v && typeof v === 'object') for (const [k, x] of Object.entries(v)) (['by', 'from', 'unlike'].includes(k) ? listOf(x).forEach(name) : k !== 'as' && walk(x));
    };
    walk(rule);
    return out;
  };
  const done = [], state = new Map();
  const visit = (f, path) => {
    if (state.get(f.name) === 2) return;
    if (state.get(f.name) === 1) throw new Error(`These story facts need each other: ${[...path, f.name].join(' → ')}`);
    state.set(f.name, 1);
    for (const d of uses(f.rule)) if (d !== f.name) visit(byName.get(d), [...path, f.name]);
    state.set(f.name, 2);
    done.push(f);
  };
  facts.forEach(f => visit(f, []));
  return done;
}

/** Get a world, the card types and the structures ready to write from. */
export function prepare(world, { cards }, { structures }) {
  const facts = [], rules = new Map(), factOf = new Map(), ownerOf = new Map();
  for (const [key, rule] of Object.entries(world.rules)) if (!key.startsWith('#')) rules.set(key, rule);
  for (const [key, rule] of Object.entries(world.rules)) {
    if (!key.startsWith('#')) continue;
    const name = key.slice(1);
    const names = fieldNames(name, rule, rules);
    facts.push({ name, rule, names });
    for (const f of names) factOf.set(f, name);
  }
  // the genre's own cards, and its changes to the others
  cards = { ...cards };
  for (const [id, { also = [], owns = [], ...c }] of Object.entries(world.cards || {})) {
    const was = cards[id] || { lines: [] };
    cards[id] = { ...was, ...c, lines: [...(c.lines || was.lines), ...also], owns: [...(was.owns || []), ...owns] };
  }
  structures = structures.map(s => {
    const list = [...s.cards];
    for (const { after, ...c } of world.add || []) {
      // after the first of these that the structure has
      const at = listOf(after).map(id => list.findIndex(x => x.id === id)).find(i => i >= 0) ?? list.length - 1;
      list.splice(at + 1, 0, c);
    }
    return { ...s, cards: list };
  });
  for (const [id, c] of Object.entries(cards)) for (const f of c.owns || []) ownerOf.set(f, [...(ownerOf.get(f) || []), id]);
  return { world, cards, structures, facts: inOrder(facts, rules, factOf), rules, factOf, ownerOf };
}

const files = new Map();
function read(name) {
  if (!files.has(name)) {
    files.set(name, fetch(`generators/story/${name}.json`).then(r => {
      if (!r.ok) throw new Error(`Couldn’t load the story ${name} (HTTP ${r.status})`);
      return r.json();
    }).catch(e => { files.delete(name); throw e; }));
  }
  return files.get(name);
}

/** The genres: [{ id, title, about }]. The first is the everyday world. */
export const genres = async () => (await read('index')).genres;

/** A word list as choices, with the user's changes to it. Leaves out words RiScript would try to run. */
async function choicesFrom(file) {
  const plain = list => list.filter(w => !/[$@&|()[\]{}]/.test(w));
  const list = plain(await wordsOf(file));
  return list.length ? list : plain(await shipped(file));
}

const kits = new Map();
/** A genre with the cards and structures. Loaded once, unless it has word lists: those can be changed on the Word pools page. */
export async function loadStories(id = 'everyday') {
  if (id !== 'everyday' && (await read(id)).pools) kits.delete(id);
  if (!kits.has(id)) {
    kits.set(id, Promise.all([read('everyday'), read('cards'), read('structures'), id === 'everyday' ? null : read(id)]).then(async ([base, cards, structures, genre]) => {
      const world = genre ? overlay(base, genre) : base;
      // pools: { eraFood: { by: 'era', rome: 'rome-foods' } } or { food: 'rome-foods' }
      const words = async v => (typeof v === 'string' ? choicesFrom(v) : Object.fromEntries(await Promise.all(Object.entries(v).map(async ([k, x]) => [k, k === 'by' ? x : await words(x)]))));
      const rules = { ...world.rules };
      await Promise.all(Object.entries(world.pools || {}).map(async ([k, v]) => { rules[k] = await words(v); }));
      return prepare({ ...world, rules }, cards, structures);
    }).catch(e => { kits.delete(id); throw e; }));
  }
  return kits.get(id);
}

/** The choices of a rule for this story. value(name) looks up a fact; rules: the plain rules, for from. */
function choicesOf(rule, value, rules) {
  if (Array.isArray(rule)) return rule;
  const at = rule.by ? value(rule.by) : '';
  const get = v => (isRule(v) ? choicesOf(v, value, rules) : listOf(v));
  return [...listOf(rule.from).flatMap(n => choicesOf(rules.get(n), value, rules)), ...get(rule.by && Object.hasOwn(rule, at) && !NOT_LISTS.has(at) ? rule[at] : rule.any), ...get(rule.all)];
}

function pick(list, roll) {
  let at = roll() * list.reduce((n, c) => n + (c.w || 1), 0);
  return list.find(c => (at -= c.w || 1) < 0) ?? list[list.length - 1];
}

/** Run RiScript on a text with these names. Unknown names are an error, so a typing mistake in a spec shows up. */
function write(text, names, seed) {
  if (!/[$[@{|]/.test(text)) return text;
  RiTa.randomSeed(seed);
  const was = { log: console.log, warn: console.warn };
  const said = [];
  console.log = console.warn = (...a) => said.push(a.join(' '));
  let out;
  try { out = RiTa.evaluate(text, names); } finally { Object.assign(console, was); }
  const left = /\$[A-Za-z_]\w*/.exec(out);
  if (left) throw new Error(`The story spec uses ${left[0]}, which isn’t a rule or a fact: “${text.slice(0, 80)}”`);
  return out;
}

/**
 * Write a story. state: { seed, structure, tone, ending ('' for any), picks: { fact: choice } for a genre's own, name, pronoun ('' for any), rolls: { card: n }, seeds: { card: a seed of its own }, locks: { card: { seed, roll, facts } }, extras: [card ids], only: a card type, for that card alone }
 * An extra card is type-1, type-2..., or just its type if there can only be one (once in its spec).
 * Returns { title, cards: [{ id, type, title, note, act, lines: [{ label, text }], locked, held, from, hold }], facts, kept }.
 * held: true when a card that isn't locked is written round facts another card is holding. kept: what a locked card holds against state (tone, ending).
 */
export function makeStory(kit, state) {
  const structure = kit.structures.find(s => s.id === state.structure) || kit.structures[0];
  const shown = state.only ? [{ id: state.only, context: true }]
    : [...structure.cards, ...(state.extras || []).map((id, i) => ({ id, type: id.replace(/-\d+$/, ''), extra: true, act: i ? '' : 'Extras' }))];
  const locks = Object.fromEntries(Object.entries(state.locks || {}).filter(([id]) => id === 'title' || shown.some(c => c.id === id)));
  const pinned = Object.assign({}, ...Object.values(locks).map(l => l.facts));
  // a locked card goes on using the seed it was locked with
  const seedOf = (id, name) => { const l = locks[id]; return mix(l ? l.seed : state.seeds?.[id] ?? state.seed, `${id}/${l ? l.roll : state.rolls?.[id] || 0}/${name}`); };

  // a fact can have several owners, like the antagonist and the culprit: the one in this story counts
  const ownerOf = name => { const all = kit.ownerOf.get(name) || ['premise']; return all.find(id => id === 'title' || shown.some(c => c.id === id)) || all[0]; };
  const values = { kind: structure.kind, structure: structure.id }; // every name's text
  const picks = {}; // fact -> { c: the choice, seed }
  const kept = [];
  const needs = {}; // fact -> the facts it was written from
  const own = { name: (state.name || '').replace(/[^\p{L}\p{M}\d '’.-]/gu, '').replace(/\s+/g, ' ').trim(), pro: state.pronoun || '', tone: state.tone || '', ending: state.ending || '', ...state.picks };
  const names = seen => {
    const ctx = {};
    for (const k of Object.keys(values)) ctx[k] = () => { seen.add(k); return values[k]; };
    return ctx;
  };
  /** Names for a text, with the plain rules among them. */
  const allNames = (seen, roll) => {
    const ctx = names(seen);
    const value = k => { seen.add(k); return values[k]; };
    for (const [k, rule] of kit.rules) ctx[k] = () => {
      const list = choicesOf(rule, value, kit.rules);
      return list.length ? textOf(pick(list, roll)) : '';
    };
    return ctx;
  };

  for (const { name, rule, names: fields } of kit.facts) {
    const seen = new Set();
    const value = k => { seen.add(k); return values[k]; };
    let choice = pinned[name];
    if (!choice) {
      const seed = seedOf(ownerOf(name), name);
      let list = choicesOf(rule, value, kit.rules);
      const taken = listOf(rule.unlike).map(value).filter(Boolean);
      if (taken.length) {
        const free = list.filter(c => !taken.some(t => t === textOf(c) || (rule.apart && t[0].toUpperCase() === textOf(c)[0].toUpperCase())));
        if (free.length) list = free;
      }
      choice = { c: list.length ? pick(list, dice(seed)) : '', seed };
    } else if (own[name] && own[name] !== textOf(choice.c) && !['name', 'pro'].includes(name)) kept.push(name);
    picks[name] = choice;
    let { c } = choice;
    // a name or pronoun you've asked for goes into every card, locked or not; the tone and ending can be held by a locked one
    if (own[name] && (name === 'pro' || !pinned[name])) c = everyChoice(rule, kit.rules).find(x => textOf(x) === own[name]) ?? c;
    if (c !== choice.c) picks[name] = { ...choice, c };
    if (name === 'hero' && own.name) c = own.name;
    const ctx = allNames(seen, dice(choice.seed ^ 0x5bd1e995));
    const got = { [name]: write(textOf(c), ctx, choice.seed) };
    if (typeof c === 'object') for (const [k, v] of Object.entries(c)) if (k !== 'text' && k !== 'w') got[fieldName(name, rule, k)] = write(v, ctx, mix(choice.seed, k));
    needs[name] = new Set([...seen].map(k => kit.factOf.get(k)).filter(f => f && f !== name));
    // a choice may lack a field that others have
    for (const f of fields) values[f] = got[f] ?? '';
  }

  /** Everything a card rests on: the facts it names, and the ones those were written from. */
  const restsOn = seen => {
    const all = new Set();
    const queue = [...seen].map(k => kit.factOf.get(k)).filter(Boolean);
    while (queue.length) { const f = queue.pop(); if (!all.has(f)) { all.add(f); queue.push(...needs[f]); } }
    return all;
  };

  const make = c => {
    const type = c.type || c.id;
    const spec = kit.cards[type];
    if (!spec) throw new Error(`There’s no card type called “${type}”`);
    const lock = locks[c.id];
    const seed = seedOf(c.id, 'words');
    const roll = dice(seed);
    const seen = new Set();
    const lines = [...(c.context && spec.context ? [spec.context] : []), ...spec.lines].filter(l => !l.kinds || l.kinds.includes(values.kind)).map((l, i) => {
      const text = tidy(write(l.text, allNames(seen, roll), mix(seed, `${i}`)));
      return { label: l.label ? write(l.label, names(seen), seed) : '', text: spec.case === 'title' ? titleCase(text) : text };
    }).filter(l => l.text);
    const rests = restsOn(seen);
    return {
      id: c.id, type, title: c.title || spec.title, note: c.note || spec.note || '', act: c.act || '', extra: !!c.extra, lines, locked: !!lock,
      held: !lock && [...rests].some(f => pinned[f] && ownerOf(f) === c.id),
      // the other cards it's written from, by id
      from: [...new Set([...rests].map(ownerOf))].filter(id => id !== c.id),
      // what locking it now would keep
      hold: { seed: lock ? lock.seed : state.seeds?.[c.id] ?? state.seed, roll: lock ? lock.roll : state.rolls?.[c.id] || 0, facts: Object.fromEntries([...rests].map(f => [f, picks[f]])) },
    };
  };
  const titleCard = make({ id: 'title' });
  return { structure, title: titleCard.lines[0].text, titleCard, cards: shown.map(make), facts: values, kept };
}

/** A story as Markdown under its title, one heading per card. */
export function storyText(story) {
  const card = c => `## ${c.title}\n\n${c.lines.map(l => (l.label ? `- **${l.label}:** ${l.text}` : l.text)).reduce((a, l) => a + (l.startsWith('- **') && a.split('\n').pop().startsWith('- **') ? '\n' : '\n\n') + l)}`;
  let act = '';
  const parts = story.cards.map(c => { const head = c.act && c.act !== act ? `*${c.act}*\n\n` : ''; act = c.act || act; return head + card(c); });
  return [`# ${story.title}`, ...parts].join('\n\n');
}
/** One card in plain text. */
export const cardText = c => c.lines.map(l => (l.label ? `${l.label}: ${l.text}` : l.text)).join('\n');
