// RiTa Lab shell: hash router, sidebar, header status.
//   #/                     home
//   #/tools/<tool>/<args>  search tools: word, rhymes, meaning, mosaic, meter, alliteration, palette, ladder, inflect,
//                         sound, scansion, fitter, doctor
//   #/workbench            RiScript workbench
//   #/corpora/<page>/<args>  texts, generate, next, concordance, names (M8)
//   #/pools/theme/<id>, #/pools/list/<list>, #/pools/build   word pools (M9)
//   #/poems/<mode>/<form>  poem generators (M10)
//   #/poems/lyric/<shape>  song lyrics (M10.10)
//   #/poems/visual/<layout>  poems set out as pictures (M10.8)
//   #/poems/erasure/<text>   a passage with most of its words covered (M10.8c)
//   #/poems/ekphrastic/<form>/<article>   poems about a picture you describe, or an artwork on Wikipedia (M10.9)
//   #/stories/<structure>/<genre>  a story as linked cards (M11)
//   #/stories/card/<type>/<genre>  several of one kind of card
//   #/stories/voice/<way of speaking>/<name>  how a character talks
//   #/ttrpg/tables/<set>/<table>   dice tables to roll on (M12)
//   #/ttrpg/edit/<set>             write your own
//   #/ttrpg/npc/<setting>          people to meet
//   #/ttrpg/kit/<kit>              a page of session prep
//   #/ttrpg/hooks/<kit>            rumors, hooks and complications
//   #/ttrpg/clues                  a mystery with three clues for each answer
//   #/ttrpg/prompts/<kit>          lines to say at the table
//   #/ttrpg/recap                  last session, from your notes
//   #/tests                golden tests: does every generator still write what it did? (M13.5)
//   #/help/<tool>          what a tool does, with an example (M13.6). Every page has a Help button too
//   #/library              everything you've saved, to search and tag
import { h } from './lib/dom.js';
import { checkWordtools } from './lib/api.js';
import { releaseSeedBars } from './lib/seed.js';
import { registerTransforms } from './lib/transforms.js';
import * as home from './views/home.js';
import * as place from './lib/place.js';
import * as help from './views/help.js';
import * as tests from './views/tests.js';
import * as word from './views/word.js';
import * as rhymes from './tools/rhymes.js';
import * as meaning from './tools/meaning.js';
import * as mosaic from './tools/mosaic.js';
import * as meter from './tools/meter.js';
import * as alliteration from './tools/alliteration.js';
import * as palette from './tools/palette.js';
import * as ladder from './tools/ladder.js';
import * as inflect from './tools/inflect.js';
import * as sound from './tools/sound.js';
import * as scansion from './tools/scansion.js';
import * as fitter from './tools/fitter.js';
import * as doctor from './tools/doctor.js';
import * as texts from './corpora/texts.js';
import * as generate from './corpora/generate.js';
import * as next from './corpora/next.js';
import * as concordance from './corpora/concordance.js';
import * as names from './corpora/names.js';
import * as poolBrowse from './pools/browse.js';
import * as poolList from './pools/list.js';
import * as poolBuild from './pools/build.js';
import * as poems from './poems/write.js';
import * as stories from './stories/write.js';
import * as tables from './ttrpg/tables.js';
import * as tableEdit from './ttrpg/edit.js';
import * as npc from './ttrpg/npc.js';
import * as kit from './ttrpg/kit.js';
import * as hooks from './ttrpg/hooks.js';
import * as clues from './ttrpg/clues.js';
import * as prompts from './ttrpg/prompts.js';
import * as recap from './ttrpg/recap.js';
import * as workbench from './views/workbench.js';
import * as library from './views/library.js';

RiTa.SILENCE_LTS = true; // don't log "Used LTS-rules" for every invented word
registerTransforms();    // .rhyme() .syn() .iamb() ... available in every grammar

const TOOLS = { word, rhymes, meaning, mosaic, meter, alliteration, palette, ladder, inflect, sound, scansion, fitter, doctor };
const TTRPG = { tables, edit: tableEdit, npc, kit, hooks, clues, prompts, recap };
const CORPORA = { texts, generate, next, concordance, names };

// Sidebar. `todo` entries are shown greyed out as a roadmap.
const NAV = [
  { id: '', label: 'Home' },
  { id: 'help', label: 'Help' },
  { head: 'Tools' },
  { id: 'tools/word', label: 'Word', sub: true },
  { id: 'tools/rhymes', label: 'Rhymes', sub: true },
  { id: 'tools/meaning', label: 'Rhymes that mean', sub: true },
  { id: 'tools/mosaic', label: 'Mosaic rhymes', sub: true },
  { id: 'tools/meter', label: 'Meter', sub: true },
  { id: 'tools/alliteration', label: 'Alliteration', sub: true },
  { id: 'tools/palette', label: 'Sound palette', sub: true },
  { id: 'tools/ladder', label: 'Word ladder', sub: true },
  { id: 'tools/inflect', label: 'Inflector', sub: true },
  { id: 'tools/sound', label: 'Pronunciation', sub: true },
  { id: 'tools/scansion', label: 'Scansion', sub: true },
  { id: 'tools/fitter', label: 'Lyric fitter', sub: true },
  { id: 'tools/doctor', label: 'Draft doctor', sub: true },
  { head: 'Write' },
  { id: 'workbench', label: 'Workbench' },
  { id: 'pools', label: 'Word pools' },
  { id: 'pools/build', label: 'Pool builder', sub: true },
  { id: 'poems', label: 'Poems' },
  { id: 'poems/lyric', label: 'Lyrics', sub: true },
  { id: 'poems/visual', label: 'Visual', sub: true },
  { id: 'poems/erasure', label: 'Erasure', sub: true },
  { id: 'poems/ekphrastic', label: 'Ekphrastic', sub: true },
  { id: 'stories', label: 'Stories' },
  { id: 'stories/voice', label: 'Voice lines', sub: true },
  { head: 'Play' },
  { id: 'ttrpg/tables', label: 'Dice tables', sub: true },
  { id: 'ttrpg/npc', label: 'NPCs', sub: true },
  { id: 'ttrpg/kit', label: 'Session sheet', sub: true },
  { id: 'ttrpg/hooks', label: 'Rumors & hooks', sub: true },
  { id: 'ttrpg/clues', label: 'Three clues', sub: true },
  { id: 'ttrpg/prompts', label: 'Roleplay prompts', sub: true },
  { id: 'ttrpg/recap', label: 'Session recap', sub: true },
  { head: 'Corpora' },
  { id: 'corpora/texts', label: 'Texts', sub: true },
  { id: 'corpora/generate', label: 'Generate', sub: true },
  { id: 'corpora/next', label: 'Next word', sub: true },
  { id: 'corpora/concordance', label: 'Concordance', sub: true },
  { id: 'corpora/names', label: 'Name forge', sub: true },
  { head: 'Keep' },
  { id: 'library', label: 'Library' },
];

const ROUTES = {
  '': args => home.render(args),
  tools: ([tool = 'word', ...rest]) => (Object.hasOwn(TOOLS, tool) ? TOOLS[tool].render(rest) : h('p', {}, 'No such tool. ', h('a', { href: '#/' }, 'Home'))),
  workbench: args => workbench.render(args),
  poems: args => poems.render(args),
  stories: args => stories.render(args),
  corpora: ([page = 'texts', ...rest]) => (Object.hasOwn(CORPORA, page) ? CORPORA[page].render(rest) : h('p', {}, 'No such page. ', h('a', { href: '#/corpora' }, 'Corpora'))),
  pools: ([page = 'theme', ...rest]) => {
    if (page === 'theme') return poolBrowse.render(rest);
    if (page === 'list') return poolList.render(rest);
    if (page === 'build') return poolBuild.render();
    if (page === 'edit') return poolBuild.render(['edit', ...rest]);
    return h('p', {}, 'No such page. ', h('a', { href: '#/pools' }, 'Word pools'));
  },
  ttrpg: ([page = 'tables', ...rest]) => (Object.hasOwn(TTRPG, page) ? TTRPG[page].render(rest) : h('p', {}, 'No such page. ', h('a', { href: '#/ttrpg/tables' }, 'Dice tables'))),
  tests: () => tests.render(),
  help: args => help.render(args),
  library: args => library.render(args),
};

function parse() {
  const parts = location.hash.replace(/^#\/?/, '').split('/').filter(Boolean).map(p => {
    try { return decodeURIComponent(p); } catch { return p; }
  });
  return { section: parts[0] || '', args: parts.slice(1) };
}

function renderNav(active) {
  const nav = document.getElementById('nav');
  const at = NAV.find(n => n.id === active);
  // on phones the list is behind this button (lab.css hides one or the other)
  const button = h('button', { type: 'button', class: 'menu', 'aria-expanded': 'false', 'aria-controls': 'navlist', onclick: () => openMenu(!nav.classList.contains('open')) },
    h('span', { 'aria-hidden': 'true' }, '☰'), h('span', {}, 'Menu'), h('span', { class: 'at' }, at?.label || ''));
  nav.classList.remove('open');
  nav.replaceChildren(button, h('div', { id: 'navlist', class: 'navlist' }, NAV.map(n => {
    if (n.head) return h('div', { class: 'navhead' }, n.head);
    if (n.todo) return h('span', { class: `todo${n.sub ? ' sub' : ''}` }, n.todo, ' ', h('small', {}, `(${n.ms})`));
    const on = n.id === active;
    // choosing the page you're on just closes the list
    return h('a', { href: `#/${n.id}`, class: `${n.sub ? 'sub ' : ''}${on ? 'active' : ''}`, 'aria-current': on ? 'page' : null, onclick: () => openMenu(false) }, n.label);
  })));
}

function openMenu(open) {
  const nav = document.getElementById('nav');
  nav.classList.toggle('open', open);
  nav.querySelector('.menu').setAttribute('aria-expanded', String(open));
  if (open) nav.querySelector('.active')?.scrollIntoView({ block: 'nearest' });
}
document.addEventListener('keydown', e => {
  const nav = document.getElementById('nav');
  if (e.key === 'Escape' && nav.classList.contains('open')) { openMenu(false); nav.querySelector('.menu').focus(); }
});
document.addEventListener('click', e => { if (!e.target.closest('#nav')) openMenu(false); });

/** The sidebar entry a page belongs to. */
function navId(section, args) {
  if (section === 'tools') return `tools/${args[0] || 'word'}`;
  if (section === 'corpora') return `corpora/${args[0] || 'texts'}`;
  if (section === 'pools' && ['build', 'edit'].includes(args[0])) return 'pools/build';
  if (section === 'poems' && ['lyric', 'visual', 'erasure', 'ekphrastic'].includes(args[0])) return `poems/${args[0]}`;
  if (section === 'ttrpg') return `ttrpg/${['npc', 'kit', 'hooks', 'clues', 'prompts', 'recap'].includes(args[0]) ? args[0] : 'tables'}`;
  if (section === 'stories' && args[0] === 'voice') return 'stories/voice';
  return section;
}

let cleanup = null;
async function navigate() {
  const { section, args } = parse();
  const view = ROUTES[section] || (() => h('p', {}, 'Not found. ', h('a', { href: '#/' }, 'Home')));
  const id = navId(section, args);
  place.leave();
  renderNav(id);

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
  help.addButton(node, section === 'ttrpg' && args[0] === 'edit' ? 'ttrpg/edit' : id);
  if (out?.title) document.title = `${out.title} · RiTa Lab`;
  else document.title = 'RiTa Lab';
  out?.mounted?.();
  place.arrive(id);
  checkWordtools();
}

document.getElementById('ritaVersion').textContent = RiTa.VERSION;
window.addEventListener('hashchange', navigate);
checkWordtools(true);
navigate();
