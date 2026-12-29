// Visual poems: set a text out as a staircase or a scatter, then draw it as SVG, PNG or spaced plain text.
// Layouts have their own random numbers, so the same text, options and seed always give the same picture.
// Letter widths are estimated, not measured, and each word is fitted to its estimate: no device moves things around.

export const WIDTH = 480; // drawing units, inside the margin
export const MARGIN = 26;
const SIZE = 22; // type size; smaller when a line is too long
const LEAST = 13;
const ROW = 1.5; // staircase row, in ems
const FONT = 'Georgia, "Iowan Old Style", "Times New Roman", serif';

/** What moves as one piece. */
export const PIECES = { word: 'Words', phrase: 'Phrases', line: 'Whole lines' };
export const LAYOUTS = {
  stairs: { title: 'Staircase', about: 'each piece is a step', ways: { down: 'Going down', up: 'Climbing', back: 'There and back' } },
  scatter: { title: 'Scatter', about: 'drifting pieces keep their reading order, blown apart they land anywhere', ways: { drift: 'Drifting', apart: 'Blown apart' } },
};

/** Small, fast random numbers from a seed (mulberry32). */
export function dice(seed) {
  let a = Math.imul(seed >>> 0, 0x9E3779B1) >>> 0;
  return () => {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), a | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const EMS = [[/[iljI.,;:'’‘!|]/, 0.3], [/[ftr()[\]\-"“”]/, 0.4], [/[mwMW—]/, 0.88], [/[A-ZÀ-Þ]/, 0.68], [/[aceszo?]/, 0.5], [/ /, 0.25], [/[⺀-鿿가-힯＀-￯]|\p{Extended_Pictographic}/u, 1.1]];
/** Width of a text in ems, near enough for a book face. */
export const emsOf = text => [...text].reduce((sum, c) => sum + (EMS.find(([re]) => re.test(c))?.[1] ?? 0.56), 0);

// words that lean on the next one, so a phrase never ends with them
const LEANS = new Set("a an the my your his her its our their this that these those of in on at to into onto from with without by for over under through between among across above below beneath behind beside beyond upon within past around along down up off out like toward towards against before after during until till near and or but nor as if when where while who whom which what how why than so i you he she we they it is are was were am be been has have had do does did will would can could shall should may might must not no every each some any let".split(' '));
const plain = w => w.toLowerCase().replace(/’/g, "'").replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, '');

/** A line's words. A dash on its own stays with the word before it. */
export function tokens(line) {
  const out = [];
  for (const w of line.split(/\s+/).filter(Boolean)) {
    if (out.length && !/[\p{L}\p{N}\p{Extended_Pictographic}]/u.test(w)) out[out.length - 1] += ` ${w}`;
    else out.push(w);
  }
  return out;
}

/** Split a line's words into phrases: a new one starts after punctuation, before a small word, or after three words. */
export function phrasesOf(line) {
  const out = [];
  let now = [];
  for (const w of tokens(line)) {
    const last = now[now.length - 1];
    if (last && (/[.,;:!?—]["”’)]*$/.test(last) || (!LEANS.has(plain(last)) && (LEANS.has(plain(w)) || now.length >= 3)))) { out.push(now.join(' ')); now = []; }
    now.push(w);
  }
  if (now.length) out.push(now.join(' '));
  return out;
}

export const countWords = text => text.split(/\s+/).filter(Boolean).length;
export const stanzasIn = text => text.replace(/\r/g, '').trim().split(/\n\s*\n/).map(s => s.split('\n').map(l => l.trim()).filter(Boolean)).filter(s => s.length);

function piecesOf(line, piece) {
  return piece === 'line' ? [line.replace(/\s+/g, ' ')] : piece === 'phrase' ? phrasesOf(line) : tokens(line);
}

/** Break a piece in two at the space nearest its middle, until every part is at most `most` ems wide. */
export function shorten(piece, most) {
  if (emsOf(piece) <= most || !piece.includes(' ')) return [piece];
  const spaces = [...piece.matchAll(/ /g)].map(m => m.index);
  const at = spaces.reduce((best, i) => (Math.abs(i - piece.length / 2) < Math.abs(best - piece.length / 2) ? i : best));
  return [...shorten(piece.slice(0, at), most), ...shorten(piece.slice(at + 1), most)];
}

/**
 * Set a text out. layout: a key of LAYOUTS, way: one of its ways, piece: a key of PIECES.
 * sizes, tilt: for scatter, words of different sizes and at an angle. seed: for scatter.
 * Returns { layout, width, height, size, items: [{ text, x, y (middle of the piece), w, size, turn }], text } in reading order; text is the spaced plain version.
 */
export function arrange(text, { layout = 'stairs', way, piece = 'phrase', sizes = false, tilt = false, seed = 1 } = {}) {
  const spec = LAYOUTS[layout];
  const go = Object.hasOwn(spec.ways, way) ? way : Object.keys(spec.ways)[0];
  const widest = (WIDTH * 0.75) / LEAST;
  const stanzas = stanzasIn(text).map(lines => lines.map(l => piecesOf(l, piece).flatMap(p => shorten(p, widest))));
  const all = stanzas.flat(2);
  if (!all.length) return null;
  const size = Math.min(SIZE, (WIDTH * 0.75) / Math.max(...all.map(emsOf)));
  const items = layout === 'stairs' ? stairs(stanzas, go, size) : scatter(stanzas, go, size, { sizes, tilt, roll: dice(seed) });
  // trim the space above and below, and centre what's left
  const box = { left: Infinity, right: -Infinity, top: Infinity, bottom: -Infinity };
  for (const it of items) {
    const { bw, bh } = boundsOf(it);
    box.left = Math.min(box.left, it.x - bw / 2); box.right = Math.max(box.right, it.x + bw / 2);
    box.top = Math.min(box.top, it.y - bh / 2); box.bottom = Math.max(box.bottom, it.y + bh / 2);
  }
  const dx = MARGIN + (WIDTH - (box.right - box.left)) / 2 - box.left;
  const dy = MARGIN - box.top;
  for (const it of items) { it.x += dx; it.y += dy; }
  return { layout, width: WIDTH + 2 * MARGIN, height: Math.ceil(box.bottom - box.top + 2 * MARGIN), size, items, text: spaced(items, size) };
}

/** The upright box a piece takes up once it's turned. */
export function boundsOf({ w, size, turn = 0 }) {
  const a = Math.abs(turn) * Math.PI / 180;
  const h = size * 1.1;
  return { bw: w * Math.cos(a) + h * Math.sin(a), bh: w * Math.sin(a) + h * Math.cos(a) };
}

function stairs(stanzas, way, size) {
  const gap = size * 0.3;
  const items = [];
  let row = 0;
  const put = (text, left, r) => { const w = emsOf(text) * size; items.push({ text, x: left + w / 2, y: r * ROW * size, w, size, turn: 0 }); };
  const widthOf = p => emsOf(p) * size;
  if (way === 'back') {
    // one long flight that turns round at the edges
    let left = 0, dir = 1, before = null;
    for (const lines of stanzas) {
      for (const p of lines.flat()) {
        const w = widthOf(p);
        if (before !== null) {
          const right = left + Math.min(before + gap, WIDTH / 4);
          const back = left + Math.max(0, before - w) - Math.min(w + gap, WIDTH / 4);
          if (dir > 0 && right + w > WIDTH) dir = -1;
          else if (dir < 0 && back < 0) dir = 1;
          left = Math.min(Math.max(0, dir > 0 ? right : back), WIDTH - w);
        }
        put(p, left, row);
        row += 1;
        before = w;
      }
      row += 1;
    }
    return items;
  }
  for (const lines of stanzas) {
    // a line is a flight; whole lines climb or go down a stanza at a time
    const flights = lines.every(l => l.length === 1) ? [lines.flat()] : lines;
    for (const flight of flights) {
      const lefts = [];
      flight.reduce((x, p) => { lefts.push(x); return x + widthOf(p) + gap; }, 0);
      const squeeze = Math.min(1, ...flight.slice(1).map((p, i) => (WIDTH - widthOf(p)) / lefts[i + 1]));
      flight.forEach((p, i) => put(p, lefts[i] * squeeze, row + (way === 'up' ? flight.length - 1 - i : i)));
      row += flight.length + (way === 'up' && flights.length > 1 ? 1 : 0);
    }
    row += 1;
  }
  return items;
}

function scatter(stanzas, way, size, { sizes, tilt, roll }) {
  const between = (a, b) => a + (b - a) * roll();
  const make = text => {
    const small = text.split(' ').every(w => LEANS.has(plain(w)));
    const s = size * (!sizes ? 1 : small ? between(0.8, 0.95) : [0.95, 1.05, 1.2, 1.4, 1.65][Math.floor(roll() * 5)]);
    // a long piece keeps to a line's length and leans less, or it would sweep across its neighbours
    const fit = Math.min(s, (WIDTH * 0.8) / emsOf(text));
    const w = emsOf(text) * fit;
    const most = tilt ? Math.min(16, Math.asin(Math.min(1, (2 * size) / w)) * 180 / Math.PI) : 0;
    return { text, w, size: fit, turn: Math.round(between(-most, most) * 10) / 10 };
  };
  const lines = stanzas.map(s => s.map(l => l.map(make)));
  return way === 'apart' ? apart(lines.flat(2), size, roll) : drift(lines, size, between);
}

/** Each line keeps its own band, its pieces in order from left to right with uneven gaps between. */
function drift(stanzas, size, between) {
  const items = [];
  const pad = size * 1.9;
  const least = size * 0.6;
  let y = 0;
  for (const lines of stanzas) {
    for (const line of lines) {
      const bands = [[]];
      let used = 0;
      for (const it of line) {
        const { bw } = boundsOf(it);
        if (bands[bands.length - 1].length && used + bw + least > WIDTH * 0.9) { bands.push([]); used = 0; }
        bands[bands.length - 1].push(it);
        used += bw + least;
      }
      for (const band of bands) {
        const boxes = band.map(boundsOf);
        const height = Math.max(...boxes.map(b => b.bh)) + pad;
        const slack = WIDTH - boxes.reduce((n, b) => n + b.bw, 0) - least * (band.length - 1);
        const shares = Array.from({ length: band.length + 1 }, () => between(0.05, 1) ** 1.5);
        const total = shares.reduce((a, b) => a + b, 0);
        let x = 0;
        band.forEach((it, i) => {
          x += (shares[i] / total) * slack;
          items.push({ ...it, x: x + boxes[i].bw / 2, y: y + height / 2 + between(-0.45, 0.45) * pad });
          x += boxes[i].bw + least;
        });
        y += height;
      }
    }
    y += size * 1.5;
  }
  return items;
}

/** Anywhere there's room. The sheet gets longer until everything has a place. */
function apart(pieces, size, roll) {
  const pad = size * 0.35;
  const boxes = pieces.map(boundsOf);
  let height = Math.max(WIDTH * 0.6, (boxes.reduce((n, b) => n + (b.bw + 2 * pad) * (b.bh + 2 * pad), 0) * 2.4) / WIDTH);
  const order = boxes.map((b, i) => i).sort((a, b) => boxes[b].bw - boxes[a].bw); // the big ones first, while there's room
  for (;; height *= 1.15) {
    const placed = new Array(pieces.length);
    const done = [];
    const fits = order.every(i => {
      const { bw, bh } = boxes[i];
      for (let t = 0; t < 150; t++) {
        const x = bw / 2 + roll() * (WIDTH - bw);
        const y = bh / 2 + roll() * (height - bh);
        if (done.some(d => Math.abs(d.x - x) < (d.bw + bw) / 2 + pad && Math.abs(d.y - y) < (d.bh + bh) / 2 + pad)) continue;
        done.push({ x, y, bw, bh });
        placed[i] = { ...pieces[i], x, y };
        return true;
      }
      return false;
    });
    if (fits) return placed;
  }
}

/** The layout in plain text: spaces and blank lines stand in for the gaps. Sizes and angles are lost. */
function spaced(items, size) {
  const top = Math.min(...items.map(it => it.y));
  const rows = [];
  for (const it of items) (rows[Math.round((it.y - top) / (ROW * size))] ??= []).push(it);
  const lines = Array.from(rows, row => {
    let line = '';
    for (const it of (row || []).sort((a, b) => a.x - b.x)) {
      const col = Math.round((it.x - it.w / 2) / (size * 0.5));
      line = line.padEnd(line ? Math.max(line.length + 2, col) : col) + it.text;
    }
    return line;
  });
  const edge = Math.min(...lines.filter(Boolean).map(l => l.length - l.trimStart().length));
  return lines.map(l => l.slice(edge)).join('\n').trimEnd();
}

// ---------- a page with words covered ----------

const PAGE = { narrow: 300, wide: 380, margin: 20, size: 17, row: 1.75 }; // verse widens the page to fit its lines, as far as it can
/** How the words that go are shown. */
export const COVERS = { black: 'Blacked out', faded: 'Faded', gone: 'Rubbed out' };

/**
 * Lay a passage out as a page. tokens: from tokensOf(), each with its line. prose: run the lines on as a paragraph.
 * Returns { width, height, size, words: [{ i, x (left), y (middle), w, row }] }; words are in the tokens' order.
 */
export function layPage(tokens, { prose = false } = {}) {
  const { size } = PAGE;
  const space = 0.27 * size;
  const long = new Map();
  if (!prose) for (const t of tokens) long.set(t.line, (long.get(t.line) || 0) + emsOf(t.text) * size + space);
  const width = prose ? 330 : Math.round(Math.min(PAGE.wide, Math.max(PAGE.narrow, ...long.values())));
  const words = [];
  let x = 0, row = 0;
  tokens.forEach((t, i) => {
    const w = emsOf(t.text) * size;
    const fresh = i > 0 && !prose && t.line !== tokens[i - 1].line;
    if (fresh || (x > 0 && x + w > width)) { row += 1; x = fresh || prose ? 0 : size * 1.2; } // the rest of a long line of verse is set in
    words.push({ i, x: PAGE.margin + x, y: PAGE.margin + (row + 0.5) * PAGE.row * size, w: Math.min(w, width), row });
    x += w + space;
  });
  return { width: width + 2 * PAGE.margin, height: Math.ceil(2 * PAGE.margin + (row + 1) * PAGE.row * size), size, words };
}

/**
 * SVG source of a page. keep: Set of token numbers. cover: a key of COVERS. picking: every word is shown and can be pressed.
 * Covered words aren't in the file at all when they're blacked or rubbed out.
 */
export function pageSvg(page, tokens, keep, { cover = 'black', picking = false, ink = '#1d1d1b', paper = '#fafaf7', label = '' } = {}) {
  const { size } = page;
  const parts = [];
  const word = (p, text, x, w, attrs = '') => `<text x="${r1(x)}" y="${r1(p.y + size * 0.32)}" textLength="${r1(w)}" lengthAdjust="spacingAndGlyphs"${attrs}>${esc(text)}</text>`;
  const coreOf = (p, t) => { const from = emsOf(t.before) * size; return [p.x + from, emsOf(t.core) * size]; };
  if (cover === 'black' && !picking) {
    // one bar for each run of covered words on a row
    let bar = null;
    const flush = () => { if (bar) parts.push(`<rect x="${r1(bar.x - 2)}" y="${r1(bar.y - size * 0.66)}" width="${r1(bar.end - bar.x + 4)}" height="${r1(size * 1.32)}" rx="1.5"/>`); bar = null; };
    for (const p of page.words) {
      if (keep.has(p.i) || (bar && bar.row !== p.row)) flush();
      if (keep.has(p.i)) continue;
      bar ??= { x: p.x, y: p.y, row: p.row };
      bar.end = p.x + p.w;
    }
    flush();
  }
  for (const p of page.words) {
    const t = tokens[p.i];
    const kept = keep.has(p.i);
    if (picking) {
      const high = PAGE.row * size;
      parts.push(`<g data-i="${p.i}" class="pick${kept ? ' kept' : ''}" role="button" tabindex="-1" aria-pressed="${kept}" aria-label="${esc(t.core || t.text)}">`
        + `<rect x="${r1(p.x - 3)}" y="${r1(p.y - high / 2)}" width="${r1(p.w + 6)}" height="${r1(high)}" rx="4" fill="${kept ? '#ffe08a' : 'transparent'}"/>${word(p, t.text, p.x, p.w, kept ? '' : ' fill-opacity="0.62"')}</g>`);
    } else if (kept) {
      const [x, w] = coreOf(p, t);
      parts.push(word(p, t.core, x, w));
    } else if (cover === 'faded') parts.push(word(p, t.text, p.x, p.w, ' fill-opacity="0.2"'));
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${page.width} ${page.height}" width="${page.width}" height="${page.height}" role="${picking ? 'group' : 'img'}" aria-label="${esc(label).replace(/\n/g, '&#10;')}" font-family="${esc(FONT)}" font-size="${size}" fill="${ink}">`
    + `<rect width="100%" height="100%" fill="${paper}"/>${parts.join('')}</svg>`;
}

const esc = s => s.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const r1 = n => Math.round(n * 10) / 10;

/** SVG source. label: the poem as read, for screen readers. Without paper it's see-through, for the page. */
export function toSvg(pic, { ink = 'currentColor', paper = '', label = '' } = {}) {
  const words = pic.items.map(it => {
    const y = r1(it.y + it.size * 0.32);
    const turn = it.turn ? ` transform="rotate(${it.turn} ${r1(it.x)} ${r1(it.y)})"` : '';
    const fit = it.loose ? '' : ` textLength="${r1(it.w)}" lengthAdjust="spacingAndGlyphs"`; // single letters keep their own shape
    return `<text x="${r1(it.x)}" y="${y}" font-size="${r1(it.size)}"${fit}${it.faint ? ' fill-opacity="0.5"' : ''}${turn}>${esc(it.text)}</text>`;
  });
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${pic.width} ${pic.height}" width="${pic.width}" height="${pic.height}" role="img" aria-label="${esc(label || pic.text.replace(/\s+/g, ' ')).replace(/\n/g, '&#10;')}" font-family="${esc(FONT)}" text-anchor="middle" fill="${ink}">`
    + `${paper ? `<rect width="100%" height="100%" fill="${paper}"/>` : ''}${pic.back ? `<path transform="translate(${r1(pic.back.x)} ${r1(pic.back.y)})" d="${pic.back.d}" fill-opacity="0.09"/>` : ''}${words.join('')}</svg>`;
}

/** The SVG as an element to put on the page. */
export const svgNode = source => document.importNode(new DOMParser().parseFromString(source, 'image/svg+xml').documentElement, true);

/** SVG source -> PNG blob, at three times the size (less if the picture is very long). */
export async function toPng(source, { width, height }) {
  const url = URL.createObjectURL(new Blob([source], { type: 'image/svg+xml' }));
  try {
    const img = new Image();
    await new Promise((ok, no) => { img.onload = ok; img.onerror = () => no(new Error('The picture couldn’t be drawn')); img.src = url; });
    const scale = Math.min(3, 12000 / height); // phones refuse canvases much longer than this
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(width * scale);
    canvas.height = Math.round(height * scale);
    canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise(ok => canvas.toBlob(ok, 'image/png'));
    if (!blob) throw new Error('This picture is too big for a PNG here');
    return blob;
  } finally {
    URL.revokeObjectURL(url);
  }
}
