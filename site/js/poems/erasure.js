// Erasure poems (M10.8c): a passage of a text with most of its words covered.   #/poems/erasure/<text>
// The text can be a Project Gutenberg book on wikipi (M14.8): #/poems/erasure/pg-<number>
import { h, route } from '../lib/dom.js';
import { load, save } from '../lib/store.js';
import { nextSeed, seedBar } from '../lib/seed.js';
import { outputPanel } from '../lib/output.js';
import { readCorpus } from '../lib/corpora.js';
import { guessUnit, pieces as piecesOf } from '../lib/markov.js';
import { meaningsOf, rhymesThatMean } from '../lib/meaning.js';
import { COVERS, countWords, layPage, pageSvg, svgNode } from '../lib/render.js';
import { PALETTES } from '../lib/sound.js';
import { textInput } from '../lib/toolkit.js';
import { bookSearch, byline, fetchBook, short } from '../corpora/books.js';
import { fillPicker } from '../corpora/shared.js';
import { chooseWords, findPassage, readPoem, stemOf, tokensOf } from '../gen/erase.js';
import { field, modePills, options, saveButtons } from './shared.js';

const COUNTS = [1, 2, 3];
const SIZES = { short: { title: 'Short', words: 60, lines: 3 }, medium: { title: 'Medium', words: 110, lines: 4 }, long: { title: 'Long', words: 180, lines: 6 } };
const STYLES = { lines: 'Small phrases', words: 'Single words' };
const MOST_WORDS = 300;
const FIND = 'find'; // the picker's “Search 60,000 books”
const BOOK = /^pg-(\d{1,7})$/;
const KEEP_BOOKS = 6; // the last ones used stay in the picker
const DEFAULTS = { text: 'blake', size: 'medium', style: 'lines', about: '', sound: '', cover: 'black', count: 1, nth: 1, own: '' };

let last = null; // the last book, split: { id, lines, begins }
/** A book ready to pick a passage from: its lines or sentences, and which of them start a paragraph. */
async function readBook(id) {
  const b = await fetchBook(id);
  if (last?.id !== b.id) {
    const lines = [], begins = [];
    for (const para of b.text.split(/\n{2,}/)) for (const [i, p] of piecesOf(para, b.verse ? 'lines' : 'sentences').entries()) { lines.push(p); begins.push(i === 0); }
    last = { id: b.id, lines, begins };
  }
  return { ...last, name: `${short(b.title)} (${byline(b.author)})`, prose: !b.verse, rights: /public domain/i.test(b.rights) ? '' : 'This book is still in copyright, so keep what you make from it to yourself.' };
}

export async function render([textId] = []) {
  const set = { ...DEFAULTS, ...load('erasure', {}) };
  const modes = await fetch('generators/poem/index.json').then(r => r.json());

  const out = outputPanel({ generator: 'Erasure', emptyText: 'Press Write.' });
  const pick = (list, value) => h('select', {}, options(list, value));
  const textSel = h('select', {});
  const wanted = textId || set.text;
  await fillPicker(textSel, wanted, { none: 'A passage I paste' });
  const shelf = h('optgroup', { label: 'Project Gutenberg' });
  textSel.append(shelf);
  /** The way to find a book, and the ones used before. now: { id, name } of one to put first. */
  function fillShelf(now) {
    let books = load('erasure.books', []);
    if (now) { books = [now, ...books.filter(b => b.id !== now.id)].slice(0, KEEP_BOOKS); save('erasure.books', books); }
    const value = textSel.value;
    shelf.replaceChildren(h('option', { value: FIND }, 'Search 60,000 books…'), ...books.map(b => h('option', { value: `pg-${b.id}` }, b.name)));
    textSel.value = value;
  }
  fillShelf();
  if (BOOK.test(wanted)) {
    if (![...shelf.children].some(o => o.value === wanted)) shelf.append(h('option', { value: wanted }, `Book ${BOOK.exec(wanted)[1]}`));
    textSel.value = wanted;
  }
  let missing = textId && textSel.value !== textId ? 'That text isn’t here. Pick another, or paste a passage.' : '';
  const sizeSel = pick(Object.entries(SIZES).map(([k, s]) => [k, s.title]), set.size);
  const styleSel = pick(Object.entries(STYLES), set.style);
  const soundSel = pick([['', 'Any'], ...Object.entries(PALETTES).map(([k, p]) => [k, p.label])], set.sound);
  const coverSel = pick(Object.entries(COVERS), set.cover);
  const countSel = pick(COUNTS.map(n => [n, n]), set.count);
  const aboutInput = textInput(set.about, 'About', 'night, sleep…');
  const nthInput = h('input', { type: 'number', min: 1, max: 9999, value: set.nth, inputmode: 'numeric' });
  const textBox = h('textarea', { class: 'paste', 'aria-label': 'Your passage', placeholder: 'A page of a book, a letter, a news story…' });
  textBox.value = set.own;
  const ownField = h('label', { class: 'field', style: 'margin-bottom:10px' }, h('span', {}, `Your passage (up to ${MOST_WORDS} words)`), textBox);
  const bookMsg = h('div', { class: 'msgs', 'aria-live': 'polite' });
  const finder = h('div', { style: 'margin-bottom:10px' }, bookSearch({ msg: bookMsg, label: 'Use', surprise: true, take: b => {
    fillShelf({ id: b.id, name: `${short(b.title)} (${byline(b.author)})` });
    textSel.value = `pg-${b.id}`;
    changeText();
  } }), bookMsg);
  const sizeField = field('Passage', sizeSel);
  const status = h('p', { class: 'small muted', 'aria-live': 'polite', hidden: !missing }, missing);
  const say = msg => { status.textContent = msg; status.hidden = !msg; };

  function keep() {
    nthInput.value = Math.min(9999, Math.max(1, Math.trunc(Number(nthInput.value)) || 1));
    Object.assign(set, { text: textSel.value === FIND ? set.text : textSel.value, size: sizeSel.value, style: styleSel.value, about: aboutInput.value.trim(), sound: soundSel.value, cover: coverSel.value, count: Number(countSel.value), nth: Number(nthInput.value), own: textBox.value });
    save('erasure', set);
  }
  function paint() {
    ownField.hidden = !!textSel.value;
    sizeField.hidden = !textSel.value;
    finder.hidden = textSel.value !== FIND;
  }

  let theme = { key: '', stems: new Set(), note: '' };
  /** Your "about" words and, with wordtools, the ones near them in meaning. */
  async function openTheme() {
    const meanings = meaningsOf(set.about);
    const key = meanings.join(' ');
    if (key === theme.key) return;
    const stems = new Set(meanings.map(stemOf));
    let note = '';
    if (meanings.length) {
      try {
        const { hits } = await rhymesThatMean('', meanings);
        for (const x of hits) if (x.closeness < 3 && !/[ -]/.test(x.word) && !RiTa.isStopWord(x.word)) stems.add(stemOf(x.word));
      } catch { note = 'Looking only for the words you typed: finding others like them needs wordtools, which isn’t answering.'; }
    }
    theme = { key: note ? '' : key, stems, note }; // after a failure, ask again next time
  }

  let run = 0;
  let seed = 0;
  let source = null; // { name, prose, title(at) }
  let poems = []; // [{ tokens, page, lines, seed, at, keep, picking, edited }]
  const button = h('button', { type: 'button', onclick: () => write() }, 'Write');
  const again = h('button', { type: 'button', class: 'ghost', title: 'The same passage, with other words kept', onclick: () => { nthInput.value = (Number(nthInput.value) || 1) + 1; erase(); } }, 'Erase again');

  async function write() {
    if (textSel.value === FIND) { finder.querySelector('input').focus(); return; }
    keep();
    const turn = ++run;
    button.textContent = 'Erasing…';
    try {
      await openTheme();
      if (turn !== run) return;
      const own = !set.text;
      let pieces, name, prose, begins = null, rights = '';
      if (own) {
        const text = set.own.trim();
        const n = countWords(text);
        poems = [];
        if (n < 12) { out.error(n ? 'That’s too short to erase much from. Paste at least a dozen words.' : 'Paste a passage in the box above, or pick a text.'); return; }
        if (n > MOST_WORDS) { out.error(`That’s ${n} words. The most that fits is ${MOST_WORDS}, so paste part of it, or add the whole text on the Texts page.`); return; }
        [pieces, name, prose] = [text.split('\n').map(l => l.trim()).filter(Boolean), 'your passage', guessUnit(text) !== 'lines'];
      } else if (BOOK.test(set.text)) {
        const id = Number(BOOK.exec(set.text)[1]);
        const slow = setTimeout(() => say('Fetching the book from wikipi…'), 400);
        try { ({ lines: pieces, begins, name, prose, rights } = await readBook(id)); } finally { clearTimeout(slow); }
        if (turn !== run) return;
        fillShelf({ id, name });
      } else {
        const opened = await readCorpus(set.text);
        if (turn !== run) return;
        [pieces, name, prose] = [opened.lines, opened.name, opened.unit !== 'lines'];
      }
      say([missing, theme.note, rights].filter(Boolean).join(' '));
      missing = '';
      seed = nextSeed();
      source = { name, prose, own, book: !!begins };
      const size = own ? { lines: Math.min(10, Math.max(3, Math.round(countWords(set.own) / 20))) } : SIZES[set.size];
      let found = 0;
      poems = Array.from({ length: set.count }, (_, i) => {
        const at = own ? { lines: pieces, at: 0, hits: 0 } : findPassage(pieces, { words: size.words, theme: theme.stems, seed: seed + i, begins });
        const tokens = tokensOf(at.lines);
        found += tokens.filter(t => theme.stems.has(stemOf(t.low))).length;
        return { tokens, page: layPage(tokens, { prose }), lines: size.lines, seed: seed + i, at: at.at };
      });
      if (theme.stems.size && !found) say([`Nothing about “${set.about}” turned up here, so these are about whatever they’re about.`, theme.note, rights].filter(Boolean).join(' '));
      erase();
    } catch (e) {
      console.error(e);
      if (turn !== run) return;
      say('');
      poems = [];
      out.error(e.message);
    } finally {
      if (turn === run) button.textContent = 'Write';
    }
  }

  /** Choose the words again for the passages there are. */
  function erase() {
    keep();
    for (const p of poems) {
      p.keep = chooseWords(p.tokens, { lines: p.lines, style: set.style, theme: theme.stems, phones: set.sound ? PALETTES[set.sound].phones : [], seed: p.seed + (set.nth - 1) * 1000003 });
      p.edited = false;
    }
    draw();
  }

  function draw() {
    keep();
    if (!poems.length) return;
    out.setGenerator(`Erasure: ${source.name}`);
    const texts = poems.map(p => readPoem(p.tokens, p.keep, p.lines) || '…');
    out.show(texts, {
      seed, seeds: poems.map(p => p.seed),
      params: { mode: 'erasure', text: source.name, ...(source.own ? {} : { passage: set.size }), keeps: set.style, ...(set.about ? { about: set.about } : {}), ...(set.sound ? { sound: set.sound } : {}), version: set.nth, ...(poems.some(p => p.edited) ? { edited: 'yes' } : {}) },
      notes: poems.map(p => [source.book ? source.name : '', source.own ? '' : `${source.prose ? 'sentence' : 'line'} ${p.at + 1}`, p.edited ? 'words chosen by you' : `version ${set.nth}`, `seed ${p.seed}`].filter(Boolean).join(' · ')),
      pictures: poems.map((p, n) => picture(p, n, texts[n])),
      extras: poems.map((p, n) => under(p, n, texts[n])),
    });
  }

  function picture(p, n, text) {
    const node = svgNode(pageSvg(p.page, p.tokens, p.keep, { cover: set.cover, picking: p.picking, label: p.picking ? 'The passage. Press a word to keep or cover it.' : text }));
    if (!p.picking) return node;
    const words = [...node.querySelectorAll('.pick')];
    const word = i => words[i];
    word(Math.min(p.last ?? 0, words.length - 1))?.setAttribute('tabindex', '0');
    const toggle = i => {
      if (p.keep.has(i)) p.keep.delete(i); else p.keep.add(i);
      p.edited = true;
      p.last = i;
      draw();
      out.el.querySelectorAll('.picture')[n]?.querySelector(`[data-i="${i}"]`)?.focus({ preventScroll: true });
    };
    node.addEventListener('click', e => { const g = e.target.closest('.pick'); if (g) toggle(Number(g.dataset.i)); });
    node.addEventListener('keydown', e => {
      const g = e.target.closest('.pick');
      if (!g) return;
      const i = Number(g.dataset.i);
      if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); toggle(i); return; }
      const spot = p.page.words[i];
      const near = d => p.page.words.filter(w => w.row === spot.row + d).sort((a, b) => Math.abs(a.x + a.w / 2 - spot.x - spot.w / 2) - Math.abs(b.x + b.w / 2 - spot.x - spot.w / 2))[0]?.i;
      const to = { ArrowRight: i + 1, ArrowLeft: i - 1, ArrowDown: near(1), ArrowUp: near(-1) }[e.key];
      if (to === undefined || !word(to)) return;
      e.preventDefault();
      g.setAttribute('tabindex', '-1');
      word(to).setAttribute('tabindex', '0');
      word(to).focus();
    });
    return node;
  }

  function under(p, n, text) {
    const source = () => pageSvg(p.page, p.tokens, p.keep, { cover: set.cover, label: text });
    return h('div', {},
      p.picking ? h('p', { class: 'small muted', style: 'margin:0 12px 4px' }, 'Tap a word to keep it or cover it.') : null,
      h('pre', {}, text),
      h('div', { class: 'row picturesave' },
        h('button', { type: 'button', class: 'linkish', 'aria-pressed': String(!!p.picking), onclick: () => { p.picking = !p.picking; draw(); } }, p.picking ? 'Done choosing' : 'Choose words'),
        p.picking ? h('button', { type: 'button', class: 'linkish', onclick: () => { p.keep = new Set(); p.edited = true; draw(); } }, 'Cover all') : null,
        saveButtons(source, p.page, `erasure-${p.seed}${set.nth > 1 ? `-${set.nth}` : ''}`)));
  }

  paint();
  textSel.addEventListener('change', changeText);
  function changeText() {
    if (textSel.value === FIND) { paint(); finder.querySelector('input').focus(); return; }
    history.replaceState(history.state, '', textSel.value ? route('poems', 'erasure', textSel.value) : route('poems', 'erasure'));
    paint();
    write();
  }
  for (const el of [sizeSel, countSel, aboutInput, textBox]) el.addEventListener('change', () => write());
  for (const el of [styleSel, soundSel, nthInput]) el.addEventListener('change', () => erase());
  coverSel.addEventListener('change', () => draw());

  return {
    title: 'Erasure poems',
    cleanup: () => { run += 1; },
    mounted: () => write(),
    el: h('div', {},
      h('h1', {}, 'Erasure poems'),
      h('p', { class: 'lede' }, 'A passage with most of its words covered. What’s left, read in order, is the poem.'),
      modePills(modes, 'erasure', load('poems', {}).form),
      h('section', { class: 'card' },
        h('div', { class: 'fields' }, field('Text', textSel), sizeField, field('Keep', styleSel), field('How many', countSel)),
        ownField, finder,
        h('div', { class: 'fields' }, field('About', aboutInput), field('Sounds', soundSel), field('The rest is', coverSel), field('Version', nthInput)),
        status,
        h('div', { class: 'row', style: 'margin-bottom:10px' }, button, again),
        seedBar({ onRun: write }).el),
      out.el),
  };
}
