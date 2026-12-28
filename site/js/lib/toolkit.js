// Widgets shared by the search tools (M6): clickable word lists, filters and the draft pad.
import { h, copyWithToast, route, toast } from './dom.js';
import { load, save } from './store.js';
import { toMarkdown } from './markdown.js';
import { hasPos, soundOf } from './sound.js';

// ---------- what a click on a word does ----------

const MODES = [['copy', 'Copy'], ['draft', 'Add to draft'], ['look', 'Look up']];
let mode = load('tools.click', 'copy');
let pad = null; // the draft textarea on the current page

function clickWord(text) {
  if (mode === 'look') { location.hash = route('tools', 'word', text.split(' ').pop()); return; }
  if (mode === 'draft' && pad) { insert(text); return; }
  copyWithToast(text, `Copied “${text}”`);
}

/** Insert at the caret, adding spaces where needed. Doesn't focus the pad, so phones don't open the keyboard. */
function insert(text) {
  const { selectionStart: from, selectionEnd: to, value } = pad;
  const before = value.slice(0, from), after = value.slice(to);
  const add = (before && !/\s$/.test(before) ? ' ' : '') + text + (after && !/^[\s.,;:!?]/.test(after) ? ' ' : '');
  pad.value = before + add + after;
  const caret = before.length + add.length;
  pad.setSelectionRange(caret, caret);
  save('tools.draft', pad.value);
  toast(`Added “${text}”`);
}

/** The "Clicking a word" switch, with the draft pad under it when that mode is on. */
export function clickBar() {
  const box = h('div', { class: 'clickbar' });
  const paint = () => {
    const segs = h('span', { class: 'segs', role: 'group', 'aria-label': 'Clicking a word' }, MODES.map(([id, label]) =>
      h('button', { type: 'button', class: `seg${id === mode ? ' on' : ''}`, 'aria-pressed': String(id === mode), onclick: () => { mode = id; save('tools.click', id); paint(); } }, label)));
    pad = null;
    box.replaceChildren(h('div', { class: 'row small' }, h('span', { class: 'muted' }, 'Clicking a word:'), segs));
    if (mode === 'draft') box.append(draftPad());
  };
  paint();
  return box;
}

function draftPad() {
  pad = h('textarea', { class: 'draft', 'aria-label': 'Draft', placeholder: 'Write here. Words you click are added at the cursor. The draft follows you between tools.', value: load('tools.draft', '') });
  pad.setSelectionRange(pad.value.length, pad.value.length);
  pad.addEventListener('input', () => save('tools.draft', pad.value));
  const mine = pad;
  return h('div', { class: 'draftbox' }, pad, h('div', { class: 'row' },
    h('button', { class: 'ghost', type: 'button', onclick: () => copyWithToast(mine.value, 'Copied draft') }, 'Copy draft'),
    h('button', { class: 'ghost', type: 'button', onclick: () => copyWithToast(toMarkdown([{ text: mine.value }], { generator: 'draft' }), 'Copied as Markdown') }, 'Copy as Markdown'),
    h('button', { class: 'linkish', type: 'button', onclick: () => {
      if (mine.value.trim() && !confirm('Clear the draft?')) return;
      mine.value = '';
      save('tools.draft', '');
    } }, 'Clear')));
}

// ---------- word lists ----------

const chip = it => h('button', { class: `word${it.dim ? ' dim' : ''}`, type: 'button', title: it.title || null, onclick: () => clickWord(it.text || it.word) },
  it.word, it.note != null ? h('small', {}, it.note) : null);

/** Clickable words: [{ word, note?, title?, dim?, text? }] (text is what gets copied, if not the word). */
export function wordList(items, { page = 150, empty = 'Nothing found.' } = {}) {
  if (!items.length) return h('p', { class: 'empty' }, empty);
  const box = h('div', { class: 'wordlist' });
  let shown = 0;
  const more = h('button', { class: 'linkish', type: 'button', onclick: () => add() });
  const add = () => {
    more.remove();
    box.append(...items.slice(shown, shown + page).map(chip));
    shown = Math.min(items.length, shown + page);
    if (shown < items.length) { more.textContent = `Show ${Math.min(page, items.length - shown)} more of ${items.length - shown}`; box.append(more); }
  };
  add();
  return box;
}

/** Word lists under small headings: [[heading, items], ...]. Empty groups are skipped. */
export function groups(list, opts = {}) {
  const full = list.filter(([, items]) => items.length);
  if (!full.length) return h('p', { class: 'empty' }, opts.empty || 'Nothing found.');
  return h('div', {}, full.map(([head, items]) => [h('h3', {}, `${head} (${items.length})`), wordList(items, opts)]));
}

export const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/** [[ '1 syllable', items ], ...] from items with a number of syllables n. */
export function bySyllables(items) {
  const map = new Map();
  for (const it of items) (map.get(it.n) || map.set(it.n, []).get(it.n)).push(it);
  return [...map].sort((a, b) => a[0] - b[0]).map(([n, list]) => [plural(n, 'syllable'), list]);
}

// ---------- filters ----------

const POS = [['', 'Any part of speech'], ['nn', 'Nouns'], ['vb', 'Verbs'], ['jj', 'Adjectives'], ['rb', 'Adverbs']];

export function select(options, value, label, onchange) {
  const el = h('select', { 'aria-label': label }, options.map(([v, text]) => h('option', { value: v }, text)));
  el.value = String(value);
  if (el.selectedIndex < 0) el.selectedIndex = 0;
  el.addEventListener('change', () => onchange(el.value));
  return el;
}

/**
 * Part-of-speech, syllable and (optional) stress filters. Pass syllables: false to leave length out. Kept between visits under `name`.
 * test(sound) takes a lexicon entry or soundOf() result.
 */
export function filters(name, onchange, { stress = false, syllables = true } = {}) {
  const state = { pos: '', syl: '', stress: '', ...load(`tools.${name}`, {}) };
  const set = key => v => { state[key] = v; save(`tools.${name}`, state); onchange(); };
  const row = [select(POS, state.pos, 'Part of speech', set('pos'))];
  if (syllables) {
    row.push(select([['', 'Any length'], ...[1, 2, 3, 4].map(n => [n, plural(n, 'syllable')]), ['5', '5+ syllables']], state.syl, 'Syllables', set('syl')));
  }
  if (stress) {
    row.push(select([['', 'Any stress'], ['first', 'Stress on first syllable'], ['last', 'Stress on last syllable']], state.stress, 'Stress', set('stress')));
  }
  return {
    row,
    test(e) {
      if (!e) return !state.pos && !state.syl && !(stress && state.stress);
      if (state.pos && !hasPos(e.pos, state.pos)) return false;
      if (state.syl && (state.syl === '5' ? e.n < 5 : e.n !== Number(state.syl))) return false;
      if (stress && state.stress === 'first' && e.st[0] !== '1') return false;
      if (stress && state.stress === 'last' && e.st[e.st.length - 1] !== '1') return false;
      return true;
    },
  };
}

/** Hover text for a word: syllables, stress and part of speech. */
export const describe = e => (e ? `${e.syl.map(s => s.join('-')).join(' / ')} · ${e.st.replace(/1/g, 'ˈ').replace(/0/g, '·')} · ${e.pos.join(', ')}${e.guessed ? ' · pronunciation guessed' : ''}` : null);
export const item = (e, extra = {}) => ({ word: e.w, n: e.n, title: describe(e), ...extra });

// ---------- page frame ----------

export function textInput(value, label, placeholder, attrs = {}) {
  return h('input', { type: 'text', value, 'aria-label': label, placeholder, autocomplete: 'off', autocapitalize: 'off', spellcheck: 'false', ...attrs });
}

/** A form row that calls onsubmit on Enter or the button. */
export function searchForm(children, button, onsubmit) {
  const form = h('form', { class: 'row toolform' }, children, h('button', {}, button));
  form.addEventListener('submit', e => { e.preventDefault(); onsubmit(); });
  return form;
}

/** Tidy a typed word: lower case, and the last word if several were typed. */
export const lastWord = s => (String(s || '').toLowerCase().replace(/’/g, "'").match(/[a-z][a-z'-]*/g) || []).pop() || '';

export const noSound = w => h('p', { class: 'empty' }, `Can’t work out how “${w}” sounds. Try letters only.`);

/** Buttons to other tools for the same word. */
export function alsoTry(word, except = '') {
  const s = soundOf(word);
  const links = [['word', 'Word'], ['sound', 'Pronunciation'], ['rhymes', 'Rhymes'], ['mosaic', 'Mosaic rhymes'], ['alliteration', 'Alliteration'], ['ladder', 'Word ladder'], ['inflect', 'Inflector']]
    .filter(([id]) => id !== except && (id !== 'mosaic' || s?.n > 1));
  return h('p', { class: 'small muted' }, `“${word}” in: `, links.map(([id, label], i) => [i ? ' · ' : '', h('a', { href: route('tools', id, word) }, label)]));
}
