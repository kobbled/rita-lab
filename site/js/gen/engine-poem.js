// Poem engine (M10.1): turns a mode (generators/poem/*.json) and a form (generators/forms.json) into poems.
//
// RiScript decides what a line says; the engine decides which words go in it.
//   1. A mode's rules expand to one or more lines, split by " / ", with slots left in:
//        "the <bird> <bird_v:s> over the <water>,"
//   2. Each line is filled so its syllables fit the form exactly. Every way of filling the slots is weighed at once
//      (backwards over the line, then a weighted pick forwards), so a line either fits or its wording can't.
//   3. If it can't fit, or nothing rhymes, another wording is tried, and after many tries the stanza starts over.
// Expanding is the slow part, so each rule is expanded once into a stock of wordings that lines are drawn from.
//
// Slots: <pool>, <pool:form>, <pool:form=name>. Forms: a (a heron), pl (herons), s (sings), ed, ing, pp.
//   =name remembers the word: any later line that has a slot with the same name gets the same word.
// A pool can also be a list of scraps cut from a text (gen/cutup.js): [{ text, from }]. A poem uses one scrap from a line, at most.
// All randomness is RiTa.random, so a seed gives the same poem (while the word lists stay the same).
import { beatCost, sylsOf, wordsOf } from '../lib/scan.js';
import { distance, isVowel, score, soundOf } from '../lib/sound.js';
import { inflect } from '../lib/morph.js';
import { wordsFor } from '../lib/pools.js';
import { checkGuesses } from '../lib/lookup.js';
import { joinScraps, placings, scrapForms } from './yourwords.js';

const TAGS = { pl: 'nns', s: 'vbz', ed: 'vbd', ing: 'vbg', pp: 'vbn' };
const TOKEN = /<([a-z_]\w*)(?::([a-z]+))?(?:=(\w+))?>|['’]?[A-Za-z][A-Za-z'’]*/g;
const STOCK = 30; // expansions of each alternative of a rule
const WORDINGS = 8; // tries at one alternative before moving on, so the easy ones don't crowd out the rest
const UNIT_TRIES = 160;
const STANZA_TRIES = 25;
const PLACE_TRIES = 90; // tries at fitting each number of your words into a rule's lines
const STEPS_BACK = 14; // times one go at a form with refrains may step back and pick again: 13 linked lines are too many to start over
const MOST_FILLS = 24000; // lines tried for a form with refrains before turning to slant rhymes, then before giving up
const SPARE = 2; // forms with refrains start from a rhyme with this many words to spare, if they can
const STALLED = 6; // stanzas tried without getting more of your words in, before settling
const PICKY = 4; // how strongly a smoother rhythm is preferred
const SLANT = 78; // lowest near-rhyme score that counts as a slant rhyme
const ARTICLES = new Set(['a', 'an', 'the']);
const CLIPPED = new Set(['every']); // said with a syllable fewer than the dictionary gives: ev'ry
const PEOPLE = { medium: 'mediums' }; // not "media": pools mean the person
const PLAIN = new Set(`a an the and or but nor so yet as at by for from in into of off on onto out over past through to toward under up upon with
i you he she it we they me my your his her its our their this that these those who what when where how all no not is are was were be been has have had
do does did will would can could than then there here one still again now only every each if while after before between beneath beside beyond above across
along among around behind below down near somewhere`.split(/\s+/));

// ---------- meter ----------

/** Beat patterns for a line of a meter, each with how often it's welcome. */
export function beatsFor({ meter, feet }) {
  if (meter === 'iambic') return [{ beats: '01'.repeat(feet), weight: 1 }, { beats: `10${'01'.repeat(feet - 1)}`, weight: 0.3 }];
  if (meter === 'trochaic') return [{ beats: '10'.repeat(feet), weight: 1 }, { beats: `${'10'.repeat(feet - 1)}1`, weight: 1 }];
  if (meter === 'anapestic') return [{ beats: `01${'001'.repeat(feet - 1)}`, weight: 1 }, { beats: '001'.repeat(feet), weight: 0.6 }];
  throw new Error(`The engine doesn’t know the meter “${meter}”.`);
}

/** What a form asks of a line: [{ n, beats?, weight }]. A line is { syllables }, { min, max }, { meter, feet } or { beats: '0101' }. */
function targets(line) {
  if (line.beats) return [{ beats: line.beats, n: line.beats.length, weight: 1 }];
  if (line.meter) return beatsFor(line).map(b => ({ ...b, n: b.beats.length }));
  if (line.syllables) return [{ n: line.syllables, weight: 1 }];
  return Array.from({ length: line.max - line.min + 1 }, (_, i) => ({ n: line.min + i, weight: 1 }));
}

// ---------- words ----------

/** { text, base, kinds, words, key, ... } for a word or phrase, or null if a part of it has no sound. */
export function measureWord(text, base = text) {
  const parts = wordsOf(text);
  const kinds = [];
  const letters = [];
  let last = null;
  for (const p of parts) {
    const s = sylsOf(p);
    if (!s) return null;
    const lower = p.text.toLowerCase();
    letters.push(lower);
    // an article on the beat ("in THE cold") sounds wrong, so treat it like an unstressed syllable
    kinds.push(...(ARTICLES.has(lower) ? ['weak'] : s.kinds.length > s.e.n || CLIPPED.has(lower) ? s.short : s.kinds));
    last = s.e;
  }
  if (!last) return null;
  return { text, base, kinds, sig: kinds.join(), words: letters, key: last.key, end: last, sound: last.ph.join() };
}

const single = (phrase, tag) => { // herons, water lilies; verbs change their first word: leans into
  const at = tag === 'nns' ? phrase.lastIndexOf(' ') + 1 : 0;
  const stop = tag === 'nns' ? phrase.length : (phrase.indexOf(' ') < 0 ? phrase.length : phrase.indexOf(' '));
  return phrase.slice(0, at) + (tag === 'nns' && PEOPLE[phrase.slice(at)] || inflect(phrase.slice(at, stop), tag)) + phrase.slice(stop);
};
const an = word => { const s = soundOf(wordsOf(word)[0]?.text || word); return s && isVowel(s.ph[0]) ? 'an' : 'a'; };

function inForm(word, form) {
  if (!form) return word;
  if (form === 'a') return `${an(word)} ${word}`;
  if (!TAGS[form]) throw new Error(`unknown word form “:${form}” (use a, ${Object.keys(TAGS).join(', ')})`);
  return single(word, TAGS[form]);
}

/** Rhymes, and isn't the same sound again (sea / see, leaf / belief). */
function rhymesWith(a, b, slant) {
  if (a.sound === b.sound) return false;
  if (a.key === b.key) return a.end.stressedOnset !== b.end.stressedOnset;
  return slant && a.end.rhyme.v.length === b.end.rhyme.v.length && score(distance(a.end.rhyme, b.end.rhyme)) >= SLANT;
}

// ---------- loading ----------

let formsPromise = null;
export function loadForms() {
  formsPromise ??= fetch('generators/forms.json').then(r => { if (!r.ok) throw new Error('The poem forms didn’t load.'); return r.json(); })
    .catch(e => { formsPromise = null; throw e; });
  return formsPromise;
}
const specs = new Map();
export function loadMode(id) {
  if (!specs.has(id)) {
    specs.set(id, fetch(`generators/poem/${encodeURIComponent(id)}.json`).then(r => { if (!r.ok) throw new Error(`There is no poem mode called “${id}”.`); return r.json(); })
      .catch(e => { specs.delete(id); throw e; }));
  }
  return specs.get(id);
}

/** Rules may be written as lists of alternatives. */
const joined = v => (Array.isArray(v) ? v.join(' | ') : v);

/**
 * Work something out with random numbers of its own, and leave RiTa's where they were. For what's worked out once and
 * kept: whenever that happens, it comes out the same, and the poem being written goes on as if it hadn't.
 */
export function aside(make) {
  const r = RiTa.randomizer;
  const { mt, mti } = r;
  r.mt = [...mt];
  try {
    RiTa.randomSeed(1);
    return make();
  } finally { Object.assign(r, { mt, mti }); }
}

/**
 * Get a mode ready to write: load its words and compile its rules. Returns a writer for makePoem.
 * problems lists word pools that couldn't be loaded.
 */
export async function prepare(mode) {
  const problems = [];
  const lists = new Map(); // "pool" or "pool/value" -> words
  const read = async (key, text) => {
    const { words, errors } = await wordsFor(text);
    problems.push(...errors);
    lists.set(key, words);
  };
  await Promise.all(Object.entries(mode.pools).filter(([, def]) => !Array.isArray(def)).flatMap(([name, def]) => (typeof def === 'string' ? [read(name, def)]
    : Object.entries(def.of).map(([value, text]) => read(`${name}/${value}`, [def.all, text].filter(Boolean).join(', '))))));
  // words you've added to a list may have no known sound yet; ask CMUdict if wordtools is there
  await checkGuesses([...lists.values()].flat().flatMap(w => wordsOf(w).map(x => x.text.toLowerCase())));
  const vars = {};
  const context = Object.fromEntries(Object.keys(mode.vars || {}).map(v => [v, () => vars[v]]));
  const rules = Object.fromEntries(Object.entries(mode.rules).map(([k, v]) => [k, joined(v)]));
  const refs = text => [...text.matchAll(/[$#]([A-Za-z_]\w*)/g)].map(m => m[1]);
  const stocks = new Map();

  /** Wordings of a rule, grouped by alternative: [[lines, ...], ...], each line a template. Its own seed keeps poems repeatable. */
  function stock(rule) {
    // only the rules this one needs: RiScript reads the whole grammar on every expansion
    const used = new Set();
    const queue = [rule];
    while (queue.length) {
      const name = queue.pop();
      if (used.has(name)) continue;
      used.add(name);
      if (rules[name] === undefined && !(name in context)) throw new Error(`The mode “${mode.id}” has no rule called “${name}”.`);
      queue.push(...refs(rules[name] || ''));
    }
    const id = [rule, ...Object.keys(context).filter(v => used.has(v)).map(v => vars[v])].join('/');
    if (!stocks.has(id)) {
      const mine = Object.fromEntries([...used].filter(n => rules[n] !== undefined && n !== rule).map(n => [n, rules[n]]));
      stocks.set(id, aside(() => [mode.rules[rule]].flat().map(start => {
        const grammar = RiTa.grammar({ start, ...mine }, context);
        const texts = new Set(Array.from({ length: STOCK }, () => String(grammar.expand()).replace(/\s+/g, ' ').trim()));
        return [...texts].map(text => text.split('/').map(t => parseTemplate(t.trim().replace(/ +([,.;:!?])/g, '$1'))));
      })));
    }
    return stocks.get(id);
  }
  const measured = new Map();

  /** Every word of a pool in a form, measured. A pool can depend on a variable (words of the season). */
  function words(pool, form = '') {
    const def = mode.pools[pool];
    if (!def) throw new Error(`The mode “${mode.id}” uses <${pool}>, but has no pool with that name.`);
    const key = typeof def === 'string' || Array.isArray(def) ? pool : `${pool}/${vars[def.by]}`;
    const id = `${key}:${form}`;
    if (!measured.has(id) && Array.isArray(def)) {
      measured.set(id, def.map(s => { const w = measureWord(s.text); return w && { ...w, from: `#${s.from}` }; }).filter(Boolean));
    }
    if (!measured.has(id)) measured.set(id, (lists.get(key) || []).map(w => measureWord(inForm(w, form), w)).filter(Boolean));
    return measured.get(id);
  }
  const kinds = new Map(Object.entries(mode.kinds || {}).flatMap(([kind, list]) => list.map(p => [p, kind])));
  const kindOf = pool => (Array.isArray(mode.pools[pool]) ? 'scrap' : kinds.get(pool) || '');

  /** The ways one of your words can fill a slot, measured. */
  function yours(word, { pool, form }) {
    const id = `yours:${word.kind}:${word.base}:${kindOf(pool) === 'scrap' ? pool : ''}:${form}`;
    if (!measured.has(id)) {
      const mine = t => { const w = measureWord(t, word.base); return w && { ...w, mine: true }; };
      const texts = kindOf(pool) === 'scrap' ? [...scrapForms(word, pool), ...joinScraps(word, pool, mode.pools[pool])] : [inForm(word.base, form)];
      // a scrap that already has the word in it is best of all
      const found = kindOf(pool) === 'scrap' ? words(pool).filter(w => ` ${w.text.toLowerCase()} `.includes(` ${word.forms.find(f => ` ${w.text.toLowerCase()} `.includes(` ${f} `))} `)) : [];
      measured.set(id, [...found.map(w => ({ ...w, mine: true })), ...texts.map(mine).filter(Boolean)]);
    }
    return measured.get(id);
  }
  return { mode, vars, words, yours, kindOf, stock, problems, endings: new Map(), fills: 0 };
}

// ---------- lines ----------

/** "the <bird:s>, over" -> { items: [{ word } | { pool, form, name }], gaps: [text before each item..., text after the last] }. */
function parseTemplate(text) {
  const items = [];
  const gaps = [];
  let at = 0;
  for (const m of text.matchAll(TOKEN)) {
    gaps.push(text.slice(at, m.index));
    at = m.index + m[0].length;
    items.push(m[1] ? { pool: m[1], form: m[2] || '', name: m[3] || '' } : { word: m[0] });
  }
  return { items, gaps: [...gaps, text.slice(at)] };
}

const literal = new Map();
function literalWord(w) {
  if (!literal.has(w)) literal.set(w, measureWord(w));
  return literal.get(w);
}

/** A list's words by rhyme sound. Lists are kept, so each is sorted once. */
const rhymeLists = new WeakMap();
function withKey(list, key) {
  if (!rhymeLists.has(list)) rhymeLists.set(list, Map.groupBy ? Map.groupBy(list, w => w.key) : list.reduce((m, w) => (m.get(w.key)?.push(w) || m.set(w.key, [w]), m), new Map()));
  return rhymeLists.get(list).get(key) || [];
}

/** A scrap that comes from a line already cut, or repeats a word that matters. */
const sharesScrap = (w, used, own) => used.has(w.from) || (w.main ??= w.words.filter(x => !PLAIN.has(x))).some(x => used.has(x) || own.has(x));

const NONE = new Set();

/** The scraps not used up yet. Kept until another is used, since many wordings are tried against the same ones. */
const free = new WeakMap(); // used -> scraps -> those still free. A set that has been looked at here is never added to.
function freeScraps(all, used) {
  if (!free.has(used)) free.set(used, new Map());
  const known = free.get(used);
  if (!known.has(all)) known.set(all, all.filter(w => !sharesScrap(w, used, NONE)));
  return known.get(all);
}

/** A list in groups that sound alike to the meter. */
function bySound(list) {
  const groups = new Map();
  for (const w of list) (groups.get(w.sig) || groups.set(w.sig, []).get(w.sig)).push(w);
  return [...groups.values()];
}

/** A whole number from 0 to n - 1. (RiTa.random(n) can give fractions.) */
export const below = n => Math.floor(RiTa.random() * n);

/** Pick from [value, weight] pairs with RiTa's random numbers. */
function weighted(pairs) {
  let r = RiTa.random() * pairs.reduce((t, p) => t + p[1], 0);
  for (const p of pairs) { r -= p[1]; if (r <= 0) return p[0]; }
  return pairs[pairs.length - 1][0];
}

/** Weight of a stress signature laid on beats from i; 0 if it clashes. Without beats every fit is as good. */
function fit(kinds, beats, i) {
  if (!beats) return 1;
  let cost = 0;
  for (let j = 0; j < kinds.length; j++) {
    const c = beatCost(kinds[j], beats[i + j]);
    if (c >= 0.9) return 0;
    cost += c;
  }
  return Math.exp(-PICKY * cost);
}

/**
 * Fill one line. state: { used: Set, bound: {name: word} }. rule(word) says if a last word is allowed.
 * Returns { text, n, end, picks } or null if the wording can't fit.
 */
export function fillLine(writer, { items, gaps }, line, state, allowed) {
  if (!items.length) return null;
  writer.fills += 1;
  const own = new Set(items.filter(it => it.word).map(it => it.word.toLowerCase()));
  // candidates for each item, grouped by stress signature
  const slots = [];
  // the last word first: it has to rhyme, so it's the likeliest to rule the wording out
  for (let k = items.length - 1; k >= 0; k--) {
    const it = items[k];
    let list;
    // rhyme before anything else: it rules out the most, and the rest is slow with a long text's scraps
    const ends = k === items.length - 1 && allowed;
    const rhyming = l => (ends ? (ends.key ? withKey(l, ends.key) : l).filter(ends) : l);
    const mine = it.yours ?? (it.name ? state.bound[it.name]?.yours : undefined); // one of your words, here or earlier under this name
    if (mine !== undefined) list = rhyming(writer.yours(state.yours[mine], it));
    else if (it.word) { const w = literalWord(it.word); list = w && (!ends || ends(w)) ? [w] : []; } else {
      const bound = it.name && state.bound[it.name];
      const all = writer.words(it.pool, it.form);
      list = (all[0]?.from ? rhyming(ends ? all : freeScraps(all, state.used)) : rhyming(all)).filter(w => (w.from ? !((ends && sharesScrap(w, state.used, NONE)) || (own.size && sharesScrap(w, NONE, own))) : bound ? w.base === bound : !state.used.has(w.base) && !w.words.some(x => own.has(x) && !PLAIN.has(x))));
    }
    if (!list.length) return null;
    slots[k] = bySound(list);
  }

  // back[k][i]: total weight of filling items k.. from syllable i to the end
  const tables = targets(line).map(t => {
    const back = Array.from({ length: slots.length + 1 }, () => new Float64Array(t.n + 1));
    back[slots.length][t.n] = 1;
    const best = back.map(row => Float64Array.from(row)); // the smoothest single way, to compare beat patterns by
    for (let k = slots.length - 1; k >= 0; k--) {
      for (let i = 0; i < t.n; i++) {
        let sum = 0;
        for (const g of slots[k]) {
          const next = i + g[0].kinds.length;
          if (next > t.n || !back[k + 1][next]) continue;
          const f = fit(g[0].kinds, t.beats, i);
          sum += g.length * f * back[k + 1][next];
          best[k][i] = Math.max(best[k][i], f * best[k + 1][next]);
        }
        back[k][i] = sum;
      }
    }
    return { t, back, weight: t.weight * best[0][0] };
  }).filter(x => x.weight);
  if (!tables.length) return null;

  const { t, back } = weighted(tables.map(x => [x, x.weight]));
  const picks = [];
  let i = 0;
  for (let k = 0; k < slots.length; k++) {
    const taken = new Set(picks.filter((p, j) => !items[j].word).map(p => p.base));
    const pairs = slots[k].map(g => {
      const next = i + g[0].kinds.length;
      return [g, next <= t.n ? g.length * fit(g[0].kinds, t.beats, i) * back[k + 1][next] : 0];
    }).filter(p => p[1] > 0);
    const group = weighted(pairs);
    const word = RiTa.random(group);
    if (!items[k].word && taken.has(word.base)) return null; // the same word twice in a line: try other wording
    if (writer.mode.apart && !items[k].word && word.words.some(x => !PLAIN.has(x) && picks.some((p, j) => !items[j].word && p.words.includes(x)))) return null; // "the wheat field through the field"
    if (word.from && !word.mine && picks.some(p => p.from && sharesScrap(word, new Set([p.from, ...p.words]), own))) return null;
    picks.push(word);
    i += word.kinds.length;
  }
  let out = gaps[0];
  picks.forEach((p, k) => {
    let w = p.text;
    if (items[k].word && /^an?$/i.test(w) && picks[k + 1]) { const right = an(picks[k + 1].text); w = w[0] === 'A' ? right[0].toUpperCase() + right.slice(1) : right; }
    out += w + gaps[k + 1];
  });
  return { text: out, n: t.n, beats: t.beats || '', end: picks[picks.length - 1], picks, items };
}

// ---------- poems ----------

/** Words that can end a line in these units: rhyme key -> words. */
function endingsOf(writer, units) {
  const id = `${units.join()}|${Object.values(writer.vars).join()}`;
  if (!writer.endings.has(id)) {
    const seen = new Map();
    for (const u of units) {
      for (const lines of writer.stock(u).flat()) {
        for (const { items } of lines) {
          const last = items[items.length - 1];
          if (!last) continue;
          const list = last.word ? [literalWord(last.word)] : writer.words(last.pool, last.form);
          const key = last.word || `${last.pool}:${last.form}`;
          if (!seen.has(key)) seen.set(key, list);
        }
      }
    }
    const byKey = new Map();
    for (const w of [...seen.values()].flat()) if (w) (byKey.get(w.key) || byKey.set(w.key, []).get(w.key)).push(w);
    writer.endings.set(id, byKey);
  }
  return writer.endings.get(id);
}

/** Is there still a word to end this line that rhymes with the lines before it? */
function canEnd(writer, items, state, { letter }) {
  const mates = letter && state.rhymes[letter];
  const last = items[items.length - 1];
  if (!mates?.length || !last || last.yours !== undefined || last.name) return true;
  const list = last.word ? [literalWord(last.word)].filter(w => w?.key === mates[0].key) : withKey(writer.words(last.pool, last.form), mates[0].key);
  return list.some(w => (last.word || !(w.from ? sharesScrap(w, state.used, NONE) : state.used.has(w.base))) && mates.every(m => rhymesWith(m, w, false)));
}

/** Different-sounding partners a word has among the endings, up to need. */
const partners = new WeakMap(); // endings -> word and need -> answer
export function hasPartners(word, endings, need) {
  if (!partners.has(endings)) partners.set(endings, new Map());
  const known = partners.get(endings);
  const id = `${word.key}|${word.sound}|${word.end.stressedOnset}|${need}`;
  if (!known.has(id)) known.set(id, findPartners(word, endings, need));
  return known.get(id);
}
function findPartners(word, endings, need) {
  const found = [];
  for (const w of endings.get(word.key) || []) {
    if (rhymesWith(w, word, false) && !found.some(f => !rhymesWith(f, w, false)) && found.push(w) >= need) return true;
  }
  return false;
}

// Forms whose stanzas hang together (pantoum, ghazal) have a plan for each part: the first stanza, those after it, the last.
const PARTS = {
  pantoum: n => ['pantoum', ...Array(n - 2).fill('pantoum_next')], // the last stanza is all repeats
  ghazal: n => ['ghazal', ...Array(n - 2).fill('ghazal_next'), 'ghazal_end'],
};
const partsOf = (form, n = 3) => (form.chain ? PARTS[form.chain](n) : [form.plan]);

/** How many stanzas to write: chained forms have a least and a usual number. */
export function stanzasOf(form, wanted) {
  if (!form.stanzas) return 1;
  const n = Math.round(Number(wanted)) || 0;
  if (form.chain) return n < form.least ? form.usual : Math.min(form.stanzas, n);
  return Math.max(1, Math.min(form.stanzas, n));
}

/**
 * Lines of a form with refrains: like layout(), but a repeated line has copy: the number of the line it repeats.
 * radif: the line ends in the poem's refrain words, after its rhyme.
 */
function refrainLayout(form, n) {
  if (form.refrains) {
    return form.lines.map((line, i) => {
      const mark = form.refrains[i];
      const first = form.refrains.indexOf(mark);
      const last = form.breaks.includes(i) || i === form.lines.length - 1;
      return { line, stanza: 0, letter: form.scheme[i], last, ...(mark !== '-' && first < i ? { copy: first } : {}) };
    });
  }
  const rows = [];
  for (let s = 0; s < n; s++) {
    form.lines.forEach((line, i) => {
      const row = { line, stanza: s, letter: '', last: i === form.lines.length - 1 };
      if (form.chain === 'pantoum') {
        row.letter = `${(s + (i % 2)) % n}`;
        if (s && i % 2 === 0) row.copy = (s - 1) * 4 + i + 1; // lines 2 and 4 of the stanza before
        else if (s === n - 1) row.copy = i === 1 ? 2 : 0; // then the first stanza's lines 3 and 1
      } else if (i || !s) Object.assign(row, { letter: 'A', radif: true, line: { ...line, feet: line.feet - 1 } }); // the refrain words are the last foot
      rows.push(row);
    });
  }
  return rows;
}

/** Put the refrain words after a line's rhyme, before any punctuation. */
const withRadif = (l, radif) => ({ ...l, text: l.text.replace(/([,.;:!?]*)$/, ` ${radif}$1`), n: l.n + 2, beats: `${l.beats}01` });

/** The form's lines for this many stanzas: [{ line, letter, stanza, last }]. */
function layout(form, stanzas) {
  const out = [];
  for (let s = 0; s < stanzas; s++) {
    form.lines.forEach((line, i) => out.push({
      line, stanza: s, letter: form.scheme?.[i] && form.scheme[i] !== '-' ? `${s}${form.scheme[i]}` : '', last: i === form.lines.length - 1,
      gap: form.breaks?.includes(i),
    }));
  }
  return out;
}

/**
 * One go at a stanza. before: what the stanza ahead of it used, so the two don't repeat each other;
 * rhymes: ends of lines already written that these must rhyme with, by letter.
 * mine: { words, todo } if some of your own words (by number) have to go in this stanza.
 * Returns { lines, used, said, bound, placed } or null.
 */
export function tryStanza(writer, form, rows, before, isLast, slant, mine) {
  const { mode } = writer;
  const soft = mode.soften || {};
  const parts = partsOf(form, form.chain ? 1 + Math.max(...rows.map(r => r.stanza)) + (form.chain === 'pantoum' ? 1 : 0) : 1);
  const units = parts.flatMap(p => RiTa.random(before.stage?.length ? before.stage : mode.plans[p])).map(u => (isLast ? u : soft[u] || u));
  const endings = endingsFor(writer, form);
  const need = new Map();
  for (const r of rows) if (r.letter) need.set(r.letter, (need.get(r.letter) ?? -1) + 1);

  let state = { used: before.used, bound: before.bound, said: before.said, lines: [], rhymes: { ...before.rhymes }, yours: mine?.words };
  // spread your words over the stanza; one that doesn't fit where it was meant to go moves on to the next rule
  const plan = mine && mine.todo.map(w => [w, below(units.length)]);
  let placed = new Set();
  const trail = []; // the way each rule was entered, to step back to
  const linked = !!(form.refrains || form.chain || form.linked);
  let steps = linked ? STEPS_BACK : 0;
  for (let u = 0; u < units.length; u++) {
    trail[u] = { state, placed: new Set(placed) };
    let done = null;
    let wordings = null;
    const want = plan ? plan.filter(([w, at]) => at <= u && !placed.has(w)).map(p => p[0]) : [];
    const extra = want.length * PLACE_TRIES; // tries spent on your words, asking for one fewer each time round
    for (let i = -extra; i < UNIT_TRIES && !done; i++) {
      if (!wordings || i % (i < 0 ? 3 : WORDINGS) === 0) wordings = RiTa.random(writer.stock(units[u], state.lines.length));
      let texts = RiTa.random(wordings);
      const now = i < 0 ? some(want, Math.ceil(-i / PLACE_TRIES)) : [];
      const at = state.lines.length;
      if (at + texts.length > rows.length || (u === units.length - 1 && at + texts.length !== rows.length)) continue;
      // don't say the same thing twice, unless nothing else fits
      const words = texts.flatMap(t => t.items).filter(it => it.word && !PLAIN.has(it.word.toLowerCase())).map(it => it.word.toLowerCase());
      if (i < UNIT_TRIES * 0.8 && words.some(w => state.said.has(w))) continue;
      if (now.length) texts = placeAll(writer, texts, now, mine.words, state.bound);
      if (!texts) continue;
      // look ahead, so a couplet's first line isn't written before finding that nothing can end the second
      if (linked && !slant && !texts.every((t, k) => canEnd(writer, t.items, state, rows[at + k]))) continue;
      const next = { yours: state.yours, used: words.length ? new Set([...state.used, ...words]) : state.used, bound: { ...state.bound }, said: new Set([...state.said, ...words]), lines: [...state.lines], rhymes: { ...state.rhymes } };
      const ok = texts.every((text, k) => {
        const { line, letter, avoid } = rows[at + k];
        const mates = letter ? next.rhymes[letter] || [] : null;
        const rhymes = !letter ? null : mates.length ? w => mates.every(m => rhymesWith(m, w, slant)) : w => hasPartners(w, endings, need.get(letter) + (before.spare || 0));
        // before the refrain words, a rhyme with them would chime twice: "the stone alone"
        const allowed = avoid ? w => w.key !== avoid && rhymes(w) : rhymes;
        if (mates?.length && !slant) allowed.key = mates[0].key;
        const filled = fillLine(writer, text, line, next, allowed);
        if (!filled) return false;
        next.used = new Set(next.used); // the old set may be in use by freeScraps()
        filled.picks.forEach((p, j) => {
          const it = filled.items[j];
          if (it.word) return;
          next.used.add(p.base);
          if (p.from) next.used.add(p.from);
          for (const w of p.words) if (!PLAIN.has(w)) next.used.add(w);
          if (it.name) next.bound[it.name] = it.yours !== undefined ? { yours: it.yours } : next.bound[it.name]?.yours !== undefined ? next.bound[it.name] : p.base;
        });
        if (letter) next.rhymes[letter] = [...mates, filled.end];
        next.lines.push({ ...filled, opens: k === 0 });
        return true;
      });
      if (ok) { done = next; now.forEach(w => placed.add(w)); }
    }
    if (!done) {
      if (!u || steps-- <= 0) return null;
      u = Math.max(0, u - 1 - below(3)); // usually an earlier pick is to blame, not the one just before
      ({ state, placed } = trail[u]);
      u -= 1;
      continue;
    }
    state = done;
  }
  if (state.lines.length !== rows.length) return null;
  // remember only this stanza's words: a long poem would run out of them otherwise
  const own = (all, old) => new Set([...all].filter(w => !old.has(w)));
  return { lines: state.lines, bound: state.bound, used: own(state.used, before.used), said: own(state.said, before.said), placed };
}

/** n of a list, at random. */
function some(list, n) {
  const left = [...list];
  while (left.length > n) left.splice(below(left.length), 1);
  return left;
}

/** Work your words into a rule's lines, each in a slot picked at random. null if there's no room. */
function placeAll(writer, texts, now, words, bound) {
  const out = [...texts];
  for (const w of now) {
    const ways = out.flatMap((t, k) => placings(t, words[w], w, writer.kindOf, bound).map(p => [k, p]));
    if (!ways.length) return null;
    const [k, p] = RiTa.random(ways);
    out[k] = p;
  }
  return out;
}

export function endingsFor(writer, form) {
  if (form.units) return endingsOf(writer, form.units);
  const soft = writer.mode.soften || {};
  const units = [...new Set(partsOf(form).flatMap(p => [...writer.mode.plans[p], ...(writer.mode.arc?.[p] || []).flat()]).flat().flatMap(u => [u, soft[u] || u]))];
  return endingsOf(writer, units);
}

// How a new statement may follow a comma; the rest get a full stop before them
const JOINS = /^(and|but|for|then|until|till|yet|or|so|while|that|the way|past)\b/i;
const upper = s => s.replace(/[a-z]/i, c => c.toUpperCase());

/** Join the lines: capitals, a full stop at the end of each stanza, and gaps between stanzas. */
function layOut(lines, rows, form) {
  let fresh = true;
  return lines.map((l, i) => {
    let t = l.text;
    const ends = rows[i].last;
    const after = lines[i + 1];
    if (form.case !== 'none') {
      if (ends) t = t.replace(/[,;:]?$/, m => (/[.!?…—]$/.test(t) && !m ? m : '.')).replace(/([.!?])\.$/, '$1');
      // "until" and "till" can't start a sentence
      else if (after?.opens) t = JOINS.test(after.text) ? (/^(until|till)\b/i.test(after.text) ? t.replace(/\.$/, ',') : t) : t.replace(/,$/, '.');
      if (rows[i].gap && !/^(until|till)\b/i.test(after.text)) t = t.replace(/,$/, '.');
      if (form.case === 'lines' || fresh) t = upper(t);
      fresh = /[.!?]$/.test(t);
    } else if (i === lines.length - 1) t = t.replace(/[,;.]$/, '');
    else t = t.replace(/[;.]$/, '');
    t = t.replace(/(^|[^A-Za-z'’])i(?=$|[^A-Za-z])/g, '$1I');
    return t + ((ends || rows[i].gap) && i < lines.length - 1 ? '\n' : '');
  }).join('\n');
}

/**
 * A mode's arc for a form is a list of stages, each with plans of its own. A poem of several stanzas goes through
 * them in order, first stage first and last stage last; one stanza uses the ordinary plans, which cover the whole arc.
 */
function stageOf(mode, form, s, count) {
  const stages = mode.arc?.[form.plan];
  return stages?.length > 1 && count > 1 ? stages[Math.round((s * (stages.length - 1)) / (count - 1))] : null;
}

/** Can this mode write this form? */
export const canWrite = (mode, form) => partsOf(form).every(p => mode.plans[p]);

/** Pick the variables you left open (season, mood). Returns them all. */
export function settle(writer, seed, vars) {
  RiTa.randomSeed(seed);
  for (const [k, v] of Object.entries(writer.mode.vars || {})) {
    const roll = RiTa.random(v.values); // always roll, so choosing the season it picked gives the same poem
    writer.vars[k] = v.values.includes(vars[k]) ? vars[k] : roll;
  }
  return { ...writer.vars };
}

/**
 * Write one poem. vars: { season: 'autumn' }; anything left out is picked at random.
 * words: your own, from readWords(); as many as fit go in, and missed lists the rest.
 * Returns { text, seed, vars, lines: [{ text, n, beats }], slant, missed } or null if nothing fits.
 */
export function makePoem(writer, form, { seed, vars = {}, stanzas = 1, slant = false, words = [] }) {
  if (!canWrite(writer.mode, form)) throw new Error(`${writer.mode.title} can’t write a ${form.title.toLowerCase()} yet.`);
  const chosen = settle(writer, seed, vars);
  endingsFor(writer, form); // fills the stock, which uses its own seed, so get it out of the way first
  RiTa.randomSeed(seed);
  const echoes = !!(form.refrains || form.chain); // written in one go, since its lines repeat all through it
  const rows = echoes ? refrainLayout(form, stanzasOf(form, stanzas)) : layout(form, stanzasOf(form, stanzas));
  const size = echoes ? rows.length : form.lines.length;
  const count = rows.length / size;
  const radif = form.chain === 'ghazal' ? RiTa.random(writer.mode.radifs) : '';
  if (radif) for (const r of rows) if (r.radif) r.avoid = measureWord(radif).key;
  // your words are kept out of the ordinary picks, so none turns up twice
  const yours = words;
  const reserved = [...yours.flatMap(w => w.forms), ...radif.split(' ').filter(w => w && !PLAIN.has(w)), ...(/night/.test(radif) ? ['night'] : [])];
  const share = yours.map((_, w) => [w, count > 1 ? below(count) : 0]); // which stanza each is meant for
  const placed = new Set();
  let before = { used: new Set(reserved), said: new Set(), bound: {} };
  const lines = [];
  for (let s = 0; s < count; s++) {
    const part = rows.slice(s * size, (s + 1) * size).filter(r => r.copy === undefined);
    if (writer.mode.arc) before = { ...before, stage: stageOf(writer.mode, form, s, count) };
    const todo = share.filter(([w, at]) => at <= s && !placed.has(w)).map(p => p[0]);
    let done = null;
    // perfect rhymes first; slant ones if you asked for them, or if nothing else works
    for (const loose of slant ? [true] : form.scheme ? [false, true] : [false]) {
      let stalled = 0;
      const stop = echoes ? writer.fills + MOST_FILLS : Infinity;
      for (let i = 0; i < STANZA_TRIES && writer.fills < stop && !(done && (!todo.length || done.placed.size === todo.length || stalled >= (echoes ? 2 : STALLED))); i++) {
        const got = tryStanza(writer, form, part, echoes && i < STANZA_TRIES / 2 ? { ...before, spare: SPARE } : before, s === count - 1, loose, todo.length ? { words: yours, todo } : null);
        if (got && (!done || got.placed.size > done.placed.size)) { done = got; stalled = 0; } else if (done) stalled += 1;
      }
      if (done) break;
    }
    if (!done) return null;
    if (echoes) {
      const fresh = done.lines.map((l, i) => (part[i].radif ? withRadif(l, radif) : l));
      for (const r of rows) lines.push(r.copy === undefined ? fresh.shift() : { ...lines[r.copy], opens: true });
    } else lines.push(...done.lines);
    done.placed.forEach(w => placed.add(w));
    // what a picture shows can come back in the next stanza, but not the same wording
    if (writer.mode.again) done = { ...done, said: new Set([...before.said, ...done.said]), used: new Set([...done.used].filter(w => !w.split(' ').every(x => writer.mode.again.has(x)))) };
    before = reserved.length ? { ...done, used: new Set([...done.used, ...reserved]) } : done;
  }
  const mates = new Map();
  lines.forEach((l, j) => { const x = rows[j].letter; if (x) (mates.get(x) || mates.set(x, []).get(x)).push(l.end); });
  const slanted = [...mates.values()].some(m => m.some(w => w.key !== m[0].key));
  const text = layOut(lines, rows, form);
  const said = new Set(wordsOf(text).map(w => w.text.toLowerCase()));
  const missed = yours.filter((y, w) => !placed.has(w) && !y.forms.some(f => said.has(f))).map(w => w.text); // a rule may have said one itself
  return { text, seed, vars: chosen, lines: lines.map(({ text, n, beats }) => ({ text, n, beats })), slant: slanted, missed };
}
