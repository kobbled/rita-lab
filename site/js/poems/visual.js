// Visual poems (M10.8): a poem, or your own text, set out as a staircase or a scatter, filling a silhouette or following a line.   #/poems/visual/<layout>
import { h, route } from '../lib/dom.js';
import { load, save } from '../lib/store.js';
import { nextSeed, seedBar } from '../lib/seed.js';
import { outputPanel } from '../lib/output.js';
import { arrange, countWords, LAYOUTS, PIECES, svgNode, toSvg } from '../lib/render.js';
import { canRepeat, shapeUp, SHAPES } from '../lib/shapes.js';
import { canWrite, loadForms, loadMode, makePoem, prepare, stanzasOf } from '../gen/engine-poem.js';
import { cap, field, modePills, options, OWN_PAGE, saveButtons } from './shared.js';

const ALL = { ...LAYOUTS, ...SHAPES };
const COUNTS = [1, 2, 3, 6];
const MOST_WORDS = 300;
const PAPER = { ink: '#1d1d1b', paper: '#fafaf7' };
const DEFAULTS = { layout: 'stairs', stairs: 'down', scatter: 'drift', fill: 'tree', line: 'spiral', repeat: true, back: true, piece: 'phrase', sizes: true, tilt: false, nth: 1, from: 'nature', form: 'haiku', count: 2, text: '' };

export async function render([layoutId] = []) {
  const set = { ...DEFAULTS, ...load('visual', {}) };
  if (layoutId && !Object.hasOwn(ALL, layoutId)) return { title: 'Visual poems', el: h('p', {}, `There’s no layout called “${layoutId}”. `, h('a', { href: '#/poems/visual' }, 'Visual poems')) };
  if (!Object.hasOwn(ALL, set.layout)) set.layout = DEFAULTS.layout;
  const [{ forms }, modes] = await Promise.all([loadForms(), fetch('generators/poem/index.json').then(r => r.json())]);
  const writers = modes.filter(m => !OWN_PAGE.has(m.id));
  if (set.from !== 'own' && !writers.some(m => m.id === set.from)) set.from = writers[0].id;

  const out = outputPanel({ generator: 'Visual', emptyText: 'Press Write.' });
  const pick = (list, value) => h('select', {}, options(list, value));
  const layoutSel = pick(Object.entries(ALL).map(([k, l]) => [k, l.title]), layoutId || set.layout);
  const waySel = h('select', {});
  const pieceSel = pick(Object.entries(PIECES), set.piece);
  const fromSel = pick([...writers.map(m => [m.id, `A ${m.title.toLowerCase()} poem`]), ['own', 'My own text']], set.from);
  const formSel = h('select', {});
  const countSel = pick(COUNTS.map(n => [n, n]), set.count);
  const nthInput = h('input', { type: 'number', min: 1, max: 9999, value: set.nth, inputmode: 'numeric' });
  const check = on => { const box = h('input', { type: 'checkbox' }); box.checked = !!on; return box; };
  const sizesBox = check(set.sizes);
  const tiltBox = check(set.tilt);
  const repeatBox = check(set.repeat);
  const backBox = check(set.back);
  const textBox = h('textarea', { class: 'paste', 'aria-label': 'Your own text', placeholder: 'One line of the poem per line. Leave a blank line between stanzas.' });
  textBox.value = set.text;
  const about = h('p', { class: 'small muted' });
  const formField = field('Form', formSel);
  const countField = field('How many', countSel);
  const pieceField = field('Moves by', pieceSel);
  const nthField = field('Arrangement', nthInput);
  const textField = h('label', { class: 'field', style: 'margin-bottom:10px' }, h('span', {}, `Your own text (up to ${MOST_WORDS} words)`), textBox);
  const again = h('button', { type: 'button', class: 'ghost', title: 'Same words, thrown differently', onclick: () => { nthInput.value = (Number(nthInput.value) || 1) + 1; draw(); } }, 'Scatter again');
  const looks = h('span', { class: 'row' }, h('label', { class: 'check' }, sizesBox, 'Different sizes'), h('label', { class: 'check' }, tiltBox, 'Tilted'));
  const repeatLabel = h('label', { class: 'check', title: 'Fainter copies follow a short poem until the shape is full' }, repeatBox, 'Repeat a short poem');
  const backLabel = h('label', { class: 'check' }, backBox, 'Shade the shape');
  const layout = () => layoutSel.value;
  const shaped = () => Object.hasOwn(SHAPES, layout());
  const own = () => fromSel.value === 'own';

  /** The forms the chosen mode can write. */
  let writer = null;
  async function openMode() {
    if (own() || writer?.mode.id === fromSel.value) return;
    const id = fromSel.value;
    const w = await prepare(await loadMode(id));
    if (fromSel.value !== id) return;
    writer = w;
    const can = forms.filter(f => canWrite(w.mode, f));
    formSel.replaceChildren(...options(can.map(f => [f.id, f.title]), can.some(f => f.id === set.form) ? set.form : can[0].id));
  }

  function paintAbout() {
    const spec = ALL[layout()];
    about.textContent = `${spec.title}: ${spec.about}.`;
    repeatLabel.hidden = !canRepeat(layout(), waySel.value);
  }
  function paint() {
    const spec = ALL[layout()];
    waySel.replaceChildren(...options(Object.entries(spec.ways), set[layout()]));
    paintAbout();
    const loose = layout() === 'scatter';
    for (const el of [nthField, again, looks]) el.hidden = !loose;
    pieceField.hidden = shaped();
    backLabel.hidden = layout() !== 'fill';
    formField.hidden = own();
    textField.hidden = !own();
    // the same text always makes the same staircase or shape
    countField.hidden = own() && !loose;
    button.textContent = own() ? 'Set it out' : 'Write';
  }
  function keep() {
    nthInput.value = Math.min(9999, Math.max(1, Math.trunc(Number(nthInput.value)) || 1));
    Object.assign(set, { layout: layout(), [layout()]: waySel.value, piece: pieceSel.value, sizes: sizesBox.checked, tilt: tiltBox.checked, repeat: repeatBox.checked, back: backBox.checked, nth: Number(nthInput.value), from: fromSel.value, form: formSel.value || set.form, count: Number(countSel.value), text: textBox.value });
    save('visual', set);
  }

  let run = 0;
  let seed = 0;
  let poems = []; // [{ text, seed, note }]: what's being set out, kept while the layout changes
  const button = h('button', { type: 'button', onclick: () => write() }, 'Write');

  async function write() {
    const turn = ++run;
    try {
      await openMode();
      if (turn !== run) return;
      keep();
      poems = [];
      if (own()) {
        const text = textBox.value.trim();
        const n = countWords(text);
        if (!n) { out.error('Type or paste a poem in the box above.'); return; }
        if (n > MOST_WORDS) { out.error(`That’s ${n} words. The most that fits is ${MOST_WORDS}, so try one section at a time.`); return; }
        seed = nextSeed();
        poems = Array.from({ length: layout() === 'scatter' ? set.count : 1 }, (_, i) => ({ text, seed: seed + i, note: '' }));
      } else {
        seed = nextSeed();
        const form = forms.find(f => f.id === formSel.value);
        button.textContent = 'Writing…';
        for (let i = 0; i < set.count; i++) {
          await new Promise(r => setTimeout(r)); // let the page repaint
          if (turn !== run) return;
          const p = makePoem(writer, form, { seed: seed + i, stanzas: stanzasOf(form, 1) });
          if (p) poems.push({ text: p.text, seed: p.seed, note: [...Object.values(p.vars), p.slant ? 'has slant rhymes' : ''].filter(Boolean).join(' · ') });
        }
        if (!poems.length) { out.error('No poem fit this form. Try another seed.'); return; }
      }
      draw();
    } catch (e) {
      console.error(e);
      out.error(e.message);
    } finally {
      if (turn === run) button.textContent = own() ? 'Set it out' : 'Write';
    }
  }

  /** Set out the poems there are. Changing the layout comes straight here, so the words stay put. */
  function draw() {
    keep();
    if (!poems.length) return;
    const loose = layout() === 'scatter';
    const opts = { layout: layout(), way: waySel.value, piece: set.piece, sizes: set.sizes, tilt: set.tilt };
    const pics = poems.map(p => (shaped() ? shapeUp(p.text, { ...opts, repeat: set.repeat, back: set.back }) : arrange(p.text, { ...opts, seed: p.seed + (set.nth - 1) * 1000003 })));
    if (pics.some(p => !p)) { out.error('A word in that text is too long to go in this shape. Try another shape or layout.'); return; }
    const title = `Visual: ${ALL[layout()].title}`;
    out.setGenerator(title);
    out.show(pics.map(p => p.text), {
      seed, seeds: poems.map(p => p.seed),
      params: { layout: opts.layout, way: opts.way, ...(shaped() ? {} : { pieces: set.piece }), ...(pics.some(p => p.copies > 1) ? { repeated: 'yes' } : {}), ...(loose ? { sizes: set.sizes ? 'yes' : 'no', tilted: set.tilt ? 'yes' : 'no', arrangement: set.nth } : {}), ...(own() ? { text: 'my own' } : { mode: set.from, form: set.form }) },
      notes: poems.map((p, i) => [p.note, loose ? `arrangement ${set.nth}` : '', pics[i].copies > 1 ? `${pics[i].copies} copies` : '', loose || !own() ? `seed ${p.seed}` : ''].filter(Boolean).join(' · ')),
      pictures: pics.map((pic, i) => svgNode(toSvg(pic, { label: poems[i].text }))),
      extras: pics.map((pic, i) => saveRow(pic, poems[i], `${shaped() ? waySel.value : layout()}-${poems[i].seed}${loose && set.nth > 1 ? `-${set.nth}` : ''}`)),
    });
  }

  function saveRow(pic, poem, stem) {
    return h('div', { class: 'row picturesave' },
      saveButtons(() => toSvg(pic, { ...PAPER, label: poem.text }), pic, stem),
      h('details', {}, h('summary', {}, 'Read it plain'), h('pre', {}, poem.text)));
  }

  await openMode();
  paint();
  layoutSel.addEventListener('change', () => {
    history.replaceState(history.state, '', route('poems', 'visual', layout()));
    paint();
    if (own()) write(); else draw(); // your own text has several scatters but only one of the others
  });
  fromSel.addEventListener('change', () => { paint(); write(); });
  waySel.addEventListener('change', () => paintAbout());
  for (const el of [waySel, repeatBox, backBox, pieceSel, sizesBox, tiltBox, nthInput]) el.addEventListener('change', () => draw());
  for (const el of [formSel, countSel, textBox]) el.addEventListener('change', () => write());

  return {
    title: 'Visual poems',
    cleanup: () => { run += 1; },
    mounted: () => write(),
    el: h('div', {},
      h('h1', {}, 'Visual poems'),
      h('p', { class: 'lede' }, 'A poem set out as a picture. Change the layout and the words stay the same.'),
      modePills(modes, 'visual', load('poems', {}).form),
      h('section', { class: 'card' },
        h('div', { class: 'fields' }, field('Layout', layoutSel), field('Shape', waySel), pieceField, nthField),
        about,
        h('div', { class: 'fields' }, field('Words from', fromSel), formField, countField),
        textField,
        h('div', { class: 'row', style: 'margin-bottom:10px' }, button, again, looks, repeatLabel, backLabel),
        seedBar({ onRun: write }).el),
      out.el),
  };
}
