// Syllable fitter (T4) for songs: line targets, how each line measures up, and swaps that would fix it.
import { beatCost, layBeats, parseLine } from './scan.js';
import { inflect } from './morph.js';

/** One stress grid: "x X x X", "x/x/", "da DUM", "0101" -> digits. */
function grid(text) {
  const t = text.trim();
  if (/^[01\s-]+$/.test(t)) return t.replace(/\D/g, '');
  if (/^(da|dum)([\s-]*(da|dum))*$/i.test(t)) return t.match(/dum|da/gi).map(b => (/dum/i.test(b) ? '1' : '0')).join('');
  if (/^[xX\s/]+$/.test(t)) return t.replace(/\s/g, '').replace(/[X/]/g, '1').replace(/x/g, '0');
  return '';
}

/**
 * Targets for the lines of a verse: "8 6 8 6", "8686", "x X x X | x X x" or a mix split by | or ,.
 * Returns [{ n, beats? }] or null if it can't be read.
 */
export function parseTarget(text) {
  const out = [];
  for (const part of String(text).split(/[|,;\n]/).map(p => p.trim()).filter(Boolean)) {
    // "10 10 10 10" and "11 10 11 10" are syllable counts, though 1s and 0s could be a grid too
    const counts = /^1[01](\s+1[01])+$/.test(part);
    const isGrid = !counts && !/[2-9]/.test(part) && (/^0/.test(part) || /[xX/]|d(a|um)/i.test(part) || /^[01]{3,}$/.test(part.replace(/\s/g, '')));
    if (isGrid) {
      const beats = grid(part);
      if (!beats) return null;
      out.push({ n: beats.length, beats });
      continue;
    }
    for (const word of part.split(/[\s.-]+/).filter(Boolean)) {
      if (!/^\d+$/.test(word)) return null;
      if (Number(word) > 24) out.push(...[...word].map(d => ({ n: Number(d) }))); // 8686
      else out.push({ n: Number(word) });
    }
  }
  return out.length && out.every(t => t.n > 0) ? out : null;
}

/** Target for each line; the pattern starts again after a blank line. */
export function targetsFor(lines, targets) {
  let k = 0;
  return lines.map(l => { if (!l.trim()) { k = 0; return null; } return targets[k++ % targets.length]; });
}

/** Ways to sing the line at each length: squeezable words long or short. */
function readingFor(line, target) {
  let options = [{ short: new Set(), n: line.n }];
  line.words.forEach((w, i) => { if (w.s.short && options.length < 32) options = options.concat(options.map(o => ({ short: new Set([...o.short, i]), n: o.n - 1 }))); });
  const clashes = o => {
    if (!target.beats) return 0;
    const kinds = line.words.flatMap((w, i) => (o.short.has(i) ? w.s.short : w.s.kinds));
    return kinds.reduce((t, kind, i) => t + (i < target.n && beatCost(kind, target.beats[i]) >= 0.9 ? 1 : 0), 0);
  };
  return options.map(o => ({ ...o, off: o.n - target.n, clashes: clashes(o) }))
    .reduce((a, b) => {
      const x = Math.abs(b.off) * 2 + b.clashes - (Math.abs(a.off) * 2 + a.clashes);
      return x < 0 || (x === 0 && b.short.size < a.short.size) ? b : a;
    });
}

/** Measure one line: { line, n, off, clashes, badness, marked, squeezed }. off > 0 means too many syllables. */
export function measure(text, target) {
  const line = parseLine(text);
  const r = readingFor(line, target);
  return {
    line, n: r.n, off: r.off, clashes: r.clashes, badness: Math.abs(r.off) * 2 + r.clashes,
    marked: layBeats(line, r, target.beats || ''), squeezed: [...r.short].map(i => line.words[i].text),
  };
}

const SHORTER = [['i am', "I'm"], ['i will', "I'll"], ['i have', "I've"], ['i would', "I'd"], ['you are', "you're"], ['you will', "you'll"], ['you have', "you've"], ['he is', "he's"], ['she is', "she's"], ['it is', "it's"], ['we are', "we're"], ['we will', "we'll"], ['we have', "we've"], ['they are', "they're"], ['they will', "they'll"], ['they have', "they've"], ['that is', "that's"], ['there is', "there's"], ['do not', "don't"], ['cannot', "can't"], ['can not', "can't"], ['will not', "won't"], ['are not', "aren't"], ['let us', "let's"], ['going to', 'gonna'], ['want to', 'wanna'], ['until', 'till'], ['because', "'cause"], ['into', 'in'], ['upon', 'on'], ['every', 'each'], ['over', "o'er"]];

const keepCase = (from, to) => (/^[A-Z]/.test(from) && !/^I('|$)/.test(from) ? to[0].toUpperCase() + to.slice(1) : to);

/** Contractions, expansions and small-word trades: [{ start, end, from, to }]. */
function trades(text) {
  const out = [];
  const add = (a, b) => {
    const re = new RegExp(`(?<![A-Za-z'’])${a.replace(/'/g, "['’]").replace(/ /g, '\\s+')}(?![A-Za-z'’])`, 'gi');
    for (const m of text.matchAll(re)) out.push({ start: m.index, end: m.index + m[0].length, from: m[0], to: keepCase(m[0], b), why: 'same words' });
  };
  // "on" -> "upon" is safe to suggest; "in" -> "into" and "each" -> "every" read naturally often enough
  for (const [long, short] of SHORTER) { add(long, short); add(short.toLowerCase(), long.replace(/^i /, 'I ')); }
  return out;
}

/** Replace part of a line, fixing a/an before it. */
export function applySwap(text, { start, end, to }) {
  let before = text.slice(0, start);
  if (/\ban?\s+$/i.test(before)) {
    const an = /^an\b/i.test(RiTa.articlize(to));
    before = before.replace(/\b(a)n?(\s+)$/i, (_, a, space) => a + (an ? 'n' : '') + space);
  }
  return before + to + text.slice(end);
}

const STOP = new Set(['be', 'is', 'are', 'was', 'were', 'been', 'being', 'have', 'has', 'had', 'do', 'does', 'did', 'not', 'no']);
const FAMILY = { n: 'noun', v: 'verb', j: 'adj', r: 'adv' };

/**
 * Swaps that bring a line closer to its target, best first.
 * related(word, depth) must resolve to WordNet synonyms [{ word, pos, depth? }].
 * Returns { swaps: [{ start, end, from, to, badness, why }], failed }.
 */
export async function suggest(text, target, related) {
  const now = measure(text, target);
  if (!now.badness) return { swaps: [], failed: false };
  const words = now.line.words;
  const tags = RiTa.pos(words.map(w => w.text.toLowerCase().replace(/’/g, "'")));
  const candidates = trades(text);
  let failed = false;
  await Promise.all(words.map(async (w, i) => {
    const tag = tags[i] || 'nn';
    const lower = w.text.toLowerCase();
    if (!FAMILY[tag[0]] || !/^(nn|vb|jj|rb)/.test(tag) || STOP.has(lower) || /['’]/.test(lower)) return;
    let found;
    try { found = await related(lower); } catch { failed = true; return; }
    for (const x of found) {
      const base = x.word.toLowerCase();
      if (x.pos !== FAMILY[tag[0]] || !/^[a-z]+( [a-z]+)?$/.test(base)) continue;
      const inflects = /^(nns|vb[zdgn])$/.test(tag);
      if (base.includes(' ') && inflects) continue; // "take fright" can't be inflected safely
      const to = inflects ? inflect(base, tag) : base;
      if (to === lower) continue;
      candidates.push({ start: w.start, end: w.end, from: w.text, to: keepCase(w.text, to), why: `means “${lower}”`, far: x.depth > 1 });
    }
  }));
  const seen = new Set();
  const swaps = candidates.map(c => ({ ...c, badness: measure(applySwap(text, c), target).badness }))
    .filter(c => c.badness < now.badness && !seen.has(`${c.start}:${c.to}`) && seen.add(`${c.start}:${c.to}`))
    .sort((a, b) => a.badness - b.badness || !!a.far - !!b.far || a.to.length - b.to.length);
  return { swaps, failed };
}
