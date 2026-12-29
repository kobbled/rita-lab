// Library (M13.2): everything you've saved, to search, tag and take away. The list is made in lib/shelf.js.
import { h, copyWithToast, download, today, toast } from '../lib/dom.js';
import { load, save } from '../lib/store.js';
import { toMarkdown } from '../lib/markdown.js';
import { KINDS, drop, find, loadShelf, readTags, setTags, share, tagCounts } from '../lib/shelf.js';
import { field, options } from '../poems/shared.js';

const PAGE = 40; // shown at a time
const ONE = { result: 'result', grammar: 'grammar', pool: 'word list', table: 'dice tables' };
const many = (n, one) => `${n.toLocaleString('en')} ${one}${n === 1 ? '' : 's'}`;

export async function render() {
  const o = { kind: '', sort: 'new', ...load('library.view', {}) };
  if (!KINDS.some(([k]) => k === o.kind)) o.kind = '';
  if (!['new', 'name'].includes(o.sort)) o.sort = 'new';
  const keep = () => save('library.view', o);
  let shelf = await loadShelf();
  let query = '', tags = [], shown = PAGE, editing = '';

  const search = h('input', { type: 'search', placeholder: 'moon, “in quotes”, #tag', autocomplete: 'off', enterkeyhint: 'search' });
  let timer;
  search.addEventListener('input', () => { clearTimeout(timer); timer = setTimeout(() => { query = search.value; shown = PAGE; paint(); }, 150); });
  const sortSel = h('select', {}, options([['new', 'Newest first'], ['name', 'By name']], o.sort));
  sortSel.addEventListener('change', () => { o.sort = sortSel.value; keep(); paint(); });
  const kinds = h('div', { class: 'row', role: 'group', 'aria-label': 'Kind' });
  const tagRow = h('div', { class: 'row', role: 'group', 'aria-label': 'Tags' });
  const head = h('div', { class: 'output-head' });
  const list = h('div');
  const status = h('p', { class: 'small muted' });
  const known = h('datalist', { id: 'library-tags' });

  async function reload(focus) {
    shelf = await loadShelf();
    paint(focus);
  }

  const asResult = x => ({ text: x.text, seed: (x.fav || x.doc).seed, generator: x.by, fixed: (x.fav || x.doc).fixed });
  const markdown = x => { const r = asResult(x); return toMarkdown([r], { generator: x.by, seed: r.seed, params: x.tags.length ? { tags: x.tags } : {} }); };

  function where(x) {
    if (x.there) return x.here ? 'on wikipi and in this browser' : 'on wikipi';
    return x.there === null && x.doc ? 'in this browser; wikipi can’t be reached' : 'this browser only';
  }

  function tagEditor(x) {
    const box = h('input', { type: 'text', value: x.tags.join(', '), 'aria-label': `Tags for ${x.title}`, placeholder: 'sea, first-draft', list: 'library-tags', autocapitalize: 'off' });
    const store = async () => {
      const next = readTags(box.value);
      editing = '';
      try {
        const got = await setTags(x, next);
        if (got === false) toast('Kept in this browser. wikipi can’t be reached, so other devices won’t see it yet');
      } catch (e) { toast(`Couldn’t save the tags: ${e.message}`); }
      await reload(`tag ${x.key}`);
    };
    box.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); store(); } if (e.key === 'Escape') { editing = ''; paint(`tag ${x.key}`); } });
    return h('div', { class: 'row tagedit' }, box, h('button', { type: 'button', onclick: store }, 'Save tags'), h('button', { type: 'button', class: 'linkish', onclick: () => { editing = ''; paint(`tag ${x.key}`); } }, 'Cancel'), h('span', { class: 'small muted' }, 'Commas between tags'));
  }

  function card(x) {
    const text = x.kind === 'result' ? x.text : '';
    const long = text.split('\n').length > 9 || text.length > 700;
    const pre = text ? h('pre', { class: long ? 'short' : '' }, text) : null;
    const f = x.fav || x.doc;
    return h('article', { class: 'result saved', 'aria-label': x.title },
      pre || h('div', { class: 'savedname' }, h('a', { href: x.href }, x.title)),
      long ? h('button', { type: 'button', class: 'linkish', 'aria-expanded': 'false', onclick: e => { const open = pre.classList.toggle('short') === false; e.target.textContent = open ? 'Show less' : 'Show it all'; e.target.setAttribute('aria-expanded', String(open)); } }, 'Show it all') : null,
      h('div', { class: 'meta' }, [x.kind === 'result' ? x.by || 'result' : ONE[x.kind], x.kind === 'pool' ? x.by : null, x.kind === 'result' && f.seed != null ? `seed ${f.seed}` : null, x.when ? new Date(x.when).toLocaleDateString('en-CA') : null, where(x)].filter(Boolean).join(' · ')),
      editing === x.key ? tagEditor(x) : h('div', { class: 'actions' },
        h('span', { class: 'chips' }, x.tags.map(t => h('button', { type: 'button', class: 'word', title: `Show everything tagged ${t}`, onclick: () => { if (!tags.includes(t)) tags = [...tags, t]; shown = PAGE; paint(); } }, `#${t}`)),
          h('button', { type: 'button', class: 'linkish', 'data-key': `tag ${x.key}`, onclick: () => { editing = x.key; paint(); list.querySelector('.tagedit input').focus(); } }, x.tags.length ? 'Edit tags' : 'Add tags')),
        x.kind !== 'result' ? null : [
          x.there === false ? h('button', { type: 'button', class: 'linkish', 'data-key': `share ${x.key}`, title: 'Put a copy on wikipi, for your other devices', onclick: async () => { toast(await share(x) ? 'On wikipi now, for every device' : 'wikipi didn’t take it. It’s still in this browser'); reload(`tag ${x.key}`); } }, 'Put on wikipi') : null,
          h('button', { class: 'icon', type: 'button', title: 'Copy', 'aria-label': 'Copy', onclick: () => copyWithToast(x.text) }, '⧉'),
          h('button', { class: 'icon', type: 'button', title: 'Copy as Markdown', 'aria-label': 'Copy as Markdown', onclick: () => copyWithToast(markdown(x), 'Copied as Markdown') }, 'MD'),
          h('button', { class: 'icon', type: 'button', title: 'Delete', 'aria-label': `Delete ${x.title}`, onclick: async () => {
            if ((x.doc || x.tags.length) && !confirm(`Delete “${x.title}” from ${!x.doc || x.there === false ? 'this browser' : 'this browser and from wikipi, for every device'}?`)) return;
            toast(await drop(x) ? 'Deleted' : 'Deleted here. wikipi can’t be reached, so it may come back');
            reload();
          } }, '✕')]));
  }

  function paint(focus) {
    const all = shelf.items;
    const base = find(all, { query, tags, sort: o.sort });
    const hits = o.kind ? base.filter(x => x.kind === o.kind) : base;
    kinds.replaceChildren(...[['', 'Everything'], ...KINDS].map(([k, label]) => h('button', { type: 'button', class: `pill${o.kind === k ? ' on' : ''}`, 'aria-pressed': String(o.kind === k), onclick: () => { o.kind = k; shown = PAGE; keep(); paint(); } }, `${label} (${k ? base.filter(x => x.kind === k).length : base.length})`)));
    const counts = tagCounts(all), here = new Map(tagCounts(hits));
    // tags that would leave nothing aren't offered, but the ones that are on can always be taken off
    const offer = counts.filter(([t]) => tags.includes(t) || here.has(t)).slice(0, 30);
    for (const t of tags) if (!offer.some(([x]) => x === t)) offer.unshift([t, 0]);
    tagRow.replaceChildren(...offer.map(([t]) => h('button', { type: 'button', class: `pill${tags.includes(t) ? ' on' : ''}`, 'aria-pressed': String(tags.includes(t)), onclick: () => { tags = tags.includes(t) ? tags.filter(x => x !== t) : [...tags, t]; shown = PAGE; paint(); } }, `#${t} (${here.get(t) || 0})`)));
    known.replaceChildren(...counts.map(([t]) => h('option', { value: t })));

    const results = hits.filter(x => x.kind === 'result');
    const favs = all.filter(x => x.fav);
    head.replaceChildren(...[
      h('span', { class: 'meta', role: 'status' }, hits.length === all.length ? `${hits.length} saved` : `${hits.length} of ${all.length}`),
      query || tags.length || o.kind ? h('button', { type: 'button', class: 'linkish', onclick: () => { query = search.value = ''; tags = []; o.kind = ''; shown = PAGE; keep(); paint(); } }, 'Show everything') : null,
      results.length ? h('button', { type: 'button', class: 'ghost', onclick: () => download(`rita-lab-results-${today()}.md`, toMarkdown(results.map(asResult), { generator: 'library export', params: tags.length ? { tags } : {} })) }, `Download ${many(results.length, 'result')} .md`) : null,
      o.kind === 'result' && !query && !tags.length && favs.length ? h('button', { type: 'button', class: 'linkish', onclick: () => {
        const only = favs.filter(x => !x.doc).length;
        if (!confirm(`Delete all ${many(favs.length, 'starred result')} from this browser?${only < favs.length ? ' The ones on wikipi stay there.' : ''}${only ? ` ${only} ${only === 1 ? 'is' : 'are'} only here, and can’t be brought back.` : ''}`)) return;
        for (const x of favs) drop({ fav: x.fav });
        reload();
      } }, 'Clear this browser') : null,
    ].filter(Boolean));
    status.textContent = [shelf.serverOk ? '' : 'wikipi can’t be reached, so this is only what’s saved in this browser.', shelf.missing.length ? `Some ${shelf.missing.map(k => KINDS.find(([x]) => x === k)[1].toLowerCase()).join(' and ')} couldn’t be read.` : ''].filter(Boolean).join(' ');
    status.hidden = !status.textContent;
    list.replaceChildren(...(hits.length ? [...hits.slice(0, shown).map(card), hits.length > shown ? h('button', { type: 'button', class: 'ghost', onclick: () => { shown += PAGE; paint(); } }, `Show ${Math.min(PAGE, hits.length - shown)} more`) : null].filter(Boolean)
      : [h('p', { class: 'empty' }, all.length ? 'Nothing matches. Try fewer words, or press “Show everything”.' : 'Nothing saved yet. Star a result (☆) anywhere in RiTa Lab, or save a grammar, a word list or a dice table.')]));
    if (focus) [...list.querySelectorAll('[data-key]')].find(b => b.dataset.key === focus)?.focus();
  }
  paint();

  return {
    title: 'Library',
    cleanup: () => clearTimeout(timer),
    el: h('div', {},
      h('h1', {}, 'Library'),
      h('p', { class: 'lede' }, 'Everything you’ve saved. Starred results stay in this browser until you put them on wikipi; grammars, word lists and dice tables are there already, for every device.'),
      h('section', { class: 'card' },
        h('div', { class: 'fields' }, field('Search', search), field('Order', sortSel)), kinds, tagRow),
      status, h('section', { class: 'card', 'aria-label': 'Saved' }, head, list), known,
      h('p', { class: 'small muted' }, 'Texts you’ve added are on the ', h('a', { href: '#/corpora/texts' }, 'Texts'), ' page. To change or delete a grammar, a word list or a dice table, open it.')),
  };
}
