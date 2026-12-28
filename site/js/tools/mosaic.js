// T5 Mosaic rhymes: two-word phrases that rhyme with a longer word or phrase.
import { h, route } from '../lib/dom.js';
import { load, save } from '../lib/store.js';
import { lexicon } from '../lib/sound.js';
import { mosaicRhymes } from '../lib/mosaic.js';
import { clickBar, searchForm, select, textInput, wordList } from '../lib/toolkit.js';

export function render([raw = 'orange']) {
  const phrase = raw.trim().toLowerCase();
  let syllables = Number(load('tools.mosaic.syl', 0));
  const input = textInput(phrase, 'Word or phrase', 'orange, broken heart, remember me…');
  const form = searchForm(input, 'Find mosaics', () => { if (input.value.trim()) location.hash = route('tools', 'mosaic', input.value.trim().toLowerCase()); });
  const size = select([[0, 'Match from the stressed syllable'], [2, 'Match the last 2 syllables'], [3, 'Match the last 3 syllables'], [4, 'Match the last 4 syllables']], syllables, 'How much to match',
    v => { syllables = Number(v); save('tools.mosaic.syl', syllables); search(); });
  const out = h('section', { class: 'card' });

  function search() {
    out.replaceChildren(h('p', { class: 'empty' }, 'Pairing words…'));
    setTimeout(() => { // let the message paint first: on a phone the first search takes a moment
      lexicon();
      const { target, results } = mosaicRhymes(phrase, { syllables });
      if (!target) { out.replaceChildren(h('p', { class: 'empty' }, 'Needs at least two syllables. For one syllable, use Rhymes.')); return; }
      const bySecond = new Map();
      for (const r of results) (bySecond.get(r.b.w) || bySecond.set(r.b.w, []).get(r.b.w)).push(r);
      out.replaceChildren(
        h('p', { class: 'small muted flush' }, 'Matching the sounds ', h('code', {}, target.v.map((v, i) => (target.c[i] ? `${v}-${target.c[i]}` : v)).join(' ')), '. Clicking takes the whole phrase.'),
        results.length ? h('div', { class: 'mosaic' }, [...bySecond].map(([second, list]) => h('div', { class: 'mrow' },
          wordList(list.map(r => ({ word: r.a.w, text: r.text, title: `${r.text} · ${r.score}/100` }))),
          h('strong', {}, second), h('small', { class: 'muted' }, Math.max(...list.map(r => r.score))))))
          : h('p', { class: 'empty' }, 'No two-word rhymes found. Try matching fewer syllables.'));
    }, 20);
  }
  search();
  return {
    title: `Mosaic: ${phrase}`,
    el: h('div', {},
      h('h1', {}, 'Mosaic rhymes'),
      h('p', { class: 'lede' }, 'Two-word phrases that rhyme with a longer word or phrase, like orange / door hinge.'),
      form, h('div', { class: 'row filters' }, size), clickBar(), out),
  };
}
