// T3 Meter Matcher: words that fit a stress pattern, optionally rhyming with another word.
import { h, route } from '../lib/dom.js';
import { lexicon, soundOf } from '../lib/sound.js';
import { clickBar, filters, groups, item, lastWord, plural, searchForm, textInput } from '../lib/toolkit.js';

const PRESETS = [['01', 'iamb', 'today'], ['10', 'trochee', 'river'], ['100', 'dactyl', 'melody'], ['001', 'anapest', 'understand'], ['010', 'amphibrach', 'eternal'], ['1', 'one beat', 'stone']];

/** Accepts 01, x/, xX, da DUM. Returns digits, or '' if it isn't a pattern. */
export function parseMeter(text) {
  const t = String(text).trim();
  if (/^[01\s-]+$/.test(t)) return t.replace(/\D/g, '');
  if (/^[xX\s]+$/.test(t)) return t.replace(/\s/g, '').replace(/x/g, '0').replace(/X/g, '1');
  if (/^[x\/\s]+$/.test(t)) return t.replace(/\s/g, '').replace(/x/g, '0').replace(/\//g, '1');
  if (/^(da|dum)([\s-]*(da|dum))*$/i.test(t)) return t.match(/dum|da/gi).map(b => (/dum/i.test(b) ? '1' : '0')).join('');
  return '';
}

export function render([raw = '01', rhymeRaw = '']) {
  const pattern = parseMeter(raw);
  const rhyme = lastWord(rhymeRaw);
  const input = textInput(raw, 'Stress pattern', '01 or da DUM (1 = stressed)', { class: 'short' });
  const rhymeInput = textInput(rhyme, 'Rhymes with', 'Rhymes with… (optional)');
  const go = p => { location.hash = route('tools', 'meter', p, ...(lastWord(rhymeInput.value) ? [lastWord(rhymeInput.value)] : [])); };
  const form = searchForm([input, rhymeInput], 'Match', () => go(parseMeter(input.value) || input.value.trim() || '01'));
  const f = filters('meter', () => paint(), { syllables: false }); // the pattern fixes the length
  const out = h('section', { class: 'card' });

  function paint() {
    if (!pattern) { out.replaceChildren(h('p', { class: 'err' }, 'Write the pattern with 0 and 1 (01), x and / (x/), or da and DUM.')); return; }
    const key = rhyme && soundOf(rhyme)?.key;
    if (rhyme && !key) { out.replaceChildren(h('p', { class: 'err' }, `Can’t work out how “${rhyme}” sounds.`)); return; }
    const fits = lexicon().filter(e => e.st === pattern && e.w !== rhyme && (!key || e.key === key) && f.test(e));
    if (!fits.length && pattern.length > 6) {
      out.replaceChildren(h('p', { class: 'empty' }, `No single word has ${pattern.length} syllables. Split the line into feet and match one at a time.`));
      return;
    }
    const byStart = new Map();
    for (const e of fits) (byStart.get(e.w[0]) || byStart.set(e.w[0], []).get(e.w[0])).push(item(e));
    const letters = [...byStart].sort((a, b) => a[0].localeCompare(b[0]));
    out.replaceChildren(
      h('h2', {}, `${plural(fits.length, 'word')} stressed ${[...pattern].map(d => (d === '1' ? 'DUM' : 'da')).join(' ')}${rhyme ? `, rhyming with “${rhyme}”` : ''}`),
      fits.length > 60 ? groups(letters, { page: 40 }) : groups([['Matches', fits.map(e => item(e))]], { empty: 'Nothing fits. Try another part of speech, or drop the rhyme.' }));
  }
  paint();
  return {
    title: `Meter ${pattern}`,
    el: h('div', {},
      h('h1', {}, 'Meter Matcher'),
      h('p', { class: 'lede' }, 'Words that fit a stress pattern. 1 is a stressed syllable, 0 an unstressed one.'),
      form,
      h('div', { class: 'row presets' }, PRESETS.map(([p, name, eg]) => h('button', { type: 'button', class: `pill${p === pattern ? ' on' : ''}`, title: `like “${eg}”`, onclick: () => go(p) }, `${name} `, h('code', {}, p)))),
      h('div', { class: 'row filters' }, f.row),
      clickBar(), out),
  };
}
