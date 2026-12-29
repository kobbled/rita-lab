// Comparing golden results with the expected ones. No page and no RiTa, so the command can use it as well.

/** expected.json has each text as a list of lines, so a change is easy to read in git. */
export const unpack = file => Object.fromEntries(Object.entries(file).map(([id, lines]) => [id, lines.join('\n')]));
/** The file's contents, with the cases in this order. */
export function pack(texts, order) {
  const place = new Map(order.map((id, i) => [id, i]));
  const ids = Object.keys(texts).sort((a, b) => (place.get(a) ?? 1e9) - (place.get(b) ?? 1e9));
  return `${JSON.stringify(Object.fromEntries(ids.map(id => [id, texts[id].split('\n')])), null, 1)}\n`;
}

/** Two texts line by line: [{ kind: 'same' | 'out' | 'in', text }]. out: expected but not there now. */
export function diff(was, now) {
  const a = was.split('\n'), b = now.split('\n');
  const long = Array.from({ length: a.length + 1 }, () => new Uint16Array(b.length + 1)); // the longest run of lines they share, from i and j on
  for (let i = a.length - 1; i >= 0; i--) for (let j = b.length - 1; j >= 0; j--) long[i][j] = a[i] === b[j] ? long[i + 1][j + 1] + 1 : Math.max(long[i + 1][j], long[i][j + 1]);
  const out = [];
  let i = 0, j = 0;
  while (i < a.length || j < b.length) {
    if (i < a.length && j < b.length && a[i] === b[j]) { out.push({ kind: 'same', text: a[i] }); i++; j++; }
    else if (i < a.length && (j === b.length || long[i + 1][j] >= long[i][j + 1])) out.push({ kind: 'out', text: a[i++] });
    else out.push({ kind: 'in', text: b[j++] });
  }
  return out;
}

/** { same: [id], changed: [{ id, lines }], added: [id], gone: [id] }. only: the starts of the names that were asked for, or null for all. */
export function compare(expected, got, only = null) {
  const out = { same: [], changed: [], added: [], gone: [] };
  for (const [id, text] of Object.entries(got)) {
    if (!Object.hasOwn(expected, id)) out.added.push(id);
    else if (expected[id] === text) out.same.push(id);
    else out.changed.push({ id, lines: diff(expected[id], text) });
  }
  out.gone = Object.keys(expected).filter(id => !Object.hasOwn(got, id) && (!only || only.some(w => id.startsWith(w))));
  return out;
}
