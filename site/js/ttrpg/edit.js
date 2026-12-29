// Write your own dice tables (M12.1): plain text or a Markdown table from the vault, checked as you type.
//   #/ttrpg/edit   a new set       #/ttrpg/edit/<set>   one of yours, or a copy of a ready-made one
import { h, route, toast } from '../lib/dom.js';
import { load, save } from '../lib/store.js';
import { deleteSet, openSet, saveSet, wordsFor } from '../lib/tables.js';
import { check, parseTables, rollTable, trailText } from '../gen/engine-table.js';
import { newId } from '../lib/library.js';
import { textInput } from '../lib/toolkit.js';
import { field } from '../poems/shared.js';
import { poolIndex } from '../lib/pools.js';
import { tabs } from './tables.js';

const SAMPLE = `gate: Danger 1-5, start 1

# Who’s at the door (d6)
1-2: {a Caller}, soaked to the skin
3-4: {a Caller}, who [wants to come in | wants you to come out]
5: nobody, and {d4} wet footprints {danger +1}
6 (danger 3+): {2 Caller}, and they don’t know each other

# Caller
- neighbour you’ve never met (x2)
- man with a suitcase
- child selling eggs
`;
const HELP = [
  ['# Encounters (d12)', 'Starts a table and says what to roll. Without dice, the page picks a die that fits.'],
  ['1-3: two wolves', 'A row and its numbers. Or start every row with “-” and leave the numbers out.'],
  ['- gold (x3)', 'A row that’s three times as likely.'],
  ['{Weather}  {a Beast}  {2 Beast}', 'Roll on another table: once, with “a” or “an”, or for two different ones.'],
  ['{=Beast}', 'The one that was already rolled.'],
  ['{d6}  {2d6 * 10}', 'Dice in a sentence.'],
  ['[rain | hail]', 'One of these.'],
  ['{a @fantasy-creatures}', 'A word from one of the Word pools.'],
  ['gate: Threat 1-6, start 2', 'A number to keep during play.'],
  ['4 (threat 3+): a giant', 'Only when the threat is 3 or more. Also (threat 2-) for 2 or less, and (threat 2-4).'],
  ['# Encounters (d12 + threat)', 'Adds the threat to the roll.'],
  ['{threat +1}', 'This result raises the threat.'],
];

export async function render([id] = []) {
  const source = id ? await openSet(id) : null;
  if (id && !source) return { title: 'Write your own', el: h('p', {}, 'That set isn’t in this browser or on wikipi. ', h('a', { href: '#/ttrpg/tables' }, 'Dice tables')) };
  // unsaved work is kept, per set, until it's saved or thrown away
  const draftKey = id || 'new';
  const drafts = load('ttrpg.drafts', {});
  const original = { name: source ? (source.own ? source.title : `${source.title} (mine)`) : '', text: source?.text ?? SAMPLE };
  const now = { ...original, ...drafts[draftKey] };
  let docId = source?.own ? id : null;
  const setDraft = d => { const all = load('ttrpg.drafts', {}); if (d) all[draftKey] = d; else delete all[draftKey]; save('ttrpg.drafts', all); };

  const nameBox = textInput(now.name, 'Name of the set', 'My tables');
  const box = h('textarea', { class: 'paste tall', 'aria-label': 'Tables', spellcheck: 'false', value: now.text });
  const verdict = h('div', { 'aria-live': 'polite' });
  const tryOut = h('div');
  const lists = (await poolIndex()).pools.map(p => p.file);
  let set, timer, run = 0;

  const jump = line => {
    const lines = box.value.split('\n');
    const from = lines.slice(0, line - 1).join('\n').length + (line > 1 ? 1 : 0);
    box.focus();
    box.setSelectionRange(from, from + (lines[line - 1] || '').length);
    box.scrollTop = Math.max(0, (line - 4) * parseFloat(getComputedStyle(box).lineHeight) || 0);
  };
  function look() {
    set = parseTables(box.value);
    const problems = check(set, lists);
    const rows = set.tables.reduce((n, t) => n + t.rows.length, 0);
    verdict.replaceChildren(
      h('p', { class: 'small muted' }, `${set.tables.length} table${set.tables.length === 1 ? '' : 's'}, ${rows} row${rows === 1 ? '' : 's'}${problems.length ? '' : '. Everything leads somewhere'}.`),
      ...problems.slice(0, 12).map(p => h('p', { class: 'small problem' }, h('button', { type: 'button', class: 'linkish', onclick: () => jump(p.line) }, `Line ${p.line}`), ` ${p.text}.`)),
      ...(problems.length > 12 ? [h('p', { class: 'small muted' }, `…and ${problems.length - 12} more.`)] : []));
    tryOut.replaceChildren(...set.tables.filter(t => t.rows.length).map(t => {
      const said = h('span');
      return h('div', { class: 'row tryrow' }, h('button', { type: 'button', class: 'ghost', onclick: async () => {
        const mine = ++run;
        const { words } = await wordsFor(set);
        if (mine !== run) return;
        const got = rollTable(set, t, { seed: 1 + Math.floor(Math.random() * 999999), words });
        said.replaceChildren(got.text, ' ', h('span', { class: 'small muted' }, trailText(got.trail)));
      } }, `Roll ${t.name}`), said);
    }));
  }
  const changed = () => { setDraft({ name: nameBox.value, text: box.value }); clearTimeout(timer); timer = setTimeout(look, 250); };
  box.addEventListener('input', changed);
  nameBox.addEventListener('input', changed);
  look();

  async function store() {
    look();
    if (!set.tables.some(t => t.rows.length)) { toast('Write a table with at least one row first'); return; }
    const name = nameBox.value.trim() || set.tables[0].name;
    const isNew = !docId;
    docId ??= newId(name);
    const got = await saveSet({ id: docId, name, text: box.value, ...(source?.own ? { created: source.created } : {}) });
    if (!got.local && !got.server) { toast(`Couldn’t save it: ${got.error}`); if (isNew) docId = null; return; }
    setDraft(null);
    toast(got.server ? 'Saved' : 'Saved in this browser only: wikipi didn’t take it');
    location.hash = route('ttrpg', 'tables', docId);
  }
  async function drop() {
    if (!confirm(`Delete “${source.title}” from this browser and wikipi?`)) return;
    const got = await deleteSet(docId);
    setDraft(null);
    toast(got.server ? 'Deleted' : 'Deleted here. wikipi couldn’t be reached, so it may come back');
    location.hash = '#/ttrpg/tables';
  }
  const undo = h('button', { type: 'button', class: 'linkish', onclick: () => { nameBox.value = original.name; box.value = original.text; setDraft(null); look(); } }, source ? 'Undo my changes' : 'Start again');

  return {
    title: 'Write your own · Dice tables',
    cleanup: () => { clearTimeout(timer); run++; },
    el: h('div', {},
      h('h1', {}, 'Dice tables'),
      h('p', { class: 'lede' }, source ? (source.own ? `Editing “${source.title}”.` : `A copy of “${source.title}”. The ready-made one stays as it is.`) : 'Write a table, or paste one from your notes: Markdown tables work too.'),
      tabs('edit'),
      h('section', { class: 'card' },
        field('Name of the set', nameBox), box, verdict,
        h('div', { class: 'row' }, h('button', { type: 'button', onclick: store }, 'Save'), undo, source?.own ? h('button', { type: 'button', class: 'linkish', onclick: drop }, 'Delete') : null)),
      h('section', { class: 'card' }, h('h2', {}, 'Try them'), tryOut),
      h('details', { class: 'card' }, h('summary', {}, 'How to write one'),
        h('dl', { class: 'howto' }, HELP.map(([code, what]) => [h('dt', {}, h('code', {}, code)), h('dd', {}, what)])))),
  };
}
