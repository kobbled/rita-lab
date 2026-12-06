// Library (M4 version): starred results from this browser.
import { h, copyWithToast, download, today, toast } from '../lib/dom.js';
import { allFavourites, removeFavourite, clearFavourites } from '../lib/favourites.js';
import { toMarkdown } from '../lib/markdown.js';
import { listGrammars } from '../lib/library.js';

export function render() {
  const list = h('div');
  const head = h('div', { class: 'output-head' });

  function paint() {
    const favs = allFavourites();
    head.replaceChildren(...[
      h('span', { class: 'meta' }, `${favs.length} favourite${favs.length === 1 ? '' : 's'}`),
      favs.length ? h('button', { class: 'ghost', type: 'button', onclick: () => download(`rita-lab-favourites-${today()}.md`, toMarkdown(favs, { generator: 'library export' })) }, 'Download .md') : null,
      favs.length ? h('button', { class: 'ghost', type: 'button', onclick: () => {
        if (confirm(`Delete all ${favs.length} favourites from this browser? This can't be undone.`)) { clearFavourites(); paint(); }
      } }, 'Clear all') : null,
    ].filter(Boolean));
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

  const grammars = h('div', {}, h('p', { class: 'empty' }, 'Loading…'));
  listGrammars().then(({ items, serverOk }) => {
    grammars.replaceChildren(
      h('p', { class: 'small muted', style: 'margin-top:0' }, serverOk
        ? 'Saved on wikipi (shared by every device) and in this browser.'
        : 'wikipi unreachable: showing grammars saved in this browser.'),
      items.length
        ? h('ul', { class: 'gram-list' }, items.map(it => h('li', {},
          h('a', { href: `#/workbench/open/${encodeURIComponent(it.id)}` }, it.name),
          h('span', { class: 'small muted' }, ` · ${new Date(it.updated).toLocaleDateString('en-CA')}${it.server ? '' : ' · this browser only'}`))))
        : h('p', { class: 'empty' }, 'No saved grammars yet. Save one from the Workbench.'),
    );
  });

  return {
    title: 'Library',
    el: h('div', {},
      h('h1', {}, 'Library'),
      h('p', { class: 'lede' }, 'Saved grammars live on wikipi, so every device sees them. Favourites are kept in this browser only (rita.lab and wikipi.local/rita/ keep separate lists).'),
      h('h2', {}, 'Grammars'),
      h('section', { class: 'card' }, grammars),
      h('h2', {}, 'Favourites'),
      h('section', { class: 'card' }, head, list),
    ),
  };
}
