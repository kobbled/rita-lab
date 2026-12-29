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
import { dice } from '../lib/render.js';

const CASE_SMALL = new Set('a an and as at but by for from in into nor of off on or out over past the to up with'.split(' '));
const upper = s => s.charAt(0).toUpperCase() + s.slice(1);
/** The Trouble with the Pool */
export const titleCase = s => s.split(' ').map((w, i, all) => (i && i < all.length - 1 && CASE_SMALL.has(w.toLowerCase()) ? w.toLowerCase() : w.replace(/\p{L}/u, c => c.toUpperCase()))).join(' ');
/** Tidy a written line: single spaces, and a capital to start each sentence. */
const tidy = s => s.replace(/\s+/g, ' ').replace(/ ([,.;:!?])/g, '$1').replace(/([.!?])\.(?=\s|$)/g, '$1').trim()
  .replace(/(^|[.!?][”’]?\s+)([“‘]?)(\p{Ll})/gu, (_, a, q, c) => a + q + c.toUpperCase());

/** A number from a seed and a name: every card and fact has random numbers of its own. */
function mix(seed, name) {
  let n = 2166136261 ^ seed;
  for (const c of name) n = Math.imul(n ^ c.codePointAt(0), 16777619);
  // stir well, so that seeds next to each other tell different stories
  n = Math.imul(n ^ (n >>> 16), 0x85ebca6b);
  n = Math.imul(n ^ (n >>> 13), 0xc2b2ae35);
  return (n ^ (n >>> 16)) >>> 0;
}

const listOf = v => (Array.isArray(v) ? v : v == null ? [] : [v]);
const textOf = c => (typeof c === 'string' ? c : c.text ?? '');

/** The names a fact's choices give: goal -> goal, goalThing, goalStake */
function fieldNames(name, rule) {
  const lists = Array.isArray(rule) ? [rule] : Object.entries(rule).filter(([k]) => !['by', 'as', 'unlike', 'apart'].includes(k)).map(([, v]) => listOf(v));
  const keys = new Set(lists.flat().flatMap(c => (typeof c === 'string' ? [] : Object.keys(c).filter(k => k !== 'text' && k !== 'w'))));
  return [name, ...[...keys].map(k => fieldName(name, rule, k))];
}
const fieldName = (name, rule, key) => (rule.as !== undefined ? rule.as + key : name + upper(key));

/** Get a world, the card types and the structures ready to write from. */
export function prepare(world, { cards }, { structures }) {
  const facts = [], rules = new Map(), factOf = new Map(), ownerOf = new Map();
  for (const [key, rule] of Object.entries(world.rules)) {
    if (!key.startsWith('#')) { rules.set(key, rule); continue; }
    const name = key.slice(1);
    facts.push({ name, rule });
    for (const f of fieldNames(name, rule)) factOf.set(f, name);
  }
  for (const [id, c] of Object.entries(cards)) for (const f of c.owns || []) ownerOf.set(f, [...(ownerOf.get(f) || []), id]);
  return { world, cards, structures, facts, rules, factOf, ownerOf };
}

let ready = null;
/** The everyday world, loaded once. */
export function loadStories() {
  ready ??= Promise.all(['everyday', 'cards', 'structures'].map(async f => {
    const r = await fetch(`generators/story/${f}.json`);
    if (!r.ok) throw new Error(`Couldn’t load the story ${f} (HTTP ${r.status})`);
    return r.json();
  })).then(([w, c, s]) => prepare(w, c, s)).catch(e => { ready = null; throw e; });
  return ready;
}

/** The choices of a rule for this story. value(name) looks up a fact. */
function choicesOf(rule, value) {
  if (Array.isArray(rule)) return rule;
  const at = rule.by ? value(rule.by) : '';
  return [...(Object.hasOwn(rule, at) && !['by', 'as', 'unlike', 'apart'].includes(at) ? listOf(rule[at]) : listOf(rule.any)), ...listOf(rule.all)];
}

const everyChoice = rule => (Array.isArray(rule) ? rule : Object.values(rule).filter(Array.isArray).flat());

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
 * Write a story. state: { seed, structure, tone, ending ('' for any), name, pronoun ('' for any), rolls: { card: n }, seeds: { card: a seed of its own }, locks: { card: { seed, roll, facts } }, extras: [card ids], only: a card type, for that card alone }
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
  const own = { name: (state.name || '').replace(/[^\p{L}\p{M}\d '’.-]/gu, '').replace(/\s+/g, ' ').trim(), pro: state.pronoun || '', tone: state.tone || '', ending: state.ending || '' };
  const names = seen => {
    const ctx = {};
    for (const k of Object.keys(values)) ctx[k] = () => { seen.add(k); return values[k]; };
    return ctx;
  };
  /** Names for a text, with the plain rules among them. */
  const allNames = (seen, roll) => {
    const ctx = names(seen);
    const value = k => { seen.add(k); return values[k]; };
    for (const [k, rule] of kit.rules) ctx[k] = () => textOf(pick(choicesOf(rule, value), roll));
    return ctx;
  };

  for (const { name, rule } of kit.facts) {
    const seen = new Set();
    const value = k => { seen.add(k); return values[k]; };
    let choice = pinned[name];
    if (!choice) {
      const seed = seedOf(ownerOf(name), name);
      let list = choicesOf(rule, value);
      const taken = listOf(rule.unlike).map(value).filter(Boolean);
      if (taken.length) {
        const free = list.filter(c => !taken.some(t => t === textOf(c) || (rule.apart && t[0].toUpperCase() === textOf(c)[0].toUpperCase())));
        if (free.length) list = free;
      }
      choice = { c: list.length ? pick(list, dice(seed)) : '', seed };
    } else if (own[name] && own[name] !== textOf(choice.c) && (name === 'tone' || name === 'ending')) kept.push(name);
    picks[name] = choice;
    let { c } = choice;
    // a name or pronoun you've asked for goes into every card, locked or not; the tone and ending can be held by a locked one
    if (own[name] && (name === 'pro' || !pinned[name])) c = everyChoice(rule).find(x => textOf(x) === own[name]) ?? c;
    if (c !== choice.c) picks[name] = { ...choice, c };
    if (name === 'hero' && own.name) c = own.name;
    const ctx = allNames(seen, dice(choice.seed ^ 0x5bd1e995));
    const got = { [name]: write(textOf(c), ctx, choice.seed) };
    if (typeof c === 'object') for (const [k, v] of Object.entries(c)) if (k !== 'text' && k !== 'w') got[fieldName(name, rule, k)] = write(v, ctx, mix(choice.seed, k));
    needs[name] = new Set([...seen].map(k => kit.factOf.get(k)).filter(f => f && f !== name));
    // a choice may lack a field that others have
    for (const f of fieldNames(name, rule)) values[f] = got[f] ?? '';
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
