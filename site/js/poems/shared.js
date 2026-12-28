// Pieces shared by the Poems and Lyrics pages.
import { h, download, toast } from '../lib/dom.js';
import { toPng } from '../lib/render.js';
import { measure } from '../lib/fit.js';
import { checkGuesses } from '../lib/lookup.js';
import { wordsOf } from '../lib/scan.js';
import { textInput } from '../lib/toolkit.js';
import { markedLine } from '../lib/verse.js';
import { KINDS, MOST_WORDS, readWords } from '../gen/yourwords.js';

export const field = (label, control) => h('label', { class: 'field' }, h('span', {}, label), control);
export const options = (list, value) => list.map(([v, label]) => h('option', { value: v, selected: String(v) === String(value) }, label));
export const cap = s => s[0].toUpperCase() + s.slice(1);

/** Every line with its beats marked, or just its syllable count in forms without a meter. */
export function linesOf(poem) {
  const box = h('details', { class: 'poemlines' }, h('summary', {}, 'Show the syllables'));
  box.addEventListener('toggle', () => {
    if (!box.open || box.children.length > 1) return;
    poem.lines.forEach(l => box.append(h('div', { class: 'vline row' }, markedLine(measure(l.text, { n: l.n, beats: l.beats || undefined }).marked), h('span', { class: 'small muted' }, `${l.n}`))));
  });
  return box;
}

/** Modes with a page of their own instead of forms. */
export const OWN_PAGE = new Set(['lyric', 'visual', 'erasure', 'ekphrastic']);

/** Save buttons for a picture. source(): its SVG. size: { width, height }. */
export function saveButtons(source, size, stem) {
  const png = async () => {
    try { download(`${stem}.png`, await toPng(source(), size)); } catch (e) { toast(e.message); }
  };
  return [
    h('button', { type: 'button', class: 'linkish', title: 'Save as a picture', onclick: png }, 'Save PNG'),
    h('button', { type: 'button', class: 'linkish', title: 'Save as a drawing that stays sharp at any size', onclick: () => download(`${stem}.svg`, source(), 'image/svg+xml') }, 'Save SVG'),
  ];
}

/** Links to the other modes. A form is kept when the mode has it. */
export const modePills = (modes, id, formId) => h('div', { class: 'row', role: 'group', style: 'margin-bottom:12px', 'aria-label': 'Mode' },
  modes.map(m => h('a', { class: `pill${m.id === id ? ' on' : ''}`, 'aria-current': m.id === id ? 'page' : null, href: `#/poems/${m.id}${formId && !OWN_PAGE.has(m.id) ? `/${formId}` : ''}` }, m.title)));

/**
 * The "Your words" box. set.words is what was typed, set.kinds the kinds you've corrected; onchange runs when either changes.
 * Returns { el, words(), keep(): store them in set, sounds(): look up how they sound, params(): for the Markdown }.
 */
export function wordsBox(set, onchange) {
  const input = textInput(set.words, 'Your words', 'lantern, forgive, Edmonton');
  input.classList.add('wide');
  const wordRow = h('div', { class: 'row small' });
  const wordNote = h('p', { class: 'small muted', 'aria-live': 'polite' });
  let mine = [];
  function paintWords() {
    const { words, problems } = readWords(input.value, set.kinds);
    mine = words;
    wordRow.hidden = !words.length;
    wordRow.replaceChildren(...words.map(w => {
      const key = w.text.toLowerCase();
      const sel = h('select', { 'aria-label': `What “${w.text}” is` }, options(Object.entries(KINDS), w.shown));
      sel.addEventListener('change', () => { set.kinds = { ...set.kinds, [key]: sel.value }; paintWords(); onchange(); });
      return h('label', { class: 'check' }, w.text, sel);
    }));
    wordNote.textContent = problems.join(' ');
    wordNote.hidden = !problems.length;
  }
  input.addEventListener('change', () => { paintWords(); onchange(); });
  paintWords();
  return {
    el: h('div', { class: 'field' }, h('span', {}, `Your words (up to ${MOST_WORDS}, in any form)`), input, wordRow, wordNote),
    words: () => mine,
    keep() {
      set.words = input.value.trim();
      set.kinds = Object.fromEntries(Object.entries(set.kinds).filter(([k]) => mine.some(w => w.text.toLowerCase() === k)));
    },
    // names and rare words: ask CMUdict how they sound, if wordtools is there
    sounds: () => checkGuesses(mine.flatMap(w => w.forms).flatMap(f => wordsOf(f).map(x => x.text.toLowerCase()))),
    params: () => (mine.length ? { words: mine.map(w => w.text).join(', ') } : {}),
  };
}
