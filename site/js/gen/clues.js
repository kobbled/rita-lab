// Mysteries with three clues for every answer (M12.3). The party will miss one, misread one, and find one.
// generators/ttrpg/clues.txt has the crimes, the answers, and four clues of different kinds for each answer: three are used.
//
// A mystery: { seed, seeds, blank, crime: { title, it, text, victim }, parts: { who|why|where: PART }, suspects: [{ name, role, looks, truth }],
//   own: [{ id, question, ...PART }], locks: { crime|who|why|where|suspects: true } }     PART: { answer, clues: [{ kind, text, hint?, found }], spare }
import { mix } from './engine-story.js';
import { writeLine } from './npc.js';
import { dice } from '../lib/render.js';

export const KINDS = { thing: 'To find', word: 'Somebody says', trace: 'To notice', paper: 'To read' };
export const PARTS = ['who', 'why', 'where'];
const ORDER = Object.keys(KINDS);
const pick = (list, rnd) => list[Math.floor(rnd() * list.length)];
const stop = s => (/[.!?”]$/.test(s) ? s : `${s}.`);

export function parseClues(text) {
  const out = { crimes: [], who: [], why: [], where: [], looks: [], ask: [] };
  for (const part of text.split(/^# /m).slice(1)) {
    const [head, ...body] = part.split('\n');
    const lines = body.map(l => l.trim());
    const cells = l => l.split('|').map(s => s.trim());
    if (/^crime/.test(head)) out.crimes = lines.filter(Boolean).map(l => { const [title, it, what, victim] = cells(l); return { title, it, text: what, victim: !!victim }; });
    else if (/^looks/.test(head)) out.looks = lines.filter(Boolean).map(l => { const [looks, truth] = cells(l); return { looks, truth }; });
    else {
      const clue = l => { const at = l.indexOf(':'); return { kind: l.slice(0, at), text: l.slice(at + 1).trim() }; };
      if (head === 'ask') out.ask = lines.filter(Boolean).map(clue);
      else for (const block of lines.join('\n').trim().split(/\n\n+/)) {
        const [first, ...rest] = block.split('\n');
        const [answer, victim] = cells(first);
        out[head].push({ answer, victim: !!victim, clues: rest.map(clue) });
      }
    }
  }
  return out;
}

let data = null;
export function loadClues() {
  data ??= fetch('generators/ttrpg/clues.txt').then(r => { if (!r.ok) throw new Error(`Couldn’t load the clues (HTTP ${r.status})`); return r.text(); }).then(parseClues)
    .catch(e => { data = null; throw e; });
  return data;
}

export const questionOf = (id, m) => ({ who: 'Who did it?', why: 'Why?', where: `Where’s ${m.crime.it}?` })[id];

function shuffle(list, rnd) {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}

/** One answer and its three clues, with the fourth to spare. people: a setting from loadNpcs. */
function drawPart(book, people, id, seed, crime) {
  const rnd = dice(mix(seed, id));
  const row = pick(book[id].filter(r => !r.victim || crime.victim), rnd);
  const clues = shuffle(row.clues, rnd).map(c => ({ ...c, text: c.text.replaceAll('{it}', crime.it), found: false }));
  const answer = id === 'who' ? [writeLine(people, 'name', mix(seed, 'who')).text, writeLine(people, 'role', mix(seed, 'who')).text, row.answer].map(stop).join(' ') : stop(row.answer);
  return { answer, clues: clues.slice(0, 3).sort((a, b) => ORDER.indexOf(a.kind) - ORDER.indexOf(b.kind)), spare: clues.slice(3) };
}

/** Two others who look as if they did it. */
function drawSuspects(book, people, seed, culprit) {
  const rnd = dice(mix(seed, 'suspects'));
  const taken = [culprit];
  return shuffle(book.looks, rnd).slice(0, 2).map((row, i) => {
    let name, n = 0;
    do name = writeLine(people, 'name', mix(seed, `suspect ${i} ${n++}`)).text; while (taken.some(t => t.startsWith(name)) && n < 20);
    taken.push(name);
    return { name, role: writeLine(people, 'role', mix(seed, `suspect ${i}`)).text, ...row };
  });
}

/** Locked answers were written for this crime, so it stays with them. */
export const crimeHeld = m => ['crime', 'why', 'where'].some(k => m.locks[k]);

/** Draw everything that isn't locked. */
function fill(book, people, m) {
  const seedOf = id => m.seeds[id] ?? m.seed;
  const next = { ...m, parts: { ...m.parts } };
  if (!next.crime || !crimeHeld(m)) next.crime = { ...pick(book.crimes, dice(mix(seedOf('crime'), 'crime'))) };
  for (const id of PARTS) if (!m.locks[id] || !m.parts[id]) next.parts[id] = drawPart(book, people, id, seedOf(id), next.crime);
  if (!m.locks.suspects || !m.suspects) next.suspects = drawSuspects(book, people, seedOf('suspects'), next.parts.who.answer);
  return next;
}

/** A new mystery round what's locked. Your own questions stay. */
export function newMystery(book, people, seed, from = {}) {
  const locks = from.blank ? {} : from.locks || {};
  const seeds = Object.fromEntries(Object.entries(from.seeds || {}).filter(([id]) => locks[id]));
  return fill(book, people, { seed, seeds, blank: false, crime: from.blank ? null : from.crime, parts: from.blank ? {} : from.parts || {}, suspects: from.blank ? null : from.suspects, own: from.blank ? [] : from.own || [], locks });
}

/** The same mystery with people from another setting. Found clues, and answers without a name in them, stay. */
export function recast(book, people, m) {
  if (m.blank) return m;
  const next = fill(book, people, { ...m, locks: { ...m.locks, crime: true, why: true, where: true } });
  if (!m.locks.who) next.parts.who = { ...m.parts.who, answer: next.parts.who.answer };
  return { ...next, locks: m.locks };
}

/** Another go at one part. */
export function rerollPart(book, people, m, id, n) {
  const held = Object.fromEntries(['crime', ...PARTS, 'suspects'].filter(k => k !== id).map(k => [k, true]));
  const next = fill(book, people, { ...m, seeds: { ...m.seeds, [id]: mix(m.seed, `${id} ${n}`) }, locks: held });
  return { ...next, locks: m.locks };
}

/** Another crime. What's missing has another name, so the clues are written again. */
export function rerollCrime(book, people, m, n) {
  const seeds = { ...m.seeds, crime: mix(m.seed, `crime ${n}`) };
  return { ...fill(book, people, { ...m, seeds, locks: { who: true, suspects: true } }), locks: m.locks };
}

const asked = (book, kind, seed) => pick(book.ask.filter(a => a.kind === kind), dice(seed)).text;

/** A question of your own, with three clues to write. Each has a hint. */
export function ownPart(book, id, question, seed) {
  return { id, question, answer: '', clues: ORDER.slice(0, 3).map(kind => ({ kind, text: '', hint: asked(book, kind, mix(seed, `${id} ${kind}`)), found: false })), spare: [] };
}

/** Nothing written yet: three questions for you to answer. */
export const blankMystery = (book, seed) => ({
  seed, seeds: {}, blank: true, crime: { title: '', it: 'it', text: '', victim: true }, parts: {}, suspects: [], locks: {},
  own: [['own1', 'Who did it?'], ['own2', 'Why?'], ['own3', 'Where’s the proof?']].map(([id, q]) => ownPart(book, id, q, seed)),
});

/** Another hint for a clue that isn't written. */
export function newHint(book, clue, seed) {
  for (let n = 0; n < 12; n++) { const hint = asked(book, clue.kind, mix(seed, `${n}`)); if (hint !== clue.hint) return { ...clue, hint }; }
  return clue;
}

/** A clue swapped for the spare one. */
export function swapClue(part, i) {
  if (!part.spare.length) return part;
  const [next, ...rest] = part.spare;
  const { kind, text } = part.clues[i];
  return { ...part, clues: part.clues.map((c, j) => (j === i ? { ...next, found: false } : c)), spare: [...rest, { kind, text, found: false }] };
}

/** A fourth clue, for when three weren't enough. */
export function moreClues(book, part, seed) {
  if (part.spare.length) return { ...part, clues: [...part.clues, part.spare[0]], spare: part.spare.slice(1) };
  const kind = ORDER.find(k => !part.clues.some(c => c.kind === k)) || pick(ORDER, dice(seed));
  return { ...part, clues: [...part.clues, { kind, text: '', hint: asked(book, kind, seed), found: false }] };
}

/** How a set of clues stands: { written, found, says } */
export function standing({ clues }) {
  const written = clues.filter(c => c.text.trim()).length, found = clues.filter(c => c.found).length;
  const short = 3 - written;
  return { written, found, says: short > 0 ? `${short} more clue${short > 1 ? 's' : ''} to write` : found ? `${found} of ${written} found` : `${written} clues` };
}

const isPart = p => !!p && typeof p.answer === 'string' && Array.isArray(p.spare) && Array.isArray(p.clues) && [...p.clues, ...p.spare].every(c => Object.hasOwn(KINDS, c?.kind) && typeof c.text === 'string');
/** A saved mystery, or null if it can't be read. */
export function mendMystery(m) {
  if (!Number.isFinite(m?.seed) || typeof m.crime?.title !== 'string' || typeof m.crime.text !== 'string' || typeof m.crime.it !== 'string') return null;
  if (!Array.isArray(m.own) || !m.own.every(p => isPart(p) && typeof p.id === 'string' && typeof p.question === 'string')) return null;
  if (!m.blank && !(PARTS.every(id => isPart(m.parts?.[id])) && Array.isArray(m.suspects) && m.suspects.every(s => ['name', 'role', 'looks', 'truth'].every(k => typeof s?.[k] === 'string')))) return null;
  return { ...m, blank: !!m.blank, seeds: m.seeds || {}, locks: m.locks || {}, parts: m.parts || {}, suspects: m.suspects || [] };
}

/** The questions, in order: [{ id, question, part, own }] */
export const questions = m => [
  ...(m.blank ? [] : PARTS.map(id => ({ id, question: questionOf(id, m), part: m.parts[id], own: false }))),
  ...m.own.map(p => ({ id: p.id, question: p.question, part: p, own: true })),
];

/** As Markdown. Found clues are ticked. */
export function mysteryText(m) {
  const flat = s => s.trim().replace(/\s*\n\s*/g, ' ');
  const out = [`# ${flat(m.crime.title) || 'A mystery'}`];
  if (m.crime.text.trim()) out.push(m.crime.text.trim());
  for (const { question, part } of questions(m)) {
    out.push(`## ${flat(question) || 'A question'}`);
    if (part.answer.trim()) out.push(part.answer.trim());
    out.push(part.clues.map(c => `- [${c.found ? 'x' : ' '}] **${KINDS[c.kind]}:** ${flat(c.text) || `*to write: ${c.hint || ''}*`}`).join('\n'));
  }
  if (m.suspects.length) out.push('## Also looks guilty', m.suspects.map(s => `- **${s.name}.** ${stop(s.role)} ${stop(s.looks)} *In truth: ${s.truth.charAt(0).toLowerCase()}${stop(s.truth).slice(1)}*`).join('\n'));
  return out.join('\n\n');
}
