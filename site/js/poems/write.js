// Poems (M10): pick a mode and a form, and write.   #/poems/<mode>/<form>
import { h } from '../lib/dom.js';
import { load, save } from '../lib/store.js';
import { nextSeed, seedBar } from '../lib/seed.js';
import { outputPanel } from '../lib/output.js';
import { measure } from '../lib/fit.js';
import { markedLine } from '../lib/verse.js';
import { canWrite, loadForms, loadMode, makePoem, prepare } from '../gen/engine-poem.js';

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

export async function render([modeId, formId] = []) {
  const [{ forms }, modes] = await Promise.all([loadForms(), fetch('generators/poem/index.json').then(r => r.json())]);
  const set = { form: 'haiku', count: 3, stanzas: 1, slant: false, vars: {}, ...load('poems', {}) };
  const id = modeId || modes[0].id;
  if (!modes.some(m => m.id === id)) return { title: 'Poems', el: h('p', {}, `There’s no poem mode called “${id}”. `, h('a', { href: '#/poems' }, 'Poems')) };
  const mode = await loadMode(id);
  const writable = forms.filter(f => canWrite(mode, f));
  const pick = x => writable.find(f => f.id === x);
  // switching modes can land on a form this one doesn't have; only an unknown form is an error
  if (formId && !forms.some(f => f.id === formId)) return { title: 'Poems', el: h('p', {}, `The ${mode.title} mode has no form called “${formId}”. `, h('a', { href: `#/poems/${id}` }, 'Poems')) };
  let form = pick(formId) || pick(set.form) || writable[0];
  const writer = await prepare(mode);

  const out = outputPanel({ generator: '', emptyText: 'Press Write.' });
  const formSel = h('select', {}, options(writable.map(f => [f.id, f.title]), form.id));
  const countSel = h('select', {}, options(COUNTS.map(n => [n, n]), set.count));
  const stanzaSel = h('select', {});
  const slantBox = h('input', { type: 'checkbox' });
  slantBox.checked = !!set.slant;
  const stanzaField = field('Stanzas', stanzaSel);
  const slantField = h('label', { class: 'check' }, slantBox, 'Allow slant rhymes');
  const about = h('p', { class: 'small muted' });
  const varSels = Object.entries(mode.vars || {}).map(([name, v]) => ({
    name, title: v.title, el: h('select', {}, options([['', 'Any'], ...v.values.map(x => [x, cap(x)])], set.vars[name] || '')),
  }));

  function keep() {
    set.form = form.id;
    set.count = Number(countSel.value);
    if (form.stanzas) set.stanzas = Number(stanzaSel.value);
    set.slant = slantBox.checked;
    set.vars = Object.fromEntries(varSels.filter(v => v.el.value).map(v => [v.name, v.el.value]));
    save('poems', set);
  }
  function paintForm() {
    about.textContent = `${form.title}: ${form.about}.`;
    stanzaField.hidden = !form.stanzas;
    slantField.hidden = !form.scheme;
    stanzaSel.replaceChildren(...options(Array.from({ length: form.stanzas || 1 }, (_, i) => [i + 1, i + 1]), Math.min(set.stanzas, form.stanzas || 1)));
  }

  let run = 0;
  const button = h('button', { type: 'button', onclick: () => write() }, 'Write');
  async function write() {
    keep();
    const mine = ++run;
    const seed = nextSeed();
    const poems = [];
    button.textContent = 'Writing…';
    try {
      // each poem has its own seed, counting up, so any one of them can be written again
      for (let i = 0; i < set.count; i++) {
        await new Promise(r => setTimeout(r)); // let the page repaint
        if (mine !== run) return;
        const p = makePoem(writer, form, { seed: seed + i, vars: set.vars, stanzas: set.stanzas, slant: set.slant });
        if (p) poems.push(p);
      }
      out.setGenerator(`${mode.title}: ${form.title}`);
      if (!poems.length) { out.error('No poem fit this form. Try another seed, or allow slant rhymes.'); return; }
      out.show(poems.map(p => p.text), {
        seed, seeds: poems.map(p => p.seed),
        params: { mode: mode.id, form: form.id, ...set.vars, ...(form.stanzas && set.stanzas > 1 ? { stanzas: set.stanzas } : {}), ...(form.scheme && set.slant ? { slant: 'yes' } : {}) },
        notes: poems.map(p => [...Object.values(p.vars), p.slant ? 'has slant rhymes' : '', `seed ${p.seed}`].filter(Boolean).join(' · ')),
        extras: poems.map(linesOf),
      });
    } catch (e) {
      console.error(e);
      out.error(e.message);
    } finally {
      if (mine === run) button.textContent = 'Write';
    }
  }

  formSel.addEventListener('change', () => {
    form = pick(formSel.value);
    history.replaceState(null, '', `#/poems/${mode.id}/${form.id}`);
    paintForm();
    write();
  });
  for (const el of [countSel, stanzaSel, slantBox, ...varSels.map(v => v.el)]) el.addEventListener('change', () => write());
  paintForm();

  return {
    title: `${mode.title}: ${form.title}`,
    cleanup: () => { run += 1; },
    mounted: () => {
      if (formId && formId !== form.id) history.replaceState(null, '', `#/poems/${id}/${form.id}`);
      write();
    },
    el: h('div', {},
      h('h1', {}, 'Poems'),
      h('p', { class: 'lede' }, mode.note),
      modes.length > 1 ? h('div', { class: 'row', role: 'group', style: 'margin-bottom:12px', 'aria-label': 'Mode' }, modes.map(m => h('a', { class: `pill${m.id === id ? ' on' : ''}`, 'aria-current': m.id === id ? 'page' : null, href: `#/poems/${m.id}/${form.id}` }, m.title))) : null,
      h('section', { class: 'card' },
        h('div', { class: 'fields' }, field('Form', formSel), varSels.map(v => field(v.title, v.el)), stanzaField, field('How many', countSel)),
        about,
        h('div', { class: 'row', style: 'margin-bottom:10px' }, button, slantField),
        seedBar({ onRun: write }).el),
      writer.problems.length ? h('p', { class: 'warn-text small' }, `Some words didn’t load: ${writer.problems.join('; ')}`) : null,
      out.el),
  };
}
