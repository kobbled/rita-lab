// Next word (M8.4, T9): write with a text's likely continuations under the editor.
import { h, route } from '../lib/dom.js';
import { nextSeed } from '../lib/seed.js';
import { openCorpus, setCurrent } from '../lib/corpora.js';
import { capital, generate, isWord, join, suggest, tokenize } from '../lib/markov.js';
import { verseBox } from '../lib/verse.js';
import { fillPicker, wantedId } from './shared.js';

export function render([arg] = []) {
  const source = h('select', { 'aria-label': 'Suggest from' });
  const panel = h('div', { class: 'wordlist', role: 'group', 'aria-label': 'Next words' });
  const why = h('p', { class: 'small muted', 'aria-live': 'polite' });
  let corpus = null, words = [], at = 0, partial = '', escaped = false, gone = false;
  const verse = verseBox('', () => refresh());
  const box = verse.el;
  box.setAttribute('aria-label', 'Draft');
  box.setAttribute('placeholder', 'Start writing. Tab adds the highlighted word.');

  /** The words of the current line (or sentence) before the cursor, and the half-typed word if any. */
  function context() {
    const before = box.value.slice(0, box.selectionStart);
    let line = before.slice(before.lastIndexOf('\n') + 1);
    if (corpus?.unit === 'sentences') line = line.split(/[.!?]["')]*\s+/).pop();
    const half = /[\p{L}\p{N}][\p{L}\p{N}'’-]*$/u.exec(line)?.[0] || '';
    return { typed: tokenize(line.slice(0, line.length - half.length)), half };
  }

  function refresh() {
    if (!corpus) return;
    const { typed, half } = context();
    partial = half;
    const s = suggest(corpus.model, typed, { prefix: half, lineStart: !typed.length });
    words = s.words;
    at = 0;
    paint();
    const seen = typed.slice(-s.used).join(' ');
    why.textContent = !words.length ? (half ? `Nothing in ${corpus.name} starts with “${half}”. Add a space for the next word.` : 'No suggestions here.')
      : s.used ? `After “${seen}” in ${corpus.name}.` : typed.length ? `${corpus.model.has(typed[typed.length - 1]) ? `“${typed[typed.length - 1]}” always ends a phrase in ${corpus.name}` : `“${typed[typed.length - 1]}” isn’t in ${corpus.name}`}, so these are its most common words.` : `How lines begin in ${corpus.name}.`;
  }

  function paint() {
    panel.replaceChildren(...words.map((w, i) => h('button', {
      type: 'button', class: `word${i === at ? ' at' : ''}`, onmousedown: e => e.preventDefault(), onclick: () => insert(w.word),
    }, w.word, h('small', {}, w.p >= 0.01 ? `${Math.round(w.p * 100)}%` : '<1%'))));
  }

  /** Put text at the cursor, replacing the half-typed word, with a space after it. */
  function insert(text, { replace = partial } = {}) {
    const { selectionStart: from, selectionEnd: to, value } = box;
    let before = value.slice(0, from - replace.length);
    const lineStart = !before.slice(before.lastIndexOf('\n') + 1).trim();
    const caps = lineStart && (!value.trim() || /^\s*\p{Lu}/u.test(value));
    let add = caps ? text[0].toUpperCase() + text.slice(1) : text;
    if (replace && /^\p{Lu}/u.test(replace)) add = add[0].toUpperCase() + add.slice(1);
    if (/^[\p{L}\p{N}'"—]/u.test(add) && before && !/[\s("'—-]$/.test(before)) add = ` ${add}`;
    if (/^[,.;:!?]/.test(add)) before = before.replace(/ $/, '');
    const after = value.slice(to).replace(/^ /, '');
    const caret = before.length + add.length + 1;
    verse.set(`${before}${add} ${after}`);
    box.setSelectionRange(caret, caret);
    refresh();
  }

  box.addEventListener('keydown', e => {
    if (e.key === 'Escape') { escaped = true; return; }
    if (e.key === 'Tab' && !e.shiftKey && !e.ctrlKey && !e.altKey && !escaped && words.length) {
      e.preventDefault();
      insert(words[at].word);
    } else if (e.altKey && (e.key === 'ArrowDown' || e.key === 'ArrowUp') && words.length) {
      e.preventDefault();
      at = (at + (e.key === 'ArrowDown' ? 1 : words.length - 1)) % words.length;
      paint();
    } else if (!['Tab', 'Shift', 'Alt', 'Control', 'Meta'].includes(e.key)) escaped = false;
  });
  box.addEventListener('input', refresh);
  box.addEventListener('click', refresh);
  box.addEventListener('keyup', e => { if (/^(Arrow|Home|End|Page)/.test(e.key) && !e.altKey) refresh(); });

  /** Finish the line in the text's style. */
  function finish() {
    if (!corpus) return;
    const { typed, half } = context();
    const spelled = [...typed, ...(half ? [half] : [])].map(t => [t, t.toLowerCase(), capital(t)].find(x => corpus.model.has(x)) || t);
    nextSeed();
    const have = spelled.filter(isWord).length;
    const g = generate([{ model: corpus.model, weight: 1 }], { n: 3, min: Math.max(4, have + 1), max: Math.max(12, have + 8), prompt: spelled, copyLimit: Math.max(6, spelled.length + 1) });
    if (!g) { why.textContent = 'Can’t finish this line from here. Try changing the last word.'; return; }
    insert(join(g.tokens.slice(spelled.length)), { replace: '' });
    box.focus();
  }

  async function pick() {
    why.textContent = 'Reading…';
    corpus = null;
    try {
      const c = await openCorpus(source.value);
      if (gone || c.id !== source.value) return;
      corpus = c;
      setCurrent(c.id);
      refresh();
    } catch (e) { panel.replaceChildren(); why.textContent = e.message; }
  }
  source.addEventListener('change', pick);
  fillPicker(source, wantedId(arg), { authors: true }).then(pick).catch(e => { why.textContent = e.message; });

  return {
    title: 'Next word',
    cleanup: () => { gone = true; verse.stop(); },
    mounted: () => box.setSelectionRange(box.value.length, box.value.length),
    el: h('div', {},
      h('h1', {}, 'Next word'),
      h('p', { class: 'lede' }, 'Write with suggestions for what a text would say next. This is your draft, shared with the other tools.'),
      h('div', { class: 'row filters' }, h('span', { class: 'small muted' }, 'Suggest from'), source, h('a', { class: 'small', href: route('corpora', 'texts') }, 'Add a text')),
      box, panel, why,
      h('div', { class: 'row' }, h('button', { type: 'button', class: 'ghost', onclick: finish }, 'Finish the line')),
      h('p', { class: 'small muted' }, 'Tab adds the highlighted word, Alt+↓ moves to the next one. To leave the box with Tab, press Esc first.')),
  };
}
