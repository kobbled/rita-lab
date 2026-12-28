// T2 Rhymes-that-mean: words that rhyme with one word and are close in meaning to another.
import { h, route } from '../lib/dom.js';
import { api } from '../lib/api.js';
import { distance, score as closeness100, soundOf } from '../lib/sound.js';
import { clickBar, filters, groups, item, lastWord, searchForm, textInput } from '../lib/toolkit.js';

// [relation, depth, closeness 1-3, description]
const RINGS = [
  ['synonyms', 1, 1, 'means the same'], ['narrower', 3, 1, 'a kind of'], ['related', 1, 1, 'same root as'],
  ['synonyms', 2, 2, 'similar to'], ['related', 2, 2, 'connected with'], ['broader', 2, 3, 'broader than'], ['sisters', 1, 3, 'in the same family as'],
];

/** word -> { closeness, why } for everything near the meanings in WordNet. Throws only if every lookup fails. */
async function neighbourhood(meanings) {
  const jobs = meanings.flatMap(m => RINGS.map(r => ({ m, r })));
  const results = await Promise.allSettled(jobs.map(({ m, r }) => api.related(m, r[0], r[1])));
  if (results.every(r => r.status === 'rejected')) throw results[0].reason;
  const words = new Map();
  jobs.forEach(({ m, r: [, , closeness, why] }, i) => {
    for (const x of results[i].value?.words || []) {
      const w = x.word.toLowerCase();
      const c = x.depth > 1 ? Math.max(closeness, 2) : closeness;
      if (!words.has(w) || words.get(w).closeness > c) words.set(w, { closeness: c, why: `${why} “${m}”` });
    }
  });
  for (const m of meanings) words.set(m, { closeness: 1, why: 'your word' });
  return { words, partial: results.some(r => r.status === 'rejected') };
}

export function render([soundRaw = 'night', meanRaw = 'fear']) {
  const target = lastWord(soundRaw);
  const meanings = [...new Set(meanRaw.toLowerCase().match(/[a-z][a-z'-]*/g) || [])].slice(0, 3);
  const a = textInput(soundRaw, 'Rhymes with', 'Rhymes with…');
  const b = textInput(meanings.join(' '), 'Means something like', 'Means something like… (up to 3 words)');
  const form = searchForm([a, b], 'Find', () => { if (lastWord(a.value) && b.value.trim()) location.hash = route('tools', 'meaning', lastWord(a.value), b.value.trim()); });
  const f = filters('meaning', () => paint());
  const out = h('section', { class: 'card' }, h('p', { class: 'empty' }, 'Looking up meanings…'));
  let hits = null, partial = false, pool = 0;

  function paint() {
    if (!hits) return;
    const shown = hits.filter(x => f.test(x.e));
    const tier = (lo, hi) => shown.filter(x => x.score >= lo && x.score < hi);
    out.replaceChildren(
      groups([['Rhymes', tier(100, 101)], ['Close slant rhymes', tier(80, 100)], ['Looser slant rhymes', tier(60, 80)]],
        { empty: `None of the ${pool} words near “${meanings.join(', ')}” rhyme with “${target}”. Try a broader meaning, or a second word for it.` }),
      h('p', { class: 'small muted' }, `Closest in meaning first; hover for how they connect. Fainter words are a looser match.${partial ? ' Some lookups failed, so there may be more.' : ''}`));
  }

  async function search() {
    const s = soundOf(target);
    if (!s || !meanings.length) { out.replaceChildren(h('p', { class: 'err' }, 'Enter a word to rhyme with and a meaning.')); return; }
    try {
      const near = await neighbourhood(meanings);
      partial = near.partial;
      pool = near.words.size;
      // CMUdict knows rhymes RiTa doesn't; everything else is scored from its sound
      const cmu = await api.rhymes(target).catch(() => null);
      const perfect = new Set((cmu?.by_syllables || []).flatMap(g => g.words));
      const scoreOf = w => {
        const last = w.split(' ').pop(); // "stage fright" rhymes by its last word
        if (last === target) return 0;
        if (perfect.has(last)) return 100;
        const e = soundOf(last);
        return e && e.rhyme.v.length === s.rhyme.v.length ? closeness100(distance(s.rhyme, e.rhyme)) : 0;
      };
      hits = [...near.words].map(([w, m]) => {
        const e = soundOf(w);
        return { ...(e ? item(e) : { word: w }), e, score: scoreOf(w), closeness: m.closeness, dim: m.closeness === 3, title: m.why };
      }).filter(x => x.score >= 60)
        .sort((x, y) => x.closeness - y.closeness || y.score - x.score || x.word.localeCompare(y.word));
      paint();
    } catch (e) {
      out.replaceChildren(h('p', { class: 'err' }, `${e.message}. This tool needs wordtools for meanings.`));
    }
  }
  search();
  return {
    title: `Rhymes with ${target}, means ${meanings.join(' ')}`,
    el: h('div', {},
      h('h1', {}, 'Rhymes that mean'),
      h('p', { class: 'lede' }, 'Words that rhyme with one word and are close in meaning to another, using WordNet.'),
      form, h('div', { class: 'row filters' }, f.row), clickBar(), out),
  };
}
