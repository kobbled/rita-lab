// Three clues (M12.3): a mystery, and three ways to find out each answer. Everything can be written over, or start with your own.
//   #/ttrpg/clues
import { h, copyWithToast, download, route, toast } from '../lib/dom.js';
import { load, save } from '../lib/store.js';
import { isPinned, nextSeed, seedBar } from '../lib/seed.js';
import { toMarkdown } from '../lib/markdown.js';
import { isFavourite, toggleFavourite } from '../lib/favourites.js';
import { gameIndex } from '../lib/tables.js';
import { mix } from '../gen/engine-story.js';
import { loadNpcs } from '../gen/npc.js';
import { KINDS, PARTS, blankMystery, crimeHeld, loadClues, mendMystery, moreClues, mysteryText, newHint, newMystery, ownPart, questions, recast, rerollCrime, rerollPart, standing, swapClue } from '../gen/clues.js';
import { field, options } from '../poems/shared.js';
import { tabs } from './tables.js';

const KEY = 'ttrpg.clues';
const sizes = CSS.supports('field-sizing', 'content');
/** A box that's as tall as what's in it. */
function box(value, label, placeholder, oninput, cls = '') {
  const el = h('textarea', { class: `fit ${cls}`, rows: 1, 'aria-label': label, placeholder }, value);
  const grow = () => { if (!sizes) { el.style.height = 'auto'; el.style.height = `${el.scrollHeight + 2}px`; } };
  el.addEventListener('input', () => { grow(); oninput(el.value); });
  requestAnimationFrame(grow);
  return el;
}

export async function render() {
  const [{ npcs }, book] = await Promise.all([gameIndex(), loadClues()]);
  const saved = load(KEY, {});
  const o = { setting: npcs.some(s => s.id === saved.setting) ? saved.setting : npcs[0].id, rolls: Number.isInteger(saved.rolls) ? saved.rolls : 0, changed: !!saved.changed, m: mendMystery(saved.m) };
  let people = await loadNpcs(o.setting);
  o.m ??= newMystery(book, people, nextSeed());
  const keep = () => save(KEY, o);

  const settingSel = h('select', {}, options(npcs.map(s => [s.id, s.title]), o.setting));
  settingSel.addEventListener('change', async () => {
    o.setting = settingSel.value;
    people = await loadNpcs(o.setting);
    o.m = recast(book, people, o.m);
    paint();
  });
  const page = h('div');
  const written = () => o.m.own.some(p => p.answer.trim() || p.clues.some(c => c.text.trim())) || (o.m.blank && !!(o.m.crime.title.trim() || o.m.crime.text.trim()));

  function write() {
    if (o.m.blank && written() && !confirm('Replace the mystery that you’ve written?')) return;
    const was = mysteryText(o.m);
    o.m = newMystery(book, people, nextSeed(), o.m);
    o.changed = Object.values(o.m.locks).some(Boolean) || o.m.own.length > 0;
    paint();
    if (isPinned() && was === mysteryText(o.m)) toast('The seed is pinned, so it’s the same mystery. Unpin it, or press New seed');
  }
  function empty() {
    if ((written() || Object.values(o.m.locks).some(Boolean)) && !confirm('Clear this mystery, and what you’ve written in it?')) return;
    o.m = blankMystery(book, nextSeed());
    o.changed = true;
    paint('clue-title');
  }

  /** Change one part, wherever it is. */
  function change(id, part) {
    o.m = PARTS.includes(id) && !o.m.blank ? { ...o.m, parts: { ...o.m.parts, [id]: part } } : { ...o.m, own: o.m.own.map(p => (p.id === id ? part : p)) };
    o.changed = true;
  }
  const partOf = id => questions(o.m).find(q => q.id === id).part;
  const seed = () => mix(o.m.seed, `more ${++o.rolls}`);

  /** Typing keeps the box: only the counts are painted again. What's been written over is locked. */
  function typed(id, own, part) {
    const fresh = !own && !o.m.locks[id];
    if (fresh) o.m = { ...o.m, locks: { ...o.m.locks, [id]: true } };
    if (part) change(id, part); else o.changed = true;
    keep();
    tally();
    if (fresh) paintLocks();
  }

  const lockable = () => ['crime', ...PARTS, 'suspects'];
  function lock(id) {
    o.m = { ...o.m, locks: { ...o.m.locks, [id]: !o.m.locks[id] } };
    keep();
    paintLocks();
  }
  function reroll(id) {
    const was = mysteryText(o.m);
    for (let n = 0; n < 12; n++) {
      const next = id === 'crime' ? rerollCrime(book, people, o.m, ++o.rolls) : rerollPart(book, people, o.m, id, ++o.rolls);
      if (mysteryText(next) !== was || n === 11) { o.m = next; break; }
    }
    o.changed = true;
    paint(`clue-${id}-roll`);
  }

  /** Locks and the main button, without touching what's being typed. */
  function paintLocks() {
    if (o.m.blank) { go.textContent = 'New mystery'; go.disabled = false; return; }
    const held = lockable().filter(id => o.m.locks[id]);
    for (const id of lockable()) {
      const on = !!o.m.locks[id];
      const [key, roll] = [page.querySelector(`#clue-${id}-lock`), page.querySelector(`#clue-${id}-roll`)];
      key.textContent = on ? '🔒' : '🔓';
      key.classList.toggle('locked', on);
      key.setAttribute('aria-pressed', String(on));
      key.title = on ? 'Locked: click to let it change' : 'Lock: keep this part';
      roll.disabled = on || (id === 'crime' && crimeHeld(o.m));
      roll.title = id === 'crime' && !on && crimeHeld(o.m) ? 'A locked answer goes with this crime' : 'Re-roll this part';
      key.closest('.card').classList.toggle('kept', on);
    }
    go.textContent = held.length === lockable().length ? 'All locked' : held.length ? 'Re-roll the rest' : 'New mystery';
    go.disabled = held.length === lockable().length;
  }
  const keys = (id, name) => [
    h('button', { type: 'button', class: 'icon', id: `clue-${id}-lock`, 'aria-label': `Lock ${name}`, onclick: () => lock(id) }),
    h('button', { type: 'button', class: 'icon', id: `clue-${id}-roll`, 'aria-label': `Re-roll ${name}`, onclick: () => reroll(id) }, '🎲'),
  ];

  const total = h('span', { class: 'meta' });
  function tally() {
    const all = questions(o.m);
    const sum = all.map(q => standing(q.part));
    for (const [i, q] of all.entries()) { const el = page.querySelector(`#clue-${q.id}-says`); if (el) el.textContent = sum[i].says; }
    const ready = sum.filter(s => s.written >= 3).length;
    const locked = lockable().filter(id => o.m.locks[id]).length;
    total.textContent = `Seed ${o.m.seed}${o.changed ? ', changed since' : ''}${locked ? ` · ${locked} locked` : ''} · ${ready === all.length ? 'three clues or more for every answer' : `${ready} of ${all.length} answers have three clues`} · ${sum.reduce((n, s) => n + s.found, 0)} found`;
    paintStar();
  }

  const markdown = () => toMarkdown([{ text: mysteryText(o.m) }], { generator: 'Three clues', seed: o.m.seed, params: { ...(o.m.blank ? {} : { setting: o.setting }), ...(o.changed ? { note: 'changed by hand, so the seed alone won’t bring it back' } : {}) } });
  const star = h('button', { type: 'button', class: 'icon', onclick: () => { toast(toggleFavourite({ text: mysteryText(o.m), seed: o.m.seed, generator: 'Three clues' }) ? 'Added to favourites' : 'Removed from favourites'); paintStar(); } });
  function paintStar() {
    const on = isFavourite(mysteryText(o.m), o.m.seed);
    star.textContent = on ? '★' : '☆';
    star.classList.toggle('starred', on);
    star.title = on ? 'Remove from favourites' : 'Add to favourites';
    star.setAttribute('aria-label', star.title);
  }

  function clueRow({ id, own, question }, c, i) {
    const now = () => partOf(id);
    const found = h('input', { type: 'checkbox', checked: !!c.found, 'aria-label': `Found: ${KINDS[c.kind]}` });
    const row = h('div', { class: `clue${c.found ? ' found' : ''}` },
      h('label', { class: 'check', title: 'Tick it when the party finds it' }, found, ` ${KINDS[c.kind]}`),
      box(c.text, `${question} ${KINDS[c.kind]}`, c.hint || 'Write a clue', v => typed(id, own, { ...now(), clues: now().clues.map((x, j) => (j === i ? { ...x, text: v } : x)) })),
      c.hint ? h('button', { type: 'button', class: 'icon', id: `clue-${id}-${i}-swap`, title: 'Another idea', 'aria-label': `Another idea: ${KINDS[c.kind]}`, onclick: () => { change(id, { ...now(), clues: now().clues.map((x, j) => (j === i ? newHint(book, x, seed()) : x)) }); paint(`clue-${id}-${i}-swap`); } }, '💡')
        : now().spare.length ? h('button', { type: 'button', class: 'icon', id: `clue-${id}-${i}-swap`, title: 'Swap for the spare clue', 'aria-label': `Swap: ${KINDS[c.kind]}`, onclick: () => { change(id, swapClue(now(), i)); paint(`clue-${id}-${i}-swap`); } }, '🔁') : h('span'));
    found.addEventListener('change', () => {
      change(id, { ...now(), clues: now().clues.map((x, j) => (j === i ? { ...x, found: found.checked } : x)) });
      row.classList.toggle('found', found.checked);
      keep();
      tally();
    });
    return row;
  }

  function card(q) {
    const { id, question, part, own } = q;
    const now = () => partOf(id);
    return h('section', { class: 'card', 'aria-label': question || 'Your question' },
      h('div', { class: 'cardhead' },
        own ? h('input', { type: 'text', class: 'ask', value: question, 'aria-label': 'Your question', placeholder: 'Your question', oninput: e => { change(id, { ...now(), question: e.target.value }); keep(); tally(); } }) : h('h2', {}, question),
        h('span', { class: 'small muted', id: `clue-${id}-says` }),
        own ? h('button', { type: 'button', class: 'icon', title: 'Remove this question', 'aria-label': `Remove: ${question}`, onclick: () => {
          const p = now();
          if ((p.answer.trim() || p.clues.some(c => c.text.trim())) && !confirm(`Remove “${p.question}” and what you’ve written for it?`)) return;
          o.m = { ...o.m, own: o.m.own.filter(x => x.id !== id) };
          paint('clue-add');
        } }, '✕') : keys(id, question)),
      box(part.answer, `Answer: ${question}`, 'The answer', v => typed(id, own, { ...now(), answer: v }), 'answer'),
      part.clues.map((c, i) => clueRow(q, c, i)),
      part.clues.length < 6 ? h('button', { type: 'button', class: 'linkish', id: `clue-${id}-more`, onclick: () => { change(id, moreClues(book, now(), seed())); paint(`clue-${id}-more`); } }, '＋ Another clue') : null);
  }

  function paint(focus) {
    keep();
    const { m } = o;
    const crime = (k, v) => { o.m = { ...o.m, crime: { ...o.m.crime, [k]: v } }; typed('crime', o.m.blank); };
    page.replaceChildren(
      h('div', { class: 'output-head' }, total,
        h('button', { type: 'button', class: 'ghost', onclick: () => copyWithToast(markdown(), 'Copied as Markdown') }, 'Copy as Markdown'),
        h('button', { type: 'button', class: 'linkish', title: 'Download as Markdown', onclick: () => download(`mystery-${o.m.seed}.md`, markdown()) }, '.md'), star),
      h('section', { class: 'card', 'aria-label': 'What happened' },
        h('div', { class: 'cardhead' }, h('h2', {}, 'What happened'), m.blank ? null : keys('crime', 'What happened')),
        h('input', { type: 'text', class: 'ask big', id: 'clue-title', value: m.crime.title, 'aria-label': 'Title', placeholder: 'A name for it', oninput: e => crime('title', e.target.value) }),
        box(m.crime.text, 'What happened', 'What everybody knows', v => crime('text', v), 'answer')),
      ...questions(m).map(card),
      h('div', { class: 'row', style: 'margin-bottom:14px' }, h('button', { type: 'button', class: 'ghost', id: 'clue-add', onclick: () => {
        const id = `own${Math.max(0, ...o.m.own.map(p => Number(p.id.slice(3)) || 0)) + 1}`;
        o.m = { ...o.m, own: [...o.m.own, ownPart(book, id, '', seed())] };
        o.changed = true;
        paint();
        page.querySelector(`#clue-${id}-says`).closest('.card').querySelector('input.ask').focus();
      } }, '＋ A question of your own')),
      m.blank ? '' : h('section', { class: 'card', 'aria-label': 'Also looks guilty' },
        h('div', { class: 'cardhead' }, h('h2', {}, 'Also looks guilty'), keys('suspects', 'Also looks guilty')),
        h('dl', { class: 'kv suspects' }, m.suspects.map(s => [h('dt', {}, s.name), h('dd', {}, `${s.role.replace(/\.$/, '')}. ${s.looks}.`, h('span', { class: 'muted' }, ` In truth: ${s.truth[0].toLowerCase()}${s.truth.slice(1)}.`))]))));
    tally();
    paintLocks();
    if (focus) document.getElementById(focus)?.focus();
  }

  const go = h('button', { type: 'button', onclick: () => write() });
  const seeds = seedBar({ onRun: write });
  paint();

  return {
    title: 'Three clues',
    el: h('div', {},
      h('h1', {}, 'Three clues'),
      h('p', { class: 'lede' }, 'A mystery, and three ways to find out each answer. The party will miss one clue and misread another, and the third gets them there.'),
      tabs('clues'),
      h('section', { class: 'card' },
        h('div', { class: 'fields' }, field('Setting', settingSel)),
        h('p', { class: 'small muted' }, 'The three clues for an answer are never the same kind, so nobody’s stuck because they didn’t search, or didn’t ask. Write over anything: it’s locked as you type. Tick the clues as the party finds them.'),
        h('div', { class: 'row' }, go, h('button', { type: 'button', class: 'ghost', onclick: empty }, 'Write my own'), seeds.el)),
      page,
      h('p', { class: 'small muted' }, 'The setting picks the names, from the ', h('a', { href: route('ttrpg', 'npc') }, 'NPCs'), '. For talk to overhear, see ', h('a', { href: '#/ttrpg/hooks' }, 'Rumors & hooks'), '.')),
  };
}
