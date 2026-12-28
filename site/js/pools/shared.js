// Pieces shared by the pool pages.
import { h, copyWithToast, download, route, toast } from '../lib/dom.js';
import { NOUN_KINDS, POS, asFile, poolVar } from '../lib/pools.js';
import { select } from '../lib/toolkit.js';

export const count = (n, one = 'word') => `${n.toLocaleString('en-CA')} ${one}${n === 1 ? '' : 's'}`;
export const posName = p => (POS[p] || p).toLowerCase();

export const posSelect = (value, onchange, any = '') =>
  select([...(any ? [['', any]] : []), ...Object.entries(POS)], value, 'Part of speech', onchange);
export const nounSelect = (value, onchange) => select(Object.entries(NOUN_KINDS), value || 'count', 'With “a” or without', onchange);

/** Say where a change was kept. */
export const savedToast = (res, what = 'Saved') => toast(res.server ? `${what}` : res.local ? `${what} in this browser only (wikipi unreachable)` : 'Couldn’t save: browser storage is off and wikipi is unreachable');

/** Buttons for using a list: in the workbench, as text, as a file. */
export const useButtons = (file, title, words) => [
  h('a', { class: 'btn', href: route('workbench', 'pool', file), title: `Add “${poolVar(file)}: @${file}” to the grammar in the workbench` }, 'Use in workbench'),
  h('button', { type: 'button', class: 'ghost', onclick: () => copyWithToast(words().join('\n'), 'Copied the list') }, 'Copy words'),
  h('button', { type: 'button', class: 'ghost', onclick: () => download(`${file}.txt`, asFile(title, words()), 'text/plain') }, 'Download .txt'),
];

/** Random picks for looking at, not seeded, so browsing doesn't disturb a pinned seed. */
export function sample(list, n) {
  const a = [...list];
  for (let i = 0; i < Math.min(n, a.length); i++) {
    const j = i + Math.floor(Math.random() * (a.length - i));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a.slice(0, n);
}

/** Typed words -> a clean list. Drops the characters RiScript treats as code, and "# comment" lines from a pool file. */
export const splitWords = text => [...new Set(String(text).split('\n').filter(l => !/^\s*#/.test(l)).join('\n').split(/[\n,;]+/)
  .map(s => s.replace(/[[\]|$#@{}<>()\\]/g, '').replace(/’/g, "'").replace(/\s+/g, ' ').trim()).filter(s => /\p{L}/u.test(s)))];
