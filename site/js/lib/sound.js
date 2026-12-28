// Sound index over RiTa's lexicon (about 22,000 words), shared by the search tools and transforms.
//   lexicon()        every word with its phones, syllables, stress and part of speech
//   soundOf(word)    the same for any word: lexicon, CMUdict if learned, inflections worked out from their
//                    base word (RiTa says "roses" has one syllable), else letter-to-sound rules
//   distance/score   how close two rhyming parts sound (same model as wordtools app/near.py)
// Phones are RiTa's lower-case ARPAbet, e.g. light -> l ay t.

import { MORE_SOUNDS } from './moresounds.js';
import { load, save } from './store.js';

export const VOWELS = {
  // start height, start backness, end height, end backness (0 = high/front, 1 = low/back)
  iy: [0, 0, 0, 0], ih: [0.2, 0.15, 0.2, 0.15], ey: [0.35, 0, 0.1, 0], eh: [0.6, 0.1, 0.6, 0.1],
  ae: [0.85, 0.15, 0.85, 0.15], aa: [1, 0.7, 1, 0.7], ao: [0.75, 0.95, 0.75, 0.95], ah: [0.6, 0.55, 0.6, 0.55],
  ow: [0.4, 1, 0.15, 0.95], uh: [0.2, 0.85, 0.2, 0.85], uw: [0, 0.95, 0, 0.95], ay: [1, 0.5, 0.15, 0.1],
  aw: [1, 0.5, 0.15, 0.9], oy: [0.7, 0.95, 0.15, 0.1], er: [0.5, 0.5, 0.5, 0.5],
};
export const CONSONANTS = {
  // manner, place (0 = lips, 1 = throat), voiced
  p: ['stop', 0, 0], b: ['stop', 0, 1], t: ['stop', 0.4, 0], d: ['stop', 0.4, 1], k: ['stop', 0.9, 0], g: ['stop', 0.9, 1],
  ch: ['affr', 0.55, 0], jh: ['affr', 0.55, 1], f: ['fric', 0.1, 0], v: ['fric', 0.1, 1], th: ['fric', 0.3, 0], dh: ['fric', 0.3, 1],
  s: ['fric', 0.4, 0], z: ['fric', 0.4, 1], sh: ['fric', 0.55, 0], zh: ['fric', 0.55, 1], hh: ['fric', 1, 0],
  m: ['nasal', 0, 1], n: ['nasal', 0.4, 1], ng: ['nasal', 0.9, 1], l: ['liquid', 0.4, 1], r: ['liquid', 0.5, 1],
  w: ['glide', 0, 1], y: ['glide', 0.7, 1],
};
const MANNER = {
  'affr stop': 0.4, 'affr fric': 0.4, 'fric stop': 0.7, 'liquid nasal': 0.6, 'glide liquid': 0.4, 'nasal stop': 0.8,
};
export const STRESSED_WEIGHT = 1.3;
export const UNSTRESSED_WEIGHT = 0.6;
const WEAK_AH_IH = 0.2;
const GAP = 0.5;
const LIGHT_GAP = 0.35; // adding or dropping t d s z, as inflections do (light / lights)
const H_GAP = 0.15; // a dropped h is barely heard (orange / door hinge)
export const RANGE = 1.5; // total distance at which the score reaches 0
export const MIN_SCORE = 45;

export const isVowel = p => p in VOWELS;

// ---------- distances ----------

const memo = new Map();
function remember(key, f) {
  let v = memo.get(key);
  if (v === undefined) { v = f(); memo.set(key, v); }
  return v;
}

export function vowelDistance(a, b) {
  if (a === b) return 0;
  return remember(`${a}~${b}`, () => {
    const x = VOWELS[a], y = VOWELS[b];
    const start = Math.sqrt((x[0] - y[0]) ** 2 + (x[1] - y[1]) ** 2);
    const end = Math.sqrt((x[2] - y[2]) ** 2 + (x[3] - y[3]) ** 2);
    return Math.min(1, 0.65 * start + 0.45 * end + (a === 'er' || b === 'er' ? 0.35 : 0));
  });
}

/** Unstressed "ah" and "ih" are nearly the same murmur (the endings of orange and hinge). */
export const weakVowelDistance = (a, b) =>
  ((a === 'ah' && b === 'ih') || (a === 'ih' && b === 'ah') ? WEAK_AH_IH : vowelDistance(a, b));

function consonantDistance(a, b) {
  if (a === b) return 0;
  const x = CONSONANTS[a], y = CONSONANTS[b];
  const manner = x[0] === y[0] ? 0 : MANNER[[x[0], y[0]].sort().join(' ')] ?? 1;
  return Math.min(1, 0.5 * manner + 0.5 * Math.abs(x[1] - y[1]) + (x[2] !== y[2] ? 0.15 : 0));
}

const GAPS = { t: LIGHT_GAP, d: LIGHT_GAP, s: LIGHT_GAP, z: LIGHT_GAP, hh: H_GAP };
const gap = c => GAPS[c] ?? GAP;

/** Weighted edit distance between two consonant clusters written like "n-jh" ('' = none). */
export function clusterDistance(a, b) {
  if (a === b) return 0;
  return remember(`${a}|${b}`, () => {
    const A = a ? a.split('-') : [], B = b ? b.split('-') : [];
    let prev = [0];
    for (const c of B) prev.push(prev[prev.length - 1] + gap(c));
    for (const x of A) {
      const row = [prev[0] + gap(x)];
      B.forEach((y, j) => row.push(Math.min(prev[j + 1] + gap(x), row[j] + gap(y), prev[j] + consonantDistance(x, y))));
      prev = row;
    }
    return prev[prev.length - 1];
  });
}

/** Phones -> { onset, v: vowels, c: the cluster after each vowel }. */
export function split(phones) {
  const v = [], c = [], onset = [];
  for (const p of phones) {
    if (isVowel(p)) { v.push(p); c.push([]); } else (c.length ? c[c.length - 1] : onset).push(p);
  }
  return { onset: onset.join('-'), v, c: c.map(x => x.join('-')) };
}

/** Distance between two split() parts with the same number of vowels. */
export function distance(a, b, stop = RANGE) {
  let total = 0;
  for (let i = 0; i < a.v.length; i++) {
    total += i ? UNSTRESSED_WEIGHT * weakVowelDistance(a.v[i], b.v[i]) : STRESSED_WEIGHT * vowelDistance(a.v[i], b.v[i]);
    if (total >= stop) return total;
    total += clusterDistance(a.c[i], b.c[i]);
    if (total >= stop) return total;
  }
  return total;
}

export const score = d => Math.max(0, Math.floor(100 * (1 - d / RANGE) + 0.5));

/** assonance: same vowels. consonance: same consonants. near: neither. */
export function kindOf(a, b) {
  const v = a.v.join() === b.v.join(), c = a.c.join() === b.c.join();
  return v && c ? 'stress' : v ? 'assonance' : c ? 'consonance' : 'near';
}

// ---------- words ----------

/** Lexicon form ("s-ih1-l v-er") -> syllables, flat phones, stress digits. */
function parse(phoneString) {
  let stress = '';
  const syl = phoneString.split(' ').map(s => {
    stress += s.includes('1') ? '1' : '0';
    return s.replace(/1/g, '').split('-');
  });
  return { syl, ph: syl.flat(), st: stress };
}

function finish(w, { syl, ph, st }, pos) {
  // rhyming part: from the last stressed vowel to the end (the whole word if nothing is stressed)
  const at = Math.max(0, st.lastIndexOf('1'));
  const tail = [...syl[at], ...syl.slice(at + 1).flat()];
  const first = tail.findIndex(isVowel);
  const rhyme = split(first < 0 ? [] : tail.slice(first));
  const own = syl[at], v = own.findIndex(isVowel);
  return {
    w, syl, ph, st, pos, n: syl.length, rhyme,
    key: first < 0 ? '' : tail.slice(first).join('-'),
    stressedOnset: own.slice(0, v < 0 ? own.length : v).join('-'),
    stressedVowel: v < 0 ? '' : own[v],
  };
}

// Entries that are malformed in RiTa 4.1.0 (stray spaces, a syllable with no vowel) or give the rarer of two sounds
const REPAIRS = { doer: 'd-uw1 er', jagged: 'jh-ae1 g-ah-d', fritter: 'f-r-ih1 t-er', protract: 'p-r-ow t-r-ae1-k-t',
  // the noun, not the verb: a gust, an injury
  wind: 'w-ih1-n-d', winds: 'w-ih1-n-d-z', wound: 'w-uw1-n-d', wounds: 'w-uw1-n-d-z' };

let index = null;
/** Every lexicon word (letters only, two or more unless a/I), built once in about 0.1 s. */
export function lexicon() {
  if (index) return index;
  const data = RiTa.lexicon.data;
  index = [];
  for (const w of Object.keys(data)) {
    if (!/^[a-z][a-z'-]*$/.test(w) || (w.length === 1 && w !== 'a' && w !== 'i')) continue;
    const [phones, pos] = data[w];
    index.push(finish(w, parse(REPAIRS[w] || phones), pos.split(' ')));
  }
  return index;
}

let byWord = null;
const known = w => (byWord ??= new Map(lexicon().map(e => [e.w, e]))).get(w);

// Contractions and old spellings that RiTa's rules get wrong (i'm -> "im", thou -> "thoo")
const SPECIAL = {
  "i'm": 'ay1-m', "i'd": 'ay1-d', "i'll": 'ay1-l', "i've": 'ay1-v', "we'll": 'w-iy1-l', "we'd": 'w-iy1-d', "we're": 'w-ih1-r', "we've": 'w-iy1-v',
  "he'd": 'hh-iy1-d', "he'll": 'hh-iy1-l', "she'd": 'sh-iy1-d', "she'll": 'sh-iy1-l', "you'd": 'y-uw1-d', "you'll": 'y-uw1-l', "you're": 'y-uh1-r', "you've": 'y-uw1-v',
  "they'd": 'dh-ey1-d', "they'll": 'dh-ey1-l', "they're": 'dh-eh1-r', "they've": 'dh-ey1-v', "it'll": 'ih1 t-ah-l', "who'd": 'hh-uw1-d', "who'll": 'hh-uw1-l',
  "didn't": 'd-ih1 d-ah-n-t', "wouldn't": 'w-uh1 d-ah-n-t', "couldn't": 'k-uh1 d-ah-n-t', "shouldn't": 'sh-uh1 d-ah-n-t', "isn't": 'ih1 z-ah-n-t', "wasn't": 'w-aa1 z-ah-n-t',
  "doesn't": 'd-ah1 z-ah-n-t', "hasn't": 'hh-ae1 z-ah-n-t', "haven't": 'hh-ae1 v-ah-n-t', "hadn't": 'hh-ae1 d-ah-n-t', "aren't": 'aa1-r-n-t', "weren't": 'w-er1-n-t', "won't": 'w-ow1-n-t', "can't": 'k-ae1-n-t', "ain't": 'ey1-n-t',
  "o'er": 'ao1-r', "e'er": 'eh1-r', "ne'er": 'n-eh1-r', "e'en": 'iy1-n', "ev'ry": 'eh1-v r-iy', "heav'n": 'hh-eh1-v-n', "pow'r": 'p-aw1-r', "flow'r": 'f-l-aw1-r', thou: 'dh-aw1', twas: 't-w-ah1-z', tis: 't-ih1-z', gonna: 'g-ah1 n-ah', wanna: 'w-aa1 n-ah',
};

// Pronunciations fetched from CMUdict for words RiTa would only guess
const learned = new Map();
/** Store a CMUdict pronunciation, e.g. learn('keiko', 'K EY1 K OW0'). */
export function learn(word, arpabet) {
  const e = fromCmu(word, arpabet);
  if (e) learned.set(word, e);
}
function fromCmu(word, arpabet) {
  const syl = syllabify(arpabet.split(' ').map(p => p.replace(/\d/, '').toLowerCase()));
  const st = arpabet.split(' ').filter(p => /\d$/.test(p)).map(p => (p.endsWith('1') ? '1' : '0')).join('');
  return st && syl.length === st.length ? { ...finish(word, { syl, ph: syl.flat(), st }, RiTa.pos(word)), source: 'cmudict' } : null;
}

// The same for the words in the shipped pools, which come with the site
let more = null;
function shipped(w) {
  more ??= new Map(MORE_SOUNDS.trim().split('\n').map(l => [l.slice(0, l.indexOf(' ')), l.slice(l.indexOf(' ') + 1)]));
  if (typeof more.get(w) === 'string') more.set(w, fromCmu(w, more.get(w)));
  return more.get(w);
}

// Your own pronunciations, written as respellings: { nokomis: 'no-KO-mis' }. Kept in this browser.
let taught = null;
const taughtWords = () => (taught ??= load('sayas', {}));
/** Sound of a respelling: syllables split by hyphens, the stressed one in capitals. null if it can't be read. */
export function respelled(word, spelling) {
  const parts = String(spelling).trim().split(/[\s-]+/).filter(Boolean);
  if (!parts.length || !parts.every(p => /^[A-Za-z']+$/.test(p))) return null;
  const syl = parts.map(p => RiTa.phones(p.toLowerCase()).split('-').filter(x => isVowel(x) || x in CONSONANTS));
  if (!syl.every(x => x.filter(isVowel).length === 1)) return null;
  const caps = parts.findIndex(p => p.length > 0 && p === p.toUpperCase() && p !== p.toLowerCase());
  const st = parts.map((_, i) => (i === Math.max(0, caps) ? '1' : '0')).join('');
  return { ...finish(word, { syl, ph: syl.flat(), st }, RiTa.pos(word)), source: 'yours' };
}
/** Remember a respelling, or forget it if spelling is empty. Returns false if it can't be read. */
export function teach(word, spelling) {
  const all = { ...taughtWords() };
  if (!spelling) delete all[word];
  else if (respelled(word, spelling)) all[word] = spelling;
  else return false;
  taught = all;
  save('sayas', all);
  return true;
}
export const taughtSpelling = word => (Object.hasOwn(taughtWords(), word) ? taughtWords()[word] : '');

/** Phones -> syllables, giving each vowel the longest start that can begin an English word. */
export function syllabify(phones) {
  const starts = wordStarts();
  const { onset, v, c } = split(phones);
  const syl = [];
  let carry = onset ? onset.split('-') : [];
  v.forEach((vowel, i) => {
    const cluster = c[i] ? c[i].split('-') : [];
    let cut = i === v.length - 1 ? cluster.length : 0;
    while (cut < cluster.length && !starts.has(cluster.slice(cut).join('-'))) cut++;
    syl.push([...carry, vowel, ...cluster.slice(0, cut)]);
    carry = cluster.slice(cut);
  });
  return syl;
}
let starts = null;
function wordStarts() {
  if (starts) return starts;
  const count = new Map();
  for (const e of lexicon()) { const o = split(e.ph).onset; count.set(o, (count.get(o) || 0) + 1); }
  return (starts = new Map([...count].filter(([, n]) => n >= 5)));
}

const SIBILANT = new Set(['s', 'z', 'sh', 'zh', 'ch', 'jh']);
const VOICELESS = new Set(['p', 't', 'k', 'f', 'th', 's', 'sh', 'ch']);
/** [suffix, spellings of the base to try] */
const SUFFIXES = [
  [/'s$/, b => [b]], [/ies$/, b => [`${b}y`, `${b}ie`]], [/es$/, b => (/(ss|sh|ch|x|zz)$/.test(b) ? [b, `${b}e`] : [`${b}e`, b])], [/s$/, b => [b]],
  [/ied$/, b => [`${b}y`, `${b}ie`]], [/ed$/, b => [`${b}e`, b, b.replace(/(.)\1$/, '$1')]],
  [/ing$/, b => [b, `${b}e`, b.replace(/(.)\1$/, '$1')]], [/in'$/, b => [b, `${b}e`, b.replace(/(.)\1$/, '$1')]],
];

/** Regular plural, possessive, -s, -ed or -ing form of a lexicon word, sounded from its base. */
function inflected(w) {
  for (const [re, bases] of SUFFIXES) {
    if (!re.test(w)) continue;
    const base = bases(w.replace(re, '')).filter(b => b.length > 1).map(b => known(b) || learned.get(b) || shipped(b)).find(Boolean);
    if (!base) continue;
    return addEnding(base, w);
  }
  return null;
}

const NOUN_OR_VERB = /^(nn|vbp?)$/, VERB = /^vbp?$/; // base forms only: not "ates" or "helds"
/**
 * Is this a word RiTa knows, or a properly spelled -s, -ed or -ing form of one? RiTa.hasWord alone misses many
 * ("closes", "composes"). The base must be a noun or verb, so names and rare words mostly stay out.
 */
export function isCommon(word) {
  const w = String(word).toLowerCase();
  if (RiTa.hasWord(w)) return true;
  const is = (base, tags) => base.length > 2 && !!known(base)?.pos.some(t => tags.test(t));
  const m = /^(.+?)(ies|es|s|ied|ed|ing)$/.exec(w);
  if (!m || /'/.test(w)) return false;
  const [, b, end] = m;
  if (end === 'ies') return is(`${b}y`, NOUN_OR_VERB) || is(`${b}ie`, NOUN_OR_VERB);
  if (end === 'ied') return is(`${b}y`, VERB) || is(`${b}ie`, VERB);
  if (end === 'es') return is(`${b}e`, NOUN_OR_VERB) || (/(s|x|z|ch|sh|o)$/.test(b) && is(b, NOUN_OR_VERB));
  if (end === 's') return !/(s|x|z|ch|sh|[^aeiou]y)$/.test(b) && is(b, NOUN_OR_VERB);
  return is(`${b}e`, VERB) || is(b, VERB) || (/([^aeiou])\1$/.test(b) && is(b.slice(0, -1), VERB));
}

/** The sound of w, a regular -s, -'s, -ed or -ing form of base. */
function addEnding(base, w) {
  const last = base.ph[base.ph.length - 1];
  let end;
  if (/ing$/.test(w)) end = ['ih', 'ng'];
  else if (/in'$/.test(w)) end = ['ah', 'n'];
  else if (/ed$/.test(w)) end = last === 't' || last === 'd' ? ['ah', 'd'] : VOICELESS.has(last) ? ['t'] : ['d'];
  else end = SIBILANT.has(last) ? ['ah', 'z'] : VOICELESS.has(last) ? ['s'] : ['z'];
  const syl = base.syl.map(x => [...x]);
  let st = base.st;
  if (isVowel(end[0])) { // a new syllable, taking the last consonant with it: ro-ses, drif-ting
    const tail = syl[syl.length - 1];
    syl.push([...(isVowel(last) ? [] : [tail.pop()]), ...end]);
    st += '0';
  } else syl[syl.length - 1].push(...end);
  return { ...finish(w, { syl, ph: syl.flat(), st }, RiTa.pos(w)), source: 'inflected', base: base.w };
}

/**
 * Sound of any word, or null if it has none. source says where it came from:
 * undefined (RiTa's lexicon), 'yours' (taught), 'inflected', 'cmudict', or 'guess' (letter-to-sound rules; guessed: true).
 */
export function soundOf(word) {
  // accents off: Cézanne is sounded like Cezanne
  const w = String(word).trim().toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/’/g, "'").replace(/^'+/, '');
  if (!/^[a-z][a-z'-]*$/.test(w)) return null;
  if (taughtSpelling(w)) return respelled(w, taughtSpelling(w));
  if (Object.hasOwn(SPECIAL, w)) return finish(w, parse(SPECIAL[w]), RiTa.pos(w));
  const e = known(w) || learned.get(w) || shipped(w) || inflected(w);
  if (e) return e;
  const base = /'s$/.test(w) && taughtSpelling(w.slice(0, -2)) ? soundOf(w.slice(0, -2)) : null;
  if (base) return addEnding(base, w);
  const syl = RiTa.syllables(w).split('/').map(s => s.split('-').filter(p => isVowel(p) || p in CONSONANTS));
  const st = RiTa.stresses(w).split('/').map(d => (d === '1' ? '1' : '0')).join('');
  if (!syl.some(s => s.some(isVowel))) { // RiTa's rules can lose an "ou" altogether: Toulouse
    const oo = w.replace(/ou/g, 'oo');
    const s = oo === w ? null : soundOf(oo);
    return s && { ...s, w };
  }
  if (st.length !== syl.length) return null;
  // an unstressed guess (nearly always wrong for a whole word) gets its first syllable stressed
  const stress = st.includes('1') ? st : `1${st.slice(1)}`;
  return { ...finish(w, { syl, ph: syl.flat(), st: stress }, RiTa.pos(w)), source: 'guess', guessed: true };
}

const IPA = {
  iy: 'i', ih: 'ɪ', ey: 'eɪ', eh: 'ɛ', ae: 'æ', aa: 'ɑ', ao: 'ɔ', ah: 'ʌ', ow: 'oʊ', uh: 'ʊ', uw: 'u', ay: 'aɪ', aw: 'aʊ', oy: 'ɔɪ', er: 'ɝ',
  p: 'p', b: 'b', t: 't', d: 'd', k: 'k', g: 'ɡ', ch: 'tʃ', jh: 'dʒ', f: 'f', v: 'v', th: 'θ', dh: 'ð', s: 's', z: 'z', sh: 'ʃ', zh: 'ʒ', hh: 'h', m: 'm', n: 'n', ng: 'ŋ', l: 'l', r: 'ɹ', w: 'w', y: 'j',
};
/** IPA (General American), with the stress mark before the stressed syllable. */
export const ipaOf = e => e.syl.map((s, i) => (e.n > 1 && e.st[i] === '1' ? 'ˈ' : '')
  + s.map(p => (e.st[i] !== '1' && p === 'ah' ? 'ə' : e.st[i] !== '1' && p === 'er' ? 'ɚ' : IPA[p])).join('')).join('');
/** CMUdict-style ARPAbet: G L IH1 M ER0 AH0 S. */
export const arpabetOf = e => e.syl.map((s, i) => s.map(p => p.toUpperCase() + (isVowel(p) ? e.st[i] : '')).join(' ')).join(' ');

/** True if one of the word's tags is in the family: nn (nouns), vb (verbs), jj, rb. '' matches all. */
export const hasPos = (tags, family) => !family || tags.some(t => t.startsWith(family));

/** Near rhymes from the lexicon, best first: [{ word, score, kind, entry }]. Score 100 means a perfect rhyme. */
export function nearRhymes(word, { min = MIN_SCORE } = {}) {
  const s = soundOf(word);
  if (!s?.key) return [];
  const byKey = new Map();
  const out = [];
  for (const e of lexicon()) {
    if (e.w === s.w || e.rhyme.v.length !== s.rhyme.v.length) continue;
    if (!byKey.has(e.key)) byKey.set(e.key, score(distance(s.rhyme, e.rhyme)));
    const sc = byKey.get(e.key);
    if (sc >= min) out.push({ word: e.w, score: sc, kind: kindOf(s.rhyme, e.rhyme), entry: e });
  }
  return out.sort((a, b) => b.score - a.score || a.entry.n - b.entry.n || a.word.localeCompare(b.word));
}

const endsLike = (e, key) => e.ph.length > key.split('-').length && `-${e.ph.join('-')}`.endsWith(`-${key}`);

/** Light rhymes: the same ending, but on a less stressed syllable (light / daylight). */
export function lightRhymes(word) {
  const s = soundOf(word);
  if (!s?.key || isVowel(s.ph[s.ph.length - 1])) return []; // me / city is too weak to list
  return lexicon().filter(e => e.w !== s.w && e.key !== s.key && endsLike(e, s.key));
}

/**
 * Eye rhymes: spelled alike from the rhyming vowel on, but not rhyming (love / move, rain / again).
 * With nothing that long, falls back to the last vowel's spelling if it has 3+ letters (orange / arrange).
 */
export function eyeRhymes(word) {
  const s = soundOf(word);
  if (!s?.key) return [];
  const G = '[aeiouy]+[^aeiouy]+';
  const long = new RegExp(`(?:${G}){${s.rhyme.v.length - 1}}(?:${G}e?|[aeiouy]+)$`).exec(s.w)?.[0];
  const short = new RegExp(`(?:${G}e?|[aeiouy]+)$`).exec(s.w)?.[0];
  const find = end => lexicon().filter(e => e.w !== s.w && e.w.endsWith(end) && e.key !== s.key && !endsLike(e, s.key));
  let out = long?.length > 1 ? find(long) : [];
  if (!out.length && short?.length > 2) out = find(short);
  return out.sort((x, y) => x.n - y.n || x.w.localeCompare(y.w));
}

// ---------- sound palettes (T7) ----------

export const PALETTES = {
  soft: { label: 'Soft', phones: ['m', 'n', 'l', 'w', 'sh'], hint: 'murmuring, liquid: lullaby, meadow' },
  harsh: { label: 'Harsh', phones: ['k', 't', 'p', 'g'], hint: 'clipped, percussive: crack, bitter' },
  dark: { label: 'Dark', phones: ['uw', 'ao', 'ow'], hint: 'back vowels: gloom, mourn, hollow' },
  bright: { label: 'Bright', phones: ['iy', 'ih', 'ey'], hint: 'front vowels: glitter, sweet, daylight' },
};

/**
 * Share of a word's sounds that are in the set, 0 to 1. A set of only consonants is measured against
 * the word's consonants, and a set of only vowels against its vowels.
 */
export function density(entry, phones) {
  const list = [...phones];
  const scope = list.every(isVowel) ? entry.ph.filter(isVowel) : list.some(isVowel) ? entry.ph : entry.ph.filter(p => !isVowel(p));
  const hits = scope.filter(p => list.includes(p)).length;
  return { share: scope.length ? hits / scope.length : 0, hits };
}

/** Lexicon words rich in the given sounds, richest first: [{ entry, share, hits }]. Up to three matching sounds count; then shorter words first. */
export function palette(phones, { min = 0.5, filter = () => true } = {}) {
  if (!phones.length) return [];
  const rank = x => x.share * Math.min(x.hits, 3);
  return lexicon()
    .filter(e => e.w.length > 2 && filter(e))
    .map(entry => ({ entry, ...density(entry, phones) }))
    .filter(x => x.hits && x.share >= min)
    .sort((a, b) => rank(b) - rank(a) || a.entry.ph.length - b.entry.ph.length || a.entry.w.localeCompare(b.entry.w));
}

// ---------- alliteration and assonance (T6) ----------

/** First letter, or first two when they spell one sound: silver -> s, ship -> sh, knight -> kn. */
export const letterKey = w => (/^(?:sh|ch|th|ph|wh|wr|kn|gn|ps|qu)/.exec(w) || [w[0]])[0];

/**
 * Test for "shares the sound" of a seed word. Modes:
 *   letter     same first letter (classic alliteration)
 *   onset      the stressed syllable starts with the same consonant (silver / assail), as RiTa.alliterations
 *   assonance  same stressed vowel (silver / mint)
 */
export function sharesSound(seed, mode) {
  const s = soundOf(seed);
  if (mode === 'letter') {
    const k = letterKey(String(seed).toLowerCase());
    return e => letterKey(e.w) === k;
  }
  if (!s) return () => false;
  if (mode === 'assonance') return e => e.stressedVowel === s.stressedVowel;
  const first = s.stressedOnset.split('-')[0];
  return e => e.stressedOnset.split('-')[0] === first;
}
