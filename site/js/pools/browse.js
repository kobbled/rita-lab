// Word pools (M9.7): every list by theme, with counts per part of speech and random samples.
import { h, route } from '../lib/dom.js';
import { load, save } from '../lib/store.js';
import { POS, allPools, isChanged, refreshPools, wordsOf } from '../lib/pools.js';
import { count, posName, posSelect, sample } from './shared.js';

const SHOWN = 8;

export function render([wanted]) {
  const pills = h('div', { class: 'row presets' });
  const body = h('div', {}, h('p', { class: 'empty' }, 'Loading…'));
  let pos = load('pools.pos', ''), alive = true;
  refreshPools();

  async function paint() {
    const { themes, pools, serverOk } = await allPools();
    if (!alive) return;
    if (!pools.length) { body.replaceChildren(h('p', { class: 'err' }, 'The word lists didn’t load. Reload the page to try again.')); return; }
    const own = pools.filter(p => p.own);
    const tabs = [{ id: 'mine', title: 'Yours', note: 'Lists you made in the pool builder.', lists: own },
      ...themes.map(t => ({ ...t, lists: pools.filter(p => p.theme === t.id) }))];
    const id = [wanted, load('pools.theme', ''), 'nature'].find(x => tabs.some(t => t.id === x)) || tabs[1].id;
    const tab = tabs.find(t => t.id === id);
    save('pools.theme', id);
    pills.replaceChildren(...tabs.map(t => h('a', { class: `pill${t.id === id ? ' on' : ''}`, href: route('pools', 'theme', t.id), 'aria-current': t.id === id ? 'page' : null }, t.title, h('small', {}, ` ${t.lists.length}`))));

    const lists = await Promise.all(tab.lists.map(async p => {
      try { return { ...p, words: await wordsOf(p.file) }; } catch (e) { return { ...p, words: [], error: e.message }; }
    }));
    if (!alive) return;

    const totals = Object.keys(POS).map(k => {
      const mine = lists.filter(p => p.pos === k);
      return mine.length ? { k, lists: mine.length, words: new Set(mine.flatMap(p => p.words)).size } : null;
    }).filter(Boolean);
    const rows = h('div');
    const paintRows = () => {
      const shown = lists.filter(p => !pos || p.pos === pos);
      rows.replaceChildren(...(shown.length ? shown.map(p => h('div', { class: 'poolrow' },
        h('div', { class: 'row' },
          h('a', { href: route('pools', 'list', p.file) }, h('strong', {}, p.title)),
          h('span', { class: 'tag' }, posName(p.pos)),
          h('span', { class: 'small muted' }, count(p.words.length)),
          isChanged(p) ? h('span', { class: 'tag mine', title: `${p.doc.removed.length} removed, ${p.doc.added.length} added` }, 'changed') : null,
          p.localOnly ? h('span', { class: 'tag guess' }, 'this browser only') : null),
        p.error ? h('div', { class: 'small err' }, p.error) : h('div', { class: 'sample' }, sample(p.words, SHOWN).join(' · ')))) : [h('p', { class: 'empty' }, `No ${posName(pos)} here.`)]));
    };
    paintRows();

    const empty = h('p', { class: 'empty' }, 'You haven’t made any lists yet. ', h('a', { href: '#/pools/build' }, 'Build one'), '.');
    body.replaceChildren(
      h('p', { class: 'muted flush' }, tab.note),
      ...(lists.length ? [
        h('p', { class: 'small' }, totals.map((t, i) => [i ? ' · ' : '', h('strong', {}, t.words.toLocaleString('en-CA')), ` ${posName(t.k)} in ${count(t.lists, 'list')}`])),
        h('div', { class: 'row filters' }, posSelect(pos, v => { pos = v; save('pools.pos', v); paintRows(); }, 'Any part of speech'),
          h('button', { type: 'button', class: 'ghost', onclick: paintRows }, '🎲 New samples')),
        h('section', { class: 'card' }, rows),
        id === 'mine' ? '' : h('p', { class: 'small muted' }, 'In a grammar, ', h('code', {}, `thing: @${id}:${totals[0].k}`), ` uses all the ${posName(totals[0].k)} in this theme at once.`),
      ] : [h('section', { class: 'card' }, empty)]),
      serverOk ? '' : h('p', { class: 'small muted' }, 'wikipi is unreachable, so lists and changes from other devices may be missing.'));
  }
  paint().catch(e => body.replaceChildren(h('p', { class: 'err' }, e.message)));

  return {
    title: 'Word pools',
    cleanup: () => { alive = false; },
    el: h('div', {},
      h('h1', {}, 'Word pools'),
      h('p', { class: 'lede' }, 'Word lists that give a poem or story its flavour. Open one to check it, remove words that don’t fit, or add your own. ', h('a', { href: '#/pools/build' }, 'Build a new list')),
      pills, body),
  };
}
