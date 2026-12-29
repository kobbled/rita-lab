// Session sheets (M12.5): one page of prep, made from a kit's dice tables. A kit is generators/ttrpg/kits/<id>.json:
//   heading: the sheet's title, like "The {=Ship}"     talk: the title for its rumors and hooks     tables: its set of dice tables     npcs: its NPC setting
//   sections: [{ id, title, note?, facts?, rising?, lines: [[label, text with { }, { gate: how much higher }?]] }]  or  { id, title, npc: true, skip?: [lines], lines?: more of them }
// A line's third part can also be { author: 'lovecraft' }: a new sentence in that author's style, left out if there's no model of them.
// rising: the lines are put in the order of their table, so each is worse than the one before.
// facts are tables rolled once for the whole sheet, like the company's name: {=Megacorp} anywhere gives the same one. The
// section that lists a fact owns it: re-rolling that section changes the name everywhere, unless a locked section uses it.
//
// A sheet's state: { seed, seeds: { section: seed }, facts: { table: text }, locks: { section: { lines, facts: [names it uses] } }, gates }
import { fitState, rollText } from './engine-table.js';
import { mix } from './engine-story.js';
import { LINES, loadNpcs, writeLine } from './npc.js';
import { authorModel, passage } from './passage.js';
import { openSet, wordsFor } from '../lib/tables.js';

const kits = new Map();
export async function loadKit(id) {
  if (!kits.has(id)) {
    const r = await fetch(`generators/ttrpg/kits/${id}.json`);
    if (!r.ok) throw new Error(`Couldn’t load the ${id} kit (HTTP ${r.status})`);
    kits.set(id, await r.json());
  }
  const spec = kits.get(id);
  const names = [...new Set(spec.sections.flatMap(s => (s.lines || []).map(l => l[2]?.author)).filter(Boolean))];
  const [set, npcs, models] = await Promise.all([openSet(spec.tables), loadNpcs(spec.npcs), Promise.all(names.map(authorModel))]);
  // word lists are read every time: they can be changed on the Word pools page
  const { words } = await wordsFor(set);
  return { ...spec, set, words, people: npcs, authors: new Map(names.map((n, i) => [n, models[i]])), said: new Map() };
}

const seedOf = (state, section) => mix(state.seeds[section.id] ?? state.seed, section.id);
function roll(kit, state, text, seed, more = {}) {
  const gates = fitState(kit.set, state.gates);
  for (const [k, by] of Object.entries(more)) gates[k] += by;
  return rollText(kit.set, text, { seed, state: gates, words: kit.words, given: state.facts });
}

/** Facts that a locked section says, so they have to stay. */
export const heldFacts = state => [...new Set(Object.values(state.locks).flatMap(l => l.facts))];

/** Roll the facts these sections own again, except the held ones. */
function rollFacts(kit, state, sections, keep) {
  for (const s of sections) for (const name of s.facts || []) if (!keep.includes(name)) delete state.facts[name];
  for (const s of sections) for (const name of s.facts || []) {
    if (state.facts[name] != null) continue;
    const got = roll(kit, state, `{${name}}`, mix(seedOf(state, s), name));
    // kept as it's written in the table, so it can go in the middle of a sentence
    state.facts[name] = /^\p{Ll}/u.test(got.trail[1].row.text) ? got.text[0].toLowerCase() + got.text.slice(1) : got.text;
  }
}

/** A new sheet round the locked sections. */
export function newSheet(kit, seed, { locks = {}, facts = {}, gates = {}, seeds = {} } = {}) {
  // a locked section keeps its seed, so it reads the same when it's unlocked
  const state = { seed, seeds: Object.fromEntries(Object.entries(seeds).filter(([id]) => locks[id])), facts: { ...facts }, locks, gates };
  rollFacts(kit, state, kit.sections, heldFacts(state));
  return state;
}

/** A saved sheet, made to fit the kit as it is now. Null if there's nothing to keep. */
export function mendSheet(kit, saved) {
  if (!saved?.seed) return null;
  const ids = kit.sections.map(s => s.id);
  const names = kit.sections.flatMap(s => s.facts || []);
  const only = (o, list, ok) => Object.fromEntries(Object.entries(o || {}).filter(([k, v]) => list.includes(k) && ok(v)));
  const state = {
    seed: saved.seed, gates: fitState(kit.set, saved.gates),
    seeds: only(saved.seeds, ids, Number.isFinite), facts: only(saved.facts, names, v => typeof v === 'string' && v),
    locks: only(saved.locks, ids, l => Array.isArray(l?.facts) && Array.isArray(l?.lines) && l.lines.every(x => typeof x?.text === 'string')),
  };
  rollFacts(kit, state, kit.sections, names); // only the missing ones
  return state;
}

/** Another go at one section. */
export function rerollSection(kit, state, id, n) {
  const section = kit.sections.find(s => s.id === id);
  const next = { ...state, facts: { ...state.facts }, seeds: { ...state.seeds, [id]: mix(state.seed, `${id} ${n}`) } };
  rollFacts(kit, next, [section], heldFacts(next));
  return next;
}

/** Kept, since a sheet is read several times each time it's shown. */
function inStyle(kit, author, seed) {
  const model = kit.authors?.get(author);
  if (!model) return '';
  const id = `${author} ${seed}`;
  if (!kit.said.has(id)) kit.said.set(id, passage(model, seed));
  return kit.said.get(id);
}

/** The lines of one section: [{ label, text, way?, facts? }] */
export function linesOf(kit, state, section) {
  if (state.locks[section.id]) return state.locks[section.id].lines;
  const seed = seedOf(state, section);
  const person = section.npc ? LINES.filter(([id]) => !section.skip?.includes(id)).map(([id, label]) => ({ label, ...writeLine(kit.people, id, seed) })) : [];
  const seen = new Set();
  const rolled = (section.lines || []).filter(l => !l[2]?.author);
  const lines = rolled.map(([label, text, more], i) => {
    let got, rows;
    // no two lines should use the same row of a table
    for (let n = 0; n < 30; n++) { got = roll(kit, state, text, mix(seed, `${i} ${n}`), more); rows = got.trail.slice(1).filter(t => t.table.rows.length > 1).map(t => t.row); if (!rows.some(r => seen.has(r))) break; }
    rows.forEach(r => seen.add(r));
    return { label, text: got.text, facts: got.used, at: got.trail[1]?.row.from ?? 0 };
  });
  // the labels stay in place, and what they say goes from the top of the table down
  const order = section.rising ? [...lines].sort((a, b) => a.at - b.at) : lines;
  const done = lines.map(({ label }, i) => ({ label, text: order[i].text, facts: order[i].facts }));
  // an author's sentences go in their places last, so the rest rolls the same with or without them
  (section.lines || []).forEach(([label, , more], i) => {
    const text = more?.author && inStyle(kit, more.author, mix(seed, `${more.author} ${i}`));
    if (text) done.splice(section.lines.slice(0, i).filter(l => !l[2]?.author || kit.authors?.get(l[2].author)).length, 0, { label, text: `“${text}”`, facts: [] });
  });
  return [...person, ...done];
}

/** Lock a section, holding its words, or let it go. */
export function lockSection(kit, state, id) {
  const locks = { ...state.locks };
  if (locks[id]) delete locks[id];
  else {
    const section = kit.sections.find(s => s.id === id);
    const lines = linesOf(kit, state, section);
    locks[id] = { lines, facts: [...new Set([...(section.facts || []), ...lines.flatMap(l => l.facts || [])])] };
  }
  return { ...state, locks, seeds: { ...state.seeds, [id]: state.seeds[id] ?? state.seed } };
}

export const headingOf = (kit, state) => kit.heading.replace(/\{=([^{}]+)\}/g, (_, name) => state.facts[name]).replace(/^\p{Ll}/u, c => c.toUpperCase());

/** The whole sheet as Markdown. */
export const sheetText = (kit, state) => [`# ${headingOf(kit, state)}`, ...kit.sections.map(s => `## ${s.title}\n\n${linesOf(kit, state, s).map(l => `- ${l.label ? `**${l.label}:** ` : ''}${l.text}`).join('\n')}`)].join('\n\n');
