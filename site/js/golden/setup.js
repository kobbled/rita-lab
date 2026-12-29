// What a golden test runs in: the lab as shipped, with none of your saved words, lists or settings, and no wordtools.
// Used by worker.js (the page) and golden.mjs (the command).

/** read(path): a file of the site, as a Response or something like one. Call this before importing cases.js. */
export function setUp(read) {
  globalThis.window ??= globalThis; // speak.js looks there for voices
  const none = { value: undefined, configurable: true, writable: true };
  for (const name of ['localStorage', 'indexedDB']) Object.defineProperty(globalThis, name, none); // store.js and db.js manage without
  globalThis.fetch = async url => {
    const path = String(url);
    if (path.startsWith('/')) throw new Error('Golden tests don’t use wordtools');
    // these are on some computers only
    if (/^corpora\/(own|poets|authors)\//.test(path)) return { ok: false, status: 404, json: async () => [], text: async () => '' };
    return read(path);
  };
  // Some generators stop looking after a second or so. Here time passes with each look at the clock, so a slow phone gets as far as a fast computer
  let now = 0;
  Object.defineProperty(performance, 'now', { value: () => (now += 0.5), configurable: true });
}

/** One case's result as text. A generator that forgets its seed starts from somewhere else every time, so it can't pass. */
export async function runCase(c) {
  RiTa.randomSeed(1 + Math.floor(Math.random() * 1e9));
  try {
    const got = String(await c.run()).replace(/[ \t]+$/gm, '').trim();
    return got || '(nothing)';
  } catch (e) {
    return `(error) ${e.message}`;
  }
}
