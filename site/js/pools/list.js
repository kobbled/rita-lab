// One word list (M9.7): click a word to take it out, add words, and see the ones worth a second look.
import { h, route, toast } from '../lib/dom.js';
import { load, save } from '../lib/store.js';
import { allPools, changeWords, copyToServer, deleteOwn, isChanged, NOUN_KINDS, poolVar, refreshPools, resetPool, wordsOf } from '../lib/pools.js';
import { soundOf, hasPos } from '../lib/sound.js';
import { checkGuesses } from '../lib/lookup.js';
import { textInput } from '../lib/toolkit.js';
import { count, posName, sample, savedToast, splitWords, useButtons } from './shared.js';

const parts = w => w.toLowerCase().split(/[\s-]+/).filter(Boolean);
const VIEWS = [['all', 'All words'], ['sample', 'Random 20'], ['check', 'Worth a look']];

export function render([file = '']) {
  const main = h('div', {}, h('p', { class: 'empty' }, 'Loading…'));
  let pool = null, words = [], picks = [], alive = true, busy = Promise.resolve();
  let view = load('pools.view', 'all');
  refreshPools();

  async function read() {
    pool = (await allPools()).pools.find(p => p.file === file);
    if (!pool) throw new Error(`There is no list called “${file}”.`);
    words = await wordsOf(file);
  }

  /** Changes run one after another, so quick clicks can't overwrite each other. */
  function change(what, say) {
    busy = busy.then(async () => {
      const res = await changeWords(file, what);
      await read();
      if (alive) { paint(); savedToast(res, say); }
    }).catch(e => toast(e.message));
    return busy;
  }

  const chip = (w, note = '') => h('button', { type: 'button', class: 'word cut', title: `Remove “${w}”`, 'aria-label': `Remove ${w}`, onclick: e => { e.currentTarget.disabled = true; change({ remove: [w] }, `Removed “${w}”`); } }, w, note ? h('small', {}, note) : null, h('small', { 'aria-hidden': 'true' }, '✕'));
  const chips = (list, note) => h('div', { class: 'wordlist' }, list.map(w => chip(w, note?.(w))));

  function worthALook() {
    // a single word RiTa files under other parts of speech only, e.g. "marble" as an adjective
    const other = pool.pos === 'ph' ? [] : words.filter(w => { const s = soundOf(w); return s && !s.source && !hasPos(s.pos, pool.pos); });
    const guessed = words.filter(w => parts(w).some(p => { const s = soundOf(p); return !s || s.guessed; }));
    if (!other.length && !guessed.length) return h('p', { class: 'empty' }, 'Nothing stands out.');
    return h('div', {},
      other.length ? [h('h3', {}, `Usually another part of speech (${other.length})`),
        h('p', { class: 'small muted flush' }, `RiTa doesn’t list these as ${posName(pool.pos)}. That’s fine if you mean them that way.`), chips(other, w => soundOf(w).pos.join(', '))] : '',
      guessed.length ? [h('h3', {}, `Pronunciation is a guess (${guessed.length})`),
        h('p', { class: 'small muted flush' }, 'Meter and rhyme may be off for these. You can correct a word on the Pronunciation page.'),
        h('div', { class: 'wordlist' }, guessed.map(w => {
          const p = parts(w).find(x => { const s = soundOf(x); return !s || s.guessed; });
          return h('a', { class: 'word', href: route('tools', 'sound', p), title: `See how “${p}” sounds` }, w);
        }))] : '');
  }

  function paint() {
    const removed = pool.doc?.removed || [], added = pool.own ? [] : pool.doc?.added || [];
    if (view === 'sample') { picks = picks.filter(w => words.includes(w)); if (!picks.length) picks = sample(words, 20); }
    const add = textInput('', 'Words to add', 'Add words, separated by commas');
    const form = h('form', { class: 'row' }, add, h('button', {}, 'Add'));
    form.addEventListener('submit', e => {
      e.preventDefault();
      const list = splitWords(add.value);
      const fresh = list.filter(w => !words.includes(w));
      if (!fresh.length) { toast(list.length ? 'Already in the list' : 'Type a word first'); return; }
      change({ add: fresh }, `Added ${fresh.length === 1 ? `“${fresh[0]}”` : count(fresh.length)}`).then(() => main.querySelector('form input')?.focus());
    });
    const tabs = h('span', { class: 'segs', role: 'group', 'aria-label': 'Show' }, VIEWS.map(([id, label]) =>
      h('button', { type: 'button', class: `seg${id === view ? ' on' : ''}`, 'aria-pressed': String(id === view), onclick: () => { view = id; picks = []; save('pools.view', id); paint(); } }, label)));

    main.replaceChildren(
      h('h1', {}, pool.title),
      h('p', { class: 'lede' }, `${count(words.length)} · ${posName(pool.pos)}${pool.pos === 'nn' && NOUN_KINDS[pool.noun] ? ` (${NOUN_KINDS[pool.noun]})` : ''}${pool.own ? ' · your list' : ''}${pool.localOnly ? ' · this browser only' : ''}`),
      h('div', { class: 'row presets' }, useButtons(file, pool.title, () => words),
        pool.own && pool.doc.recipe ? h('a', { class: 'btn ghost', href: route('pools', 'edit', file) }, 'Open in builder') : null,
        pool.localOnly ? h('button', { type: 'button', class: 'ghost', onclick: async () => { toast(await copyToServer(file) ? 'Copied to wikipi' : 'wikipi is unreachable'); await read(); if (alive) paint(); } }, 'Copy to wikipi') : null),
      h('section', { class: 'card' },
        h('div', { class: 'row filters' }, tabs, view === 'sample' ? h('button', { type: 'button', class: 'ghost', onclick: () => { picks = []; paint(); } }, '🎲 Another 20') : null,
          view !== 'check' ? h('span', { class: 'small muted' }, 'Click a word to remove it.') : null),
        view === 'check' ? worthALook() : words.length ? chips(view === 'sample' ? picks : words) : h('p', { class: 'empty' }, 'This list is empty.'),
        h('div', { style: 'margin-top:14px' }, form)),
      removed.length || added.length ? h('section', { class: 'card' },
        removed.length ? [h('h3', { class: 'flush' }, `Removed (${removed.length})`), h('div', { class: 'wordlist' }, removed.map(w =>
          h('button', { type: 'button', class: 'word dim', title: `Put “${w}” back`, 'aria-label': `Put back ${w}`, onclick: e => { e.currentTarget.disabled = true; change({ add: [w] }, `Put “${w}” back`); } }, w, h('small', { 'aria-hidden': 'true' }, '↩'))))] : '',
        added.length ? [h('h3', {}, `Added by you (${added.length})`), h('p', { class: 'flush' }, added.join(', '))] : '') : '',
      h('p', { class: 'small muted' }, 'In a grammar: ', h('code', {}, `${poolVar(file)}: @${file}`), ' in the Pools tab, then ', h('code', {}, `$${poolVar(file)}`), '. Changes here apply to every grammar that uses the list.'),
      isChanged(pool) ? h('button', { type: 'button', class: 'linkish', onclick: () => {
        if (!confirm(`Undo all your changes to “${pool.title}”? ${count(removed.length)} will come back and ${added.length} added will go.`)) return;
        busy = busy.then(async () => { const res = await resetPool(file); await read(); if (alive) { paint(); savedToast(res, 'Back to the original list'); } }).catch(e => toast(e.message));
      } }, 'Undo all my changes') : '',
      pool.own ? h('button', { type: 'button', class: 'linkish', onclick: async () => {
        if (!confirm(`Delete “${pool.title}” from this browser and from wikipi? Grammars that use @${file} will stop finding it.`)) return;
        const res = await deleteOwn(file);
        toast(res.server ? 'Deleted' : 'Deleted here; wikipi unreachable, so it may still be there');
        location.hash = '#/pools/theme/mine';
      } }, 'Delete this list') : '');
  }

  (async () => {
    await read();
    if (!alive) return;
    paint();
    // CMUdict knows many words RiTa only guesses; ask in batches until nothing new is learned
    const all = words.flatMap(parts);
    for (let i = 0; i < 4 && await checkGuesses(all); i++) if (!alive) return;
    if (alive && view === 'check') paint();
  })().catch(e => { if (alive) main.replaceChildren(h('h1', {}, 'Word pools'), h('p', { class: 'err' }, e.message), h('a', { href: '#/pools' }, 'All lists')); });

  return {
    title: file,
    cleanup: () => { alive = false; },
    el: h('div', {}, h('p', { class: 'small flush back' }, h('a', { href: '#/pools' }, '← Word pools')), main),
  };
}
