// T1 Rhyme Finder Pro: perfect, slant and eye rhymes.
// The ones that poets really used come first (lib/poets.js). Perfect and slant merge RiTa's lexicon with CMUdict (wordtools); RiTa alone works offline.
import { h, route } from '../lib/dom.js';
import { api } from '../lib/api.js';
import { poetRhymes } from '../lib/poets.js';
import { load, save } from '../lib/store.js';
import { eyeRhymes, isCommon, lightRhymes, nearRhymes, soundOf } from '../lib/sound.js';
import { alsoTry, bySyllables, clickBar, filters, groups, item, lastWord, noSound, searchForm, textInput, wordList } from '../lib/toolkit.js';

const TABS = [['perfect', 'Perfect'], ['slant', 'Slant'], ['eye', 'Eye']];
const KIND = { assonance: 'same vowels, different consonants', consonance: 'same consonants, different vowels', near: 'both slightly off' };

/** Merge sources into { perfect, light, slant, eye }, each a list of items carrying their sound `e`. */
export function collect(w, cmu, near, poets = null) {
  const entry = new Map();
  const sound = x => { if (!entry.has(x)) entry.set(x, soundOf(x)); return entry.get(x); };
  const make = (word, extra) => { const e = sound(word); return { ...(e ? item(e) : { word, n: extra?.n || 1 }), e, dim: !isCommon(word), ...extra }; };
  const uniq = list => [...new Map(list.map(x => [x.word, x])).values()].filter(x => x.word !== w);

  const local = nearRhymes(w);
  const perfect = uniq([
    ...local.filter(r => r.score === 100).map(r => make(r.word)),
    ...(cmu?.by_syllables || []).flatMap(g => g.words.map(x => make(x, { n: g.syllables }))),
  ]);
  const inPerfect = new Set(perfect.map(x => x.word));
  const light = uniq([
    ...lightRhymes(w).map(e => make(e.w)),
    ...(near || []).filter(r => r.kind === 'stress').map(r => make(r.word, { n: r.syllables })),
  ]).filter(x => !inPerfect.has(x.word));
  const taken = new Set([...inPerfect, ...light.map(x => x.word)]);

  const slantNote = r => ({ note: r.score, title: `${r.score}/100 · ${KIND[r.kind]}`, score: r.score, kind: r.kind });
  const slant = uniq([
    ...(near || []).filter(r => r.kind !== 'stress').map(r => make(r.word, { n: r.syllables, ...slantNote(r) })),
    ...local.filter(r => r.score < 100).map(r => make(r.word, slantNote(r))),
  ]).filter(x => !taken.has(x.word)).sort((a, b) => b.score - a.score || a.n - b.n || a.word.localeCompare(b.word));

  const eye = eyeRhymes(w).map(e => make(e.w)).filter(x => !taken.has(x.word));
  return poets ? Object.fromEntries(Object.entries({ perfect, light, slant, eye }).map(([k, list]) => [k, poetsFirst(w, list, poets)])) : { perfect, light, slant, eye };
}

const names = list => (list.length < 2 ? list.join('') : `${list.slice(0, -1).join(', ')} and ${list.at(-1)}`);

/** Words the poets rhymed with w first, most often first, then the closest in sound, then words they used in other rhymes. */
function poetsFirst(w, list, poets) {
  return list.map(x => ({ x, with: poets.rhymed(w, x.word), uses: poets.uses(x.word) }))
    .sort((a, b) => (b.with?.n || 0) - (a.with?.n || 0) || (b.with?.by.length || 0) - (a.with?.by.length || 0) || (b.x.score || 0) - (a.x.score || 0) || b.uses - a.uses)
    .map(({ x, with: p }) => (p ? { ...x, note: [x.note, `${p.n}×`].filter(n => n != null).join(' · '), title: [x.title, `rhymed with ${w} ${p.n === 1 ? 'once' : `${p.n} times`}, by ${names(p.by)}`].filter(Boolean).join(' · ') } : x));
}

export function render([raw = 'light']) {
  const w = lastWord(raw);
  const s = w && soundOf(w);
  let tab = load('tools.rhymes.tab', 'perfect');
  let common = load('tools.rhymes.common', true);
  let found = null;
  let status = '';
  let poets = null;

  const input = textInput(raw, 'Word to rhyme', 'A word, or a line: its last word is used');
  const form = searchForm(input, 'Find rhymes', () => { const v = input.value.trim(); if (lastWord(v)) location.hash = route('tools', 'rhymes', lastWord(v)); });
  const f = filters('rhymes', () => paint(), { stress: true });
  const box = h('input', { type: 'checkbox' });
  box.checked = common;
  box.addEventListener('change', () => { common = box.checked; save('tools.rhymes.common', common); paint(); });

  const tabs = h('div', { class: 'tabs', role: 'tablist' });
  const out = h('section', { class: 'card' });

  function paint() {
    if (!found) return;
    const show = list => list.filter(x => (!common || !x.dim) && f.test(x.e));
    const lists = Object.fromEntries(Object.entries(found).map(([k, v]) => [k, show(v)]));
    const counts = { perfect: lists.perfect.length + lists.light.length, slant: lists.slant.length, eye: lists.eye.length };
    tabs.replaceChildren(...TABS.map(([id, label]) => h('button', {
      class: `tab${id === tab ? ' on' : ''}`, type: 'button', role: 'tab', 'aria-selected': String(id === tab),
      onclick: () => { tab = id; save('tools.rhymes.tab', id); paint(); },
    }, `${label} (${counts[id]})`)));
    const empty = 'None with these filters.';
    let body;
    if (tab === 'perfect') {
      body = [counts.perfect ? groups(bySyllables(lists.perfect), { empty: ' ' }) : h('p', { class: 'empty' }, `${empty} Try the Slant tab.`),
        lists.light.length ? [h('h3', {}, `Lighter ending (${lists.light.length})`), h('p', { class: 'small muted flush' }, 'Same sounds, but on a less stressed syllable.'), wordList(lists.light)] : null];
    } else if (tab === 'slant') {
      const band = (lo, hi) => lists.slant.filter(x => x.score >= lo && x.score < hi);
      body = groups([['Close', band(80, 101)], ['Looser', band(65, 80)], ['Faint', band(0, 65)]], { empty });
    } else {
      body = [h('p', { class: 'small muted flush' }, 'Spelled alike, but they don’t sound alike.'), wordList(lists.eye, { empty })];
    }
    const listed = tab === 'perfect' ? [...lists.perfect, ...lists.light] : lists[tab];
    const used = poets && listed.some(x => poets.rhymed(w, x.word));
    const key = used && h('p', { class: 'small muted flush' }, `${tab === 'slant' ? 'The first number is how close it sounds. ' : ''}2× means poets rhymed it with “${w}” twice. Those come first in each group. Counted in ${poets.names.length} poets, from ${poets.names[0]} to ${poets.names.at(-1)}.`);
    out.replaceChildren(...[key, body].flat(3).filter(Boolean), status ? h('p', { class: 'small muted' }, status) : '');
  }

  async function search() {
    out.replaceChildren(h('p', { class: 'empty' }, 'Looking for rhymes…'));
    const [cmu, near, counts] = await Promise.all([api.rhymes(w).catch(() => null), api.nearRhymes(w).catch(() => null), poetRhymes()]);
    poets = counts;
    // an older wordtools ignores type=near and returns no word list
    const words = near?.words;
    if (!cmu) status = 'wordtools is offline, so these come from RiTa’s smaller lexicon only.';
    else if (!cmu.in_cmudict) status = `“${w}” isn’t in CMUdict, so these come from RiTa’s lexicon${s.guessed ? ' and a guessed pronunciation' : ''}.`;
    found = collect(w, cmu, words, poets);
    paint();
  }

  const el = h('div', {},
    h('h1', {}, 'Rhymes'),
    h('p', { class: 'lede' }, 'Perfect, slant and eye rhymes. The ones that poets have used come first.'),
    form,
    h('div', { class: 'row filters' }, f.row, h('label', { class: 'check', title: 'Hide names and rare words that only CMUdict has' }, box, 'Common words only')),
    clickBar(),
    s ? [tabs, h('div', {}, out), alsoTry(w, 'rhymes')] : noSound(raw),
  );
  if (s) search();
  return { title: `Rhymes: ${w}`, el };
}
