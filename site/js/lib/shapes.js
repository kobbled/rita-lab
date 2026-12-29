// Shape poems: words that fill a silhouette, or follow a line. Drawn by toSvg() in render.js, like the other layouts.
// Nothing here needs the page or random numbers: the same text and shape always give the same picture.
import { countWords, dice, emsOf, MARGIN, shorten, stanzasIn, tokens, WIDTH } from './render.js';

const FULL = 100; // words that fill a shape well; a shorter poem is repeated up to about this many
const BIGGEST = 34; // type size, when there are only a few words

// ---------- silhouettes, as closed outlines in a space WIDTH wide ----------

/** The points of an outline written like an SVG path: M, L, C and Z, all absolute. */
function trace(d) {
  const loops = [];
  let at = null;
  for (const [, op, rest] of d.matchAll(/([MLCZ])([^MLCZ]*)/g)) {
    const n = (rest.match(/-?[\d.]+/g) || []).map(Number);
    if (op === 'M') loops.push([at = [n[0], n[1]]]);
    else if (op === 'L') for (let i = 0; i < n.length; i += 2) loops[loops.length - 1].push(at = [n[i], n[i + 1]]);
    else if (op === 'C') {
      for (let i = 0; i < n.length; i += 6) {
        const [x0, y0] = at;
        const [x1, y1, x2, y2, x3, y3] = n.slice(i, i + 6);
        for (let k = 1; k <= 14; k++) {
          const t = k / 14, u = 1 - t;
          loops[loops.length - 1].push([u ** 3 * x0 + 3 * u * u * t * x1 + 3 * u * t * t * x2 + t ** 3 * x3, u ** 3 * y0 + 3 * u * u * t * y1 + 3 * u * t * t * y2 + t ** 3 * y3]);
        }
        at = [x3, y3];
      }
    }
  }
  return loops;
}
/** Points round part of a circle, in degrees clockwise from the right. */
const arc = (cx, cy, r, from, to) => Array.from({ length: 61 }, (_, i) => {
  const a = (from + ((to - from) * i) / 60) * Math.PI / 180;
  return [cx + r * Math.cos(a), cy + r * Math.sin(a)];
});

const OUTLINES = {
  tree: () => trace('M205 560 C218 500 216 455 208 400 C170 418 110 416 78 376 C20 372 -8 310 22 262 C-2 200 34 138 96 134 C108 62 178 14 246 26 C312 2 386 44 396 110 C456 122 492 188 462 246 C490 306 452 368 396 372 C366 414 314 416 278 400 C270 455 270 500 288 560 Z'),
  pine: () => trace('M240 0 L330 150 L292 150 L390 300 L342 300 L460 470 L282 470 L282 560 L198 560 L198 470 L20 470 L138 300 L90 300 L188 150 L150 150 Z'),
  // a circle with another taken out of it: the horns are where the two cross
  moon: () => [[...arc(230, 230, 230, -52, -308), ...arc(334.4, 230, 185.1, -258.3, -101.7)]],
  heart: () => trace('M240 440 C150 350 0 262 0 134 C0 52 62 0 128 0 C178 0 218 26 240 70 C262 26 302 0 352 0 C418 0 480 52 480 134 C480 262 330 350 240 440 Z'),
  leaf: () => trace('M476 4 C300 0 130 40 60 150 C16 222 30 306 72 352 L6 432 L40 460 L106 384 C160 420 250 416 324 360 C430 276 468 140 476 4 Z'),
  drop: () => trace('M190 0 C230 110 380 210 380 350 C380 460 294 540 190 540 C86 540 0 460 0 350 C0 210 150 110 190 0 Z'),
  fish: () => trace('M0 170 C70 60 200 10 330 120 L480 20 C450 110 450 230 480 320 L330 220 C200 330 70 280 0 170 Z'),
  boat: () => trace('M226 0 L226 330 L30 330 C120 240 190 130 226 0 Z M250 60 C330 130 400 220 440 330 L250 330 Z M0 356 L480 356 C450 420 410 460 370 480 L100 480 C60 460 24 420 0 356 Z'),
  cat: () => trace('M84 0 L140 58 C160 52 200 52 220 58 L276 0 C296 60 300 120 268 166 C256 184 250 196 256 212 C310 262 340 340 342 424 C380 430 400 414 396 384 C392 350 446 344 454 386 C466 450 430 500 360 500 L60 500 C10 500 0 440 22 370 C38 310 66 252 104 212 C110 196 104 184 92 166 C60 120 64 60 84 0 Z'),
  bottle: () => trace('M130 0 L230 0 L230 170 C240 220 320 230 340 300 L340 560 C340 590 320 600 300 600 L60 600 C40 600 20 590 20 560 L20 300 C40 230 120 220 130 170 Z'),
};

const outlines = new Map();
/** { loops, width, height, d } of a silhouette, moved to start at 0, 0. */
function outlineOf(id) {
  if (!outlines.has(id)) {
    const loops = OUTLINES[id]();
    const xs = loops.flat().map(p => p[0]), ys = loops.flat().map(p => p[1]);
    const left = Math.min(...xs), top = Math.min(...ys);
    const moved = loops.map(l => l.map(([x, y]) => [x - left, y - top]));
    outlines.set(id, {
      loops: moved, width: Math.max(...xs) - left, height: Math.max(...ys) - top,
      d: moved.map(l => `M${l.map(p => p.map(n => Math.round(n * 10) / 10).join(' ')).join('L')}Z`).join(''),
    });
  }
  return outlines.get(id);
}

export const SHAPES = {
  fill: { title: 'Filled shape', about: 'the words fill a silhouette, row by row', ways: { tree: 'Tree', pine: 'Pine', moon: 'Moon', heart: 'Heart', leaf: 'Leaf', drop: 'Raindrop', fish: 'Fish', boat: 'Boat', cat: 'Cat', bottle: 'Bottle' } },
  line: { title: 'Along a line', about: 'the letters follow a drawn line', ways: { spiral: 'Spiral', rings: 'Rings', waves: 'Waves', rain: 'Rain' } },
};
/** Shapes that a short poem can be repeated in. In waves and rain every line of the poem has its own place. */
export const canRepeat = (layout, way) => layout === 'fill' || (layout === 'line' && ['spiral', 'rings'].includes(way));

/** How many whole copies of a text fill a shape. */
const copiesOf = text => Math.max(1, Math.round(FULL / Math.max(1, countWords(text))));

// ---------- letters ----------

// widths of a book face's letters, in hundredths of an em: these stand alone, so they need to be closer than emsOf()
const LETTERS = Object.fromEntries('a50 b56 c45 d58 e48 f33 g51 h58 i29 j29 k54 l29 m88 n59 o54 p57 q56 r41 s43 t35 u58 v50 w74 x50 y49 z44'.split(' ').map(s => [s[0], Number(s.slice(1)) / 100]));
const letterWidth = c => LETTERS[c.normalize('NFD')[0]] ?? emsOf(c.normalize('NFD')[0]);
const cut = globalThis.Intl?.Segmenter ? new Intl.Segmenter(undefined, { granularity: 'grapheme' }) : null;
const lettersOf = text => (cut ? [...cut.segment(text)].map(s => s.segment) : [...text]);
const lineEms = text => lettersOf(text).reduce((n, c) => n + (c === ' ' ? 0.27 : letterWidth(c)), 0);
/** Put a text's letters on a line. at(distance) gives { x, y, turn }. pull: how far the spacing is stretched. */
function follow(items, text, from, size, at, { faint = false, pull = 1, upright = false } = {}) {
  let s = from;
  for (const c of lettersOf(text)) {
    const w = (c === ' ' ? 0.27 : letterWidth(c)) * size * pull;
    if (c !== ' ') items.push({ text: c, ...at(s + w / 2), w: letterWidth(c) * size, size, faint, loose: true, ...(upright ? { turn: 0 } : {}) });
    s += w;
  }
  return s;
}

// ---------- fitting words into slots ----------

const GAP = 0.3; // the space between words, in ems
const TIGHT = 0.9; // letters may be squeezed to this, or stretched to WIDE, to fill a slot
const WIDE = 1.18;

/**
 * Share words out among slots, in order, so every slot is as nearly full as can be.
 * ems: each word's width. slots: widths in ems. Returns { cost, takes: words per slot }, or null when they don't fit.
 */
function share(ems, slots) {
  const n = ems.length;
  const total = slots.reduce((a, b) => a + b, 0);
  let best = new Float64Array(n + 1).fill(Infinity);
  best[0] = 0;
  const took = [];
  for (const width of slots) {
    const next = new Float64Array(n + 1).fill(Infinity);
    const from = new Int16Array(n + 1);
    for (let i = 0; i <= n; i++) {
      if (best[i] === Infinity) continue;
      if (best[i] + width < next[i]) { next[i] = best[i] + width; from[i] = 0; } // left empty
      let used = -GAP;
      for (let k = i; k < n; k++) {
        used += ems[k] + GAP;
        const r = width / used;
        if (r < TIGHT) break;
        const off = r > 1 ? Math.min(0.95, r - 1) : (1 - r) * 3;
        const cost = best[i] + off * off * width;
        if (cost < next[k + 1]) { next[k + 1] = cost; from[k + 1] = k + 1 - i; }
      }
    }
    best = next;
    took.push(from);
  }
  if (best[n] === Infinity) return null;
  const takes = [];
  for (let s = slots.length - 1, i = n; s >= 0; s--) { takes[s] = took[s][i]; i -= took[s][i]; }
  return { cost: best[n] / total, takes };
}

/** Where the words of a slot go: [{ i, x (left), w }], from edge to edge. */
function justify(ems, first, count, width, size) {
  if (!count) return [];
  const natural = ems.slice(first, first + count).reduce((a, b) => a + b, 0) * size;
  const gaps = GAP * size * (count - 1);
  const stretch = Math.min(WIDE, Math.max(TIGHT, width / (natural + gaps)));
  const gap = count > 1 ? (width - natural * stretch) / (count - 1) : 0;
  let x = count > 1 ? 0 : (width - natural * stretch) / 2;
  return Array.from({ length: count }, (_, k) => {
    const w = ems[first + k] * size * stretch;
    const place = { i: first + k, x, w };
    x += w + gap;
    return place;
  });
}

// ---------- filling a silhouette ----------

/** The stretches of a level line that are inside an outline: [[left, right], ...]. */
function crossings(loops, y) {
  const xs = [];
  for (const l of loops) {
    l.forEach(([x1, y1], i) => {
      const [x2, y2] = l[(i + 1) % l.length];
      if ((y1 <= y) !== (y2 <= y)) xs.push(x1 + ((y - y1) / (y2 - y1)) * (x2 - x1));
    });
  }
  xs.sort((a, b) => a - b);
  return Array.from({ length: xs.length >> 1 }, (_, i) => [xs[2 * i], xs[2 * i + 1]]);
}
const overlap = (a, b) => a.flatMap(([l, r]) => b.map(([m, s]) => [Math.max(l, m), Math.min(r, s)]).filter(([m, s]) => s > m));

/** The room in a silhouette for rows of type: [{ x, y (middle), width }] in reading order. */
function slotsIn(shape, size, pitch, start) {
  const slots = [];
  for (let y = start + size * 0.45; y + size * 0.3 <= shape.height; y += pitch) {
    // the height of the small letters has to be inside; tall ones may touch the edge
    const inside = [-0.28, -0.1, 0.1, 0.28].map(k => crossings(shape.loops, y + k * size)).reduce(overlap);
    // where two parts nearly meet, like the notch of a heart, run straight across
    for (let i = inside.length - 1; i > 0; i--) if (inside[i][0] - inside[i - 1][1] < size * 0.4) inside.splice(i - 1, 2, [inside[i - 1][0], inside[i][1]]);
    for (const [l, r] of inside) if (r - l > size * 0.9) slots.push({ x: l + 1, y, width: r - l - 2 });
  }
  return slots;
}

function fill(words, shape) {
  const ems = words.map(w => emsOf(w.text));
  const load = ems.reduce((a, b) => a + b + GAP, 0);
  const area = Array.from({ length: 100 }, (_, i) => crossings(shape.loops, ((i + 0.5) / 100) * shape.height).reduce((n, [l, r]) => n + r - l, 0)).reduce((a, b) => a + b, 0) * shape.height / 100;
  let best = null;
  // look round the size that ought to fill it; if a long word won't go in, try smaller and smaller
  for (let guess = Math.sqrt(area / (load * 1.18)); !best && guess > 3; guess *= 0.72) {
    for (let k = 1.16; k > 0.72; k *= 0.975) {
      const size = guess * k;
      for (const lead of [1.08, 1.18, 1.28]) {
        for (const start of [0, 0.4]) {
          const slots = slotsIn(shape, size, size * lead, start * size);
          if (!slots.length) continue;
          const got = share(ems, slots.map(s => s.width / size));
          if (got && (!best || got.cost < best.cost)) best = { ...got, size, slots, pitch: size * lead };
        }
      }
    }
  }
  if (!best) return null;
  const { size, slots, takes } = best;
  const items = [];
  const rows = new Map(); // for the plain version
  let first = 0;
  slots.forEach((slot, s) => {
    const placed = justify(ems, first, takes[s], slot.width, size);
    for (const p of placed) items.push({ text: words[p.i].text, faint: words[p.i].faint, x: slot.x + p.x + p.w / 2, y: slot.y, w: p.w, size, turn: 0 });
    if (placed.length) {
      if (!rows.has(slot.y)) rows.set(slot.y, []);
      rows.get(slot.y).push({ x: slot.x, width: slot.width, words: placed.map(p => words[p.i].text) });
    }
    first += takes[s];
  });
  return { size, items, cost: best.cost, text: plainRows([...rows.values()]) };
}

/** A filled shape in plain text, for a typeface with letters all one width. */
function plainRows(rows) {
  const long = s => [...s.words.join(' ')].length;
  const unit = Math.min(...rows.flat().map(s => s.width / long(s))); // one letter's width: the fullest stretch just fits
  const lines = rows.map(slots => slots.reduce((line, s) => {
    const spare = s.words.length > 1 ? Math.round(s.width / unit) - long(s) : 0;
    const each = Math.floor(spare / (s.words.length - 1 || 1)), extra = spare - each * (s.words.length - 1);
    const left = Math.round((s.x + (s.words.length > 1 ? 0 : (s.width - long(s) * unit) / 2)) / unit);
    return line.padEnd(Math.max(line ? line.length + 1 : 0, left)) + s.words.map((w, i) => (i ? ' '.repeat(1 + each + (i <= extra ? 1 : 0)) : '') + w).join('');
  }, ''));
  const edge = Math.min(...lines.map(l => l.length - l.trimStart().length));
  return lines.map(l => l.slice(edge)).join('\n');
}

// ---------- following a line ----------

const degrees = a => { const d = (a * 180) / Math.PI; return ((d + 180) % 360 + 360) % 360 - 180; };

/** From the outside in, clockwise, starting at the top. Lines have a small gap between them, copies a wider one. */
function spiral(copies) {
  const runs = copies.flatMap((lines, c) => lines.map((text, i) => ({ text, faint: c > 0, before: c + i === 0 ? 0 : i ? 0.75 : 1.5 })));
  const ems = runs.reduce((n, r) => n + r.before + lineEms(r.text), 0);
  const TURN = 1.55, HOLE = 1.7; // in ems: the space between turns, and the smallest circle a word can still go round
  // length = (R² - hole²) x pi / turn, all in ems
  const outer = Math.sqrt(HOLE * HOLE + (ems * TURN) / Math.PI);
  const size = Math.min(BIGGEST, WIDTH / 2 / (outer + 0.5));
  const per = (TURN * size) / (2 * Math.PI);
  // walk the line once in small steps, then look places up
  const R = outer * size;
  const marks = [];
  for (let a = 0, s = 0; R - per * a > HOLE * size * 0.5; a += 0.02) { marks.push([s, a]); s += Math.hypot(R - per * a, per) * 0.02; }
  const at = s => {
    let lo = 0, hi = marks.length - 1;
    while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (marks[mid][0] <= s) lo = mid; else hi = mid; }
    const a = marks[lo][1] + ((s - marks[lo][0]) / (marks[hi][0] - marks[lo][0])) * 0.02;
    const r = R - per * a;
    return { x: r * Math.sin(a), y: -r * Math.cos(a), turn: degrees(a + Math.atan2(per, r)) };
  };
  const items = [];
  let s = 0;
  for (const r of runs) s = follow(items, r.text, s + r.before * size, size, at, { faint: r.faint });
  return { items, size };
}

/** Circles inside each other, each full of words and starting at the top. */
function rings(words) {
  const ems = words.map(w => lineEms(w.text));
  const load = ems.reduce((a, b) => a + b + GAP, 0);
  const TURN = 1.6, HOLE = 2.4, BREAK = 0.9; // in ems, BREAK being the space between a ring's end and its start
  let best = null;
  for (let count = 1; count <= 24; count++) {
    // the rings' lengths add up to 2 pi (count x R - TURN x count(count - 1) / 2) - count x BREAK
    for (let loose = 0.98; loose < 1.16; loose += 0.02) {
      const fair = ((load * loose + count * BREAK) / (2 * Math.PI) + (TURN * count * (count - 1)) / 2) / count;
      const outer = count === 1 ? Math.max(HOLE, fair) : fair; // even one word gets a ring
      if (outer - TURN * (count - 1) < HOLE) continue;
      const size = Math.min(BIGGEST, WIDTH / 2 / (outer + 0.5));
      const radii = Array.from({ length: count }, (_, i) => outer - TURN * i);
      const got = share(ems, radii.map(r => 2 * Math.PI * r - BREAK));
      // big type matters too, or a sonnet would be one enormous thin ring
      const score = got && got.cost + 0.12 * (BIGGEST / size - 1);
      if (got && (!best || score < best.score)) best = { ...got, score, size, radii };
    }
  }
  if (!best) return null;
  const { size, radii, takes } = best;
  const items = [];
  let first = 0;
  radii.forEach((r, k) => {
    const R = r * size;
    const at = s => { const a = (s + (BREAK / 2) * size) / R; return { x: R * Math.sin(a), y: -R * Math.cos(a), turn: degrees(a) }; };
    for (const p of justify(ems, first, takes[k], (2 * Math.PI * r - BREAK) * size, size)) follow(items, words[p.i].text, p.x, size, at, { faint: words[p.i].faint, pull: p.w / (ems[p.i] * size) });
    first += takes[k];
  });
  return { items, size };
}

/** Every line of the poem is a wave, one above another. */
function waves(stanzas) {
  const all = stanzas.map(s => s.flatMap(l => shorten(l, 40)));
  const longest = Math.max(...all.flat().map(lineEms));
  const size = Math.min(BIGGEST * 0.8, WIDTH / (longest * 1.06));
  const length = WIDTH / 2, high = Math.min(17, size * 0.95);
  const items = [];
  let y = 0;
  for (const lines of all) {
    for (const text of lines) {
      // steps along the wave, so letters keep their spacing up and down hill
      const marks = [[0, 0]];
      for (let x = 0, s = 0; x < WIDTH * 1.2; x += 2) { s += 2 * Math.hypot(1, ((high * 2 * Math.PI) / length) * Math.cos((2 * Math.PI * (x + 1)) / length)); marks.push([s, x + 2]); }
      const at = s => {
        const k = Math.max(1, marks.findIndex(m => m[0] >= s));
        const x = marks[k - 1][1] + ((s - marks[k - 1][0]) / (marks[k][0] - marks[k - 1][0])) * 2;
        const a = (2 * Math.PI * x) / length;
        return { x, y: row - high * Math.sin(a), turn: degrees(Math.atan(-((high * 2 * Math.PI) / length) * Math.cos(a))) };
      };
      const row = y;
      follow(items, text, 0, size, at);
      y += size * 1.75;
    }
    y += size * 1.2;
  }
  return { items, size };
}

/** Every line falls down the page, a letter at a time, blown a little sideways. */
function rain(stanzas) {
  const falls = stanzas.flatMap((s, i) => s.flatMap(l => shorten(l, 26)).map((text, k) => ({ text, fresh: i > 0 && k === 0 })));
  const most = 16; // side by side; more lines start another shower below
  const banks = [];
  for (const f of falls) { if (!banks.length || banks[banks.length - 1].length === most) banks.push([]); banks[banks.length - 1].push(f); }
  const across = Math.max(...banks.map(b => b.length));
  const size = Math.min(22, WIDTH / ((across + 1) * 1.5));
  const roll = dice(falls.length);
  const items = [];
  let top = 0;
  for (const bank of banks) {
    const step = Math.min(size * 3, WIDTH / (bank.length + 1));
    let bottom = top;
    bank.forEach((f, i) => {
      let y = top + roll() * size * 4;
      const from = y;
      for (const c of lettersOf(f.text)) {
        if (c !== ' ') { items.push({ text: c, x: i * step - (y - from) * 0.09, y, w: letterWidth(c) * size, size, turn: 0, loose: true }); }
        y += size * (c === ' ' ? 0.6 : 0.98);
      }
      bottom = Math.max(bottom, y);
    });
    top = bottom + size * 2;
  }
  return { items, size };
}

/**
 * Set a text out as a shape. layout: 'fill' or 'line', way: one of its ways. repeat: a short text is repeated, fainter, until the shape is full.
 * back: show the silhouette behind the words. Returns what arrange() does, plus back (an outline) and copies; null if a word is too long to go in.
 */
export function shapeUp(text, { layout = 'fill', way, repeat = false, back = false } = {}) {
  const spec = SHAPES[layout];
  const go = Object.hasOwn(spec.ways, way) ? way : Object.keys(spec.ways)[0];
  const stanzas = stanzasIn(text).map(s => s.map(l => l.replace(/\s+/g, ' ')));
  if (!stanzas.length) return null;
  const copies = repeat && canRepeat(layout, go) ? copiesOf(text) : 1;
  const words = Array.from({ length: copies }, (_, c) => stanzas.flat().flatMap(tokens).map(t => ({ text: t, faint: c > 0 }))).flat();
  if (layout === 'fill') {
    const shape = outlineOf(go);
    const got = fill(words, shape);
    if (!got) return null;
    const left = MARGIN + (WIDTH - shape.width) / 2;
    for (const it of got.items) { it.x += left; it.y += MARGIN; }
    return { layout, copies, width: WIDTH + 2 * MARGIN, height: Math.ceil(shape.height + 2 * MARGIN), size: got.size, cost: got.cost, items: got.items, text: got.text, back: back ? { d: shape.d, x: left, y: MARGIN } : null };
  }
  const made = go === 'spiral' ? spiral(Array.from({ length: copies }, () => stanzas.flat())) : go === 'rings' ? rings(words) : go === 'waves' ? waves(stanzas) : rain(stanzas);
  if (!made) return null;
  const { items, size } = made;
  const reach = size * 0.55; // half a letter, however it's turned
  const xs = items.map(it => it.x), ys = items.map(it => it.y);
  const left = Math.min(...xs) - reach, right = Math.max(...xs) + reach, top = Math.min(...ys) - reach, bottom = Math.max(...ys) + reach;
  for (const it of items) { it.x += MARGIN + (WIDTH - (right - left)) / 2 - left; it.y += MARGIN - top; }
  return { layout, copies, width: WIDTH + 2 * MARGIN, height: Math.ceil(bottom - top + 2 * MARGIN), size, items, back: null, text: stanzas.map(s => s.join('\n')).join('\n\n') };
}
