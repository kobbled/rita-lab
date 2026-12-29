// A passage from a book of a picture's own time (M14.8b), to read beside a poem about it.
// The books and their years are in generators/poem/period.json. Which passage: the one that has most of what's in the picture.
import { stemOf } from './erase.js';
import { HURTFUL } from '../lib/leaveout.js';
import { pieces } from '../lib/markov.js';

/** "1665", "c. 1500", "130 BC" -> a number, BC below zero. null if there's no year in it. */
export function readYear(text) {
  const m = /(\d{1,4})\s*(BCE?\b|B\.C\.)?/i.exec(String(text || ''));
  if (!m || !Number(m[1])) return null;
  const year = m[2] ? -Number(m[1]) : Number(m[1]);
  return year > 2100 ? null : year;
}
export const sayYear = y => (y < 0 ? `${-y} BC` : y < 1000 ? `AD ${y}` : String(y));

/** The books nearest in time, nearest first. A picture from a thin century gets what there is. */
export function booksNear(books, year, most = 6) {
  const near = books.map(b => ({ ...b, gap: Math.abs(b.year - year) })).sort((a, b) => a.gap - b.gap || a.year - b.year);
  const reach = Math.max(20, near[0].gap * 1.5);
  return near.filter(b => b.gap <= reach).slice(0, most);
}

const flat = s => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
/** The book itself, in lines or sentences: { lines, begins }. */
export function bodyOf(text, { from = '', until = '', verse = false } = {}) {
  let paras = text.split(/\n{2,}/);
  const find = (words, start) => (words ? paras.findIndex((p, i) => i >= start && flat(p).includes(flat(words))) : -1);
  const first = Math.max(0, find(from, 0));
  const last = find(until, first);
  paras = paras.slice(first, last < 0 ? undefined : last);
  const lines = [], begins = [];
  for (const p of paras) for (const [i, x] of pieces(p, verse ? 'lines' : 'sentences').entries()) { lines.push(x); begins.push(i === 0); }
  return { lines, begins };
}

// notes, stage directions, speakers' names, numbers: not something to read aloud
const APPARATUS = /[[\]{}_|=<>*]|\d|\b(footnote|chapter|vol|ibid|edn?|transcriber\S*|enter|exeunt|exit)\b/iu;
const SHOUT = /\p{Lu}{4,}/u;
const HARSH = /\b(rap(e|ed|ing)|whores?|bastards?|naked|breasts?|bosoms?|strumpet|harlots?|suicide)\b/i;
const unfit = s => APPARATUS.test(s) || SHOUT.test(s) || HURTFUL.test(s) || HARSH.test(s);
const wordsIn = s => (s.match(/\p{L}[\p{L}'’-]*/gu) || []);

// words about the painting, not about what's in it
const VAGUE = new Set(('figure figures foreground background midground landscape scene centre center central middle left right upper lower top bottom edge end side frame canvas painting paint picture portrait '
  + 'form shape area piece part surface distance distant ground body point line row pattern style colour color hue tone shade composition viewer subject title version setting space place person people group number series '
  + 'first second third two three four twenty large larger small little big wide long short near far above below upon toward towards against beside behind between beyond across around abov about come go look see say feel take make get give hold set '
  + 'appear seem show wear stand sit lie rest reach extend turn include several various other same own different regular entire whole outside inside insid outsid work use product project french italian dutch american through natural nature follow following account change least put share attention contact base sport thought carry return expedition description').split(' '));

const isThing = w => (RiTa.hasWord(w) ? RiTa.isNoun(w) || (RiTa.isAdjective(w) && !/(ed|ing|al|ive|ous|ate|able)$/.test(w)) : /[^aeiou]s?$/.test(w)) && !/ly$/.test(w);
/** Words to look for, from what was found in the picture: stems of the things and colours in it. */
export function lookFor(found) {
  const out = new Set();
  for (const f of found) for (const w of wordsIn(f.text.toLowerCase())) if (w.length > 2 && !RiTa.isStopWord(w) && !VAGUE.has(w) && !VAGUE.has(stemOf(w)) && isThing(w)) out.add(stemOf(w));
  return out;
}

/**
 * The passages with most of the picture in them, best first: [{ text, at, has: [words] }]. verse gives whole lines, prose whole sentences.
 * A rare word counts for more: "lantern" says more about a picture than "man".
 */
export function passagesLike({ lines, begins }, look, { verse = false, words = verse ? 55 : 65, most = 8 } = {}) {
  const stems = lines.map(l => new Map(wordsIn(l.toLowerCase()).map(w => [stemOf(w), w]).filter(([s]) => look.has(s))));
  const times = new Map();
  for (const m of stems) for (const s of m.keys()) times.set(s, (times.get(s) || 0) + 1);
  const value = s => 1 / Math.log2(4 + times.get(s));
  const sizes = lines.map(l => wordsIn(l).length);
  const good = [];
  for (let i = 0; i < lines.length; i++) {
    // verse starts with a sentence, prose with a paragraph
    if (verse ? !(begins[i] || /[.!?]["”’)]*$/.test(lines[i - 1] || '')) : !begins[i]) continue;
    let end = i, size = 0;
    const has = new Map();
    while (end < lines.length && size < words) { size += sizes[end]; for (const [s, w] of stems[end]) has.set(s, w); end += 1; }
    // stop where a sentence does
    if (verse) while (end < lines.length && size < words * 1.6 && !/[.!?]["”’)]*$/.test(lines[end - 1])) { size += sizes[end]; for (const [s, w] of stems[end]) has.set(s, w); end += 1; }
    if (size < words * 0.6 || size > words * 2.2 || !/[.!?…]["”’)]*$/.test(lines[end - 1])) continue;
    if (!has.size) continue;
    const score = [...has.keys()].reduce((n, s) => n + value(s), 0) * (1 + 0.25 * (has.size - 1)) * (size > words * 1.5 ? 0.85 : 1);
    good.push({ i, end, score, has: [...has.values()] });
  }
  const out = [];
  for (const g of good.sort((a, b) => b.score - a.score || a.i - b.i)) {
    if (out.length === most) break;
    if (out.some(o => g.i < o.end && g.end > o.i) || lines.slice(g.i, g.end).some(unfit)) continue;
    out.push(g);
  }
  return out.map(g => ({ at: g.i, has: g.has, text: verse ? lines.slice(g.i, g.end).join('\n') : lines.slice(g.i, g.end).reduce((t, l, k) => t + (k ? (begins[g.i + k] ? '\n' : ' ') : '') + l, '') }));
}
