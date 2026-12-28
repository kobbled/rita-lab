// Lab transforms for RiScript, registered globally with RiTa.addTransform.
// RiTa 4.1.0 transforms can't take arguments (.f(3) is a parse error), so variants are separate names.
//
// Word transforms act on the LAST word of their input and keep the rest:
//   [the dark night].rhyme()  ->  "the dark flight"
// A bare part-of-speech tag picks a random word: [nn].iamb() -> a noun stressed 01.
//
// Randomness goes through RiTa.random, so results follow the seed. WordNet transforms
// (.syn() .ant() .broader() .narrower()) need wordtools: on a cache miss they return the word
// unchanged and record the lookup; riscript.run() fetches the misses and re-runs with the same seed.
import { api } from './api.js';
import { inflect } from './morph.js';
import { PALETTES, eyeRhymes, hasPos, lexicon, palette, sharesSound } from './sound.js';
import { mosaicRhymes } from './mosaic.js';

const TAGS = new Set(['nn', 'nns', 'vb', 'vbd', 'vbg', 'vbn', 'vbp', 'vbz', 'jj', 'jjr', 'jjs', 'rb', 'rbr', 'rbs']);
const memo = new Map();
const cached = (key, f) => { if (!memo.has(key)) memo.set(key, f()); return memo.get(key); };
const pick = list => (list && list.length ? RiTa.random(list) : null);
const BIG = 100000;

/** Apply f(lowercaseWord, tag) to the last word of s, keeping prefix, suffix and capitalisation. */
function onLastWord(s, f) {
  const str = String(s);
  const m = /^([\s\S]*?)([A-Za-z][A-Za-z'-]*)([^A-Za-z]*)$/.exec(str);
  if (!m) return str;
  const [, pre, word, post] = m;
  const lower = word.toLowerCase();
  const tag = TAGS.has(lower) ? null : (RiTa.pos(lower)[0] || 'nn');
  let out = f(lower, tag);
  if (out == null || out === '') out = word;
  if (/^[A-Z]/.test(word)) out = out[0].toUpperCase() + out.slice(1);
  return pre + out + post;
}

/** For "tag-or-word" transforms: the POS to search for. */
const posFor = (lower, tag) => (tag === null ? lower : tag);
const simplePos = tag => ({ n: 'nn', v: 'vb', j: 'jj', r: 'rb' }[tag?.[0]] || 'nn');

// ---------- sound ----------

function rhyme(w, tag) {
  const all = cached(`rh:${w}`, () => RiTa.rhymesSync(w, { limit: BIG }).filter(x => x !== w));
  const same = cached(`rh:${w}:${tag}`, () => all.filter(x => RiTa.pos(x)[0]?.[0] === tag?.[0]));
  return pick(same.length ? same : all);
}

function slant(w, tag) {
  const perfect = new Set(cached(`rh:${w}`, () => RiTa.rhymesSync(w, { limit: BIG })));
  const near = cached(`sl:${w}`, () => RiTa.soundsLikeSync(w, { limit: 300 }).filter(x => x !== w && !perfect.has(x)));
  const same = near.filter(x => RiTa.pos(x)[0]?.[0] === tag?.[0]);
  return pick(same.length ? same : near);
}

/** Classic alliteration: same opening consonant letters (st-, sh-, gl-...), same part of speech. */
function allit(w, tag) {
  const onset = (/^[^aeiou]+/.exec(w) || [w[0]])[0].slice(0, 3);
  const pos = simplePos(tag);
  const list = cached(`al:${onset}:${pos}`, () => RiTa.searchSync(new RegExp(`^${onset}(?=[aeiouy])`), { pos, limit: BIG }));
  return pick(list.filter(x => x !== w));
}

/** Pick from lexicon entries, same part of speech when there are any. */
function pickEntry(entries, w, tag) {
  const others = entries.filter(e => e.w !== w);
  const same = others.filter(e => hasPos(e.pos.slice(0, 1), simplePos(tag)));
  return pick((same.length ? same : others).map(e => e.w));
}
const eye = (w, tag) => pickEntry(cached(`eye:${w}`, () => eyeRhymes(w)), w, tag);
const asson = (w, tag) => pickEntry(cached(`as:${w}`, () => lexicon().filter(sharesSound(w, 'assonance'))), w, tag);
const mosaic = w => pick(cached(`mo:${w}`, () => mosaicRhymes(w, { limit: 12 }).results.map(r => r.text)));

/** A word in one of the sound palettes; takes a part-of-speech tag, or a word to copy its POS. */
const tone = name => s => onLastWord(s, (w, tag) => {
  const pos = simplePos(posFor(w, tag));
  return pick(cached(`tone:${name}:${pos}`, () => palette(PALETTES[name].phones, { min: 0.6, filter: e => hasPos(e.pos.slice(0, 1), pos) })
    .filter(x => x.hits > 1).slice(0, 150).map(x => x.entry.w)));
});

// ---------- meter and syllables ----------

const METERS = { iamb: '01', trochee: '10', dactyl: '100', anapest: '001', amphibrach: '010', spondee: '11', mono: '1' };

function meter(pattern) {
  return s => onLastWord(s, (w, tag) => {
    const pos = posFor(w, tag);
    // Lexicon stresses look like "1/0"; a plain string matches anywhere, so anchor a regex.
    const re = new RegExp(`^${pattern.split('').join('/')}$`);
    const list = cached(`st:${pattern}:${pos}`, () => RiTa.searchSync(re, { type: 'stresses', pos, limit: BIG }));
    return pick(list);
  });
}

const syl = n => s => onLastWord(s, (w, tag) => RiTa.randomWord({ pos: posFor(w, tag), numSyllables: n }));

// ---------- WordNet via wordtools (async, looked up between passes) ----------

const REL = { syn: 'synonyms', ant: 'antonyms', broader: 'broader', narrower: 'narrower' };
const POS_NAME = { n: 'noun', v: 'verb', j: 'adj', r: 'adv' };
const wnCache = new Map(); // "rel:word" -> [{word, pos}]

export const lookups = {
  missing: new Set(),
  failed: new Set(),
  unresolved: new Set(),
  begin() { this.missing.clear(); this.unresolved.clear(); },
  async resolve() {
    const keys = [...this.missing];
    this.missing.clear();
    const queue = keys.slice();
    const worker = async () => {
      while (queue.length) {
        const key = queue.shift();
        const [rel, word] = key.split(':');
        try {
          const d = await api.related(word, REL[rel]);
          wnCache.set(key, d.words || []);
        } catch {
          this.failed.add(key);
        }
      }
    };
    await Promise.all([worker(), worker(), worker()]);
  },
  /** End of a run: report words left unchanged, and allow failed lookups to be retried next run. */
  end() {
    const out = [...this.unresolved];
    this.failed.clear();
    return out;
  },
};

function wordnet(rel) {
  return s => onLastWord(s, (w, tag) => {
    const base = tag === 'nns' ? RiTa.singularize(w) : w;
    const key = `${rel}:${base}`;
    if (!wnCache.has(key)) {
      if (lookups.failed.has(key)) lookups.unresolved.add(`${w}.${rel}()`);
      else lookups.missing.add(key);
      return w;
    }
    const single = wnCache.get(key).filter(x => /^[a-z][a-z-]*$/i.test(x.word) && x.word.toLowerCase() !== base);
    // Same part of speech only: a verb swapped in for a noun breaks the line. No match -> keep the word.
    const want = POS_NAME[tag?.[0]];
    const choice = pick(single.filter(x => x.pos === want).map(x => x.word));
    if (!choice) { lookups.unresolved.add(`${w}.${rel}()`); return w; }
    return inflect(choice, tag);
  });
}

// ---------- registry ----------

const verb = f => s => onLastWord(s, w => f(w));

export const LAB_TRANSFORMS = [
  { name: 'rhyme', group: 'Sound', example: '[the dark night].rhyme()', does: 'A perfect rhyme for the last word, same part of speech when possible', fn: s => onLastWord(s, rhyme) },
  { name: 'slant', group: 'Sound', example: '[night].slant()', does: 'A near (slant) rhyme: sounds similar but isn’t a perfect rhyme', fn: s => onLastWord(s, slant) },
  { name: 'allit', group: 'Sound', example: '[silver].allit()', does: 'Same opening consonants and part of speech (silver → sullen)', fn: s => onLastWord(s, allit) },
  { name: 'eye', group: 'Sound', example: '[love].eye()', does: 'An eye rhyme: spelled alike, sounds different (love → move)', fn: s => onLastWord(s, eye) },
  { name: 'asson', group: 'Sound', example: '[silver].asson()', does: 'Same stressed vowel and part of speech (silver → mint)', fn: s => onLastWord(s, asson) },
  { name: 'mosaic', group: 'Sound', example: '[orange].mosaic()', does: 'A two-word rhyme for the last word (orange → door hinge). Needs two or more syllables', fn: s => onLastWord(s, mosaic) },
  ...Object.entries(PALETTES).map(([name, p]) => ({
    name, group: 'Sound', example: `[${name === 'harsh' ? 'jj' : 'nn'}].${name}()`,
    does: `A word from the ${name} palette (${p.hint}). Give a POS tag or a word to copy its POS`, fn: tone(name),
  })),
  ...Object.entries(METERS).map(([name, p]) => ({
    name, group: 'Meter', example: name === 'iamb' ? '[vb].iamb()' : name === 'dactyl' ? '[jj].dactyl()' : `[nn].${name}()`,
    does: `A word stressed exactly ${p}${name === 'mono' ? ' (one stressed syllable)' : ''}. Give a POS tag (nn, vb, jj, rb…) or a word to copy its POS`, fn: meter(p),
  })),
  ...[1, 2, 3, 4].map(n => ({ name: `syl${n}`, group: 'Syllables', example: `[jj].syl${n}()`, does: `A word with ${n} syllable${n > 1 ? 's' : ''}, same part of speech`, fn: syl(n) })),
  { name: 'word', group: 'Syllables', example: '[jj].word()', does: 'Any random word with that part of speech', fn: s => onLastWord(s, (w, tag) => RiTa.randomWord({ pos: posFor(w, tag) })) },
  { name: 'syn', group: 'Meaning (WordNet)', example: '[the dark sea].syn()', does: 'A WordNet synonym, same part of speech, re-inflected (needs wordtools)', fn: wordnet('syn') },
  { name: 'ant', group: 'Meaning (WordNet)', example: '[light].ant()', does: 'A WordNet antonym (needs wordtools)', fn: wordnet('ant') },
  { name: 'broader', group: 'Meaning (WordNet)', example: '[oak].broader()', does: 'A broader term: oak → tree (needs wordtools)', fn: wordnet('broader') },
  { name: 'narrower', group: 'Meaning (WordNet)', example: '[bird].narrower()', does: 'A narrower term: bird → wren (needs wordtools)', fn: wordnet('narrower') },
  { name: 'past', group: 'Grammar', example: '[the river drift].past()', does: 'Past tense of the last word (drift → drifted)', fn: verb(w => inflect(w, 'vbd')) },
  { name: 'third', group: 'Grammar', example: '[she sing].third()', does: 'Present tense, he/she/it (sing → sings)', fn: verb(w => inflect(w, 'vbz')) },
  { name: 'ing', group: 'Grammar', example: '[sing].ing()', does: 'Present participle (sing → singing)', fn: verb(w => inflect(w, 'vbg')) },
  { name: 'pp', group: 'Grammar', example: '[sing].pp()', does: 'Past participle (sing → sung)', fn: verb(w => inflect(w, 'vbn')) },
  { name: 'plural', group: 'Grammar', example: '[the wolf].plural()', does: 'Plural of the last word (built-in .s(), with a few of its mistakes fixed)', fn: s => onLastWord(s, w => inflect(w, 'nns')) },
  { name: 'a', group: 'Grammar', example: '[owl].a()', does: 'Adds a/an (same as built-in .art())', fn: s => RiTa.articlize(String(s)) },
];

export const BUILTIN_TRANSFORMS = [
  { name: 'art', example: '[owl].art()', does: 'a/an' },
  { name: 'pluralize / s', example: '[wolf].s()', does: 'Plural' },
  { name: 'cap / capitalize', example: '[hello world].cap()', does: 'Capitalise first letter' },
  { name: 'ucf', example: '[hello world].ucf()', does: 'Capitalise first letter' },
  { name: 'uc / uppercase', example: '[hello].uc()', does: 'UPPERCASE' },
  { name: 'qq / quotify', example: '[hello].qq()', does: 'Wrap in quotes' },
  { name: 'nr / norepeat', example: '$a=[x|y|z]\n$a.nr() $a.nr() $a.nr()', does: 'No immediate repeat. Only on $variables or rule references, not on a [choice]' },
];

let registered = false;
export function registerTransforms() {
  if (registered) return;
  for (const t of LAB_TRANSFORMS) RiTa.addTransform(t.name, t.fn);
  registered = true;
}
