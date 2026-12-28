// Mosaic rhymes: two-word phrases that rhyme with a longer word or phrase (orange / door hinge).
//
// The target's tail (its last 2-4 syllables, starting on a stressed vowel) is cut in two at every
// syllable break. First words are matched against the left piece and second words against the right
// one, as distinct sound shapes. Only the best SHAPES of each are paired, so a search stays under
// SHAPES x SHAPES joins per cut however big the lexicon is, and phones stay responsive.
import { lexicon, soundOf, split, vowelDistance, weakVowelDistance, clusterDistance, RANGE, STRESSED_WEIGHT, UNSTRESSED_WEIGHT } from './sound.js';

const SHAPES = 180;
const MAX_SYL = 4;

const joinPhones = (a, b) => (a && b ? `${a}-${b}` : a || b);

/** Tail to match: { v, c, st, words }, or null when the phrase has under two syllables or no sound. */
export function targetOf(phrase, syllables = 0) {
  const words = String(phrase).toLowerCase().match(/[a-z][a-z'-]*/g) || [];
  const sounds = words.map(soundOf);
  if (!sounds.length || sounds.some(s => !s)) return null;
  const all = split(sounds.flatMap(s => s.ph));
  const st = sounds.map(s => s.st).join('');
  if (all.v.length < 2 || st.length !== all.v.length) return null;
  let k = syllables;
  if (!k) { // start on a stressed vowel, at least two syllables from the end
    const at = st.slice(0, -1).lastIndexOf('1');
    k = at < 0 ? 2 : st.length - at;
  }
  k = Math.max(2, Math.min(k, MAX_SYL, all.v.length));
  return { v: all.v.slice(-k), c: all.c.slice(-k), st: st.slice(-k), words, k };
}

/** How natural a two-word phrase reads, by part of speech. 0 is best. */
function phraseCost(a, b) {
  const x = a.pos[0], y = b.pos[0];
  const noun = /^nn/.test(y);
  if (/^jj/.test(x) && noun) return 0;
  if (/^(dt|prp\$)$/.test(x) && noun) return 0.04;
  if (/^nn/.test(x) && noun) return 0.06;
  if (/^vb/.test(x) && (noun || /^(rb|rp|in|prp)$/.test(y))) return 0.08;
  if (/^rb/.test(x) && /^(jj|vb)/.test(y)) return 0.1;
  if (/^in$/.test(x) && noun) return 0.12;
  if (/^nn/.test(x) && /^vb/.test(y)) return 0.14;
  return 0.3;
}

function addShape(map, key, cost, entry) {
  const s = map.get(key.id);
  if (s) s.words.push(entry);
  else map.set(key.id, { ...key, cost, words: [entry] });
}

const best = map => [...map.values()].sort((a, b) => a.cost - b.cost).slice(0, SHAPES);

/** { target, results: [{ text, score, a, b }] }, best first. */
export function mosaicRhymes(phrase, { syllables = 0, limit = 150, min = 55 } = {}) {
  const target = targetOf(phrase, syllables);
  if (!target) return { target, results: [] };
  const { v, c, st, k } = target;
  const range = RANGE * k / 2;
  const maxCost = range * (1 - min / 100);
  const vowelCost = (i, other) => (st[i] === '1' ? STRESSED_WEIGHT * vowelDistance(v[i], other) : UNSTRESSED_WEIGHT * weakVowelDistance(v[i], other));
  const lex = lexicon().filter(e => e.n <= MAX_SYL && !target.words.includes(e.w));
  const found = [];

  for (let j = 1; j < k; j++) {
    const left = new Map(), right = new Map();
    for (const e of lex) {
      if (e.n >= j && e.n <= j + 1) { // first word: its last j syllables
        const s = e.parts ??= split(e.ph);
        const at = s.v.length - j;
        let cost = e.n > 1 && st[0] === '1' && e.st[at] !== '1' ? 0.3 : 0;
        for (let i = 0; i < j && cost <= maxCost; i++) {
          cost += vowelCost(i, s.v[at + i]);
          if (i < j - 1) cost += clusterDistance(c[i], s.c[at + i]);
        }
        if (cost <= maxCost) {
          const coda = s.c[s.c.length - 1];
          addShape(left, { id: `${s.v.slice(at)}/${s.c.slice(at)}/${cost}`, edge: coda }, cost, e);
        }
      }
      if (e.n === k - j) { // second word: all of it
        const s = e.parts ??= split(e.ph);
        let cost = e.n > 1 && e.st !== st.slice(j) ? 0.15 : 0;
        for (let i = 0; i < e.n && cost <= maxCost; i++) {
          cost += vowelCost(j + i, s.v[i]) + clusterDistance(c[j + i], s.c[i]);
        }
        if (cost <= maxCost) addShape(right, { id: `${s.onset}/${s.v}/${s.c}/${cost}`, edge: s.onset }, cost, e);
      }
    }
    const R = best(right);
    for (const l of best(left)) {
      for (const r of R) {
        if (l.cost + r.cost > maxCost) break; // R is sorted by cost
        const cost = l.cost + r.cost + clusterDistance(c[j - 1], joinPhones(l.edge, r.edge));
        if (cost <= maxCost) found.push({ l, r, cost });
      }
    }
  }

  // Shapes -> words. Cap how often one word appears so the list stays varied.
  found.sort((x, y) => x.cost - y.cost);
  const pairs = [];
  for (const { l, r, cost } of found.slice(0, 1500)) {
    const options = [];
    for (const a of l.words.slice(0, 12)) for (const b of r.words.slice(0, 12)) if (a.w !== b.w) options.push({ a, b, extra: phraseCost(a, b) });
    options.sort((x, y) => x.extra - y.extra || x.a.w.length + x.b.w.length - y.a.w.length - y.b.w.length);
    for (const o of options.slice(0, 8)) pairs.push({ ...o, rank: cost / range + o.extra, score: Math.round(100 * (1 - cost / range)) });
  }
  pairs.sort((x, y) => x.rank - y.rank);
  const used = new Map(), seen = new Set(), results = [];
  const count = w => used.get(w) || 0;
  for (const { a, b, score } of pairs) {
    const text = `${a.w} ${b.w}`;
    if (seen.has(text) || count(`a:${a.w}`) >= 3 || count(`b:${b.w}`) >= 8) continue;
    seen.add(text);
    used.set(`a:${a.w}`, count(`a:${a.w}`) + 1);
    used.set(`b:${b.w}`, count(`b:${b.w}`) + 1);
    results.push({ text, score, a, b });
    if (results.length >= limit) break;
  }
  return { target, results };
}
