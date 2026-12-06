// Running RiScript (grammar JSON or plain script), with pools, lab transforms,
// warnings and trace captured, plus static analysis of rules and JSON <-> script conversion.
//
// RiTa 4.1.0 notes this module relies on (tested 2026-12-06):
//  - RiTa.grammar(rules, context).expand({trace: true}) and RiTa.evaluate(text, context, {trace: true})
//    print the trace with console.log; unresolved symbols are reported with a "[WARN]" log line.
//  - Context values must be functions (arrays print as "a,b"), so pools become () => RiTa.random(list).
import { lookups } from './transforms.js';

export class LabError extends Error {
  constructor(stage, message) { super(message); this.stage = stage; }
}

/** Run fn while capturing console output. Returns { value, logs, warnings }. */
function capture(fn) {
  const logs = [];
  const warnings = new Set();
  const orig = { log: console.log, warn: console.warn, info: console.info };
  const sink = (...args) => {
    const line = args.map(a => (typeof a === 'string' ? a : JSON.stringify(a))).join(' ');
    if (/^\s*\[WARN\]/.test(line)) warnings.add(line.replace(/^\s*\[WARN\]\s*/, '').trim());
    else if (logs.length < 4000) logs.push(line);
  };
  console.log = console.info = sink;
  console.warn = (...args) => warnings.add(args.join(' ').replace(/^\s*\[WARN\]\s*/, '').trim());
  try {
    return { value: fn(), logs, warnings: [...warnings] };
  } finally {
    Object.assign(console, orig);
  }
}

/** Tidy an expansion: no trailing spaces, no leading spaces left by silent assignments, single spaces. */
export const clean = t => String(t).replace(/^[ \t]+|[ \t]+$/gm, '').replace(/ {2,}/g, ' ').trim();

function jsonError(text, e) {
  const m = /position (\d+)/.exec(e.message);
  if (!m) return e.message;
  const pos = Number(m[1]);
  const line = text.slice(0, pos).split('\n').length;
  return `${e.message} (line ${line})`;
}

export function parseRules(text) {
  let rules;
  try {
    rules = JSON.parse(text);
  } catch (e) {
    throw new LabError('JSON', jsonError(text, e));
  }
  if (!rules || typeof rules !== 'object' || Array.isArray(rules)) {
    throw new LabError('JSON', 'A grammar is a JSON object of rules, like {"start": "the $noun"}.');
  }
  for (const [k, v] of Object.entries(rules)) {
    if (typeof v !== 'string') throw new LabError('JSON', `Rule "${k}" must be a string.`);
  }
  if (!('start' in rules) && !('#start' in rules)) throw new LabError('Grammar', 'There is no "start" rule. Expansion begins at "start".');
  return rules;
}

/** Returns expand(opts) for the document. */
function compile(mode, text, context) {
  if (mode === 'json') {
    const rules = parseRules(text);
    const g = RiTa.grammar(rules, context);
    return opts => g.expand(opts);
  }
  if (!text.trim()) throw new LabError('Script', 'The script is empty.');
  return opts => RiTa.evaluate(text, context, opts);
}

const SORTS = {
  none: null,
  short: (a, b) => a.length - b.length,
  long: (a, b) => b.length - a.length,
  az: (a, b) => a.localeCompare(b),
};

/**
 * Expand `count` times from `seed`. Lab transforms that need wordtools (.syn() etc.) are
 * looked up between passes, then the run is repeated with the same seed, so results are reproducible.
 * Returns { texts, trace, warnings, unresolved, attempts }.
 */
export async function run({ mode, text, context = {}, count = 5, unique = false, sort = 'none', trace = false, seed }) {
  const expand = compile(mode, text, context);
  let out;
  for (let pass = 0; pass < 4; pass++) {
    lookups.begin();
    RiTa.randomSeed(seed);
    let attempts = 0;
    let err = null;
    out = capture(() => {
      const texts = [];
      const seen = new Set();
      const max = unique ? count * 5 : count;
      try {
        while (texts.length < count && attempts < max) {
          attempts++;
          const t = clean(expand(trace && attempts === 1 ? { trace: true } : undefined));
          if (unique) {
            if (seen.has(t)) continue;
            seen.add(t);
          }
          texts.push(t);
        }
      } catch (e) {
        err = e;
      }
      return texts;
    });
    if (err) throw new LabError('RiScript', err.message);
    out.attempts = attempts;
    if (!lookups.missing.size) break;
    await lookups.resolve();
  }
  const unresolved = lookups.end();
  if (SORTS[sort]) out.value.sort(SORTS[sort]);
  return { texts: out.value, trace: trace ? out.logs : [], warnings: out.warnings, unresolved, attempts: out.attempts };
}

// ---------- analysis ----------

const REF = /(?<!\\)[$#]([A-Za-z_]\w*)/g;
const INLINE_ASSIGN = /(?<!\\)\{\s*[$#]([A-Za-z_]\w*)\s*=/g;
const LINE_ASSIGN = /^\s*[$#]([A-Za-z_]\w*)\s*=/gm;
const names = (re, s) => [...String(s).matchAll(re)].map(m => m[1]);
const ruleName = k => k.replace(/^#/, '');

/**
 * Static check of a grammar or script.
 * JSON: { rules: [{name, refs, static, reachable, recursive}], undefined: [{name, usedBy}], tree }
 * Script: { assigned, undefined: [{name}] }
 */
export function analyze(mode, text, extraNames = []) {
  const known = new Set(extraNames);
  if (mode !== 'json') {
    const assigned = new Set([...names(LINE_ASSIGN, text), ...names(INLINE_ASSIGN, text)]);
    const refs = new Set(names(REF, text));
    const undef = [...refs].filter(r => !assigned.has(r) && !known.has(r)).map(name => ({ name, usedBy: [] }));
    return { mode, assigned: [...assigned], refs: [...refs], undefined: undef };
  }
  const rules = parseRules(text);
  const entries = Object.entries(rules).map(([k, v]) => ({ key: k, name: ruleName(k), static: k.startsWith('#'), value: v }));
  const inline = new Set(entries.flatMap(e => names(INLINE_ASSIGN, e.value)));
  const defined = new Set([...entries.map(e => e.name), ...inline, ...known]);
  const byName = new Map(entries.map(e => [e.name, e]));
  for (const e of entries) e.refs = [...new Set(names(REF, e.value))].filter(r => !(inline.has(r) && !byName.has(r)));

  const reachable = new Set();
  const queue = ['start'];
  while (queue.length) {
    const n = queue.shift();
    if (reachable.has(n) || !byName.has(n)) continue;
    reachable.add(n);
    queue.push(...byName.get(n).refs);
  }
  const usedBy = new Map();
  for (const e of entries) for (const r of e.refs) if (!defined.has(r)) usedBy.set(r, [...(usedBy.get(r) || []), e.name]);

  function tree(name, path = []) {
    const e = byName.get(name);
    if (!e) return { name, kind: known.has(name) ? 'pool' : inline.has(name) ? 'variable' : 'undefined', children: [] };
    if (path.includes(name)) return { name, kind: 'recursive', children: [] };
    return { name, kind: e.static ? 'static' : 'rule', children: e.refs.map(r => tree(r, [...path, name])) };
  }

  return {
    mode,
    rules: entries.map(e => ({
      name: e.name, static: e.static, refs: e.refs, reachable: reachable.has(e.name),
      recursive: e.refs.includes(e.name),
    })),
    undefined: [...usedBy].map(([name, by]) => ({ name, usedBy: by })),
    tree: tree('start'),
  };
}

// ---------- conversion ----------

/** JSON rules -> script: one assignment per rule ($name=[value]), then $start. */
export function jsonToScript(text) {
  const rules = parseRules(text);
  const lines = [];
  let start = '$start';
  for (const [k, v] of Object.entries(rules)) {
    const sigil = k.startsWith('#') ? '#' : '$';
    const name = ruleName(k);
    if (name === 'start') { start = v; continue; }
    lines.push(`${sigil}${name}=[${v}]`);
  }
  return [...lines, start].join('\n');
}

/** Index of the "]" that closes the "[" at index 0 (escaped brackets ignored), or -1. */
function closingBracket(s) {
  let d = 0;
  for (let i = 0; i < s.length; i++) {
    if (s[i] === '\\') { i++; continue; }
    if (s[i] === '[') d++;
    else if (s[i] === ']' && --d === 0) return i;
  }
  return -1;
}

/** Script -> JSON rules: assignment lines become rules, everything else becomes "start". */
export function scriptToJson(text) {
  const rules = {};
  const rest = [];
  const lines = text.split('\n');
  for (let i = 0; i < lines.length; i++) {
    const m = /^\s*([$#])([A-Za-z_]\w*)\s*=(.*)$/.exec(lines[i]);
    if (!m) {
      if (!/^\s*\/\//.test(lines[i])) rest.push(lines[i]);
      continue;
    }
    let value = m[3];
    // continue while brackets are unbalanced
    const depth = s => [...s].reduce((d, c) => d + (c === '[' ? 1 : c === ']' ? -1 : 0), 0);
    while (depth(value) > 0 && i + 1 < lines.length) value += '\n' + lines[++i];
    value = value.trim();
    if (value.startsWith('[') && closingBracket(value) === value.length - 1) value = value.slice(1, -1);
    rules[(m[1] === '#' ? '#' : '') + m[2]] = value;
  }
  const start = rest.join('\n').trim();
  return JSON.stringify(start ? { start, ...rules } : rules, null, 2);
}
