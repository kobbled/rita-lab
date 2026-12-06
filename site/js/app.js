// RiTa Lab shell: hash router, sidebar, header status.
//   #/                     home
//   #/tools/word/<word>    word lookup (more tools in M6/M7)
//   #/workbench            RiScript grammar expander (full workbench in M5)
//   #/poems #/stories #/corpora   planned
//   #/library              favourites
import { h } from './lib/dom.js';
import { checkWordtools } from './lib/api.js';
import { releaseSeedBars } from './lib/seed.js';
import { registerTransforms } from './lib/transforms.js';
import * as home from './views/home.js';
import * as word from './views/word.js';
import * as workbench from './views/workbench.js';
import * as library from './views/library.js';
import { planned } from './views/planned.js';

RiTa.SILENCE_LTS = true; // don't log "Used LTS-rules" for every invented word
registerTransforms();    // .rhyme() .syn() .iamb() ... available in every grammar

// Sidebar. `todo` entries are shown greyed out as a roadmap.
const NAV = [
  { id: '', label: 'Home' },
  { head: 'Tools' },
  { id: 'tools/word', label: 'Word', sub: true },
  { todo: 'Rhymes, meter, sound', ms: 'M6', sub: true },
  { todo: 'Letter-to-sound, scansion', ms: 'M7', sub: true },
  { head: 'Write' },
  { id: 'workbench', label: 'Workbench' },
  { id: 'poems', label: 'Poems' },
  { id: 'stories', label: 'Stories' },
  { id: 'corpora', label: 'Corpora' },
  { head: 'Keep' },
  { id: 'library', label: 'Library' },
];

const ROUTES = {
  '': args => home.render(args),
  tools: ([tool = 'word', ...rest]) => (tool === 'word' ? word.render(rest) : planned('tools')),
  workbench: args => workbench.render(args),
  poems: () => planned('poems'),
  stories: () => planned('stories'),
  corpora: () => planned('corpora'),
  library: args => library.render(args),
};

function parse() {
  const parts = location.hash.replace(/^#\/?/, '').split('/').filter(Boolean).map(p => {
    try { return decodeURIComponent(p); } catch { return p; }
  });
  return { section: parts[0] || '', args: parts.slice(1) };
}

function renderNav(active) {
  document.getElementById('nav').replaceChildren(...NAV.map(n => {
    if (n.head) return h('div', { class: 'navhead' }, n.head);
    if (n.todo) return h('span', { class: `todo${n.sub ? ' sub' : ''}` }, n.todo, ' ', h('small', {}, `(${n.ms})`));
    const on = n.id === active || (n.id && active.startsWith(n.id + '/'));
    return h('a', { href: `#/${n.id}`, class: `${n.sub ? 'sub ' : ''}${on ? 'active' : ''}`, 'aria-current': on ? 'page' : null }, n.label);
  }));
}

let cleanup = null;
async function navigate() {
  const { section, args } = parse();
  const view = ROUTES[section] || (() => h('p', {}, 'Not found. ', h('a', { href: '#/' }, 'Home')));
  renderNav(section === 'tools' ? `tools/${args[0] || 'word'}` : section);

  if (typeof cleanup === 'function') cleanup();
  releaseSeedBars();
  const main = document.getElementById('view');
  let out;
  try {
    out = await view(args);
  } catch (e) {
    console.error(e);
    out = h('pre', { class: 'err' }, `This page failed to load:\n${e.stack || e}`);
  }
  const node = out?.el ?? out;
  cleanup = out?.cleanup ?? null;
  main.replaceChildren(node);
  if (out?.title) document.title = `${out.title} · RiTa Lab`;
  else document.title = 'RiTa Lab';
  out?.mounted?.();
  checkWordtools();
}

document.getElementById('ritaVersion').textContent = RiTa.VERSION;
window.addEventListener('hashchange', navigate);
checkWordtools(true);
navigate();
