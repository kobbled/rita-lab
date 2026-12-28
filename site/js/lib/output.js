// Output panel: shows a run's results with copy, favourite and copy-as-Markdown.
import { h, copyWithToast, toast, download } from './dom.js';
import { isFavourite, toggleFavourite } from './favourites.js';
import { toMarkdown } from './markdown.js';

export function outputPanel({ generator, emptyText = 'Nothing generated yet.' } = {}) {
  const fileStem = () => `${String(generator).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')}-${current.seed}`;
  const head = h('div', { class: 'output-head' });
  const list = h('div', {}, h('p', { class: 'empty' }, emptyText));
  const el = h('section', { class: 'card output' }, head, list);
  let current = { texts: [], seed: null };

  function starButton(text, seed) {
    const b = h('button', { class: 'icon', type: 'button' });
    const paint = () => {
      const on = isFavourite(text, seed);
      b.textContent = on ? '★' : '☆';
      b.classList.toggle('starred', on);
      b.title = on ? 'Remove from favourites' : 'Add to favourites';
      b.setAttribute('aria-label', b.title);
    };
    b.addEventListener('click', () => {
      toast(toggleFavourite({ text, seed, generator }) ? 'Added to favourites' : 'Removed from favourites');
      paint();
    });
    paint();
    return b;
  }

  /** notes: one short remark per text, shown under it. */
  function show(texts, { seed, notes = [] } = {}) {
    current = { texts, seed };
    const meta = { generator, seed };
    head.replaceChildren(...[
      h('span', { class: 'meta' }, `${texts.length} result${texts.length === 1 ? '' : 's'} · seed ${seed}`),
      h('button', { class: 'ghost', type: 'button', onclick: () => copyWithToast(texts.join('\n\n'), 'Copied all') }, 'Copy all'),
      h('button', { class: 'ghost', type: 'button', onclick: () => copyWithToast(toMarkdown(texts.map(text => ({ text })), meta), 'Copied as Markdown') }, 'Copy as Markdown'),
      texts.length > 1 ? h('button', { class: 'linkish', type: 'button', title: 'Download as plain text, one result per paragraph', onclick: () => download(`${fileStem()}.txt`, texts.join('\n\n') + '\n', 'text/plain') }, '.txt') : null,
      texts.length > 1 ? h('button', { class: 'linkish', type: 'button', title: 'Download as Markdown with frontmatter', onclick: () => download(`${fileStem()}.md`, toMarkdown(texts.map(text => ({ text })), meta)) }, '.md') : null,
    ].filter(Boolean));
    list.replaceChildren(...texts.map((text, i) => h('div', { class: 'result' },
      h('pre', {}, text),
      h('div', { class: 'actions' },
        notes[i] ? h('span', { class: 'note' }, notes[i]) : null,
        h('button', { class: 'icon', type: 'button', title: 'Copy', onclick: () => copyWithToast(text) }, '⧉'),
        h('button', { class: 'icon', type: 'button', title: 'Copy as Markdown', onclick: () => copyWithToast(toMarkdown([{ text }], meta), 'Copied as Markdown') }, 'MD'),
        starButton(text, seed),
      ),
    )));
  }

  function error(msg) {
    head.replaceChildren();
    list.replaceChildren(h('pre', { class: 'err' }, msg));
  }

  return { el, show, error, setGenerator(g) { generator = g; }, get current() { return current; } };
}
