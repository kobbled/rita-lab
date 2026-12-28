// Words close in meaning to others (WordNet), and the ones among them that rhyme. Used by Rhymes that mean and the Lyrics page.
import { api } from './api.js';
import { distance, score as closeness100, soundOf } from './sound.js';

// [relation, depth, closeness 1-3, description]
const RINGS = [
  ['synonyms', 1, 1, 'means the same'], ['narrower', 3, 1, 'a kind of'], ['related', 1, 1, 'same root as'],
  ['synonyms', 2, 2, 'similar to'], ['related', 2, 2, 'connected with'], ['broader', 2, 3, 'broader than'], ['sisters', 1, 3, 'in the same family as'],
];

/** word -> { closeness, why, pos: Set of noun, verb, adjective… } for everything near the meanings in WordNet. Throws only if every lookup fails. */
async function neighbourhood(meanings) {
  const jobs = meanings.flatMap(m => RINGS.map(r => ({ m, r })));
  const results = await Promise.allSettled(jobs.map(({ m, r }) => api.related(m, r[0], r[1])));
  if (results.every(r => r.status === 'rejected')) throw results[0].reason;
  const words = new Map();
  jobs.forEach(({ m, r: [, , closeness, why] }, i) => {
    for (const x of results[i].value?.words || []) {
      const w = x.word.toLowerCase();
      const c = x.depth > 1 ? Math.max(closeness, 2) : closeness;
      // parts of speech come from the closest matches only: "fright" near fear is a noun
      if (!words.has(w) || words.get(w).closeness > c) words.set(w, { closeness: c, why: `${why} “${m}”`, pos: new Set() });
      if (words.get(w).closeness === c && x.pos) words.get(w).pos.add(x.pos);
    }
  });
  for (const m of meanings) words.set(m, { closeness: 1, why: 'your word', pos: new Set() });
  return { words, partial: results.some(r => r.status === 'rejected') };
}

/** The meanings typed: up to three words. */
export const meaningsOf = text => [...new Set(String(text || '').toLowerCase().match(/[a-z][a-z'-]*/g) || [])].slice(0, 3);

/**
 * Words near the meanings that rhyme with target, closest in meaning first. Without a target, all of them.
 * Returns { hits: [{ word, e (its sound, or null), score (100 rhymes, 60 and up nearly), closeness (1-3), why, pos }], pool, partial }.
 * pool: how many words were near in meaning. partial: some lookups failed. Throws if wordtools can't be reached.
 */
export async function rhymesThatMean(target, meanings) {
  const s = target ? soundOf(target) : null;
  const near = await neighbourhood(meanings);
  // CMUdict knows rhymes RiTa doesn't; everything else is scored from its sound
  const cmu = target ? await api.rhymes(target).catch(() => null) : null;
  const perfect = new Set((cmu?.by_syllables || []).flatMap(g => g.words));
  const scoreOf = w => {
    if (!target) return 100;
    const last = w.split(' ').pop(); // "stage fright" rhymes by its last word
    if (last === target) return 0;
    if (perfect.has(last)) return 100;
    const e = soundOf(last);
    return s && e && e.rhyme.v.length === s.rhyme.v.length ? closeness100(distance(s.rhyme, e.rhyme)) : 0;
  };
  const hits = [...near.words].map(([word, m]) => ({ word, e: soundOf(word), score: scoreOf(word), closeness: m.closeness, why: m.why, pos: [...m.pos] }))
    .filter(x => x.score >= 60)
    .sort((x, y) => x.closeness - y.closeness || y.score - x.score || x.word.localeCompare(y.word));
  return { hits, pool: near.words.size, partial: near.partial };
}
