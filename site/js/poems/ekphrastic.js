// Ekphrastic poems (M10.9a): poems about a picture you describe.   #/poems/ekphrastic/<form>
import { h, route } from '../lib/dom.js';
import { load, save } from '../lib/store.js';
import { nextSeed, seedBar } from '../lib/seed.js';
import { outputPanel } from '../lib/output.js';
import { checkGuesses } from '../lib/lookup.js';
import { countWords } from '../lib/render.js';
import { textInput } from '../lib/toolkit.js';
import { canWrite, loadForms, loadMode, makePoem, prepare } from '../gen/engine-poem.js';
import { foundIn, MEDIUMS, readScene, sceneMode, trimScene } from '../gen/scene.js';
import { field, linesOf, modePills, options } from './shared.js';

const COUNTS = [1, 3, 6, 12];
const MOST_WORDS = 300;
const KINDS = { figure: 'Who', doing: 'Doing', thing: 'Things', where: 'Where', event: 'Going on' };
const PRONOUNS = { she: 'she', he: 'he', they: 'they', it: 'it' };
const EXAMPLES = [
  { id: 'letter', title: 'Woman Reading a Letter (Vermeer)', artist: 'Johannes Vermeer', medium: 'painting', text: 'A woman in a blue jacket is reading a letter by the window. Pale light falls on the wall behind her. There is a table with a dark cloth, two empty chairs, and an old map.' },
  { id: 'wheat', title: 'Wheatfield with Crows (Van Gogh)', artist: 'Vincent van Gogh', medium: 'painting', text: 'Black crows are flying over a yellow wheat field under a dark and stormy sky. A red path runs through the field and stops.' },
  { id: 'wave', title: 'The Great Wave (Hokusai)', artist: 'Hokusai', medium: 'painting', text: 'A huge wave is curling over three small boats. White foam hangs in the air like claws. The rowers are bending low, and a tiny mountain waits in the distance.' },
  { id: 'porch', title: 'A photo of a dog (made up)', artist: '', medium: 'photo', text: 'An old dog is sleeping on a wooden porch. Rain is falling on the road, and a red bicycle leans against the fence.' },
  { id: 'statue', title: 'A statue in a park (made up)', artist: '', medium: 'sculpture', text: 'A young man is leaning on a tree stump and looking away from the sea. His arm is broken. Moss grows on his shoulder, and a pigeon sits on his hand.' },
];
const DEFAULTS = { text: EXAMPLES[0].text, artist: EXAMPLES[0].artist, medium: EXAMPLES[0].medium, form: 'free', count: 3, stanzas: 3, slant: false, off: [], pronoun: '' };

/** Is this still the example, with a few changes? At least half of its words are there. */
function stillAbout(example, text) {
  const words = s => new Set(s.toLowerCase().match(/\p{L}+/gu) || []);
  const now = words(text);
  const then = [...words(example.text)];
  return then.filter(w => now.has(w)).length >= then.length / 2;
}

export async function render([formId] = []) {
  const set = { ...DEFAULTS, ...load('ekphrastic', {}) };
  set.from ??= EXAMPLES.find(x => x.text === set.text)?.id || ''; // the example the artist came from, if it did
  const [{ forms }, modes, mode] = await Promise.all([loadForms(), fetch('generators/poem/index.json').then(r => r.json()), loadMode('ekphrastic')]);
  const writable = forms.filter(f => canWrite(mode, f));
  const pick = x => writable.find(f => f.id === x);
  if (formId && !forms.some(f => f.id === formId)) return { title: 'Ekphrastic poems', el: h('p', {}, `There’s no form called “${formId}”. `, h('a', { href: '#/poems/ekphrastic' }, 'Ekphrastic poems')) };
  let form = pick(formId) || pick(set.form) || writable[0];

  const out = outputPanel({ generator: 'Ekphrastic', emptyText: 'Press Write.' });
  const box = h('textarea', { class: 'paste', placeholder: 'A girl in a blue dress is reading a letter by the window…' });
  box.value = set.text;
  const exampleSel = h('select', {}, options([['', 'My own'], ...EXAMPLES.map(x => [x.id, x.title])], EXAMPLES.find(x => x.text === set.text)?.id || ''));
  const mediumSel = h('select', {}, options(Object.entries(MEDIUMS).map(([k, m]) => [k, m.title]), set.medium));
  const artistInput = textInput(set.artist, 'Artist', 'if you know');
  const formSel = h('select', {}, options(writable.map(f => [f.id, f.title]), form.id));
  const countSel = h('select', {}, options(COUNTS.map(n => [n, n]), set.count));
  const stanzaSel = h('select', {});
  const slantBox = h('input', { type: 'checkbox' });
  slantBox.checked = !!set.slant;
  const slantField = h('label', { class: 'check' }, slantBox, 'Allow slant rhymes');
  const stanzaField = field('Stanzas', stanzaSel);
  const about = h('p', { class: 'small muted' });
  const found = h('div', { class: 'found', role: 'group', 'aria-label': 'What it found' });
  const status = h('p', { class: 'small muted', 'aria-live': 'polite', hidden: true });
  const stanzas = () => (form.stanzas ? Math.min(form.stanzas, set.stanzas) : 1);

  let scene = null; // as read
  function readBox() {
    set.text = box.value.trim();
    scene = countWords(set.text) <= MOST_WORDS ? readScene(set.text) : null;
    const ids = scene ? foundIn(scene).map(f => f.id) : [];
    set.off = set.off.filter(id => ids.includes(id));
    paintFound();
  }
  /** Everything the poems will use. Tap one to leave it out. */
  function paintFound() {
    const all = scene ? foundIn(scene) : [];
    found.hidden = !all.length;
    found.replaceChildren(...Object.entries(KINDS).map(([kind, title]) => {
      const list = all.filter(f => f.kind === kind);
      if (!list.length) return null;
      const off = id => set.off.includes(id);
      const chips = list.map(f => h('button', {
        type: 'button', class: `pill${off(f.id) ? '' : ' on'}`, 'aria-pressed': String(!off(f.id)), 'data-id': f.id, title: off(f.id) ? 'Left out. Press to use it' : 'Used. Press to leave it out',
        onclick: () => {
          set.off = off(f.id) ? set.off.filter(x => x !== f.id) : [...set.off, f.id];
          paintFound();
          found.querySelector(`[data-id="${CSS.escape(f.id)}"]`)?.focus();
          write();
        },
      }, f.text));
      if (kind === 'figure') {
        const sel = h('select', { 'aria-label': `What to call ${list[0].text}` }, options(Object.entries(PRONOUNS), set.pronoun || scene.figure.pronoun));
        sel.addEventListener('change', () => { set.pronoun = sel.value === scene.figure.pronoun ? '' : sel.value; write(); });
        chips.push(sel);
      }
      return h('div', { class: 'row small' }, h('span', { class: 'muted' }, title), ...chips);
    }).filter(Boolean));
  }

  function keep() {
    Object.assign(set, { artist: artistInput.value.trim(), medium: mediumSel.value, form: form.id, count: Number(countSel.value), slant: slantBox.checked });
    if (form.stanzas) set.stanzas = Number(stanzaSel.value);
    save('ekphrastic', set);
  }
  function paintForm() {
    about.textContent = `${form.title}: ${form.about}.`;
    stanzaField.hidden = !form.stanzas;
    slantField.hidden = !form.scheme;
    stanzaSel.replaceChildren(...options(Array.from({ length: form.stanzas || 1 }, (_, i) => [i + 1, i + 1]), stanzas()));
  }

  let run = 0;
  const button = h('button', { type: 'button', onclick: () => write() }, 'Write');
  async function write() {
    keep();
    const turn = ++run;
    status.hidden = true;
    const n = countWords(set.text);
    if (!n) { out.error('Describe a picture in the box above, or pick an example.'); return; }
    if (n > MOST_WORDS) { out.error(`That’s ${n} words. The most that fits is ${MOST_WORDS}, so keep the part you’d point at first.`); return; }
    const seed = nextSeed();
    const poems = [];
    button.textContent = 'Writing…';
    try {
      const using = trimScene(scene, set.off, set.pronoun);
      const things = using.one.length + using.many.length;
      // names and rare words: ask CMUdict how they sound, if wordtools is there
      await checkGuesses([...new Set(`${set.text} ${set.artist}`.toLowerCase().match(/[a-z']+/g) || [])]);
      const writer = await prepare(sceneMode(mode, using, set));
      if (turn !== run) return;
      if (things < 3) {
        status.textContent = `${things ? 'There isn’t much here to write from' : 'No things turned up in that'}, so the poems lean on the lab’s own words. Say what’s in the picture, where, and what’s happening.`;
        status.hidden = false;
      }
      for (let i = 0; i < set.count; i++) {
        await new Promise(r => setTimeout(r)); // let the page repaint
        if (turn !== run) return;
        const p = makePoem(writer, form, { seed: seed + i, stanzas: stanzas(), slant: set.slant });
        if (p) poems.push(p);
      }
      out.setGenerator(`Ekphrastic: ${form.title}`);
      if (!poems.length) { out.error('No poem fit this form. Try another seed or form, or describe a little more.'); return; }
      out.show(poems.map(p => p.text), {
        seed, seeds: poems.map(p => p.seed),
        params: { mode: 'ekphrastic', form: form.id, picture: set.text.replace(/\s+/g, ' '), medium: set.medium, ...(set.artist ? { artist: set.artist } : {}), ...(stanzas() > 1 ? { stanzas: stanzas() } : {}), ...(form.scheme && set.slant ? { slant: 'yes' } : {}), ...(set.off.length ? { 'left out': set.off.map(x => x.split(':')[1]).join(', ') } : {}), ...(using.figure && set.pronoun ? { pronoun: set.pronoun } : {}) },
        notes: poems.map(p => [p.slant ? 'has slant rhymes' : '', `seed ${p.seed}`].filter(Boolean).join(' · ')),
        extras: poems.map(linesOf),
      });
    } catch (e) {
      console.error(e);
      out.error(e.message);
    } finally {
      if (turn === run) button.textContent = 'Write';
    }
  }

  exampleSel.addEventListener('change', () => {
    const x = EXAMPLES.find(e => e.id === exampleSel.value);
    box.value = x?.text || '';
    artistInput.value = x?.artist || '';
    if (x) mediumSel.value = x.medium;
    Object.assign(set, { off: [], pronoun: '', from: x?.id || '' });
    readBox();
    if (x) write(); else { run += 1; keep(); box.focus(); }
  });
  box.addEventListener('change', () => {
    exampleSel.value = EXAMPLES.find(x => x.text === box.value.trim())?.id || '';
    const from = EXAMPLES.find(x => x.id === set.from);
    if (from && box.value.trim() && !stillAbout(from, box.value)) { artistInput.value = ''; set.from = ''; } // your own picture: not by the example's artist
    const was = scene?.figure?.head;
    readBox();
    if (scene?.figure?.head !== was) set.pronoun = ''; // someone else now
    paintFound();
    write();
  });
  formSel.addEventListener('change', () => {
    form = pick(formSel.value);
    history.replaceState(null, '', route('poems', 'ekphrastic', form.id));
    paintForm();
    write();
  });
  artistInput.addEventListener('change', () => { set.from = ''; }); // you've named the artist, so it stays
  for (const el of [mediumSel, artistInput, countSel, stanzaSel, slantBox]) el.addEventListener('change', () => write());
  paintForm();
  readBox();

  return {
    title: `Ekphrastic: ${form.title}`,
    cleanup: () => { run += 1; },
    mounted: () => {
      if (formId && formId !== form.id) history.replaceState(null, '', route('poems', 'ekphrastic', form.id));
      write();
    },
    el: h('div', {},
      h('h1', {}, 'Ekphrastic poems'),
      h('p', { class: 'lede' }, mode.note),
      modePills(modes, 'ekphrastic', form.id),
      h('section', { class: 'card' },
        h('div', { class: 'fields' }, field('Example', exampleSel), field('It’s a', mediumSel), field('Artist', artistInput)),
        h('label', { class: 'field', style: 'margin-bottom:10px' }, h('span', {}, 'What’s in the picture? A few plain sentences work best'), box),
        found, status,
        h('div', { class: 'fields' }, field('Form', formSel), stanzaField, field('How many', countSel)),
        about,
        h('div', { class: 'row', style: 'margin-bottom:10px' }, button, slantField),
        seedBar({ onRun: write }).el),
      out.el),
  };
}
