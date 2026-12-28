// T7 Sound palette: words heavy in chosen sounds.
import { h, route } from '../lib/dom.js';
import { CONSONANTS, PALETTES, VOWELS, palette } from '../lib/sound.js';
import { clickBar, filters, item, wordList } from '../lib/toolkit.js';

const EXAMPLE = {
  iy: 'see', ih: 'sit', ey: 'day', eh: 'bed', ae: 'cat', aa: 'father', ao: 'dawn', ah: 'cup', ow: 'go', uh: 'book', uw: 'moon', ay: 'my', aw: 'now', oy: 'boy', er: 'bird',
  p: 'pin', b: 'bin', t: 'tin', d: 'din', k: 'kin', g: 'go', ch: 'chin', jh: 'gin', f: 'fin', v: 'van', th: 'thin', dh: 'then', s: 'sin', z: 'zoo', sh: 'shin', zh: 'vision', hh: 'hat', m: 'map', n: 'nap', ng: 'sing', l: 'lap', r: 'rap', w: 'win', y: 'yes',
};

export function render([raw = 'soft']) {
  const preset = Object.hasOwn(PALETTES, raw) ? raw : null;
  const chosen = new Set(preset ? PALETTES[preset].phones : raw.split(/[\s,|-]+/).filter(p => p in EXAMPLE));
  const go = set => { location.hash = route('tools', 'palette', [...set].join('-') || 'soft'); };
  const f = filters('palette', () => paint());
  const out = h('section', { class: 'card' });

  function paint() {
    const list = palette([...chosen], { filter: f.test });
    out.replaceChildren(
      h('h2', {}, chosen.size ? `${list.length} words rich in ${[...chosen].join(', ')}` : 'Pick some sounds'),
      chosen.size ? wordList(list.map(x => item(x.entry, { note: `${Math.round(100 * x.share)}%` })), { page: 120 }) : '',
      chosen.size ? h('p', { class: 'small muted' }, 'The percentage is the share of the word’s consonants (or vowels) that are in the palette.') : '');
  }
  const pill = p => h('button', {
    type: 'button', class: `pill${chosen.has(p) ? ' on' : ''}`, 'aria-pressed': String(chosen.has(p)), title: `as in “${EXAMPLE[p]}”`,
    onclick: () => { const next = new Set(chosen); if (!next.delete(p)) next.add(p); go(next); },
  }, h('code', {}, p), ` ${EXAMPLE[p]}`);
  paint();
  return {
    title: 'Sound palette',
    el: h('div', {},
      h('h1', {}, 'Sound palette'),
      h('p', { class: 'lede' }, 'Words heavy in the sounds you choose, to set the tone of a line.'),
      h('div', { class: 'row presets' }, Object.entries(PALETTES).map(([id, p]) => h('button', { type: 'button', class: `pill big${id === preset ? ' on' : ''}`, title: p.hint, onclick: () => { location.hash = route('tools', 'palette', id); } }, p.label))),
      h('details', { class: 'phones', open: !preset }, h('summary', {}, 'Choose sounds'),
        h('h3', {}, 'Consonants'), h('div', { class: 'row presets' }, Object.keys(CONSONANTS).map(pill)),
        h('h3', {}, 'Vowels'), h('div', { class: 'row presets' }, Object.keys(VOWELS).map(pill))),
      h('div', { class: 'row filters' }, f.row), clickBar(), out),
  };
}
