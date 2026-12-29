// NPC cards (M12.2): somebody for the party to meet. Lock the lines you like, and re-roll the rest.
//   #/ttrpg/npc/<setting>
import { h, copyWithToast, download, route, toast } from '../lib/dom.js';
import { load, save } from '../lib/store.js';
import { isPinned, nextSeed, seedBar } from '../lib/seed.js';
import { outputPanel } from '../lib/output.js';
import { toMarkdown } from '../lib/markdown.js';
import { isFavourite, toggleFavourite } from '../lib/favourites.js';
import { nameLists } from '../lib/corpora.js';
import { sayButton, stop } from '../lib/speak.js';
import { gameIndex } from '../lib/tables.js';
import { mix } from '../gen/engine-story.js';
import { LINES, loadNpcs, npcText, writeCrowd, writeLine, writeNpc } from '../gen/npc.js';
import { field, options } from '../poems/shared.js';
import { tabs } from './tables.js';

const COUNTS = [[1, 'One, to work on'], [3, '3'], [5, '5'], [10, '10']];
const isCard = c => !!c && LINES.every(([id]) => typeof c[id]?.text === 'string');

export async function render([wanted] = []) {
  const { npcs } = await gameIndex();
  const o = { setting: npcs[0].id, style: '', count: 1, seed: 0, card: null, locks: [], rolls: {}, changed: false, ...load('ttrpg.npc', {}) };
  const keep = () => save('ttrpg.npc', o);
  if (wanted && !npcs.some(s => s.id === wanted)) return { title: 'NPCs', el: h('p', {}, `There’s no setting called “${wanted}”. `, h('a', { href: '#/ttrpg/npc' }, 'NPCs')) };
  const moved = wanted && wanted !== o.setting;
  if (wanted) o.setting = wanted;
  if (!npcs.some(s => s.id === o.setting)) o.setting = npcs[0].id;
  if (!wanted) history.replaceState(history.state, '', route('ttrpg', 'npc', o.setting));
  const people = (await nameLists()).filter(l => !/places|corporate/.test(l.id));
  if (!people.some(l => l.id === o.style)) o.style = '';
  let kit = await loadNpcs(o.setting, o.style);
  if (!isCard(o.card)) Object.assign(o, { card: null, locks: [] });
  o.locks = o.locks.filter(id => LINES.some(([x]) => x === id));

  const settingSel = h('select', {}, options(npcs.map(s => [s.id, s.title]), o.setting));
  settingSel.addEventListener('change', () => { location.hash = route('ttrpg', 'npc', settingSel.value); });
  const styleSel = h('select', {}, options([['', 'To suit the setting'], ...people.map(l => [l.id, l.name])], o.style));
  styleSel.addEventListener('change', async () => {
    o.style = styleSel.value;
    keep();
    kit = await loadNpcs(o.setting, o.style);
    if (o.count > 1) write();
    else if (o.locks.includes('name')) toast('The name is locked. Unlock it to change it');
    else reroll('name');
  });
  const countSel = h('select', {}, options(COUNTS, o.count));
  countSel.addEventListener('change', () => { o.count = Number(countSel.value); keep(); if (o.count > 1) write(); else if (o.card) paint(); else write(); });
  const go = h('button', { type: 'button', onclick: () => write() });
  const out = outputPanel({ generator: 'NPC' });
  const page = h('div');

  /** A new person round the locked lines, or a handful of new people. */
  function write() {
    const seed = nextSeed();
    if (o.count > 1) {
      const crowd = writeCrowd(kit, seed, o.count);
      const was = o.locks.length;
      out.show(crowd.map(c => npcText(c.card)), {
        seed, seeds: crowd.map(c => c.seed), params: { setting: o.setting, ...(o.style ? { names: o.style } : {}) },
        extras: crowd.map(({ seed: own, card: c }) => h('button', { type: 'button', class: 'linkish', 'aria-label': `Work on ${c.name.text}`, onclick: () => {
          Object.assign(o, { card: c, seed: own, count: 1, locks: [], rolls: {}, changed: false });
          countSel.value = 1;
          if (was) toast('The card you were working on, and its locks, have been replaced');
          paint('npc-name-roll');
        } }, 'Work on this one')),
      });
      page.replaceChildren(out.el);
      go.textContent = 'New people';
      return;
    }
    const was = o.card && npcText(o.card);
    const fresh = writeNpc(kit, seed);
    o.card = Object.fromEntries(LINES.map(([id]) => [id, o.locks.includes(id) && o.card ? o.card[id] : fresh[id]]));
    Object.assign(o, { seed, rolls: {}, changed: o.locks.length > 0 });
    paint();
    if (isPinned() && npcText(o.card) === was) toast('The seed is pinned, so it’s the same person. Unpin it, or press New seed');
  }

  function reroll(id) {
    const was = o.card[id].text;
    let n = o.rolls[id] || 0, line;
    do line = writeLine(kit, id, mix(o.seed, `${id} ${++n}`)); while (line.text === was && n < (o.rolls[id] || 0) + 12);
    o.rolls = { ...o.rolls, [id]: n };
    o.card = { ...o.card, [id]: line };
    o.changed = true;
    paint(`npc-${id}-roll`);
  }

  function lock(id) {
    o.locks = o.locks.includes(id) ? o.locks.filter(x => x !== id) : [...o.locks, id];
    paint(`npc-${id}-lock`);
  }

  function paint(focus) {
    keep();
    const { card } = o;
    const text = npcText(card);
    const params = { setting: o.setting, ...(o.style ? { names: o.style } : {}), ...(o.changed ? { note: 'changed line by line, so the seed alone won’t bring it back' } : {}) };
    const markdown = () => toMarkdown([{ text }], { generator: 'NPC', seed: o.seed, params });
    const star = h('button', { type: 'button', class: 'icon' });
    const paintStar = () => {
      const on = isFavourite(text, o.seed);
      star.textContent = on ? '★' : '☆';
      star.classList.toggle('starred', on);
      star.title = on ? 'Remove from favourites' : 'Add to favourites';
      star.setAttribute('aria-label', star.title);
    };
    star.addEventListener('click', () => { toast(toggleFavourite({ text, seed: o.seed, generator: 'NPC' }) ? 'Added to favourites' : 'Removed from favourites'); paintStar(); });
    paintStar();
    go.textContent = o.locks.length === LINES.length ? 'All locked' : o.locks.length ? 'Re-roll the rest' : 'New person';
    go.disabled = o.locks.length === LINES.length;
    page.replaceChildren(h('section', { class: 'card', 'aria-label': card.name.text },
      h('div', { class: 'output-head' },
        h('span', { class: 'meta' }, `Seed ${o.seed}${o.changed ? ', changed since' : ''}${o.locks.length ? ` · ${o.locks.length} locked` : ''}`),
        h('button', { type: 'button', class: 'ghost', onclick: () => copyWithToast(markdown(), 'Copied as Markdown') }, 'Copy as Markdown'),
        h('button', { type: 'button', class: 'linkish', title: 'Download as Markdown', onclick: () => download(`npc-${o.seed}.md`, markdown()) }, '.md'),
        star),
      LINES.map(([id, label]) => {
        const on = o.locks.includes(id);
        return h('div', { class: `npcline${id === 'name' ? ' first' : ''}${on ? ' kept' : ''}` },
          h('span', { class: 'what' }, label),
          h('span', { class: 'said' }, card[id].text, card[id].way ? [' ', h('a', { class: 'small', href: route('stories', 'voice', card[id].way, card.name.text) }, 'Hear them talk')] : null),
          h('span', { class: 'acts' },
            id === 'name' ? sayButton(card.name.text, '🔊') : null,
            h('button', { type: 'button', class: `icon${on ? ' locked' : ''}`, id: `npc-${id}-lock`, 'aria-pressed': String(on), 'aria-label': `Lock ${label}`, title: on ? 'Locked: click to let it change' : 'Lock: keep this line', onclick: () => lock(id) }, on ? '🔒' : '🔓'),
            h('button', { type: 'button', class: 'icon', id: `npc-${id}-roll`, disabled: on, 'aria-label': `Re-roll ${label}`, title: 'Re-roll this line', onclick: () => reroll(id) }, '🎲')));
      })));
    if (focus) document.getElementById(focus)?.focus();
  }

  const seeds = seedBar({ onRun: write });
  // a card that was being worked on is still there; one from another setting only keeps its locked lines
  if (o.count > 1 || !o.card || moved) write(); else paint();

  return {
    title: 'NPCs',
    cleanup: stop,
    el: h('div', {},
      h('h1', {}, 'NPCs'),
      h('p', { class: 'lede' }, 'Somebody for the party to meet. Lock the lines you like, and re-roll the rest.'),
      tabs('npc'),
      h('section', { class: 'card' },
        h('div', { class: 'fields' }, field('Setting', settingSel), field('First names', styleSel), field('How many', countSel)),
        h('div', { class: 'row' }, go, seeds.el)),
      page,
      h('p', { class: 'small muted' }, 'The lines come from the ', h('a', { href: route('ttrpg', 'tables', 'people') }, 'People tables'), '. You can roll on those, or copy them for your notes.')),
  };
}
