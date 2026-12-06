// Library (M4 version): starred results from this browser.
import { h, copyWithToast, download, today, toast } from '../lib/dom.js';
import { allFavourites, removeFavourite, clearFavourites } from '../lib/favourites.js';
import { toMarkdown } from '../lib/markdown.js';

export function render() {
  const list = h('div');
  const head = h('div', { class: 'output-head' });

  function paint() {
    const favs = allFavourites();
    head.replaceChildren(
      h('span', { class: 'meta' }, `${favs.length} favourite${favs.length === 1 ? '' : 's'}`),
      favs.length ? h('button', { class: 'ghost', type: 'button', onclick: () => download(`rita-lab-favourites-${today()}.md`, toMarkdown(favs, { generator: 'library export' })) }, 'Download .md') : null,
      favs.length ? h('button', { class: 'ghost', type: 'button', onclick: () => {
        if (confirm(`Delete all ${favs.length} favourites from this browser? This can't be undone.`)) { clearFavourites(); paint(); }
      } }, 'Clear all') : null,
    );
    list.replaceChildren(...(favs.length ? favs.map(f => h('div', { class: 'result' },
      h('pre', {}, f.text),
      h('div', { class: 'meta' }, `${f.generator || '—'} · seed ${f.seed} · ${f.date}`),
      h('div', { class: 'actions' },
        h('button', { class: 'icon', type: 'button', title: 'Copy', onclick: () => copyWithToast(f.text) }, '⧉'),
        h('button', { class: 'icon', type: 'button', title: 'Copy as Markdown', onclick: () => copyWithToast(toMarkdown([f], { generator: f.generator, seed: f.seed }), 'Copied as Markdown') }, 'MD'),
        h('button', { class: 'icon', type: 'button', title: 'Remove', onclick: () => { removeFavourite(f.id); toast('Removed'); paint(); } }, '✕'),
      ),
    )) : [h('p', { class: 'empty' }, 'No favourites yet. Star a result (☆) to keep it here.')]));
  }
  paint();

  return {
    title: 'Library',
    el: h('div', {},
      h('h1', {}, 'Library'),
      h('p', { class: 'lede' }, 'Favourites are stored in this browser only, and rita.lab and wikipi.local/rita/ keep separate lists. A shared library on wikipi comes in M5.8.'),
      h('section', { class: 'card' }, head, list),
    ),
  };
}
