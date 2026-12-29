// Which words real poets rhymed, and how often (M14.7). Counted by rhymes.mjs from poets out of copyright.
let loading = null;

/** { names, rhymed(a, b) -> { n, by: [names] } or null, uses(word) -> times it ends a rhyming line }, or null if the counts can't be had. */
export function poetRhymes() {
  return loading ??= fetch('corpora/rhymes.txt').then(r => (r.ok ? r.text() : Promise.reject(new Error('missing')))).then(read).catch(() => { loading = null; return null; });
}

/** The file: a line of names, then "bright night 38 1ff light 34 ff": the word, then each partner, the times, and who (a bit each, in hex). */
export function read(text) {
  const [head, ...lines] = text.trim().split('\n');
  const names = head.replace(/^#\s*/, '').split(', ');
  const all = new Map();
  const put = (a, b, n, by) => (all.get(a) || all.set(a, new Map()).get(a)).set(b, { n, by });
  for (const l of lines) {
    const [a, ...rest] = l.split(' ');
    for (let i = 0; i + 2 < rest.length; i += 3) { const n = Number(rest[i + 1]), by = parseInt(rest[i + 2], 16); put(a, rest[i], n, by); put(rest[i], a, n, by); }
  }
  return {
    names,
    rhymed(a, b) { const p = all.get(a)?.get(b); return p ? { n: p.n, by: names.filter((_, i) => p.by >> i & 1) } : null; },
    uses(word) { let n = 0; for (const p of all.get(word)?.values() || []) n += p.n; return n; },
  };
}
