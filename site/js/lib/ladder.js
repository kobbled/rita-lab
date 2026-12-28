// Word ladders and near spellings (T8), over RiTa's lexicon.
import { lexicon } from './sound.js';

let words = null; // Set of plain lower-case words
let buckets = null; // "c*t" -> words, for one-letter changes
const all = () => (words ??= new Set(lexicon().map(e => e.w).filter(w => /^[a-z]+$/.test(w) && (w.length > 1))));

const wildcards = w => [...w].map((_, i) => `${w.slice(0, i)}*${w.slice(i + 1)}`);

function changed(w) {
  if (!buckets) {
    buckets = new Map();
    for (const x of all()) {
      for (const k of wildcards(x)) {
        if (buckets.has(k)) buckets.get(k).push(x);
        else buckets.set(k, [x]);
      }
    }
  }
  return wildcards(w).flatMap(k => buckets.get(k) || []).filter(x => x !== w);
}

const ABC = 'abcdefghijklmnopqrstuvwxyz';
const sorted = w => [...w].sort().join('');

/** One-letter changes, additions and removals, plus anagrams. */
export function neighbours(w) {
  const add = new Set(), drop = new Set();
  for (let i = 0; i <= w.length; i++) {
    if (i < w.length) drop.add(w.slice(0, i) + w.slice(i + 1));
    for (const c of ABC) add.add(w.slice(0, i) + c + w.slice(i));
  }
  const real = set => [...set].filter(x => all().has(x)).sort();
  const key = sorted(w);
  return {
    change: [...new Set(changed(w))].sort(),
    add: real(add),
    drop: real(drop),
    anagrams: [...all()].filter(x => x.length === w.length && x !== w && sorted(x) === key),
  };
}

/** Shortest chain of one-letter changes from a to b (same length), or null. */
export function ladder(a, b) {
  if (a.length !== b.length) return null;
  if (a === b) return [a];
  const from = new Map([[a, null]]);
  let frontier = [a];
  while (frontier.length) {
    const next = [];
    for (const w of frontier) {
      const steps = changed(w);
      // the goal may be a word RiTa doesn't know
      if (!all().has(b) && [...w].filter((c, i) => c !== b[i]).length === 1) steps.push(b);
      for (const x of steps) {
        if (from.has(x)) continue;
        from.set(x, w);
        if (x === b) {
          const path = [];
          for (let p = b; p; p = from.get(p)) path.unshift(p);
          return path;
        }
        next.push(x);
      }
    }
    frontier = next;
  }
  return null;
}
