// Poems (M10): pick a mode and a form, and write.   #/poems/<mode>/<form>
// Modes with cut-up rules can also write from the phrases of a text, and the surrealist one from two:   #/poems/<mode>/<form>/<text>/<second text>
import { h, route } from '../lib/dom.js';
import { load, save } from '../lib/store.js';
import { nextSeed, seedBar } from '../lib/seed.js';
import { outputPanel } from '../lib/output.js';
import { readCorpus } from '../lib/corpora.js';
import { fillPicker } from '../corpora/shared.js';
import { cutMode } from '../gen/cutup.js';
import { cap, field, linesOf, modePills, options, wordsBox } from './shared.js';
import * as song from './song.js';
import * as visual from './visual.js';
import * as erasure from './erasure.js';
import * as ekphrastic from './ekphrastic.js';
import { canWrite, loadForms, loadMode, makePoem, prepare, stanzasOf } from '../gen/engine-poem.js';

const COUNTS = [1, 3, 6, 12];
export async function render([modeId, formId, textId, moreId] = []) {
  if (modeId === 'lyric') return song.render([formId]);
  if (modeId === 'visual') return visual.render([formId]);
  if (modeId === 'erasure') return erasure.render([formId]);
  if (modeId === 'ekphrastic') return ekphrastic.render([formId, textId]);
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
  const own = wordsBox(set, () => write());
  let text = null; // { id, name } of the text or texts being cut up, or null for the mode's own words
  const from = mode.cut?.own ? 'with phrases from' : 'cut from';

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
  const moreSel = mode.cut?.mix ? h('select', {}) : null;
  if (textSel) await fillPicker(textSel, textId, { none: 'Nothing: use the word lists', authors: true, first: mode.cut.suits });
  if (moreSel) await fillPicker(moreSel, moreId, { none: 'Nothing', authors: true });
  const missing = textId && textSel?.value !== textId ? 'That text isn’t here, so these use the word lists.' : moreId && moreSel && moreSel.value !== moreId ? 'The second text isn’t here, so these use the first one.' : '';
  const textField = textSel && field(mode.cut.own ? 'Phrases from' : 'Cut up', textSel);
  const moreField = moreSel && field('Mixed with', moreSel);
  const both = () => [textSel?.value, textSel?.value && moreSel?.value !== textSel.value && moreSel?.value].filter(Boolean);
  const status = h('p', { class: 'small muted', 'aria-live': 'polite', hidden: !missing }, missing);
  const address = () => route('poems', mode.id, form.id, ...both());
  /** Get the words ready for the chosen text. Cutting one up takes a moment, so it's only done when it changes. */
  async function openText() {
    const id = both().join('/');
    if ((text?.id || '') === id) return;
    if (!id) { text = null; writer = wordWriter; return; }
    const opened = await Promise.all(both().map(readCorpus));
    const cut = await prepare(cutMode(mode, ...opened.map(t => t.lines)));
    if (both().join('/') !== id) return; // another was picked meanwhile
    text = { id, name: opened.map(t => t.name).join(' and ') };
    writer = cut;
  }

  function keep() {
    set.form = form.id;
    set.count = Number(countSel.value);
    if (form.chain) set.lengths = { ...set.lengths, [form.id]: Number(stanzaSel.value) };
    else if (form.stanzas) set.stanzas = Number(stanzaSel.value);
    set.slant = slantBox.checked;
    own.keep();
    set.vars = Object.fromEntries(varSels.filter(v => v.el.value).map(v => [v.name, v.el.value]));
    save('poems', set);
  }
  function paintForm() {
    about.textContent = `${form.title}: ${form.about}.`;
    stanzaField.hidden = !form.stanzas;
    slantField.hidden = !form.scheme;
    for (const v of varSels) v.field.hidden = !!textSel?.value && !mode.cut.own;
    if (moreField) moreField.hidden = !textSel.value;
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
      await own.sounds();
      if (turn !== run) return;
      // each poem has its own seed, counting up, so any one of them can be written again
      for (let i = 0; i < set.count; i++) {
        await new Promise(r => setTimeout(r)); // let the page repaint
        if (turn !== run) return;
        const p = makePoem(writer, form, { seed: seed + i, vars: set.vars, stanzas: length(), slant: set.slant, words: own.words() });
        if (p) poems.push(p);
      }
      out.setGenerator(`${mode.title}: ${form.title}${text ? `, ${from} ${text.name}` : ''}`);
      if (!poems.length) { out.error(text ? `Couldn’t make this form from ${text.name}. Try another seed, a shorter form or a longer text.` : 'No poem fit this form. Try another seed, or allow slant rhymes.'); return; }
      out.show(poems.map(p => p.text), {
        seed, seeds: poems.map(p => p.seed),
        params: { mode: mode.id, form: form.id, ...(text ? { text: text.name } : {}), ...(text && !mode.cut.own ? {} : set.vars), ...(length() > 1 ? { stanzas: length() } : {}), ...(form.scheme && set.slant ? { slant: 'yes' } : {}), ...own.params() },
        notes: poems.map(p => [text ? `${from} ${text.name}` : '', ...Object.values(p.vars), p.slant ? 'has slant rhymes' : '', p.missed.length ? `didn’t fit: ${p.missed.join(', ')}` : '', `seed ${p.seed}`].filter(Boolean).join(' · ')),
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
    history.replaceState(history.state, '', address());
    paintForm();
    write();
  });
  for (const el of [textSel, moreSel]) el?.addEventListener('change', () => {
    history.replaceState(history.state, '', address());
    status.hidden = true;
    paintForm();
    write();
  });
  for (const el of [countSel, stanzaSel, slantBox, ...varSels.map(v => v.el)]) el.addEventListener('change', () => write());
  paintForm();

  return {
    title: `${mode.title}: ${form.title}`,
    cleanup: () => { run += 1; },
    mounted: () => {
      if (formId && formId !== form.id) history.replaceState(history.state, '', address());
      write();
    },
    el: h('div', {},
      h('h1', {}, 'Poems'),
      h('p', { class: 'lede' }, mode.note),
      modePills(modes, id, form.id),
      h('section', { class: 'card' },
        h('div', { class: 'fields' }, field('Form', formSel), textField, moreField, varSels.map(v => v.field), stanzaField, field('How many', countSel)),
        about, status,
        own.el,
        h('div', { class: 'row', style: 'margin-bottom:10px' }, button, slantField),
        seedBar({ onRun: write }).el),
      writer.problems.length ? h('p', { class: 'warn-text small' }, `Some words didn’t load: ${writer.problems.join('; ')}`) : null,
      out.el),
  };
}
