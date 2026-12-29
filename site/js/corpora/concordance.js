// Concordance (M8.5, T10): word counts, every use of a word in context, and the words it keeps company with.
import { h, route } from '../lib/dom.js';
import { load, save } from '../lib/store.js';
import { openCorpus, setCurrent } from '../lib/corpora.js';
import { isWord, stats } from '../lib/markov.js';
import { plural, searchForm, select, textInput } from '../lib/toolkit.js';
import { busy, count, fillPicker, wantedId } from './shared.js';

const SPAN = 7; // words shown each side
const NEAR = 4; // words each side that count as company
const PAGE = 60;
const ORDERS = [['place', 'In order'], ['right', 'By the word after'], ['left', 'By the word before']];

/** "rain" or "rain*" -> test for a lower-case word. "tis" finds 'tis too. */
function matcher(q) {
  const w = q.toLowerCase().replace(/’/g, "'").trim();
  if (!w.includes('*')) return t => t === w || t.replace(/^'|'$/g, '') === w;
  const re = new RegExp(`^${w.split('*').map(p => p.replace(/[.+?^${}()|[\]\\]/g, '\\$&')).join('.*')}$`, 'u');
  return t => re.test(t);
}

export function render([arg, query = ''] = []) {
  const source = h('select', { 'aria-label': 'Text' });
  const input = textInput(query, 'Word', 'A word, or part of one: rain*');
  const out = h('div', {}, busy('Reading…'));
  let hideCommon = load('corpora.hideCommon', true), order = load('corpora.order', 'place'), gone = false;
  const open = word => { location.hash = route(...['corpora', 'concordance', source.value, word].filter(Boolean)); };
  const link = (id, word, note) => h('a', { class: 'word', href: route('corpora', 'concordance', id, word) }, word, h('small', {}, note));

  function common(c, counts) {
    const box = h('input', { type: 'checkbox' });
    box.checked = hideCommon;
    box.addEventListener('change', () => { hideCommon = box.checked; save('corpora.hideCommon', hideCommon); paint(); });
    const list = h('div', {});
    let shown = 120;
    const paint = () => {
      const all = [...counts].filter(([w]) => /\p{L}/u.test(w) && (!hideCommon || !(RiTa.isStopWord(w) || /'/.test(w)))).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
      list.replaceChildren(h('div', { class: 'wordlist' }, all.slice(0, shown).map(([w, n]) => link(c.id, w, n)),
        all.length > shown ? h('button', { type: 'button', class: 'linkish', onclick: () => { shown += 200; paint(); } }, `Show more of ${count(all.length - shown)}`) : null));
    };
    paint();
    return h('section', { class: 'card' }, h('div', { class: 'row', style: 'justify-content:space-between' }, h('h2', {}, 'Most used words'), h('label', { class: 'check' }, box, 'Hide the, and, of…')), list);
  }

  function uses(c, units, counts, total) {
    const test = matcher(query);
    const flat = [], breaks = new Set();
    for (const u of units) { flat.push(...u); breaks.add(flat.length); }
    const low = flat.map(t => t.toLowerCase());
    const hits = [];
    low.forEach((t, i) => { if (isWord(t) && test(t)) hits.push(i); });
    if (!hits.length) return h('section', { class: 'card' }, h('p', { class: 'empty' }, `“${query}” isn’t in ${c.name}.`), h('p', { class: 'small muted' }, 'Add * to match part of a word: ', h('a', { href: route('corpora', 'concordance', c.id, `${query.replace(/\*/g, '')}*`) }, `${query.replace(/\*/g, '')}*`)));

    // company: how much more often a word turns up near this one than anywhere
    const near = new Map();
    const seen = new Set();
    for (const i of hits) {
      for (let j = Math.max(0, i - NEAR); j <= Math.min(flat.length - 1, i + NEAR); j++) {
        if (j === i || seen.has(j) || !isWord(flat[j]) || test(low[j])) continue;
        seen.add(j);
        near.set(low[j], (near.get(low[j]) || 0) + 1);
      }
    }
    const company = [...near].filter(([w, n]) => n > 1 && !RiTa.isStopWord(w) && !/'/.test(w))
      .map(([w, n]) => ({ w, n, lift: (n / seen.size) / (counts.get(w) / total) })).filter(x => x.lift > 1.5)
      .sort((a, b) => b.n * Math.log(b.lift) - a.n * Math.log(a.lift)).slice(0, 30);

    const text = (from, to) => {
      let s = '';
      for (let i = Math.max(0, from); i < Math.min(flat.length, to); i++) {
        if (i > Math.max(0, from) && breaks.has(i) && c.unit === 'lines') s += ' /';
        s += (s && !/^[,.;:!?]/.test(flat[i]) ? ' ' : '') + flat[i];
      }
      return s;
    };
    /** What follows a use. Punctuation sits right against the word. */
    const after = i => {
      const mark = /^[,.;:!?]+$/.test(flat[i + 1] || '') && !breaks.has(i + 1) ? 1 : 0;
      return h('span', { class: `r${mark ? ' tight' : ''}` }, (mark ? `${flat[i + 1]} ` : '') + (breaks.has(i + 1 + mark) && c.unit === 'lines' ? '/ ' : '') + text(i + 1 + mark, i + 1 + mark + SPAN));
    };
    const wordFrom = (i, step) => { for (let j = i + step; j >= 0 && j < flat.length; j += step) if (isWord(flat[j])) return low[j]; return ''; };
    const lines = h('div', { class: 'kwic' });
    let shown = PAGE;
    const paint = () => {
      const sorted = order === 'place' ? hits : [...hits].sort((a, b) => { const s = order === 'right' ? 1 : -1; return wordFrom(a, s).localeCompare(wordFrom(b, s)) || a - b; });
      lines.replaceChildren(...sorted.slice(0, shown).map(i => h('div', { class: 'kw' },
        h('span', { class: 'l' }, h('span', {}, text(i - SPAN, i).replace(/^[^\p{L}\p{N}'—]+/u, '') + (breaks.has(i) && c.unit === 'lines' ? ' /' : ''))), h('b', {}, flat[i]), after(i))),
        ...(hits.length > shown ? [h('button', { type: 'button', class: 'linkish', onclick: () => { shown += 200; paint(); } }, `Show more of ${count(hits.length - shown)}`)] : []));
    };
    paint();
    const forms = new Map();
    for (const i of hits) forms.set(low[i], (forms.get(low[i]) || 0) + 1);
    return h('div', {}, h('section', { class: 'card' },
      h('div', { class: 'row', style: 'justify-content:space-between' },
        h('h2', {}, `“${query}”: ${plural(hits.length, 'use')}`),
        select(ORDERS, order, 'Sort', v => { order = v; save('corpora.order', v); paint(); })),
      h('p', { class: 'small muted flush' }, `${(1000 * hits.length / total).toFixed(1)} in every 1,000 words.`),
      forms.size > 1 ? h('div', { class: 'wordlist', style: 'margin-bottom:10px' }, [...forms].sort((a, b) => b[1] - a[1]).slice(0, 40).map(([w, n]) => link(c.id, w, n))) : null,
      lines),
    h('section', { class: 'card' }, h('h2', {}, 'Keeps company with'),
      company.length ? h('div', { class: 'wordlist' }, company.map(x => link(c.id, x.w, x.n))) : h('p', { class: 'empty' }, 'No word turns up near it often enough to say.'),
      h('p', { class: 'small muted' }, `Words within ${NEAR} words of it, more often than chance.`)));
  }

  async function show() {
    try {
      const c = await openCorpus(source.value);
      if (gone) return;
      setCurrent(c.id);
      const units = c.model.units();
      const s = stats(units);
      out.replaceChildren(...[query ? uses(c, units, s.count, s.words) : null, common(c, s.count)].filter(Boolean));
    } catch (e) { out.replaceChildren(h('p', { class: 'err' }, e.message)); }
  }
  source.addEventListener('change', () => open(query));
  fillPicker(source, wantedId(arg), { authors: true }).then(show).catch(e => out.replaceChildren(h('p', { class: 'err' }, e.message)));

  return {
    title: query ? `Concordance: ${query}` : 'Concordance',
    cleanup: () => { gone = true; },
    el: h('div', {},
      h('h1', {}, 'Concordance'),
      h('p', { class: 'lede' }, 'How a text uses its words. Click any word to see every place it’s used.'),
      h('div', { class: 'row filters' }, source),
      searchForm(input, 'Look up', () => open(input.value.trim())), out),
  };
}
