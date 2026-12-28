// T2 Rhymes-that-mean: words that rhyme with one word and are close in meaning to another.
import { h, route } from '../lib/dom.js';
import { meaningsOf, rhymesThatMean } from '../lib/meaning.js';
import { soundOf } from '../lib/sound.js';
import { clickBar, filters, groups, item, lastWord, searchForm, textInput } from '../lib/toolkit.js';

export function render([soundRaw = 'night', meanRaw = 'fear']) {
  const target = lastWord(soundRaw);
  const meanings = meaningsOf(meanRaw);
  const a = textInput(soundRaw, 'Rhymes with', 'Rhymes with…');
  const b = textInput(meanings.join(' '), 'Means something like', 'Means something like… (up to 3 words)');
  const form = searchForm([a, b], 'Find', () => { if (lastWord(a.value) && b.value.trim()) location.hash = route('tools', 'meaning', lastWord(a.value), b.value.trim()); });
  const f = filters('meaning', () => paint());
  const out = h('section', { class: 'card' }, h('p', { class: 'empty' }, 'Looking up meanings…'));
  let hits = null, partial = false, pool = 0;

  function paint() {
    if (!hits) return;
    const shown = hits.filter(x => f.test(x.e));
    const tier = (lo, hi) => shown.filter(x => x.score >= lo && x.score < hi);
    out.replaceChildren(
      groups([['Rhymes', tier(100, 101)], ['Close slant rhymes', tier(80, 100)], ['Looser slant rhymes', tier(60, 80)]],
        { empty: `None of the ${pool} words near “${meanings.join(', ')}” rhyme with “${target}”. Try a broader meaning, or a second word for it.` }),
      h('p', { class: 'small muted' }, `Closest in meaning first; hover for how they connect. Fainter words are a looser match.${partial ? ' Some lookups failed, so there may be more.' : ''}`));
  }

  async function search() {
    if (!soundOf(target) || !meanings.length) { out.replaceChildren(h('p', { class: 'err' }, 'Enter a word to rhyme with and a meaning.')); return; }
    try {
      const found = await rhymesThatMean(target, meanings);
      ({ partial, pool } = found);
      hits = found.hits.map(x => ({ ...(x.e ? item(x.e) : { word: x.word }), ...x, dim: x.closeness === 3, title: x.why }));
      paint();
    } catch (e) {
      out.replaceChildren(h('p', { class: 'err' }, `${e.message}. This tool needs wordtools for meanings.`));
    }
  }
  search();
  return {
    title: `Rhymes with ${target}, means ${meanings.join(' ')}`,
    el: h('div', {},
      h('h1', {}, 'Rhymes that mean'),
      h('p', { class: 'lede' }, 'Words that rhyme with one word and are close in meaning to another, using WordNet.'),
      form, h('div', { class: 'row filters' }, f.row), clickBar(), out),
  };
}
