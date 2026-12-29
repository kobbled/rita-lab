// Dice tables (M12.1): random tables as plain text, rolled with real dice, and written out as Markdown for the vault.
//
//   gate: Threat 1-6, start 2          a number that changes play: opens rows, adds to rolls
//   # Encounters (d12 + threat)        a table and its dice. Without dice, they're worked out from the rows
//   > A note about it
//   1-3: {d4} wolves, {Mood}           {Mood} rolls on the table called Mood, {d4} rolls dice
//   4 (threat 3+): {a Beast}           only while threat is 3 or more; (threat 2-) is 2 or less, (threat 2-4) between
//   5: [rain | hail] {threat +1}       one of these; and threat goes up
//   - a row without a number (x3)      three times as likely as the others
//
// Also inside { }: {2 Beast} two different ones, {d4 Beast}, {=Beast} the one already rolled, {2d6 * 10}, {threat},
// {@fantasy-things} a word from a word list, {a @fantasy-things}.
// Markdown tables (| d6 | Beast |) are read as well, so a table exported to the vault can be pasted back.
import { dice as stream } from '../lib/render.js';

const STANDARD = [4, 6, 8, 10, 12, 20, 100];
const MOST_DICE = 20, MOST_SIDES = 1000;
const key = s => String(s).toLowerCase().replace(/\s+/g, ' ').trim();
const upper = s => s.replace(/^([“‘(*]*)(\p{Ll})/u, (_, a, c) => a + c.toUpperCase());

// ---------- dice ----------

/** "2d6 + threat - 1", "d6 * 10" -> { terms: [{ sign, n, size } | { sign, value } | { sign, gate }], times } or null. gates: known names. */
export function parseDice(text, gates = []) {
  let s = key(text).replace(/[−–]/g, '-').replace(/×/g, '*');
  let times = 1;
  s = s.replace(/\s*\*\s*(\d+)$/, (_, n) => { times = Number(n); return ''; });
  const terms = [];
  const names = gates.map(g => key(g.name)).sort((a, b) => b.length - a.length);
  let sign = 1;
  while (s) {
    let m;
    if ((m = /^(\d*)d(\d+|%)/.exec(s))) {
      const n = Number(m[1] || 1), size = m[2] === '%' ? 100 : Number(m[2]);
      if (n < 1 || n > MOST_DICE || size < 2 || size > MOST_SIDES) return null;
      terms.push({ sign, n, size });
    } else if ((m = /^\d+/.exec(s))) terms.push({ sign, value: Number(m[0]) });
    else {
      const name = names.find(g => s.startsWith(g) && !/^[\p{L}\d]/u.test(s.slice(g.length)));
      if (!name) return null;
      terms.push({ sign, gate: name });
      m = [name];
    }
    s = s.slice(m[0].length).trim();
    if (!s) break;
    if (s[0] !== '+' && s[0] !== '-') return null;
    sign = s[0] === '-' ? -1 : 1;
    s = s.slice(1).trim();
    if (!s) return null;
  }
  return terms.length ? { terms, times } : null;
}
const hasDice = d => d.terms.some(t => t.size);
/** d66 is read as two digits, not added up. */
const isD66 = d => d.terms[0]?.size === 66 && d.terms[0].n === 1;

const die = (size, rnd) => 1 + Math.floor(rnd() * size);
function rollDice(d, rnd, value) {
  let sum = 0;
  for (const t of d.terms) {
    let v = 0;
    if (t.size === 66) for (let i = 0; i < t.n; i++) v += die(6, rnd) * 10 + die(6, rnd);
    else if (t.size) for (let i = 0; i < t.n; i++) v += die(t.size, rnd);
    else v = t.gate ? value(t.gate) : t.value;
    sum += t.sign * v;
  }
  return sum * d.times;
}

/** How likely each total is: Map total -> chance. */
function spread(d, value) {
  let now = new Map([[0, 1]]);
  const plus = faces => {
    const next = new Map();
    for (const [a, p] of now) for (const f of faces) next.set(a + f, (next.get(a + f) || 0) + p / faces.length);
    now = next;
  };
  for (const t of d.terms) {
    if (t.size) {
      const faces = t.size === 66 ? [1, 2, 3, 4, 5, 6].flatMap(a => [1, 2, 3, 4, 5, 6].map(b => a * 10 + b)) : Array.from({ length: t.size }, (_, i) => i + 1);
      for (let i = 0; i < t.n; i++) plus(faces.map(f => f * t.sign));
    } else plus([t.sign * (t.gate ? value(t.gate) : t.value)]);
  }
  return new Map([...now].map(([a, p]) => [a * d.times, p]));
}

// ---------- reading ----------

const RANGE = /^(\d{1,4})(?:\s*[-–—]\s*(\d{1,4}))?/;
const NUM = s => (/^0+$/.test(s) && s.length > 1 ? 100 : Number(s)); // 00 on a d100

/** Undo what toMarkdown does to a row. */
const fromMarkdown = s => s.replace(/\\\|/g, '|')
  .replace(/the same \[\[#([^\]|]+)\]\]/g, '{=$1}').replace(/\ba\/an \[\[#([^\]|]+)\]\]/g, '{a $1}')
  .replace(/`([\dd+\-* ]+)` × \[\[#([^\]|]+)\]\]/g, '{$1 $2}').replace(/\[\[#([^\]|]+)\]\]/g, '{$1}')
  .replace(/`(\d*d\d+[^`]*)`/g, '{$1}').replace(/\*\*([\p{L} ]+ [+\-−] ?\d*d?\d+)\*\*/gu, '{$1}');

/**
 * Read tables from text. Returns { gates: [{ name, min, max, start }], tables: [{ name, dice, diceText, auto, note, rows, line }], problems: [{ line, text }] }.
 * A row: { from, to, weight, when: [{ gate, min, max }], text, line }.
 */
export function parseTables(source) {
  const lines = String(source).replace(/\r\n?/g, '\n').split('\n');
  const gates = [], tables = [], problems = [];
  const problem = (line, text) => problems.push({ line: line + 1, text });
  let table = null, fresh = false;
  const open = (name, diceText, line) => {
    table = { name: name.trim() || 'Table', diceText: '', dice: null, auto: true, note: '', rows: [], line: line + 1 };
    if (diceText) setDice(diceText, line);
    tables.push(table);
    fresh = true;
  };
  const setDice = (text, line) => {
    const d = parseDice(text, gates);
    if (!d || !hasDice(d)) { problem(line, `“${text}” isn’t dice. Try d12, 2d6 or d12 + a gate’s name`); return; }
    Object.assign(table, { dice: d, diceText: text.trim().replace(/\s+/g, ' '), auto: false });
  };

  // gates first: dice and rows can name them from anywhere
  let i = 0;
  if (lines[0]?.trim() === '---') { const end = lines.findIndex((l, n) => n && l.trim() === '---'); if (end > 0) i = end + 1; }
  const first = i;
  for (let n = first; n < lines.length; n++) {
    const m = /^\s*(?:[-*]\s+)?(?:\*\*)?gate:(?:\*\*)?\s*(.+)$/i.exec(lines[n]);
    if (!m) continue;
    const g = /^([\p{L}][\p{L} ]*?)\s+(\d+)\s*(?:[-–—]|to)\s*(\d+)(?:\s*,?\s*(?:start(?:s at)?|=)\s*(\d+))?\.?$/iu.exec(m[1].trim());
    lines[n] = '';
    if (!g) { problem(n, 'A gate looks like this: “gate: Threat 1-6, start 2”'); continue; }
    const [min, max] = [Number(g[2]), Number(g[3])];
    if (min >= max) { problem(n, `${g[1]} needs its lowest number first`); continue; }
    if (gates.some(x => key(x.name) === key(g[1]))) { problem(n, `There are two gates called ${g[1]}`); continue; }
    gates.push({ name: g[1].trim(), min, max, start: Math.min(max, Math.max(min, g[4] ? Number(g[4]) : min)) });
  }

  for (let n = first; n < lines.length; n++) {
    let line = lines[n].trim();
    if (!line || line.startsWith('//') || /^(?:-{3,}|\*{3,}|\* \* \*|<!--.*-->|\^[\w-]+)$/.test(line)) continue;
    let m = /^#+\s*(.*?)\s*#*$/.exec(line);
    if (m) {
      const d = /^(.*\S)\s*\(([^()]*\d*d(?:\d+|%)[^()]*)\)$/i.exec(m[1]);
      open(d ? d[1] : m[1], d?.[2], n);
      continue;
    }
    if (line.startsWith('>')) { if (table) table.note = `${table.note} ${line.slice(1).trim()}`.trim(); continue; }
    let range = null, text;
    if (line.startsWith('|')) {
      const cells = line.replace(/^\|/, '').replace(/(?<!\\)\|\s*$/, '').split(/(?<!\\)\|/).map(c => c.trim());
      if (cells.every(c => /^:?-+:?$/.test(c))) continue;
      if (cells.length < 2) { problem(n, 'A row needs two columns: the roll and the result'); continue; }
      const [a, ...rest] = cells;
      const d = parseDice(a.replace(/^dice:\s*/i, ''), gates);
      if (d && hasDice(d)) {
        // the head of a Markdown table: its dice, and its name if there's no heading above it
        if (!fresh || table.rows.length) open(rest[0], '', n);
        setDice(a.replace(/^dice:\s*/i, ''), n);
        continue;
      }
      range = RANGE.exec(a);
      if (!range || range[0].length !== a.length) { if (!table?.rows.length) continue; range = null; }
      text = fromMarkdown(rest.join(' '));
      if (/^\*roll again\*$/i.test(text)) { if (table) table.again = true; continue; }
    } else {
      line = fromMarkdown(line);
      const bullet = /^[-*•]\s+/.exec(line);
      if (bullet) line = line.slice(bullet[0].length);
      const r = RANGE.exec(line);
      // "3: wolves", "3-4 (threat 2+): wolves", "3. wolves"; "3 wolves" is a row about three wolves
      const after = r && /^\s*(\([^()]*\))?\s*(?:[:.)]\s+|\t+)/.exec(line.slice(r[0].length));
      if (after) { range = r; text = `${after[1] || ''} ${line.slice(r[0].length + after[0].length)}`.trim(); } else text = line;
    }
    if (!table) open('Table', '', n);
    fresh = false;
    const row = { from: 0, to: 0, weight: 1, when: [], text, line: n + 1 };
    // gates, one or more, at the start
    for (let g; (g = /^\(([^()]+)\)\s*/.exec(row.text));) {
      const list = g[1].split(/,|\band\b/).map(s => /^([\p{L}][\p{L} ]*?)\s+(\d+)\s*(\+|[-–—]\s*(\d+)|[-–—])?$/iu.exec(s.trim()));
      if (list.some(x => !x)) break;
      const lost = list.find(x => !gates.some(y => key(y.name) === key(x[1])));
      if (lost) { problem(n, `There’s no gate called “${lost[1]}”. Add a line like “gate: ${upper(lost[1])} 1-6”`); }
      else row.when.push(...list.map(x => ({ gate: key(x[1]), min: x[3] && !x[4] && x[3] !== '+' ? -Infinity : Number(x[2]), max: x[4] ? Number(x[4]) : x[3] === '+' ? Infinity : Number(x[2]) })));
      row.text = row.text.slice(g[0].length);
    }
    const w = /\s*\([x×](\d{1,3})\)$/.exec(row.text);
    if (w) { row.weight = Math.max(1, Number(w[1])); row.text = row.text.slice(0, w.index); }
    if (!row.text) { problem(n, 'This row is empty'); continue; }
    if (range) {
      row.from = NUM(range[1]);
      row.to = range[2] ? NUM(range[2]) : row.from;
      if (row.to < row.from) { problem(n, `${range[0]} is back to front`); [row.from, row.to] = [row.to, row.from]; }
      row.numbered = true;
    }
    table.rows.push(row);
  }

  for (const t of tables) number(t, problem);
  const seen = new Set();
  for (const t of tables) {
    if (seen.has(key(t.name))) problem(t.line - 1, `There are two tables called “${t.name}”. Only the first is used`);
    if (gates.some(g => key(g.name) === key(t.name))) problem(t.line - 1, `“${t.name}” is a gate and a table. Rename one`);
    seen.add(key(t.name));
  }
  if (!tables.length) problem(0, 'There’s no table yet. Start one with a line like “# Encounters (d6)”');
  return { gates, tables, problems: problems.sort((a, b) => a.line - b.line) };
}

/** Give every row its numbers, and look for gaps and clashes. */
function number(t, problem) {
  const at = t.line - 1;
  if (!t.rows.length) { problem(at, `“${t.name}” has no rows`); t.dice ??= parseDice('d4'); t.diceText ||= 'd4'; return; }
  const numbered = t.rows.filter(r => r.numbered);
  if (numbered.length && numbered.length < t.rows.length) {
    problem(t.rows.find(r => !r.numbered).line - 1, 'Some rows of this table have numbers and some don’t. Rows without one are left out');
    t.rows = numbered;
  }
  if (!numbered.length) {
    // the smallest usual die that gives every row an equal share; what's left over is rolled again
    const total = t.rows.reduce((n, r) => n + r.weight, 0);
    if (!t.dice || t.dice.terms.length > 1 || t.dice.terms[0].n > 1 || t.dice.times > 1 || isD66(t.dice) || t.dice.terms[0].size < total) {
      if (t.dice) problem(at, `Number the rows of “${t.name}” to roll ${t.diceText} on it. Until then it uses a die that fits`);
      const size = STANDARD.find(d => d >= total) || total;
      Object.assign(t, { dice: parseDice(`d${size}`) || { terms: [{ sign: 1, n: 1, size }], times: 1 }, diceText: `d${size}` });
    }
    const share = Math.floor(t.dice.terms[0].size / total);
    let next = 1;
    for (const r of t.rows) { r.from = next; next += r.weight * share; r.to = next - 1; }
    return;
  }
  const top = Math.max(...t.rows.map(r => r.to)), low = Math.min(...t.rows.map(r => r.from));
  if (!t.dice) {
    const size = STANDARD.find(d => d >= top) || top;
    Object.assign(t, { dice: { terms: [{ sign: 1, n: 1, size }], times: 1 }, diceText: `d${size}` });
  }
  const sorted = [...t.rows].sort((a, b) => a.from - b.from);
  for (const [i, r] of sorted.entries()) for (const s of sorted.slice(i + 1)) {
    if (s.from <= r.to && !r.when.length && !s.when.length) { problem(s.line - 1, `${rangeText(s)} is taken by an earlier row`); break; }
  }
  const moving = t.dice.terms.some(x => x.gate);
  const faces = [...spread(t.dice, () => 0).keys()].sort((a, b) => a - b);
  const missing = moving ? Array.from({ length: Math.min(top - low, 2000) }, (_, i) => low + i).filter(f => !t.rows.some(r => f >= r.from && f <= r.to)) : faces.filter(f => !t.rows.some(r => f >= r.from && f <= r.to));
  if (missing.length && !t.again) problem(at, `“${t.name}” has nothing for ${missing.length > 6 ? `${missing.length} of its rolls (${missing.slice(0, 3).join(', ')}…)` : missing.join(', ')}, so ${missing.length > 1 ? 'those are' : 'that is'} rolled again`);
  if (!moving) for (const r of t.rows) if (!faces.some(f => f >= r.from && f <= r.to)) problem(r.line - 1, `${t.diceText} never gives ${rangeText(r)}`);
}

export const rangeText = r => (r.from === r.to ? `${r.from}` : `${r.from}–${r.to}`);
const whenText = r => r.when.map(w => `(${w.gate} ${w.min === -Infinity ? `${w.max}-` : w.max === Infinity ? `${w.min}+` : w.min === w.max ? w.min : `${w.min}-${w.max}`})`).join(' ');

// ---------- { } ----------

/** What a { } asks for: { kind: 'roll' | 'again' | 'dice' | 'gate' | 'change' | 'word' | 'lost', ... } */
export function readRef(inner, set) {
  const s = inner.trim().replace(/\s+/g, ' ');
  const tableOf = name => set.tables.find(t => key(t.name) === key(name));
  const gateOf = name => set.gates.find(g => key(g.name) === key(name));
  if (s[0] === '=') { const t = tableOf(s.slice(1)); return t ? { kind: 'again', table: t } : { kind: 'lost', name: s.slice(1).trim() }; }
  const change = /^([\p{L}][\p{L} ]*?)\s*([+\-−–])\s*(\d*d?\d+)$/u.exec(s);
  if (change && gateOf(change[1])) return { kind: 'change', gate: gateOf(change[1]), sign: change[2] === '+' ? 1 : -1, amount: parseDice(change[3]), text: change[3] };
  if (gateOf(s)) return { kind: 'gate', gate: gateOf(s) };
  const target = name => (name[0] === '@' ? { kind: 'word', list: name.slice(1).trim() } : tableOf(name) ? { kind: 'roll', table: tableOf(name) } : null);
  const whole = target(s); // before the rest, so a table can be called "A bad night"
  if (whole) return { ...whole, n: null };
  const d = parseDice(s, set.gates);
  if (d) return { kind: 'dice', dice: d, text: s };
  const a = /^an?\s+(.+)$/i.exec(s);
  if (a && target(a[1])) return { ...target(a[1]), a: true, n: null };
  const many = /^(\d*d\d+(?:\s*[+-]\s*\d+)?|\d+)\s+(.+)$/i.exec(s);
  if (many && target(many[2])) return { ...target(many[2]), n: parseDice(many[1]), nText: many[1] };
  return { kind: 'lost', name: a ? a[1] : many ? many[2] : s };
}
const REF = /\{([^{}]+)\}/g;
const refsIn = (text, set) => [...text.matchAll(REF)].map(m => readRef(m[1], set));

/** The word lists a set uses. */
export const listsIn = set => [...new Set(set.tables.flatMap(t => t.rows.flatMap(r => refsIn(r.text, set).filter(x => x.kind === 'word').map(x => x.list))))];

/** Names that lead nowhere and brackets left open. lists: the word lists there are, if known. */
export function check(set, lists) {
  const out = [...set.problems];
  for (const t of set.tables) for (const r of t.rows) {
    const say = text => out.push({ line: r.line, text });
    for (const x of refsIn(r.text, set)) {
      if (x.kind === 'lost') say(`There’s no table called “${x.name}”`);
      if (x.kind === 'word' && lists && !lists.includes(x.list)) say(`There’s no word list called “${x.list}”. They’re on the Word pools page`);
    }
    if (/[{}]/.test(r.text.replace(REF, ''))) say('A { or } has lost its partner');
    const bare = r.text.replace(/\[\[[^[\]]+\]\]/g, '');
    if (bare.split('[').length !== bare.split(']').length) say('A [ or ] has lost its partner');
  }
  return out.sort((a, b) => a.line - b.line);
}

// ---------- rolling ----------

const isOpen = (r, state) => r.when.every(w => state[w.gate] >= w.min && state[w.gate] <= w.max);
export const startState = set => Object.fromEntries(set.gates.map(g => [key(g.name), g.start]));
/** Keep a saved state inside the gates of this set. */
export const fitState = (set, state = {}) => Object.fromEntries(set.gates.map(g => { const v = Number(state[key(g.name)] ?? g.start); return [key(g.name), Number.isFinite(v) ? Math.min(g.max, Math.max(g.min, Math.round(v))) : g.start]; }));
export const gateKey = g => key(g.name);

/** The row for a total: past either end of the table counts as the end. */
function rowAt(t, total, open) {
  const low = Math.min(...t.rows.map(r => r.from)), top = Math.max(...t.rows.map(r => r.to));
  const at = t.dice.terms.some(x => x.gate) ? Math.min(top, Math.max(low, total)) : total;
  return t.rows.find(r => at >= r.from && at <= r.to && open(r));
}

/** How likely each row is with the gates as they are: [chance], in row order. Rolls that hit nothing are rolled again. */
export function chances(t, state) {
  const open = r => isOpen(r, state);
  const got = new Map(t.rows.map(r => [r, 0]));
  let all = 0;
  for (const [total, p] of spread(t.dice, k => state[k])) { const r = rowAt(t, total, open); if (r) { got.set(r, got.get(r) + p); all += p; } }
  return t.rows.map(r => (all ? got.get(r) / all : 0));
}

const joinAnd = list => (list.length < 2 ? list.join('') : `${list.slice(0, -1).join(', ')} and ${list[list.length - 1]}`);
function withArticle(s) {
  if (/^(?:an?|the|some|one|two|three|four|five|six|seven|eight|nine|ten|\d+|his|her|their|its|your|nothing|nobody)\b/i.test(s)) return s;
  return RiTa.articlize(s);
}

/**
 * Roll on a table. words: Map list name -> words. given: { table name: text } it counts as having given already, for {=Table}. Returns { text, trail: [{ depth, table, dice, total, row }], state: the gates afterwards, changes: ['threat +1'], used: names of the tables whose earlier result it repeats }.
 * The same seed, table and gates always give the same result.
 */
export function rollTable(set, table, { seed, state, words = new Map(), given = {} }) {
  const rnd = stream(seed);
  const now = { ...fitState(set, state) };
  const trail = [];
  const changes = new Map(); // gate -> how far it moves
  const last = new Map(); // table -> what it last gave
  for (const [name, text] of Object.entries(given)) { const t = set.tables.find(x => x.name === name); if (t) last.set(t, text); }
  const used = new Set(); // tables asked for what they gave before
  const path = new Set(); // rows being written: "roll twice" can't land on itself
  const value = k => now[k];
  let left = 400; // rolls in one result: a table that calls itself a lot has to end

  function roll(t, depth, not = new Set()) {
    if (--left < 0) return null;
    const free = r => isOpen(r, now) && !path.has(r) && !not.has(r);
    if (!t.rows.some(free)) return null;
    let row, total;
    for (let tries = 0; !row && tries < 500; tries++) { total = rollDice(t.dice, rnd, value); row = rowAt(t, total, free); }
    if (!row) { // only rows these dice can't reach are open
      const near = t.rows.filter(free).sort((a, b) => Math.abs(a.from - total) - Math.abs(b.from - total));
      [row] = near;
      total = row.from;
    }
    trail.push({ depth, table: t, dice: t.diceText, total, row });
    path.add(row);
    const text = fill(row.text, depth);
    path.delete(row);
    last.set(t, text);
    return { text, row };
  }

  /** ends: nothing follows it in its row */
  function many(x, one, ends) {
    if (!x.n) return one(new Set())?.text ?? 'nothing';
    const n = Math.min(12, Math.max(0, rollDice(x.n, rnd, value)));
    const not = new Set(), got = [];
    for (let i = 0; i < n; i++) { const r = one(not); if (!r) break; not.add(r.row); got.push(r.text); }
    // whole sentences follow each other, phrases make a list
    if (got.length > 1 && got.some(s => /[.!?]\s|\.$/.test(s) || (ends && s.includes(',')))) return got.map(s => upper(/[.!?”)]$/.test(s) ? s : `${s}.`)).join(' ').replace(/\.$/, ends ? '.' : '');
    return got.length ? joinAnd(got) : 'nothing';
  }

  function resolve(inner, depth, ends) {
    const x = readRef(inner, set);
    switch (x.kind) {
      case 'roll': { const s = many(x, not => roll(x.table, depth + 1, not), ends); return x.a ? withArticle(s) : s; }
      case 'again': used.add(x.table.name); return last.get(x.table) ?? roll(x.table, depth + 1)?.text ?? 'nothing';
      case 'word': {
        const list = words.get(x.list) || [];
        const s = many(x, not => { const free = list.filter(w => !not.has(w)); const w = free[Math.floor(rnd() * free.length)]; return w ? { text: w, row: w } : null; }, ends);
        return x.a ? withArticle(s) : s;
      }
      case 'dice': return String(rollDice(x.dice, rnd, value));
      case 'gate': return String(now[key(x.gate.name)]);
      case 'change': {
        const k = key(x.gate.name), by = x.sign * rollDice(x.amount, rnd, value);
        now[k] = Math.min(x.gate.max, Math.max(x.gate.min, now[k] + by));
        changes.set(k, (changes.get(k) || 0) + by);
        return ''; // said once, at the end of the result
      }
      default: return x.name; // check() has said so
    }
  }

  function fill(text, depth) {
    // links to notes keep their brackets
    const links = [];
    let s = text.replace(/\[\[[^[\]]+\]\]/g, m => `\u0001${links.push(m) - 1}\u0002`);
    // [this | that]: choose first, so nothing is rolled for the ones left out
    for (let m; (m = /\[([^[\]]*)\]/.exec(s));) {
      const parts = m[1].split(/\s*\|\s*|\s+\/\s+/);
      s = s.slice(0, m.index) + (parts.length > 1 ? parts[Math.floor(rnd() * parts.length)] : `\u0003${m[1]}\u0004`) + s.slice(m.index + m[0].length);
    }
    let out = '';
    let from = 0;
    for (const m of s.matchAll(REF)) {
      out += s.slice(from, m.index);
      from = m.index + m[0].length;
      const rest = s.slice(from).replace(REF, (all, x) => (readRef(x, set).kind === 'change' ? '' : all));
      let got = resolve(m[1], depth, /^[\s.]*$/.test(rest));
      const starts = /(?:^|[.!?]\s+|[.!?][”’]\s+)[“‘(*]*$/.test(out);
      // a title keeps its capital inside quotes: “The Salt Psalter”
      // “three wolves”, but the town of Three Wells
      if (!starts && !out.endsWith('“') && /^(?:An?|The|Some|One|Two|Three|Nothing|Nobody|Someone|Somebody)\b/.test(got) && !/^(?:One|Two|Three|Some|Nothing)\s+\p{Lu}/u.test(got)) got = got[0].toLowerCase() + got.slice(1);
      if (starts) got = upper(got);
      // a sentence set inside another loses its full stop
      if (/[^.]\.$/.test(got) && /^\s*[,;:.!?)]|^\s+\p{Ll}/u.test(s.slice(from))) got = got.slice(0, -1);
      out += got;
    }
    out += s.slice(from);
    return out.replace(/\u0001(\d+)\u0002/g, (_, n) => links[n]).replace(/\u0003/g, '[').replace(/\u0004/g, ']').replace(/[ \t]+/g, ' ').replace(/ ([,.;!?])/g, '$1').trim();
  }

  const got = roll(table, 0);
  let text = got ? upper(got.text) : 'Nothing: no row can be reached.';
  // whole sentences end with a full stop, bare phrases don't
  if (/[.!?]\s/.test(text) && /[\p{L}\d]$/u.test(text)) text += '.';
  const moved = [...changes].filter(([, by]) => by).map(([k, by]) => `${k} ${by < 0 ? '−' : '+'}${Math.abs(by)}`);
  if (moved.length) text = `${text} (${moved.join(', ')})`.trim();
  return { text, trail, state: now, changes: moved, used: [...used] };
}

/** A line with { } in it, written as if it were a row. Takes and returns what rollTable does. */
export const rollText = (set, text, options) => rollTable(set, { name: '', diceText: '', dice: parseDice('d4'), rows: [{ from: 1, to: 4, weight: 1, when: [], text }] }, options);

/** "Encounters d12 → 9 · Mood d6 → 2" */
export const trailText = trail => trail.map(t => `${t.table.name} ${t.dice} → ${t.total}`).join(' · ');

// ---------- writing out ----------

/** A table and every table it leads to, itself first. */
export function reach(set, table) {
  const out = [table];
  for (const t of out) for (const r of t.rows) for (const x of refsIn(r.text, set)) if (x.table && !out.includes(x.table)) out.push(x.table);
  return out;
}

/** One row's text for Markdown. listName(list): the heading its word list is given. */
const mdText = (text, set, listName) => text
  .replace(/\[\[[^[\]]+\]\]/g, m => m.replace(/\|/g, '\\|'))
  .replace(/(?<!\[)\[([^[\]]*\|[^[\]]*)\](?!\])/g, (_, s) => `[${s.split(/\s*\|\s*/).join(' / ')}]`)
  .replace(REF, (all, inner) => {
    const x = readRef(inner, set);
    const name = x.kind === 'word' ? listName(x.list) : x.table?.name;
    const link = `[[#${name}]]`;
    switch (x.kind) {
      case 'roll': case 'word': return x.a ? `a/an ${link}` : x.n ? `\`${x.nText}\` × ${link}` : link;
      case 'again': return `the same ${link}`;
      case 'dice': return `\`${x.text}\``;
      case 'gate': return `{${key(x.gate.name)}}`;
      case 'change': return `**${key(x.gate.name)} ${x.sign < 0 ? '−' : '+'}${x.text}**`;
      default: return all;
    }
  }).replace(/(?<!\\)\|/g, '\\|');

/**
 * Tables as Markdown: a heading, a note and a table each, with [[#links]] between them. The tables they lead to come along,
 * and so do the word lists. parseTables reads it back. words: Map list name -> words. titles: Map list name -> title.
 */
export function tablesToMarkdown(set, tables, { words = new Map(), titles = new Map(), level = 2 } = {}) {
  const list = [...new Set(tables.flatMap(t => reach(set, t)))];
  const taken = new Set(list.map(t => key(t.name)));
  const names = new Map();
  const listName = id => {
    if (!names.has(id)) {
      let name = (titles.get(id) || id).replace(/\s*:\s*/g, ', ').replace(/[[\]#|{}()^]/g, '').trim();
      while (taken.has(key(name))) name += ' (list)';
      taken.add(key(name));
      names.set(id, name);
    }
    return names.get(id);
  };
  const hash = '#'.repeat(level);
  const block = (name, note, diceText, rows, again) => [`${hash} ${name}`, note ? `> ${note}` : '', [`| ${diceText} | ${name} |`, '| --- | --- |', ...rows, ...(again ? [`| ${again} | *Roll again* |`] : [])].join('\n')].filter(Boolean).join('\n\n');
  const again = (d, rows) => {
    const faces = d.terms.length === 1 && d.terms[0].n === 1 && d.terms[0].size !== 66 && d.times === 1 ? d.terms[0].size : 0;
    const top = Math.max(0, ...rows.map(r => r.to));
    return faces > top ? rangeText({ from: top + 1, to: faces }) : '';
  };
  const out = list.map(t => block(t.name, t.note, t.diceText, t.rows.map(r => `| ${rangeText(r)} | ${[whenText(r), mdText(r.text, set, listName)].filter(Boolean).join(' ')} |`), again(t.dice, t.rows)));
  for (const [id, name] of names) {
    const t = { name, line: 1, note: '', diceText: '', dice: null, rows: (words.get(id) || []).map(text => ({ weight: 1, when: [], text, line: 1 })) };
    if (!t.rows.length) continue;
    number(t, () => {});
    out.push(block(name, '', t.diceText, t.rows.map(r => `| ${rangeText(r)} | ${r.text.replace(/\|/g, '\\|')} |`), again(t.dice, t.rows)));
  }
  const used = set.gates.filter(g => list.some(t => t.dice.terms.some(x => x.gate === key(g.name)) || t.rows.some(r => r.when.some(w => w.gate === key(g.name)) || refsIn(r.text, set).some(x => x.gate === g || x.dice?.terms.some(y => y.gate === key(g.name))))));
  return [...used.map(g => `**Gate:** ${g.name} ${g.min}-${g.max}, start ${g.start}`), ...out].join('\n\n');
}
