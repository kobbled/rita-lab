// Help (M13.6): what each tool does, with an example. The words are in js/help.js.
//   #/help   all of them, to search      #/help/<tool's address>   one
// addButton() puts the same help on the tool's own page, so reading it doesn't lose what's there.
import { h } from '../lib/dom.js';
import { unpack } from '../golden/compare.js';
import { BASICS, GROUPS, HELP } from '../help.js';

/** Help text with its `code` and [links](#/address). */
export const rich = text => text.split(/(`[^`]+`|\[[^\]]+\]\(#[^)]+\))/).map(part => {
  if (part[0] === '`') return h('code', {}, part.slice(1, -1));
  const link = /^\[([^\]]+)\]\((#[^)]+)\)$/.exec(part);
  return link ? h('a', { href: link[2] }, link[1]) : part;
});

let golden = null;
/** What the golden tests expect: { case: text }. */
const goldens = () => (golden ??= fetch('golden/expected.json').then(r => { if (!r.ok) throw new Error(); return r.json(); }).then(unpack).catch(e => { golden = null; throw e; }));

/** The lines of a golden result that an example shows. */
export const taken = (text, { from = 1, take = 99 }) => text.split('\n').slice(from - 1, from - 1 + take).join('\n').trim();

function exampleNode(ex) {
  const out = ex.golden ? h('pre', {}, '…') : null;
  if (out) goldens().then(all => { out.textContent = taken(all[ex.golden], ex); }).catch(() => { out.textContent = 'The example didn’t load.'; });
  return h('div', { class: 'example' },
    h('div', { class: 'small muted' }, 'For example'),
    h('pre', { class: 'ask' }, ex.ask),
    out || (ex.say ? h('p', {}, ex.say) : h('p', {}, ex.get.join(', '))));
}

const body = (item, here) => [
  h('p', {}, rich(item.text)),
  item.needs ? h('p', { class: 'small muted' }, item.needs) : null,
  exampleNode(item.example),
  here ? null : h('p', {}, h('a', { href: item.example.open }, `Open ${item.title}`)),
];

/** A Help button on a tool's page, that opens its help under the title. */
export function addButton(page, id) {
  const item = Object.hasOwn(HELP, id) ? HELP[id] : null;
  // a word list draws its title later, and again after each change, so there it goes by the line above
  const title = item && page.tagName === 'DIV' && (page.querySelector('h1') || page.firstElementChild);
  if (!title) return;
  const panel = h('section', { class: 'card helpbox', id: 'helpbox', 'aria-label': `Help: ${item.title}`, hidden: true });
  const button = h('button', { type: 'button', class: 'ghost helpbutton', 'aria-expanded': 'false', 'aria-controls': 'helpbox', onclick: () => {
    if (!panel.children.length) panel.append(...body(item, true).filter(Boolean), h('p', { class: 'small' }, h('a', { href: '#/help' }, 'Help for everything')));
    panel.hidden = !panel.hidden;
    button.setAttribute('aria-expanded', String(!panel.hidden));
  } }, 'Help');
  title.before(button);
  title.after(panel);
}

const plain = s => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');

export function render(args = []) {
  const id = args.join('/');
  if (id) {
    if (!Object.hasOwn(HELP, id)) return { title: 'Help', el: h('p', {}, `There’s no help for “${id}”. `, h('a', { href: '#/help' }, 'All the help')) };
    return { title: `Help: ${HELP[id].title}`, el: h('div', {}, h('p', { class: 'small' }, h('a', { href: '#/help' }, '← Help')), h('h1', {}, HELP[id].title), h('section', { class: 'card helpbox' }, body(HELP[id]))) };
  }

  const all = Object.values(HELP).map(item => ({ item, words: plain(`${item.title} ${item.text} ${item.needs || ''}`) }));
  const search = h('input', { type: 'search', placeholder: 'rhyme, names, Obsidian…', autocomplete: 'off', 'aria-label': 'Search the help' });
  const status = h('p', { class: 'small muted', role: 'status' });
  const list = h('div');
  const boxes = new Map(all.map(({ item }) => {
    const box = h('details', { class: 'card helpbox' }, h('summary', {}, item.title));
    box.addEventListener('toggle', () => { if (box.open && box.children.length === 1) box.append(...body(item).filter(Boolean)); });
    return [item, box];
  }));
  const paint = () => {
    const want = plain(search.value).split(/\s+/).filter(Boolean);
    const hits = new Set(all.filter(x => want.every(w => x.words.includes(w))).map(x => x.item));
    status.textContent = want.length ? (hits.size ? `${hits.size} of ${all.length}` : (want.length > 1 ? 'Nothing has all of those words. Try just one.' : 'Nothing about that.')) : '';
    list.replaceChildren(...GROUPS.flatMap(([name, about]) => {
      const some = [...hits].filter(x => x.group === name);
      return some.length ? [h('h2', {}, name), h('p', { class: 'small muted' }, about), ...some.map(x => boxes.get(x))] : [];
    }));
  };
  search.addEventListener('input', paint);
  paint();
  return {
    title: 'Help',
    el: h('div', {},
      h('h1', {}, 'Help'),
      h('p', { class: 'lede' }, 'What each tool does, with an example. The Help button on a tool’s own page opens the same thing.'),
      h('section', { class: 'card' }, h('h2', {}, 'On every page'), h('dl', { class: 'kv' }, BASICS.flatMap(([term, text]) => [h('dt', {}, term), h('dd', {}, rich(text))]))),
      h('div', { class: 'field' }, search), status, list),
  };
}
