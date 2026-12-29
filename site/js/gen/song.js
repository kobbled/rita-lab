// Lyric mode (M10.10): songs, written by the poem engine one section at a time.
//
// The hook comes first (yours, or one it writes), then the chorus around it, then everything else.
// The chorus and the pre-chorus are written once and come back word for word.
// Lines follow targets from the lyric fitter: syllables ("8 6 8 6", sung to a steady beat) or a grid ("x X x X").
import { aside, below, endingsFor, fillLine, hasPartners, measureWord, settle, tryStanza } from './engine-poem.js';

export const SHAPES = {
  full: { title: 'Verse, chorus, bridge', parts: 'VCVCBC' },
  simple: { title: 'Verse and chorus', parts: 'VCVC' },
  first: { title: 'Chorus first', parts: 'CVCVBC' },
  pre: { title: 'With a pre-chorus', parts: 'VPCVPCBC' },
  story: { title: 'Three verses', parts: 'VCVCVC' },
};
export const HOOK_AT = { '': 'Any', first: 'Starts the chorus', last: 'Ends the chorus', both: 'Starts and ends it' };
export const RHYMES = { XAXA: 'Lines 2 and 4', ABAB: 'Alternate lines', AABB: 'Pairs of lines' };
export const MOST_LINES = 8;
const NAMES = { V: 'Verse', C: 'Chorus', P: 'Pre-chorus', B: 'Bridge' };
const RULES = { V: 'verse', C: 'chorus', P: 'pre', B: 'bridge' }; // each has rules for one line (verse1) and for two (verse2), and the mood's own (verse1_road)
const TRIES = 40;
const FILLS = 14000; // lines tried in a section before settling for slant rhymes, then before giving up
const SETTLE = 8; // more tries at fitting your words once a section works
const GOES = 4; // times to start over, when nothing fits or one of your words is left out
const LAYOUTS = 16; // ways of building a section to pick from
const MOOD = 0.65; // how often a line comes from the mood's own rules

/** A fitter target as the engine wants it. A plain count gets a steady beat that ends strong. */
const lineFor = ({ n, beats }) => (beats ? { beats } : n % 2 ? { beats: `1${'01'.repeat((n - 1) / 2)}` } : { meter: 'iambic', feet: n / 2 });

/**
 * The wordings of a rule that can fit these lines, grouped like writer.stock(). Most can't: they're the wrong length or beat.
 * Finding out uses random numbers, so it's done aside: a song mustn't depend on which were worked out before it.
 */
function fitting(writer, rule, lines) {
  writer.fitting ??= new Map();
  const id = JSON.stringify([rule, writer.vars, lines]);
  if (!writer.fitting.has(id)) {
    const state = { used: new Set(), bound: {} };
    writer.fitting.set(id, aside(() => writer.stock(rule).map(group => group.filter(w => w.length === lines.length && w.every((t, i) => fillLine(writer, t, lines[i], state, null)))).filter(g => g.length)));
  }
  return writer.fitting.get(id);
}

/** Rhyme letters for a section: XAXA, ABAB or AABB in fours; '' for a line that needn't rhyme. */
export function lettersFor(scheme, n) {
  return Array.from({ length: n }, (_, i) => {
    const block = Math.floor(i / 4);
    const size = Math.min(4, n - block * 4);
    const own = size === 4 ? scheme : { 1: 'X', 2: 'AA', 3: 'XAA' }[size];
    return own[i % 4] === 'X' ? '' : `${own[i % 4]}${block}`;
  });
}

/** The chorus: which lines are the hook, and what the others rhyme with (H is the hook). */
export function chorusRows(n, at) {
  const hook = i => (at === 'first' ? (n > 4 ? i % 4 === 0 : i % 2 === 0) : at === 'last' ? i === n - 1 : i === 0 || i === n - 1);
  return Array.from({ length: n }, (_, i) => {
    if (hook(i)) return { hook: true, letter: 'H' };
    if (at === 'first') return { letter: i % 2 ? 'B' : '' };
    if (at === 'last') return { letter: (n - 1 - i) % 2 ? '' : 'H' };
    return { letter: n === 3 ? 'H' : i === n - 2 && n % 2 ? '' : `B${Math.floor((i - 1) / 2)}` };
  });
}

const SMALL = new Set('a an the and but or nor for of on in to at by with from'.split(' '));
export const titleOf = hook => hook.replace(/[.,;:!]+$/, '').split(' ').map((w, i, all) => (i && i < all.length - 1 && SMALL.has(w.toLowerCase()) ? w.toLowerCase() : w.replace(/[a-z]/i, c => c.toUpperCase()))).join(' ');
/** Lyrics have a capital on each line and no stops at the ends. */
export const tidy = s => s.replace(/[.,;:]+$/, '').replace(/^[^a-z]*[a-z]/i, c => c.toUpperCase()).replace(/(^|[^A-Za-z'’])i(?=$|[^A-Za-z])/g, '$1I');

/** Read a hook you typed: { text, n, beats, end } or null if part of it has no sound. */
export function readHook(text) {
  const clean = String(text || '').replace(/\s+/g, ' ').trim();
  const w = clean && measureWord(clean);
  return w ? { text: tidy(clean), n: w.kinds.length, beats: '', end: w } : null;
}

/**
 * Write one song.
 * verse, chorus, bridge: targets, one per line. rhyme: a key of RHYMES. hook: from readHook(), or null to have one written.
 * Returns { title, text, seed, vars, sections: [{ name, lines: [{ text, n, beats, hook? }] }], slant, missed, moved } or null.
 * moved: your hook had too few rhymes for where you wanted it, so it starts the chorus.
 */
export function makeSong(writer, options) {
  let best = null;
  for (let go = 0; go < GOES && !(best && !best.missed.length); go++) {
    const song = trySong(writer, options, go);
    if (song && (!best || song.missed.length < best.missed.length)) best = song;
  }
  return best;
}

function trySong(writer, { seed, vars = {}, shape = 'full', verse, chorus, bridge, rhyme = 'XAXA', hook = null, hookAt = '', slant = false, words = [] }, go) {
  const chosen = settle(writer, seed, vars);
  const { rules } = writer.mode;
  const own = name => [name, ...Object.values(chosen).map(v => `${name}_${v}`)].filter(r => rules[r]);
  const unitsOf = part => [...own(`${RULES[part]}1`), ...own(`${RULES[part]}2`)];
  const parts = [...SHAPES[shape].parts];
  const kinds = [...new Set(parts)];
  // building a stock of wordings uses its own seed, so do that before anything is picked
  const endings = Object.fromEntries(kinds.map(k => [k, endingsFor(writer, { units: unitsOf(k) })]));
  endingsFor(writer, { units: own('hook') });
  const targetsOf = { V: verse, C: chorus, P: [verse[0], verse[0]], B: bridge };
  for (const k of kinds) {
    const lines = targetsOf[k].map(lineFor);
    lines.forEach((_, i) => unitsOf(k).forEach(r => { const size = /2(_|$)/.test(r) ? 2 : 1; if (i + size <= lines.length) fitting(writer, r, lines.slice(i, i + size)); }));
  }
  if (!hook) for (const i of [0, chorus.length - 1]) own('hook').forEach(r => fitting(writer, r, [lineFor(chorus[i])]));
  RiTa.randomSeed(seed + go * 7919);

  /** Rules of a size that can write the lines from here on; the mood's own come up more often. */
  const pickRule = (part, size, lines, at) => {
    const all = own(`${RULES[part]}${size}`).filter(r => fitting(writer, r, lines.slice(at, at + size)).length);
    const moody = all.filter(r => r !== `${RULES[part]}${size}`);
    return all.length ? RiTa.random(moody.length && moody.length < all.length ? (RiTa.random() < MOOD ? moody : all.filter(r => !moody.includes(r))) : all) : null;
  };
  /** Ways to build a section from rules for one line and for two. runs: how many lines stand together (the hook splits a chorus). */
  const layouts = (part, runs, lines) => Array.from({ length: LAYOUTS }, () => {
    const out = [];
    let at = 0;
    for (const n of runs) {
      for (const end = at + n; at < end;) {
        const pair = end - at > 1 && RiTa.random() < 0.6 ? pickRule(part, 2, lines, at) : null;
        const rule = pair || pickRule(part, 1, lines, at) || (end - at > 1 ? pickRule(part, 2, lines, at) : null);
        if (!rule) return null;
        out.push(rule);
        at += rule === pair || /2(_|$)/.test(rule) ? 2 : 1;
      }
    }
    return out;
  }).filter(Boolean);

  const reserved = words.flatMap(w => w.forms);
  let used = new Set(reserved);
  let said = new Set();
  let bound = {};
  let slanted = false;
  const placed = new Set();

  /** Write rows with one of the plans. Nothing is said twice in a song, unless it has to be. */
  function write(plans, units, rows, rhymes, todo, spare = 0) {
    if (!plans.length) return null;
    const lines = rows.map(r => r.line);
    // an adverb is added to a line and a name replaces "the river", so wordings of another length can fit too
    const resized = todo.some(w => words[w].kind === 'adverb' || words[w].kind === 'name');
    const own = { ...writer, mode: { ...writer.mode, plans: { part: plans }, soften: {} }, stock: (rule, at) => (resized && RiTa.random() < 0.5 ? writer.stock(rule) : fitting(writer, rule, lines.slice(at, at + (/2(_|$)/.test(rule) ? 2 : 1)))) };
    const form = { plan: 'part', units, linked: true };
    const mine = todo.length ? { words, todo } : null;
    for (const loose of slant ? [true] : [false, true]) {
      for (const fresh of [true, false]) { // then let words from earlier sections come back
        let done = null;
        let extra = 0;
        const stop = own.fills + FILLS;
        const before = { used: fresh ? used : new Set(reserved), said: fresh ? said : new Set(), bound, rhymes, spare };
        for (let i = 0; i < TRIES && own.fills < stop && !(done && (!mine || done.placed.size === todo.length || extra >= SETTLE)); i++) {
          const got = tryStanza(own, form, rows, before, true, loose, mine);
          if (done) extra += 1;
          if (got && (!done || got.placed.size > done.placed.size)) done = got;
        }
        if (!done) continue;
        slanted ||= loose && rows.some((r, i) => r.letter && rows.some((q, j) => q.letter === r.letter && done.lines[j].end.key !== done.lines[i].end.key) || (rhymes[r.letter] || []).some(w => w.key !== done.lines[i].end.key));
        used = new Set([...used, ...done.used]);
        said = new Set([...said, ...done.said]);
        bound = done.bound;
        done.placed.forEach(w => placed.add(w));
        return done.lines.map(l => ({ ...l, text: tidy(l.text) }));
      }
    }
    return null;
  }

  // which section each of your words is meant for; one that doesn't fit moves on to the next
  const order = ['C', ...parts.filter((p, i) => p === 'V' || (p !== 'C' && parts.indexOf(p) === i))];
  const share = words.map((_, w) => [w, below(order.length)]);
  const due = s => share.filter(([w, at]) => at <= s && !placed.has(w)).map(p => p[0]);

  // the hook, then the chorus around it
  let at = hookAt || RiTa.random(['first', 'last', 'both']);
  let moved = false;
  const need = () => chorusRows(chorus.length, at).filter(r => !r.hook && r.letter === 'H').length;
  let line = hook;
  if (line) {
    if (need() && !hasPartners(line.end, endings.C, need() + 1)) { moved = !!hookAt && hookAt !== 'first'; at = 'first'; }
    said = new Set(line.end.words);
    used = new Set([...used, ...line.end.words]);
  } else {
    const target = chorus[at === 'last' ? chorus.length - 1 : 0];
    // it has to rhyme with chorus lines, so its last word is checked against theirs
    const got = write(own('hook').filter(r => fitting(writer, r, [lineFor(target)]).length).flatMap(r => (r === 'hook' ? [[r]] : [[r], [r]])), need() ? unitsOf('C') : own('hook'), [{ line: lineFor(target), letter: need() ? 'H' : '' }], {}, [], need() + 1);
    if (!got) return null;
    [line] = got;
  }
  const rows = chorusRows(chorus.length, at).map((r, i) => ({ ...r, line: lineFor(chorus[i]) }));
  const runs = [];
  rows.forEach((r, i) => { if (r.hook) return; if (i && !rows[i - 1].hook) runs[runs.length - 1] += 1; else runs.push(1); });
  const open = rows.filter(r => !r.hook);
  const fresh = runs.length ? write(layouts('C', runs, open.map(r => r.line)), unitsOf('C'), open, { H: [line.end] }, due(0)) : [];
  if (!fresh) return null;
  const once = { C: rows.map(r => (r.hook ? { ...line, hook: true } : fresh.shift())) };

  const sections = new Map(); // place in the song -> lines
  let step = 0;
  for (const [i, part] of parts.entries()) {
    if (part !== 'V' && once[part]) { sections.set(i, once[part]); continue; }
    step += 1;
    const lineUp = targetsOf[part].map(lineFor);
    const letters = lettersFor(part === 'V' ? rhyme : 'AABB', lineUp.length);
    const lines = write(layouts(part, [lineUp.length], lineUp), unitsOf(part), lineUp.map((line, k) => ({ line, letter: letters[k] })), {}, due(step));
    if (!lines) return null;
    if (part !== 'V') once[part] = lines;
    sections.set(i, lines);
  }

  let verses = 0;
  const all = parts.map((p, i) => ({ name: p === 'V' ? `${NAMES.V} ${++verses}` : NAMES[p], lines: sections.get(i).map(({ text, n, beats, hook: h }) => ({ text, n, beats, ...(h ? { hook: true } : {}) })) }));
  const body = all.map(s => `[${s.name}]\n${s.lines.map(l => l.text).join('\n')}`).join('\n\n');
  const heard = ` ${body.toLowerCase().replace(/[^a-z'\n ]/g, ' ').replace(/\s+/g, ' ')} `;
  const missed = words.filter((y, w) => !placed.has(w) && !y.forms.some(f => heard.includes(` ${f.toLowerCase()} `))).map(w => w.text);
  const title = titleOf(line.text);
  return { title, text: `${title}\n\n${body}`, seed, vars: chosen, sections: all, slant: slanted, missed, moved };
}
