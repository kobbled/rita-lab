// Rumors, hooks and complications (M12.3), with the names from your session sheet.
//   #/ttrpg/hooks/<kit>
import { h, route } from '../lib/dom.js';
import { load, save } from '../lib/store.js';
import { gameIndex } from '../lib/tables.js';
import { loadKit, mendSheet, newSheet } from '../gen/kit.js';
import { field, options } from '../poems/shared.js';
import { sheetView } from './kit.js';
import { tabs } from './tables.js';

// the tables are in every kit's own set, under the same names
const SECTIONS = [
  { id: 'rumors', title: 'Rumors', note: 'The party hears the first line of each. The second is for you.', lines: [1, 2, 3, 4].flatMap(() => [['They say', '{Rumor}'], ['In truth', '{Rumor truth}']]) },
  { id: 'hooks', title: 'Hooks', note: 'Ways in, for one of the party or for all of them.', lines: [['One way in', '{Hook}'], ['Another', '{Hook}'], ['Or', '{Hook}']] },
  { id: 'twists', title: 'Complications', note: 'For the middle of the game, whichever way it’s going.', lines: ['If it’s slow', 'If they’re winning', 'If they’re stuck'].map(t => [t, `{${t}}`]) },
];

export async function render([wanted] = []) {
  const { kits } = await gameIndex();
  if (wanted && !kits.some(k => k.id === wanted)) return { title: 'Rumors & hooks', el: h('p', {}, `There’s no kit called “${wanted}”. `, h('a', { href: '#/ttrpg/hooks' }, 'Rumors & hooks')) };
  const o = { kit: load('ttrpg.kit', ''), mine: true, ...load('ttrpg.hooks', {}) };
  const id = wanted || (kits.some(k => k.id === o.kit) ? o.kit : kits[0].id);
  o.kit = id;
  save('ttrpg.hooks', o);
  if (!wanted) history.replaceState(null, '', route('ttrpg', 'hooks', id));
  const whole = await loadKit(id);
  const kit = { ...whole, heading: whole.talk, sections: SECTIONS };
  const mine = () => mendSheet(whole, load(`ttrpg.kit.${id}`, null))?.facts;
  const has = !!mine();
  const names = seed => (o.mine && mine()) || newSheet(whole, seed).facts;
  const sheet = sheetView(kit, { key: `ttrpg.hooks.${id}`, generator: `Rumors and hooks: ${kit.title}`, stem: `${id}-hooks`, fresh: 'New rumors and hooks', names });

  const kitSel = h('select', {}, options(kits.map(k => [k.id, k.title]), id));
  kitSel.addEventListener('change', () => { location.hash = route('ttrpg', 'hooks', kitSel.value); });
  const box = h('input', { type: 'checkbox', checked: o.mine && has, disabled: !has });
  box.addEventListener('change', () => { o.mine = box.checked; save('ttrpg.hooks', o); sheet.renew(); });

  return {
    title: `${kit.title} · Rumors & hooks`,
    el: h('div', {},
      h('h1', {}, 'Rumors & hooks'),
      h('p', { class: 'lede' }, 'What people are saying, ways into the story, and something for when it slows down, goes too well or gets stuck.'),
      tabs('hooks'),
      h('section', { class: 'card' },
        h('div', { class: 'fields' }, field('Kit', kitSel)),
        h('label', { class: 'check' }, box, ' Use the names on my ', h('a', { href: route('ttrpg', 'kit', id) }, `${kit.title} session sheet`), has ? null : ' (there isn’t one yet)'),
        h('div', { class: 'row' }, sheet.go, sheet.seeds)),
      sheet.page,
      h('p', { class: 'small muted' }, 'These are Rumor, Hook and the “If…” tables in the ', h('a', { href: route('ttrpg', 'tables', kit.tables, 'rumor') }, `${kit.set.title} dice tables`), '. For something to solve, see ', h('a', { href: '#/ttrpg/clues' }, 'Three clues'), '.')),
  };
}
