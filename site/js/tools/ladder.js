// T8 Word ladder and near spellings.
import { h, route } from '../lib/dom.js';
import { ladder, neighbours } from '../lib/ladder.js';
import { clickBar, groups, lastWord, searchForm, textInput, wordList } from '../lib/toolkit.js';

export function render([raw = 'cold', toRaw = '']) {
  const w = lastWord(raw).replace(/[^a-z]/g, '');
  const to = lastWord(toRaw).replace(/[^a-z]/g, '');
  const a = textInput(w, 'Word', 'cold');
  const b = textInput(to, 'Ladder to', 'Ladder to… (optional, same length)');
  const form = searchForm([a, b], 'Explore', () => { if (lastWord(a.value)) location.hash = route('tools', 'ladder', lastWord(a.value), ...(lastWord(b.value) ? [lastWord(b.value)] : [])); });
  const items = list => list.map(word => ({ word }));

  let chain = null;
  if (to) {
    const path = ladder(w, to);
    chain = h('section', { class: 'card' }, h('h2', {}, `From ${w} to ${to}`),
      w.length !== to.length ? h('p', { class: 'empty' }, `Both words need the same number of letters (${w.length} and ${to.length}).`)
        : path ? [h('div', { class: 'chain' }, path.map((p, i) => [i ? h('span', { class: 'muted' }, '→') : null, wordList([{ word: p }])])), h('p', { class: 'small muted' }, `${path.length - 1} steps, one letter at a time. This is the shortest route.`)]
          : h('p', { class: 'empty' }, 'No chain of real words connects them.'));
  }
  const n = w ? neighbours(w) : { change: [], add: [], drop: [], anagrams: [] };
  const near = new Set([...n.change, ...n.add, ...n.drop, ...n.anagrams]);
  const spells = w ? RiTa.spellsLikeSync(w, { limit: 60, minDistance: 2 }).filter(x => x !== w && !near.has(x)) : [];
  return {
    title: `Ladder: ${w}`,
    el: h('div', {},
      h('h1', {}, 'Word ladder'),
      h('p', { class: 'lede' }, 'Words one letter away, anagrams and near spellings. Add a second word to climb from one to the other.'),
      form, clickBar(), chain,
      h('section', { class: 'card' }, groups([['Change a letter', items(n.change)], ['Add a letter', items(n.add)], ['Drop a letter', items(n.drop)], ['Anagrams', items(n.anagrams)], ['Spelled like it', items(spells)]], { empty: 'No near spellings.' }))),
  };
}
