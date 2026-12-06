// Word pools: named word lists that grammars use as $name.
// Pools text format (one pool per line, # starts a comment):
//   color: crimson, amber, slate        inline list
//   bird: @birds                        load site/pools/birds.txt
//   tree: @trees, rowan, yew            file plus extra words
// Each pool becomes a context function () => RiTa.random(list), so picks follow the seed.

const fileCache = new Map();
let indexPromise = null;

export function poolIndex() {
  indexPromise ??= fetch('pools/index.json').then(r => (r.ok ? r.json() : { pools: [] })).catch(() => ({ pools: [] }));
  return indexPromise;
}

async function loadFile(name) {
  if (!fileCache.has(name)) {
    fileCache.set(name, fetch(`pools/${encodeURIComponent(name)}.txt`).then(async r => {
      if (!r.ok) throw new Error(`pool file "${name}" not found`);
      return (await r.text()).split('\n').map(l => l.trim()).filter(l => l && !l.startsWith('#'));
    }));
  }
  try {
    return await fileCache.get(name);
  } catch (e) {
    fileCache.delete(name);
    throw e;
  }
}

/** Parse pools text into [{name, items: [{file}|{word}], line}] and errors. */
export function parsePools(text) {
  const pools = [];
  const errors = [];
  String(text || '').split('\n').forEach((raw, i) => {
    const line = raw.replace(/#.*$/, '').trim();
    if (!line) return;
    const m = /^\$?([A-Za-z_]\w*)\s*:\s*(.*)$/.exec(line);
    if (!m) { errors.push(`Line ${i + 1}: expected "name: word, word" or "name: @file"`); return; }
    const items = m[2].split(',').map(s => s.trim()).filter(Boolean)
      .map(s => (s.startsWith('@') ? { file: s.slice(1) } : { word: s }));
    if (!items.length) { errors.push(`Line ${i + 1}: pool "${m[1]}" is empty`); return; }
    pools.push({ name: m[1], items, line: i + 1 });
  });
  return { pools, errors };
}

/** Build the RiScript context. Returns { context, info: [{name, count, sources}], errors }. */
export async function buildContext(text) {
  const { pools, errors } = parsePools(text);
  const context = {};
  const info = [];
  for (const p of pools) {
    const words = [];
    const sources = [];
    for (const it of p.items) {
      if (it.word) { words.push(it.word); continue; }
      try {
        const list = await loadFile(it.file);
        words.push(...list);
        sources.push(`@${it.file}`);
      } catch (e) {
        errors.push(`Line ${p.line}: ${e.message}`);
      }
    }
    const list = [...new Set(words)];
    if (!list.length) continue;
    context[p.name] = () => RiTa.random(list);
    info.push({ name: p.name, count: list.length, sources, sample: list.slice(0, 6) });
  }
  return { context, info, errors };
}

export const poolNames = text => parsePools(text).pools.map(p => p.name);
