// N-gram models of a text (M8). RiTa tokenizes and builds the index (a suffix array: it can count what follows
// any run of words, so one index serves every n). The sampling is done here instead of with RiTa's generate(), because in 4.1.0:
//  - its temperature is applied to raw counts, so an 80/20 choice becomes 99.7/0.3 at the default, and big counts overflow;
//  - n = 1 behaves like unlimited memory, not single words;
//  - prompts must be the start of a sentence in the source;
//  - it can't mix two texts.
const START = '<s>', END = '</s>';
export const VERSION = 3; // bump when tokenizing or the stored shape changes, so cached models are rebuilt

/** 53-bit string hash, for cache keys (crypto.subtle needs HTTPS). */
export function hash(text) {
  let a = 0xdeadbeef, b = 0x41c6ce57;
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i);
    a = Math.imul(a ^ c, 2654435761);
    b = Math.imul(b ^ c, 1597334677);
  }
  a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909);
  b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909);
  return (4294967296 * (2097151 & b) + (a >>> 0)).toString(36);
}

/** Straight quotes, plain spaces, no invisible characters. */
export const clean = text => String(text).normalize('NFC').replace(/\r\n?/g, '\n').replace(/[\u200b-\u200d\ufeff\u00ad]/g, '')
  .replace(/[‘’‛`´]/g, "'").replace(/[“”„]/g, '"').replace(/…/g, '...').replace(/[^\S\n]+/g, ' ').replace(/ ?\n ?/g, '\n').trim();

/** Verse has short lines that mostly don't end a sentence; prose doesn't. */
export function guessUnit(text) {
  const lines = clean(text).split('\n').filter(Boolean);
  if (lines.length < 4) return 'sentences';
  const lengths = lines.map(l => l.length).sort((a, b) => a - b);
  return lengths[Math.floor(lengths.length * 0.8)] <= 75 ? 'lines' : 'sentences';
}

/** The pieces a text is made of: its lines, or its sentences. */
export function pieces(text, unit) {
  const t = clean(text);
  if (unit === 'lines') return t.split('\n').map(l => l.trim()).filter(Boolean);
  return t.split(/\n+/).filter(p => p.trim()).flatMap(p => RiTa.sentences(p.trim())).filter(Boolean);
}

// An apostrophe that belongs to its word: 'tis, th', goin', '77, the sisters' house. Any other ' at the edge of a word is a quote mark.
const ELIDED = /^(?:t|tis|tisn|twas|twasn|twere|twill|twould|twixt|tween|gainst|scape|mid|mong|mongst|neath|em|im|er|pon|bout|cause|gan|un|s|d|ll|re|ve|m|\d\ds?)$/i;
const DROPPED = /^(?:o|an|ha|wi|th|t|i|a|d|tho|thro|fro|ol|po|kep|giv|tak|awa|stan|natur|mos|las|jes|\p{L}{2,}in)$/iu;
const unquote = s => s
  .replace(/(?<![\p{L}\p{N}])'+(?=([\p{L}\p{N}]*))/gu, (q, word) => (ELIDED.test(word) ? "'" : ' '))
  .replace(/(?<=([\p{L}\p{N}]+))'+(?![\p{L}\p{N}])/gu, (q, word, at, all) => (DROPPED.test(word) || (/s$/i.test(word) && /^ \p{L}/u.test(all.slice(at + q.length))) ? "'" : ' '));

/** RiTa makes "'tis" two tokens, and then writes "say' tis". Put the apostrophe back on its word. */
function rejoin(tokens) {
  const out = [];
  for (let i = 0; i < tokens.length; i++) {
    if (tokens[i] !== "'") out.push(tokens[i]);
    else if (tokens[i + 1] && ELIDED.test(tokens[i + 1])) out.push(`'${tokens[++i]}`);
    else if (out.length && /\p{L}$/u.test(out[out.length - 1])) out[out.length - 1] += "'";
  }
  return out;
}

// quotes and brackets are left out: a generated line would open them and never close them
const words = piece => rejoin(RiTa.tokenize(unquote(piece.replace(/["()[\]{}<>*_#|]/g, ' '))
  .replace(/\.(?: \.)+/g, '...').replace(/(^|\s)[-–]{1,3}(?=\s|$)/g, ' —').replace(/(?<![\p{L}\p{N}])–|–(?![\p{L}\p{N}])/gu, '—').replace(/--+/g, ' — ').replace(/—(?:\s*(?:[—–]|-(?=\s|$)))+/g, '—').replace(/ {2,}/g, ' ').replace(/ (?=[,.;:!?])/g, '').trim()).filter(t => t && t.trim()));
/** "the" -> "The", "'tis" -> "'Tis" */
export const capital = t => t.replace(/\p{L}/u, c => c.toUpperCase());
const letters = name => [...name.trim().toLowerCase()];

/** Counts of what follows a run of tokens, kept for a while: generation asks the same questions often. */
export class Model {
  constructor(index, { chars = false } = {}) {
    this.index = index;
    this.chars = chars;
    this.memo = new Map();
    this.end = index.encoder[END];
    this.start = index.encoder[START];
  }

  static build(units, { chars = false } = {}) {
    const flat = [];
    for (const u of units) {
      const t = chars ? letters(u) : words(u);
      if (t.length) flat.push(START, ...t, END);
    }
    if (!flat.length) throw new Error('There are no words in this text.');
    const m = RiTa.markov(2);
    m.addTokens(flat);
    m.model.build();
    return new Model(m.model.suffixes, { chars });
  }

  /** Compact form for IndexedDB: 8 bytes a word, against 65 for RiTa's toJSON(). */
  pack() {
    const { input, data, decoder } = this.index;
    return { chars: this.chars, input: Int32Array.from(input), data: Int32Array.from(data), decoder };
  }

  static unpack({ chars, input, data, decoder }) {
    const m = RiTa.markov(2);
    m.addTokens([START, 'a', END]);
    m.model.build();
    const x = m.model.suffixes;
    const encoder = {};
    decoder.forEach((t, i) => { encoder[t] = i; });
    Object.assign(x, { input, data, decoder, encoder, length: input.length });
    return new Model(x, { chars });
  }

  /** One file for a ready-made model (authors.mjs): 6 bytes a word. Its length and a JSON head, then the index, then the words. */
  toBytes() {
    const { input, data, decoder } = this.index;
    const wide = decoder.length > 65535;
    let head = JSON.stringify({ version: VERSION, chars: this.chars, size: input.length, wide, decoder });
    head = new TextEncoder().encode(head);
    const at = 4 + Math.ceil(head.length / 4) * 4; // the numbers after it have to start at a multiple of 4
    const out = new Uint8Array(at + input.length * (wide ? 8 : 6)).fill(32, 0, at);
    new Uint32Array(out.buffer, 0, 1)[0] = at - 4;
    out.set(head, 4);
    new Uint32Array(out.buffer, at, input.length).set(data);
    new (wide ? Uint32Array : Uint16Array)(out.buffer, at + input.length * 4, input.length).set(input);
    return out;
  }

  static fromBytes(buffer) {
    const at = 4 + new Uint32Array(buffer, 0, 1)[0];
    const { version, chars, size, wide, decoder } = JSON.parse(new TextDecoder().decode(new Uint8Array(buffer, 4, at - 4)));
    if (version !== VERSION) throw new Error('This model was made for another version of the lab. Run authors.mjs again.');
    return Model.unpack({ chars, decoder, data: new Uint32Array(buffer, at, size), input: new (wide ? Uint32Array : Uint16Array)(buffer, at + size * 4, size) });
  }

  has(token) { return Object.hasOwn(this.index.encoder, token); }
  get size() { return this.index.length; }

  /** The words in order, one array per line or sentence; only the first `most` if you say so. */
  units(most = Infinity) {
    const out = [];
    for (const id of this.index.input) {
      if (id === this.start) { if (out.length >= most) break; out.push([]); }
      else if (id !== this.end) out[out.length - 1].push(this.index.decoder[id]);
    }
    return out;
  }

  /** Map(token -> count) of what follows these tokens, or null. [] gives every token's own count. */
  after(ctx) {
    if (!ctx.every(t => this.has(t))) return null;
    const key = ctx.join('\u0001');
    if (this.memo.has(key)) return this.memo.get(key);
    const { input, data, decoder } = this.index;
    const ids = new Map();
    const add = id => { if (id !== undefined && id !== this.start) ids.set(id, (ids.get(id) || 0) + 1); };
    if (ctx.length) {
      const [lo, hi] = this.index.find(ctx);
      for (let i = lo; i < hi; i++) add(input[data[i] + ctx.length]);
    } else input.forEach(add);
    const out = ids.size ? new Map([...ids].map(([id, n]) => [decoder[id], n])) : null;
    if (this.memo.size > 4000) this.memo.clear();
    this.memo.set(key, out);
    return out;
  }

  /** Is this run of tokens somewhere in the text? */
  contains(tokens) { return tokens.every(t => this.has(t)) && this.index.hasPrefix(tokens); }
}

const BACKOFF = 0.3; // how much less a shorter match counts than a full one

/**
 * Chances of the next token, from one or more texts: Map(token -> weight).
 * Each text answers with its longest match, up to n - 1 tokens back; a text that only knows the last word or two counts less.
 */
function options(sources, tokens, n, allowed) {
  const out = new Map();
  for (const { model, weight } of sources) {
    if (!weight) continue;
    for (let len = Math.min(n - 1, tokens.length), pay = weight; len >= 0; len--, pay *= BACKOFF) {
      const found = model.after(len ? tokens.slice(-len) : []);
      if (!found) continue;
      const ok = [...found].filter(([t]) => allowed(t));
      if (!ok.length) continue;
      const total = ok.reduce((s, [, c]) => s + c, 0);
      for (const [t, c] of ok) out.set(t, (out.get(t) || 0) + pay * c / total);
      break;
    }
  }
  return out;
}

/** Pick by weight. temp < 1 favours likely tokens, > 1 evens them out. */
function pick(weights, temp) {
  const list = [...weights];
  const top = Math.max(...list.map(([, p]) => p));
  const w = list.map(([, p]) => (p / top) ** (1 / Math.max(temp, 0.05)));
  let r = RiTa.random() * w.reduce((a, b) => a + b, 0);
  for (let i = 0; i < list.length; i++) { r -= w[i]; if (r < 0) return list[i][0]; }
  return list[list.length - 1][0];
}

export const isWord = t => /[\p{L}\p{N}]/u.test(t);

/** Longest run of words in a line that also appears in a source. */
export function copied(tokens, sources) {
  let best = 0;
  for (const { model } of sources) {
    for (let i = 0; i + best < tokens.length; i++) while (i + best < tokens.length && model.contains(tokens.slice(i, i + best + 1))) best++;
  }
  return best;
}

/**
 * One line, name or sentence: { tokens, copied } or null if nothing fits within the time allowed.
 *   n          tokens in each pattern (n - 1 are remembered)
 *   temp       1 = as often as the source; lower is safer, higher is stranger
 *   copyLimit  never repeat more than this many tokens in a row from a source
 *   min, max   length in words (letters, for names); punctuation is free
 *   prompt     tokens to start with
 *   ending     how many of the last tokens must also end a line in a source, so lines aren't cut off anywhere
 *   until      (token, tokens) => true to end the line there; then only such endings count
 *   accept     (tokens) => false to throw a finished line away
 */
export function generate(sources, { n = 3, temp = 1, copyLimit = Infinity, min = 1, max = 30, prompt = [], ending = 1, until = null, accept = null, ms = 900 } = {}) {
  const stop = performance.now() + ms;
  const limited = Number.isFinite(copyLimit);
  for (let tries = 0; tries < 2000 && (tries < 5 || performance.now() < stop); tries++) {
    const line = [START, ...prompt];
    let length = prompt.filter(isWord).length;
    while (line.length <= max * 2 + 4) {
      const copies = t => limited && t !== END && line.length > copyLimit && sources.some(s => s.model.contains([...line.slice(1).slice(-copyLimit), t]));
      let ends = null;
      const allowed = t => {
        if (t === END) return length >= min && !until && (ends ??= sources.some(s => s.model.after(line.slice(-ending))?.has(END)));
        // at the word limit only punctuation is left, so it has to really follow the last word somewhere
        if (!isWord(t)) return sources.some(s => s.model.after(line.slice(-1))?.has(t)) && !copies(t);
        return length < max && !copies(t);
      };
      const next = options(sources, line, n, allowed);
      if (!next.size) break;
      let token = null;
      if (length + 1 >= min && until) {
        const hits = new Map([...next].filter(([t]) => until(t, line.slice(1))));
        if (hits.size && RiTa.random() < 0.8) token = pick(hits, temp);
      }
      // near the limit, take a natural ending when there is one
      if (!token && next.has(END) && length > max * 0.75 && RiTa.random() < 0.6) token = END;
      token ??= pick(next, temp);
      if (token !== END && isWord(token)) length += 1;
      if (token === END || (until && length >= min && until(token, line.slice(1)))) {
        const tokens = token === END ? line.slice(1) : [...line.slice(1), token];
        if (length >= min && (!accept || accept(tokens))) return { tokens, copied: copied(tokens, sources) };
        break;
      }
      line.push(token);
    }
  }
  return null;
}

/** Tokens back to text. */
export const join = tokens => RiTa.untokenize(tokens).replace(/\s+([,.;:!?])/g, '$1').replace(/\s*—\s*/g, ' — ').trim();

/** Tokens of typed text, cleaned the same way as a source. */
export const tokenize = text => (text.trim() ? words(clean(text)) : []);

/** Each token as the source spells it: "the" may only be there as "The". Up to `most` readings of the run. */
function spellings(model, tokens, most = 12) {
  let runs = [[]];
  for (const t of tokens) {
    const low = t.toLowerCase();
    const forms = [...new Set([t, low, capital(low)])].filter(x => model.has(x));
    if (!forms.length) return [];
    runs = runs.flatMap(r => forms.map(f => [...r, f])).slice(0, most);
  }
  return runs;
}

/**
 * Likely next words after typed text: { words: [{ word, p }], used } where used is how many words back it matched.
 * prefix keeps only words starting with it (for a half-typed word).
 */
export function suggest(model, typed, { n = 4, prefix = '', most = 8, lineStart = false } = {}) {
  const tokens = typed.slice(-(n - 1));
  const low = prefix.toLowerCase();
  for (let len = tokens.length; len >= 0; len--) {
    let runs = len ? spellings(model, tokens.slice(-len)) : [[]];
    if (!len && lineStart && !tokens.length) runs = [[START]];
    const sum = new Map();
    for (const run of runs) for (const [t, c] of model.after(run) || []) {
      if (t === END || !isWord(t) || (low && !t.toLowerCase().startsWith(low)) || (low && t.toLowerCase() === low)) continue;
      const k = /^I('|$)/.test(t) || (len && t !== t.toLowerCase() && model.after([t.toLowerCase()]) === null) ? t : t.toLowerCase();
      sum.set(k, (sum.get(k) || 0) + c);
    }
    if (!sum.size) continue;
    const total = [...sum.values()].reduce((a, b) => a + b, 0);
    return { words: [...sum].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, most).map(([word, c]) => ({ word, p: c / total })), used: len };
  }
  return { words: [], used: 0 };
}

/** Size and variety of a text. perThousand is comparable between long and short texts; ttr isn't. */
export function stats(units) {
  const all = units.flat().filter(isWord).map(t => t.toLowerCase());
  const count = new Map();
  for (const w of all) count.set(w, (count.get(w) || 0) + 1);
  let sum = 0, windows = 0;
  for (let i = 0; i + 1000 <= all.length; i += 1000) { sum += new Set(all.slice(i, i + 1000)).size / 1000; windows++; }
  return {
    words: all.length, types: count.size, ttr: all.length ? count.size / all.length : 0,
    perThousand: windows ? sum / windows : null, once: [...count.values()].filter(c => c === 1).length,
    units: units.length, average: units.length ? all.length / units.length : 0, count,
  };
}
