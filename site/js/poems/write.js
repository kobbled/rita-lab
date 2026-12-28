// Poems (M10): pick a mode and a form, and write.   #/poems/<mode>/<form>
// Modes with cut-up rules can also write from the scraps of a text:   #/poems/<mode>/<form>/<text>
import { h, route } from '../lib/dom.js';
import { load, save } from '../lib/store.js';
import { nextSeed, seedBar } from '../lib/seed.js';
import { outputPanel } from '../lib/output.js';
import { measure } from '../lib/fit.js';
import { markedLine } from '../lib/verse.js';
import { readCorpus } from '../lib/corpora.js';
import { fillPicker } from '../corpora/shared.js';
import { cutMode } from '../gen/cutup.js';
import { KINDS, MOST_WORDS, readWords } from '../gen/yourwords.js';
import { checkGuesses } from '../lib/lookup.js';
import { wordsOf } from '../lib/scan.js';
import { textInput } from '../lib/toolkit.js';
import { canWrite, loadForms, loadMode, makePoem, prepare, stanzasOf } from '../gen/engine-poem.js';

const COUNTS = [1, 3, 6, 12];
const field = (label, control) => h('label', { class: 'field' }, h('span', {}, label), control);
const options = (list, value) => list.map(([v, label]) => h('option', { value: v, selected: String(v) === String(value) }, label));
const cap = s => s[0].toUpperCase() + s.slice(1);

/** Every line with its beats marked, or just its syllable count in forms without a meter. */
function linesOf(poem) {
  const box = h('details', { class: 'poemlines' }, h('summary', {}, 'Show the syllables'));
  box.addEventListener('toggle', () => {
    if (!box.open || box.children.length > 1) return;
    poem.lines.forEach(l => box.append(h('div', { class: 'vline row' }, markedLine(measure(l.text, { n: l.n, beats: l.beats || undefined }).marked), h('span', { class: 'small muted' }, `${l.n}`))));
  });
  return box;
}

export async function render([modeId, formId, textId] = []) {
  const [{ forms }, modes] = await Promise.all([loadForms(), fetch('generators/poem/index.json').then(r => r.json())]);
  const set = { form: 'haiku', count: 3, stanzas: 1, slant: false, vars: {}, words: '', kinds: {}, lengths: {}, ...load('poems', {}) };
  const id = modeId || modes[0].id;
  if (!modes.some(m => m.id === id)) return { title: 'Poems', el: h('p', {}, `There’s no poem mode called “${id}”. `, h('a', { href: '#/poems' }, 'Poems')) };
  const mode = await loadMode(id);
  const writable = forms.filter(f => canWrite(mode, f));
  const pick = x => writable.find(f => f.id === x);
  // switching modes can land on a form this one doesn't have; only an unknown form is an error
  if (formId && !forms.some(f => f.id === formId)) return { title: 'Poems', el: h('p', {}, `The ${mode.title} mode has no form called “${formId}”. `, h('a', { href: `#/poems/${id}` }, 'Poems')) };
  let form = pick(formId) || pick(set.form) || writable[0];
  let writer = await prepare(mode);
  const wordWriter = writer;
  // your own words: what was typed, and a kind for any you've corrected
  const wordsBox = textInput(set.words, 'Your words', 'lantern, forgive, Edmonton');
  wordsBox.classList.add('wide');
  const wordRow = h('div', { class: 'row small' });
  const wordNote = h('p', { class: 'small muted', 'aria-live': 'polite' });
  let mine = [];
  function paintWords() {
    const { words, problems } = readWords(wordsBox.value, set.kinds);
    mine = words;
    wordRow.hidden = !words.length;
    wordRow.replaceChildren(...words.map(w => {
      const key = w.text.toLowerCase();
      const sel = h('select', { 'aria-label': `What “${w.text}” is` }, options(Object.entries(KINDS), w.shown));
      sel.addEventListener('change', () => { set.kinds = { ...set.kinds, [key]: sel.value }; paintWords(); write(); });
      return h('label', { class: 'check' }, w.text, sel);
    }));
    wordNote.textContent = problems.join(' ');
    wordNote.hidden = !problems.length;
  }
  wordsBox.addEventListener('change', () => { paintWords(); write(); });
  let text = null; // the text being cut up, or null for the mode's own words

  const out = outputPanel({ generator: '', emptyText: 'Press Write.' });
  const formSel = h('select', {}, options(writable.map(f => [f.id, f.title]), form.id));
  const countSel = h('select', {}, options(COUNTS.map(n => [n, n]), set.count));
  const stanzaSel = h('select', {});
  const slantBox = h('input', { type: 'checkbox' });
  slantBox.checked = !!set.slant;
  const stanzaField = field('Stanzas', stanzaSel);
  // chained forms keep their own length, so a long ghazal doesn't mean long ballads
  const length = () => stanzasOf(form, form.chain ? set.lengths[form.id] : set.stanzas);
  const slantField = h('label', { class: 'check' }, slantBox, 'Allow slant rhymes');
  const about = h('p', { class: 'small muted' });
  const varSels = Object.entries(mode.vars || {}).map(([name, v]) => ({
    name, title: v.title, el: h('select', {}, options([['', 'Any'], ...v.values.map(x => [x, cap(x)])], set.vars[name] || '')),
  })).map(v => ({ ...v, field: field(v.title, v.el) }));

  const textSel = mode.cut ? h('select', {}) : null;
  if (textSel) await fillPicker(textSel, textId, { none: 'Nothing: use the word lists' });
  const missing = textId && textSel?.value !== textId ? 'That text isn’t here, so these use the word lists.' : '';
  const textField = textSel && field('Cut up', textSel);
  const status = h('p', { class: 'small muted', 'aria-live': 'polite', hidden: !missing }, missing);
  const address = () => route('poems', mode.id, form.id, ...(textSel?.value ? [textSel.value] : []));
  /** Get the words ready for the chosen text. Cutting one up takes a moment, so it's only done when it changes. */
  async function openText() {
    const id = textSel?.value || '';
    if ((text?.id || '') === id) return;
    if (!id) { text = null; writer = wordWriter; return; }
    const opened = await readCorpus(id);
    const cut = await prepare(cutMode(mode, opened.lines));
    if (textSel.value !== id) return; // another was picked meanwhile
    text = opened;
    writer = cut;
  }

  function keep() {
    set.form = form.id;
    set.count = Number(countSel.value);
    if (form.chain) set.lengths = { ...set.lengths, [form.id]: Number(stanzaSel.value) };
    else if (form.stanzas) set.stanzas = Number(stanzaSel.value);
    set.slant = slantBox.checked;
    set.words = wordsBox.value.trim();
    set.kinds = Object.fromEntries(Object.entries(set.kinds).filter(([k]) => mine.some(w => w.text.toLowerCase() === k)));
    set.vars = Object.fromEntries(varSels.filter(v => v.el.value).map(v => [v.name, v.el.value]));
    save('poems', set);
  }
  function paintForm() {
    about.textContent = `${form.title}: ${form.about}.`;
    stanzaField.hidden = !form.stanzas;
    slantField.hidden = !form.scheme;
    for (const v of varSels) v.field.hidden = !!textSel?.value;
    stanzaField.firstChild.textContent = form.count || 'Stanzas';
    const least = form.least || 1;
    stanzaSel.replaceChildren(...options(Array.from({ length: (form.stanzas || 1) - least + 1 }, (_, i) => [i + least, i + least]), length()));
  }

  let run = 0;
  const button = h('button', { type: 'button', onclick: () => write() }, 'Write');
  async function write() {
    keep();
    const turn = ++run;
    const seed = nextSeed();
    const poems = [];
    button.textContent = 'Writing…';
    try {
      await openText();
      // names and rare words: ask CMUdict how they sound, if wordtools is there
      await checkGuesses(mine.flatMap(w => w.forms).flatMap(f => wordsOf(f).map(x => x.text.toLowerCase())));
      if (turn !== run) return;
      // each poem has its own seed, counting up, so any one of them can be written again
      for (let i = 0; i < set.count; i++) {
        await new Promise(r => setTimeout(r)); // let the page repaint
        if (turn !== run) return;
        const p = makePoem(writer, form, { seed: seed + i, vars: set.vars, stanzas: length(), slant: set.slant, words: mine });
        if (p) poems.push(p);
      }
      out.setGenerator(`${mode.title}: ${form.title}${text ? `, cut from ${text.name}` : ''}`);
      if (!poems.length) { out.error(text ? `Couldn’t make this form from ${text.name}. Try another seed, a shorter form or a longer text.` : 'No poem fit this form. Try another seed, or allow slant rhymes.'); return; }
      out.show(poems.map(p => p.text), {
        seed, seeds: poems.map(p => p.seed),
        params: { mode: mode.id, form: form.id, ...(text ? { text: text.name } : set.vars), ...(length() > 1 ? { stanzas: length() } : {}), ...(form.scheme && set.slant ? { slant: 'yes' } : {}), ...(mine.length ? { words: mine.map(w => w.text).join(', ') } : {}) },
        notes: poems.map(p => [text ? `cut from ${text.name}` : '', ...Object.values(p.vars), p.slant ? 'has slant rhymes' : '', p.missed.length ? `didn’t fit: ${p.missed.join(', ')}` : '', `seed ${p.seed}`].filter(Boolean).join(' · ')),
        extras: poems.map(linesOf),
      });
    } catch (e) {
      console.error(e);
      out.error(e.message);
    } finally {
      if (turn === run) button.textContent = 'Write';
    }
  }

  formSel.addEventListener('change', () => {
    form = pick(formSel.value);
    history.replaceState(null, '', address());
    paintForm();
    write();
  });
  textSel?.addEventListener('change', () => {
    history.replaceState(null, '', address());
    status.hidden = true;
    paintForm();
    write();
  });
  for (const el of [countSel, stanzaSel, slantBox, ...varSels.map(v => v.el)]) el.addEventListener('change', () => write());
  paintForm();
  paintWords();

  return {
    title: `${mode.title}: ${form.title}`,
    cleanup: () => { run += 1; },
    mounted: () => {
      if (formId && formId !== form.id) history.replaceState(null, '', address());
      write();
    },
    el: h('div', {},
      h('h1', {}, 'Poems'),
      h('p', { class: 'lede' }, mode.note),
      modes.length > 1 ? h('div', { class: 'row', role: 'group', style: 'margin-bottom:12px', 'aria-label': 'Mode' }, modes.map(m => h('a', { class: `pill${m.id === id ? ' on' : ''}`, 'aria-current': m.id === id ? 'page' : null, href: `#/poems/${m.id}/${form.id}` }, m.title))) : null,
      h('section', { class: 'card' },
        h('div', { class: 'fields' }, field('Form', formSel), textField, varSels.map(v => v.field), stanzaField, field('How many', countSel)),
        about, status,
        h('div', { class: 'field' }, h('span', {}, `Your words (up to ${MOST_WORDS}, in any form)`), wordsBox, wordRow, wordNote),
        h('div', { class: 'row', style: 'margin-bottom:10px' }, button, slantField),
        seedBar({ onRun: write }).el),
      writer.problems.length ? h('p', { class: 'warn-text small' }, `Some words didn’t load: ${writer.problems.join('; ')}`) : null,
      out.el),
  };
}
