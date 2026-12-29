// Session recap (M12.8): your notes from last time, told by somebody.
//   #/ttrpg/recap
import { h } from '../lib/dom.js';
import { load, save } from '../lib/store.js';
import { nextSeed, seedBar } from '../lib/seed.js';
import { outputPanel } from '../lib/output.js';
import { loadTellers, readNotes, writeRecap } from '../gen/recap.js';
import { field, options } from '../poems/shared.js';
import { tabs } from './tables.js';

const KEY = 'ttrpg.recap';
const HINT = 'Met the priest, who lied about the key\nWe burned the letter\nA wolf followed us home\nWho paid the priest?';

export async function render() {
  const tellers = await loadTellers();
  const saved = load(KEY, {}) || {};
  const text = v => (typeof v === 'string' ? v : '');
  const o = { teller: tellers.some(t => t.id === saved.teller) ? saved.teller : tellers[0].id, where: text(saved.where), notes: text(saved.notes), seed: Number.isFinite(saved.seed) ? saved.seed : null };
  const keep = () => save(KEY, o);
  const panel = outputPanel({ generator: 'Session recap', emptyText: 'Write your notes, then press “Write the recap”.' });

  function show() {
    const teller = tellers.find(t => t.id === o.teller);
    const got = writeRecap(teller, o.notes, { seed: o.seed, where: o.where });
    const time = got.seconds < 60 ? `${Math.max(5, Math.round(got.seconds / 5) * 5)} seconds` : `${Math.round(got.seconds / 30) / 2} minutes`.replace(/^1 minutes/, '1 minute');
    panel.show([got.text], { seed: o.seed, params: { teller: teller.title }, notes: [`About ${time} to read out.${got.mine ? ' One of your notes says “I” or “my”: use a name, so it’s clear who.' : ''}`] });
  }
  function write() {
    if (!readNotes(o.notes).length) { panel.error('Write at least one note: something that happened, on a line of its own.'); notes.focus(); return; }
    o.seed = nextSeed();
    keep();
    show();
  }

  const tellerSel = h('select', {}, options(tellers.map(t => [t.id, t.title]), o.teller));
  tellerSel.addEventListener('change', () => { o.teller = tellerSel.value; keep(); if (o.seed != null && readNotes(o.notes).length) show(); });
  const where = h('input', { type: 'text', value: o.where, placeholder: 'Thornstairs', maxlength: 80 });
  where.addEventListener('input', () => { o.where = where.value; keep(); });
  const notes = h('textarea', { rows: 9, placeholder: HINT, 'aria-describedby': 'recap-help' }, o.notes);
  notes.addEventListener('input', () => { o.notes = notes.value; keep(); });
  if (o.seed != null && readNotes(o.notes).length) show();

  return {
    title: 'Session recap',
    el: h('div', {},
      h('h1', {}, 'Session recap'),
      h('p', { class: 'lede' }, 'Your notes from last time, told by somebody. It joins them up and adds remarks, but only you say what happened.'),
      tabs('recap'),
      h('section', { class: 'card' },
        h('div', { class: 'fields' }, field('Told by', tellerSel), field('Where it was (if you like)', where)),
        field('What happened, one thing to a line', notes),
        h('p', { class: 'small muted', id: 'recap-help' }, 'Say “we”, “the party” or nothing at all: “Met the priest” becomes “You met the priest”, or “We met…” in a letter. A line that ends with a question mark is kept for the end. You can paste a list from the vault.'),
        h('div', { class: 'row' }, h('button', { type: 'button', onclick: write }, 'Write the recap'), seedBar({ onRun: write }).el)),
      panel.el),
  };
}
