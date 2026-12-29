// Session sheets (M12.5): a page of prep from a kit's tables. Lock the parts you like, and re-roll the rest.
//   #/ttrpg/kit/<kit>
// sheetView() is the sheet itself: hooks.js uses it as well.
import { h, copyWithToast, download, route, toast } from '../lib/dom.js';
import { load, save } from '../lib/store.js';
import { isPinned, nextSeed, seedBar } from '../lib/seed.js';
import { toMarkdown } from '../lib/markdown.js';
import { isFavourite, toggleFavourite } from '../lib/favourites.js';
import { gameIndex } from '../lib/tables.js';
import { fitState } from '../gen/engine-table.js';
import { headingOf, heldFacts, linesOf, loadKit, lockSection, mendSheet, newSheet, rerollSection, sheetText } from '../gen/kit.js';
import { field, options } from '../poems/shared.js';
import { gateFields, tabs } from './tables.js';

export async function render([wanted] = []) {
  const { kits } = await gameIndex();
  if (wanted && !kits.some(k => k.id === wanted)) return { title: 'Session sheet', el: h('p', {}, `There’s no kit called “${wanted}”. `, h('a', { href: '#/ttrpg/kit' }, 'Session sheet')) };
  const last = load('ttrpg.kit', '');
  const id = wanted || (kits.some(k => k.id === last) ? last : kits[0].id);
  save('ttrpg.kit', id);
  if (!wanted) history.replaceState(history.state, '', route('ttrpg', 'kit', id));
  const kit = await loadKit(id);
  const sheet = sheetView(kit, { key: `ttrpg.kit.${id}`, generator: `Session sheet: ${kit.title}`, stem: `${id}-session` });
  const kitSel = h('select', {}, options(kits.map(k => [k.id, k.title]), id));
  kitSel.addEventListener('change', () => { location.hash = route('ttrpg', 'kit', kitSel.value); });

  return {
    title: `${kit.title} · Session sheet`,
    el: h('div', {},
      h('h1', {}, 'Session sheet'),
      h('p', { class: 'lede' }, 'A page of prep for one game. Lock the parts you like, and re-roll the rest round them.'),
      tabs('kit'),
      h('section', { class: 'card' },
        h('div', { class: 'fields' }, kits.length > 1 ? field('Kit', kitSel) : null, sheet.gates),
        h('p', { class: 'small muted' }, kit.about),
        h('div', { class: 'row' }, sheet.go, sheet.seeds)),
      sheet.page,
      h('p', { class: 'small muted' }, 'Everything here comes from the ', h('a', { href: route('ttrpg', 'tables', kit.tables) }, `${kit.set.title} dice tables`), ' and the ', h('a', { href: route('ttrpg', 'npc', kit.npcs) }, 'NPCs'), '. Look up a company’s name before you publish anything with it in.')),
  };
}

/**
 * A sheet to lock, re-roll and copy: { go, page, seeds, gates, renew }. key: where it's saved. stem: the file's name.
 * names(seed): the names to use, for a kit whose sections don't roll their own. renew() reads them again.
 */
export function sheetView(kit, { key, generator, stem, fresh = 'New sheet', names }) {
  const saved = load(key, null);
  let state = mendSheet(kit, saved);
  let rolls = state && Number.isInteger(saved.rolls) ? saved.rolls : 0; // re-rolls since the sheet was new
  let changed = !!state && !!saved.changed;
  // names in a locked part stay as they are
  const named = (s, seed) => {
    if (!names) return s;
    const own = names(seed);
    return { ...s, facts: { ...own, ...Object.fromEntries(heldFacts(s).filter(k => typeof s.facts[k] === 'string').map(k => [k, s.facts[k]])) } };
  };
  if (state) state = named({ ...state, facts: names ? { ...saved.facts } : state.facts }, state.seed);
  else {
    const seed = nextSeed();
    state = newSheet(kit, seed, named({ gates: fitState(kit.set), locks: {}, facts: {} }, seed));
  }

  const gates = gateFields(kit.set, () => state.gates, (k, v) => {
    state = { ...state, gates: { ...state.gates, [k]: v } };
    paint();
  });
  const go = h('button', { type: 'button', onclick: () => write() });
  const page = h('div');

  function write() {
    const was = sheetText(kit, state);
    const locked = Object.keys(state.locks).length;
    const seed = nextSeed();
    state = newSheet(kit, seed, named(state, seed));
    rolls = 0;
    changed = locked > 0;
    paint();
    if (isPinned() && was === sheetText(kit, state)) toast('The seed is pinned, so it’s the same sheet. Unpin it, or press New seed');
  }

  function reroll(section) {
    const read = s => linesOf(kit, s, section).map(l => l.text).join('\n');
    const was = read(state);
    for (let n = 0; n < 12; n++) {
      const next = rerollSection(kit, state, section.id, ++rolls);
      if (read(next) !== was || n === 11) { state = next; break; }
    }
    changed = true;
    paint(`kit-${section.id}-roll`);
  }

  function lock(section) {
    state = lockSection(kit, state, section.id);
    paint(`kit-${section.id}-lock`);
  }

  function paint(focus) {
    save(key, { ...state, rolls, changed });
    const locked = Object.keys(state.locks).length;
    const full = locked === kit.sections.length;
    go.textContent = full ? 'All locked' : locked ? 'Re-roll the rest' : fresh;
    go.disabled = full;
    const text = sheetText(kit, state);
    const params = { kit: kit.id, ...(names ? {} : state.gates), ...(changed ? { note: 'changed part by part, so the seed alone won’t bring it back' } : {}) };
    const markdown = () => toMarkdown([{ text }], { generator, seed: state.seed, params });
    const star = h('button', { type: 'button', class: 'icon' });
    const paintStar = () => {
      const on = isFavourite(text, state.seed);
      star.textContent = on ? '★' : '☆';
      star.classList.toggle('starred', on);
      star.title = on ? 'Remove from favourites' : 'Add to favourites';
      star.setAttribute('aria-label', star.title);
    };
    star.addEventListener('click', () => { toast(toggleFavourite({ text, seed: state.seed, generator }) ? 'Added to favourites' : 'Removed from favourites'); paintStar(); });
    paintStar();

    const held = new Set(Object.values(state.locks).flatMap(l => l.facts));
    page.replaceChildren(
      h('div', { class: 'output-head' },
        h('span', { class: 'meta' }, `Seed ${state.seed}${changed ? ', changed since' : ''}${locked ? ` · ${locked} locked` : ''}`),
        h('button', { type: 'button', class: 'ghost', onclick: () => copyWithToast(markdown(), 'Copied as Markdown') }, 'Copy as Markdown'),
        h('button', { type: 'button', class: 'linkish', title: 'Download as Markdown', onclick: () => download(`${stem}-${state.seed}.md`, markdown()) }, '.md'),
        star),
      h('div', { class: 'storytitle' }, h('h2', {}, headingOf(kit, state))),
      h('div', { class: 'sheet' }, kit.sections.map(s => {
        const on = !!state.locks[s.id];
        const lines = linesOf(kit, state, s);
        const name = lines.find(l => l.label === 'Name')?.text;
        return h('section', { class: `card${on ? ' kept' : ''}`, 'aria-label': s.title },
          h('div', { class: 'cardhead' }, h('h2', {}, s.title),
            h('button', { type: 'button', class: `icon${on ? ' locked' : ''}`, id: `kit-${s.id}-lock`, 'aria-pressed': String(on), 'aria-label': `Lock ${s.title}`, title: on ? 'Locked: click to let it change' : 'Lock: keep this part', onclick: () => lock(s) }, on ? '🔒' : '🔓'),
            h('button', { type: 'button', class: 'icon', id: `kit-${s.id}-roll`, disabled: on, 'aria-label': `Re-roll ${s.title}`, title: 'Re-roll this part', onclick: () => reroll(s) }, '🎲')),
          s.note ? h('p', { class: 'small muted cardnote' }, s.note) : null,
          h('dl', { class: 'kv' }, lines.map(l => [h('dt', {}, l.label), h('dd', {}, l.text, l.way ? [' ', h('a', { class: 'small', href: route('stories', 'voice', l.way, name) }, 'Hear them talk')] : null)])),
          !on && (s.facts || []).some(f => held.has(f)) ? h('p', { class: 'small muted cardnote' }, 'A locked part uses a name from here, so that name stays.') : null);
      })));
    if (focus) document.getElementById(focus)?.focus();
  }

  const seeds = seedBar({ onRun: write });
  paint();
  return { go, page, seeds: seeds.el, gates: gates.els, renew: () => { state = named(state, state.seed); paint(); } };
}
