// Scansion (T4): split lines into syllables, find the meter that fits best, and mark the beats.
//
// Words of two or more syllables have fixed stress. One-syllable words bend: "the" and "of" prefer to be
// weak, "moon" and "burn" prefer to be strong, and the meter decides. Each meter is tried on the line as a
// chain of feet, with the substitutions poets use (inverted feet, a missing first syllable, a feminine
// ending), each at a small cost. The cheapest chain wins; a verse's lines are judged together.
import { isVowel, soundOf } from './sound.js';
import { spellSyllables } from './spell.js';

const FUNCTION = new Set(`a an the of to in on at by for from with and or but nor as if than then like is are was were been has have had do does did
will would shall should can could may might must my your his her its our their thy thine i you he she it we they me him them us who whom whose which
while till there these those some such i'm i'll i'd i've you're you'll you'd you've he's he'll he'd she's she'll she'd it's we're we'll we'd we've
they're they'll they'd they've that's there's let's tis twas o'er thee thou ye hath doth`.split(/\s+/));
// Small words that go either way: to BE or NOT to BE
const FLEX = new Set('be am not no all that this now how so what when where why up down out off one own too yet still'.split(' '));
// Two-syllable function words whose stress gives way easily
const BENDS = new Set(['into', 'unto', 'over', 'under', 'after', 'within', 'without', 'upon', 'every', 'any', 'many', 'only', 'ever', 'never', 'other', 'something', 'nothing', 'myself', 'before', 'about', 'among', 'between', 'behind', 'beneath', 'against', 'along', 'around', 'beyond', 'because', 'until']);
// Words often sung or read with one syllable fewer: position of the syllable that drops
const SQUEEZE = { every: 1, everything: 1, everyone: 1, everybody: 1, heaven: 1, heavens: 1, even: 1, given: 1, driven: 1, seven: 1, spirit: 1, evening: 1, memory: 1, memories: 1, different: 1, wandering: 1, wondering: 1, glittering: 1, being: 1, going: 1, flowers: 1, never: 1, ever: 1, over: 1, whether: 1, hovering: 1, gathering: 1, delicate: 1, interest: 1, family: 1, favorite: 1, several: 1, natural: 1 };
// Words the lexicon gives two syllables that verse often gives three: tem-per-ate
const STRETCH = new Set('temperate desperate chocolate general generally camera separate reverence reference difference preference suffering offering opening listening beckoning reckoning lightening threatening lingering whispering answering'.split(' '));

/** [{ text, start, end }] for each word; hyphens and dashes split words. */
export function wordsOf(line) {
  return [...line.matchAll(/['’]?[A-Za-zÀ-ÖØ-öø-ɏ][A-Za-zÀ-ÖØ-öø-ɏ'’]*/g)].map(m => {
    const text = m[0].replace(/['’]+$/, x => (/in$/i.test(m[0].slice(0, -x.length)) ? x : '')); // keep runnin', drop a closing quote
    return { text, start: m.index, end: m.index + text.length };
  });
}

/** Syllables of a word: { stress: 'fixed' | 'weak' | 'content' | 'flex' | 'function' ... }, plus a shorter variant if it has one. */
export function sylsOf(word) {
  const w = word.text.toLowerCase().replace(/’/g, "'").replace(/^'+/, '');
  const e = soundOf(w);
  if (!e) return null;
  const kinds = e.n === 1 ? [FUNCTION.has(w) ? 'function' : FLEX.has(w) ? 'flex' : 'content']
    : [...e.st].map((b, i) => (b === '1' ? (BENDS.has(w) ? 'bend' : 'fixed') : Math.min(...[...e.st].map((c, j) => (c === '1' ? Math.abs(i - j) : 9))) > 1 ? 'second' : BENDS.has(w) ? 'bendweak' : 'weak'));
  if (STRETCH.has(w) && e.n === 2) return { e, kinds: ['fixed', 'weak', 'second'], short: kinds };
  // glo-ri-ous, As-syr-i-an: an unstressed "ee" can run into the vowel after it
  const k = e.syl.findIndex((s, i) => i > 1 && isVowel(s[0]) && e.syl[i - 1][e.syl[i - 1].length - 1] === 'iy' && e.st[i] === '0' && e.st[i - 1] === '0');
  // fire, power, hour: a glide vowel then "er" can close up to one syllable
  const j = e.syl.findIndex((s, i) => i > 0 && s[0] === 'er' && ['ay', 'aw'].includes(e.syl[i - 1][e.syl[i - 1].length - 1]));
  const squeeze = j > 0 ? j : k > 0 ? k : SQUEEZE[w] && e.n > 1 ? SQUEEZE[w] : STRETCH.has(w) && e.n === 3 ? 1 : 0;
  let short = null;
  if (squeeze) {
    short = kinds.filter((_, i) => i !== squeeze);
    if (short.length === 1) short = [short[0] === 'bend' ? 'function' : 'content'];
  }
  return { e, kinds, short };
}

// What it costs to put a syllable on the beat, and off it
const ON = { fixed: 0, content: 0, flex: 0.1, bend: 0, function: 0.3, second: 0.15, bendweak: 0.6, weak: 1 };
const OFF = { fixed: 1, content: 0.35, flex: 0.1, bend: 0.4, function: 0, second: 0, bendweak: 0, weak: 0 };
export const beatCost = (kind, beat) => (beat === '1' ? ON : OFF)[kind];

// Feet each meter allows: [pattern, cost, where, note]. where: '' anywhere, 'first', 'last'
const METERS = {
  iambic: { bias: 0, feet: [['01', 0, ''], ['10', 0.25, 'first', 'inversion'], ['10', 0.6, '', 'inversion'], ['1', 0.6, 'first', 'headless'], ['001', 0.65, '', 'extra syllable'], ['010', 0.2, 'last', 'feminine ending']] },
  trochaic: { bias: 0.05, feet: [['10', 0, ''], ['1', 0.1, 'last', 'cut short'], ['01', 0.6, '', 'inversion'], ['100', 0.65, '', 'extra syllable'], ['010', 0.4, 'first', 'pickup syllable']] },
  anapestic: { bias: 0.1, feet: [['001', 0, ''], ['01', 0.1, 'first', 'short first foot'], ['01', 0.4, '', 'iamb'], ['0010', 0.2, 'last', 'feminine ending']] },
  dactylic: { bias: 0.15, feet: [['100', 0, ''], ['10', 0.1, 'last', 'cut short'], ['1', 0.15, 'last', 'cut short'], ['10', 0.4, '', 'trochee']] },
  amphibrachic: { bias: 0.3, feet: [['010', 0, ''], ['01', 0.1, 'last', 'cut short'], ['01', 0.6, '', 'iamb']] },
};
const LENGTHS = ['', 'monometer', 'dimeter', 'trimeter', 'tetrameter', 'pentameter', 'hexameter', 'heptameter', 'octameter'];

/** Cheapest chain for each number of feet: Map(feet -> { cost, feet: [{ pattern, note }] }). */
function fitMeter(kinds, { feet, bias }) {
  const n = kinds.length;
  const best = Array.from({ length: n + 1 }, () => new Map());
  best[0].set(0, { cost: bias, feet: [] });
  for (let i = 0; i < n; i++) {
    for (const [k, so] of best[i]) {
      for (const [pattern, price, where, note] of feet) {
        const end = i + pattern.length;
        if (end > n || (where === 'first' && i) || (where === 'last' && end !== n)) continue;
        let cost = so.cost + price;
        for (let j = 0; j < pattern.length; j++) cost += beatCost(kinds[i + j], pattern[j]);
        const old = best[end].get(k + 1);
        if (!old || cost < old.cost - 1e-9) best[end].set(k + 1, { cost, feet: [...so.feet, { pattern, note }] });
      }
    }
  }
  return best[n];
}

function describe(name, feet) {
  const notes = new Map();
  for (const f of feet) if (f.note) notes.set(f.note, (notes.get(f.note) || 0) + 1);
  const list = [...notes].map(([note, k]) => (/^(inversion|extra syllable|iamb|trochee)$/.test(note) ? `${k} ${note}${k > 1 ? 's' : ''}` : note));
  return { label: `${name} ${LENGTHS[feet.length] || `(${feet.length} feet)`}`, notes: list };
}

/** Every way to read the line's length: each squeezable word long or short (at most 8 of them). */
function readings(words) {
  let out = [{ short: new Set(), extra: 0 }];
  words.forEach((w, i) => {
    if (w.s.short && out.length < 32) out = out.concat(out.map(r => ({ short: new Set([...r.short, i]), extra: r.extra + 0.25 })));
  });
  return out.map(r => ({ ...r, kinds: words.flatMap((w, i) => (r.short.has(i) ? w.s.short : w.s.kinds)) }));
}

/** Parse a line: { text, words, unknown, n, min }. n counts every syllable, min squeezes what can be. */
export function parseLine(text) {
  const all = wordsOf(text).map(w => ({ ...w, s: sylsOf(w) }));
  const words = all.filter(w => w.s);
  return {
    text, words, unknown: [...all.filter(w => !w.s).map(w => w.text), ...(text.match(/\d+/g) || [])],
    n: words.reduce((t, w) => t + w.s.kinds.length, 0),
    min: words.reduce((t, w) => t + (w.s.short || w.s.kinds).length, 0),
  };
}

/** Best fit of a line to a meter for each number of feet, over all its readings. */
function fitsFor(line, name) {
  const out = new Map();
  for (const r of line.readings) {
    for (const [k, fit] of fitMeter(r.kinds, METERS[name])) {
      const cost = fit.cost + r.extra;
      if (!out.has(k) || cost < out.get(k).cost) out.set(k, { ...fit, cost, reading: r, name });
    }
  }
  return out;
}

const ODD_LENGTH = 0.5; // a line whose length breaks the verse's pattern
const LINE_CAP = 1.6; // one stubborn line shouldn't outvote the rest

/** Best way to read the whole verse in one meter, with all lines the same length or alternating. */
function fitVerse(lines, name) {
  let best = null;
  for (const period of lines.length >= 4 ? [1, 2] : [1]) {
    const chosen = Array(lines.length).fill(null);
    let total = period === 2 ? 0.6 : 0;
    for (let c = 0; c < period; c++) {
      const mine = lines.map((l, i) => [l.fits[name], i]).filter(([, i]) => i % period === c);
      let top = null;
      for (let k = 1; k <= 8; k++) {
        const picks = mine.map(([fits, i]) => {
          let pick = null;
          for (const [feet, fit] of fits) {
            const cost = fit.cost + (feet === k ? 0 : ODD_LENGTH);
            if (!pick || cost < pick.cost) pick = { cost, fit, i };
          }
          return pick || { cost: LINE_CAP, fit: null, i };
        });
        const cost = picks.reduce((t, x) => t + Math.min(LINE_CAP, x.cost), 0);
        if (!top || cost < top.cost - 1e-9) top = { cost, picks };
      }
      total += top.cost;
      for (const x of top.picks) chosen[x.i] = x.fit;
    }
    if (!best || total < best.total) best = { total, chosen, name };
  }
  return best;
}

/** Lay a beat string over the words: [{ word, syls: [{ text, beat, clash }] }]. */
export function layBeats(line, reading, beats) {
  let k = 0;
  return line.words.map((w, i) => {
    const short = reading.short.has(i);
    const kinds = short ? w.s.short : w.s.kinds;
    const parts = spellSyllables(w.text, kinds.length);
    const syls = kinds.map((kind, j) => {
      const beat = beats[k++] ?? null;
      return { text: parts[j] ?? '', kind, beat, clash: beat !== null && beatCost(kind, beat) >= 0.9 };
    });
    return { word: w, syls, short };
  });
}

/**
 * Scan a verse. Returns { lines, meter } with one entry per input line; blank lines are { blank: true }.
 * Each line: { n, min, label, notes, regular, feet, words, beats, unknown }.
 */
export function scanVerse(text) {
  const lines = String(text).split('\n').map(t => (t.trim() ? parseLine(t) : { blank: true }));
  const real = lines.filter(l => !l.blank && l.n > 0);
  for (const l of real) {
    l.readings = readings(l.words);
    l.fits = Object.fromEntries(Object.keys(METERS).map(m => [m, fitsFor(l, m)]));
  }
  const main = real.length ? Object.keys(METERS).map(m => fitVerse(real, m)).reduce((a, b) => (b.total < a.total - 1e-9 ? b : a)) : null;
  real.forEach((l, i) => {
    const own = Object.values(l.fits).flatMap(f => [...f.values()]).reduce((a, b) => (b.cost < a.cost ? b : a));
    // follow the verse's meter unless this line clearly has its own
    const fit = main.chosen[i] && main.chosen[i].cost <= own.cost + 0.8 ? main.chosen[i] : own;
    const { label, notes } = describe(fit.name, fit.feet);
    Object.assign(l, {
      label, notes, meter: fit.name, feet: fit.feet, beats: fit.feet.map(f => f.pattern).join(''),
      regular: fit.cost / fit.feet.length <= 0.45, short: l.n < 4,
    });
    l.marked = layBeats(l, fit.reading, l.beats);
    l.sung = fit.reading.kinds.length;
    delete l.fits;
  });
  return { lines, meter: summary(real) };
}

function summary(lines) {
  if (lines.length < 2) return null;
  const regular = lines.filter(l => l.regular && !l.short);
  if (regular.length < lines.length * 0.6) return 'No steady meter: free verse, or loose rhythm';
  const count = new Map();
  for (const l of regular) count.set(l.label, (count.get(l.label) || 0) + 1);
  const [top, k] = [...count].sort((a, b) => b[1] - a[1])[0];
  const feet = lines.map(l => l.feet.length).join('');
  if (/^(43){2,}$/.test(feet) && regular.every(l => l.meter === 'iambic')) return 'Common (ballad) meter: iambic, 4 and 3 beats';
  if (k >= regular.length * 0.6) return `Mostly ${top}`;
  const meters = new Map();
  for (const l of regular) meters.set(l.meter, (meters.get(l.meter) || 0) + 1);
  const [name, m] = [...meters].sort((a, b) => b[1] - a[1])[0];
  return m >= regular.length * 0.6 ? `Loosely ${name}; line lengths vary` : 'Mixed meters';
}
