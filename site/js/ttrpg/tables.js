// Dice tables (M12.1): roll on a table, see what was rolled, and copy it to the vault as Markdown.
//   #/ttrpg/tables/<set>/<table>     #/ttrpg/edit/<set>   (edit.js)
import { h, copyWithToast, download, route, toast } from '../lib/dom.js';
import { load, save } from '../lib/store.js';
import { nextSeed, seedBar } from '../lib/seed.js';
import { outputPanel } from '../lib/output.js';
import { toMarkdown } from '../lib/markdown.js';
import { listSets, openSet, wordsFor } from '../lib/tables.js';
import { check, chances, fitState, gateKey, rangeText, reach, readRef, rollTable, tablesToMarkdown, trailText } from '../gen/engine-table.js';
import { numberField } from '../corpora/shared.js';
import { field, options } from '../poems/shared.js';

const COUNTS = [1, 3, 5, 10];
const percent = p => (p === 0 ? '–' : p < 0.01 ? '<1%' : `${Math.round(p * 100)}%`);
const slug = s => s.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'table';

export const tabs = at => h('div', { class: 'row', role: 'group', style: 'margin-bottom:12px', 'aria-label': 'Game table' },
  [['tables', 'Dice tables'], ['npc', 'NPCs'], ['kit', 'Session sheet'], ['hooks', 'Rumors & hooks'], ['clues', 'Three clues'], ['prompts', 'Prompts'], ['recap', 'Recap'], ['edit', 'Write your own']].map(([id, label]) => h('a', { class: `pill${id === at ? ' on' : ''}`, 'aria-current': id === at ? 'page' : null, href: route('ttrpg', id) }, label)));

/** A counter for each gate. state(): the gates now. onchange(gate, value). paint() shows the state again. */
export function gateFields(set, state, onchange) {
  const fields = set.gates.map(g => {
    const k = gateKey(g);
    const box = numberField(g.name, state()[k], g.min, g.max, v => onchange(k, v));
    const step = by => { box.value = Math.min(g.max, Math.max(g.min, state()[k] + by)); onchange(k, Number(box.value)); };
    const el = h('div', { class: 'field' }, h('span', {}, `${g.name} (${g.min}–${g.max})`), h('span', { class: 'pair stepper' },
      h('button', { type: 'button', class: 'ghost', 'aria-label': `${g.name} down`, onclick: () => step(-1) }, '−'), box,
      h('button', { type: 'button', class: 'ghost', 'aria-label': `${g.name} up`, onclick: () => step(1) }, '+')));
    return { k, box, el };
  });
  return { els: fields.map(f => f.el), paint: () => { for (const f of fields) f.box.value = state()[f.k]; } };
}

export async function render([wantedSet, wantedTable] = []) {
  const o = { set: '', table: {}, count: 1, gates: {}, ...load('ttrpg.tables', {}) };
  const keep = () => save('ttrpg.tables', o);
  const sets = await listSets();
  const lost = what => ({ title: 'Dice tables', el: h('div', {}, h('p', {}, `There’s no ${what}. `, h('a', { href: '#/ttrpg/tables' }, 'Dice tables'))) });
  if (wantedSet && !sets.some(s => s.id === wantedSet)) return lost('such set of tables in this browser or on wikipi');
  const id = wantedSet || (sets.some(s => s.id === o.set) ? o.set : sets.find(s => !s.own).id);
  const set = await openSet(id);
  if (!set) return lost('such set of tables in this browser or on wikipi');
  const { words, titles } = await wordsFor(set);
  const findTable = name => set.tables.find(t => slug(t.name) === name);
  if (wantedTable && set.tables.length && !findTable(wantedTable)) return lost(`table called “${wantedTable}” in this set`);
  const table = findTable(wantedTable) || findTable(o.table[id]) || set.tables[0];
  o.set = id;
  if (table) o.table = { ...o.table, [id]: slug(table.name) };
  keep();
  if (!wantedTable && table) history.replaceState(history.state, '', route('ttrpg', 'tables', id, slug(table.name)));

  // the gates are kept per set, like counters on the table
  let state = fitState(set, o.gates[id]);
  const saveState = () => { o.gates = { ...o.gates, [id]: state }; keep(); };

  const setSel = h('select', {}, [['Yours', sets.filter(s => s.own)], ['Ready-made', sets.filter(s => !s.own)]].map(([label, list]) => (list.length ? h('optgroup', { label }, options(list.map(s => [s.id, s.title]), id)) : null)));
  setSel.value = id;
  setSel.addEventListener('change', () => { location.hash = route('ttrpg', 'tables', setSel.value); });
  const tableSel = h('select', {}, options(set.tables.map(t => [slug(t.name), t.name]), table && slug(table.name)));
  tableSel.addEventListener('change', () => { location.hash = route('ttrpg', 'tables', id, tableSel.value); });
  const countSel = h('select', {}, options(COUNTS.map(n => [n, String(n)]), o.count));
  countSel.addEventListener('change', () => { o.count = Number(countSel.value); keep(); });

  const gates = gateFields(set, () => state, (k, v) => { state = { ...state, [k]: v }; saveState(); paintTable(); });
  const paintGates = gates.paint;

  const news = h('p', { class: 'small muted', 'aria-live': 'polite' });
  const out = outputPanel({ generator: `Table: ${table?.name}`, emptyText: 'Press Roll.' });
  let hits = new Set();

  function roll() {
    if (!table?.rows.length) return;
    const seed = nextSeed();
    const before = { ...state };
    const got = Array.from({ length: o.count }, (_, i) => rollTable(set, table, { seed: seed + i, state, words }));
    hits = new Set(got.map(g => g.trail[0]?.row));
    out.show(got.map(g => g.text), { seed, seeds: got.map((_, i) => seed + i), notes: got.map(g => trailText(g.trail)), params: { set: set.title, table: table.name, ...before } });
    // one roll changes the gates; a handful to choose from doesn't
    const changes = got.flatMap(g => g.changes);
    news.textContent = '';
    if (changes.length && o.count === 1) {
      const moved = set.gates.filter(g => got[0].state[gateKey(g)] !== before[gateKey(g)]);
      state = got[0].state;
      saveState();
      paintGates();
      news.textContent = moved.length ? `${moved.map(g => `${g.name} is now ${state[gateKey(g)]}`).join(', ')}.` : '';
    } else if (changes.length) news.textContent = 'Some of these change a gate. That only happens by itself when you roll one: set it by hand for the one you use.';
    paintTable();
  }

  // ---------- the table itself ----------
  const view = h('div');
  /** A row's text, with links to the tables it leads to. */
  function rowText(text) {
    const parts = [];
    let from = 0;
    for (const m of text.matchAll(/\{([^{}]+)\}/g)) {
      parts.push(text.slice(from, m.index));
      from = m.index + m[0].length;
      const x = readRef(m[1], set);
      parts.push(x.table ? h('a', { href: route('ttrpg', 'tables', id, slug(x.table.name)) }, m[1].replace(/^=/, 'the same '))
        : x.kind === 'word' ? h('a', { href: route('pools', 'list', x.list) }, m[1].replace('@', '').replace(x.list, titles.get(x.list) || x.list))
          : h('em', {}, m[1]));
    }
    return [...parts, text.slice(from)];
  }
  function paintTable() {
    if (!table) return;
    const odds = chances(table, state);
    const gate = r => r.when.map(w => `${w.gate} ${w.min === -Infinity ? `${w.max} or less` : w.max === Infinity ? `${w.min} or more` : w.min === w.max ? w.min : `${w.min}–${w.max}`}`).join(', ');
    view.replaceChildren(h('table', { class: 'tx dice' },
      h('thead', {}, h('tr', {}, h('th', {}, table.diceText), h('th', {}, 'Result'), h('th', { title: 'With the gates as they are now' }, 'Chance'))),
      h('tbody', {}, table.rows.map((r, i) => {
        const closed = !r.when.every(w => state[w.gate] >= w.min && state[w.gate] <= w.max);
        return h('tr', { class: [closed ? 'closed' : '', hits.has(r) ? 'hit' : ''].join(' ').trim() || null },
          h('td', {}, rangeText(r)), h('td', {}, r.when.length ? h('span', { class: 'small muted' }, `${gate(r)}: `) : null, rowText(r.text)), h('td', { class: 'small muted' }, percent(odds[i])));
      }))));
  }

  const linked = table ? reach(set, table).length - 1 : 0;
  const markdown = list => toMarkdown([{ text: tablesToMarkdown(set, list, { words, titles }) }], { generator: 'Dice tables', params: { set: set.title } });
  const problems = check(set, [...words.keys()]);
  const seeds = seedBar({ onRun: roll });
  paintTable(); // rolling can move a gate, so it waits to be asked

  return {
    title: `${table?.name || set.title} · Dice tables`,
    el: h('div', {},
      h('h1', {}, 'Dice tables'),
      h('p', { class: 'lede' }, 'Random tables that lead to other tables. Roll here, or copy one into your notes and use real dice.'),
      tabs('tables'),
      h('section', { class: 'card' },
        h('div', { class: 'fields' }, field('Set', setSel), field('Table', tableSel), field('How many', countSel), gates.els),
        set.about ? h('p', { class: 'small muted' }, set.about) : null,
        problems.length ? h('p', { class: 'small' }, `${problems.length === 1 ? 'One thing' : `${problems.length} things`} in this set may need fixing. `, h('a', { href: route('ttrpg', 'edit', id) }, set.own ? 'Look at them' : 'Open a copy')) : null,
        h('div', { class: 'row' }, h('button', { type: 'button', onclick: roll }, 'Roll'), seeds.el), news),
      out.el,
      table ? h('section', { class: 'card' },
        h('div', { class: 'cardhead' }, h('h2', {}, table.name)),
        table.note ? h('p', { class: 'small muted' }, table.note) : null,
        view,
        h('div', { class: 'row', style: 'margin-top:12px' },
          h('button', { type: 'button', class: 'ghost', title: linked ? `With the ${linked === 1 ? 'table' : `${linked} tables`} it leads to` : null, onclick: () => copyWithToast(markdown([table]), 'Copied as Markdown') }, linked ? `Copy as Markdown, with ${linked} linked` : 'Copy as Markdown'),
          h('button', { type: 'button', class: 'linkish', title: 'Download the whole set as Markdown', onclick: () => { download(`${slug(set.title)}.md`, markdown(set.tables)); toast('Saved the whole set'); } }, 'Whole set .md'),
          h('a', { class: 'btn ghost', href: route('ttrpg', 'edit', id) }, set.own ? 'Edit' : 'Make a copy to edit'))) : null),
  };
}
