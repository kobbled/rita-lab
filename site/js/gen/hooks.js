// Hook ideas for the Lyrics page: the mode's own hook lines, with a word you're after at the end.
import { below, fillLine } from './engine-poem.js';
import { readHook, tidy } from './song.js';
import { isCommon } from '../lib/sound.js';
import { inflect } from '../lib/morph.js';

const MOST_PER_WORD = 6; // when only a word or two fit
const DANGLING = /\s(for|to|with|of|at|on|upon|from|about|against|by)$/; // "feel for" needs something after it
const TRIES = 60; // wordings to try for each hook

/** Hook lengths to try: the chorus line it goes in, then others near it. */
const steady = n => (n % 2 ? { beats: `1${'01'.repeat((n - 1) / 2)}` } : { meter: 'iambic', feet: n / 2 });
const lengthsFrom = n => [n, 6, 7, 8, 5, 9, 4, 10].filter((x, i, all) => x >= 4 && x <= 10 && all.indexOf(x) === i);

// Crude senses WordNet lists under love, person and so on. Words RiTa doesn't know are left out anyway
const SKIP = new Set('screw bang hump ass shit piss whore bastard bitch dyke retard'.split(' '));
const IDEAS = { noun: 'idea_noun', verb: 'idea_verb', adj: 'idea_adj', adjective: 'idea_adj' };
const POOLS = { noun: ['end', 'cend', 'mend'], verb: ['go'], adj: ['look'], adjective: ['look'] };

/** The slots a word can end a hook in: lines written for any noun, verb or adjective, and the mode's own if it's one of their words. */
function slotsFor({ word, pos, e }, pools) {
  if (DANGLING.test(word)) return [];
  // WordNet has "to pain" and "to skin", so RiTa's list, most usual first, has a say when it knows the word
  const usual = e && !e.guessed && !word.includes(' ') ? [...new Set((e.pos || []).map(t => (t.startsWith('nn') ? 'noun' : /^vbp?$/.test(t) ? 'verb' : t === 'jj' ? 'adj' : '')))].filter(Boolean) : [];
  const both = usual.filter(k => pos.some(p => IDEAS[p] === IDEAS[k]));
  const kinds = !pos.length ? usual : both.length ? both.slice(0, 1) : usual.length ? [] : pos;
  return kinds.filter(k => IDEAS[k]).flatMap(k => [IDEAS[k], ...POOLS[k].filter(p => pools[p].has(word))]);
}

/**
 * Hooks that end in these words. hits: from rhymesThatMean(), best first. mood: '' for any. n: syllables wanted, if they fit.
 * Returns up to most of [{ text, word, why, n }], each word once before any comes back. The same seed gives the same hooks.
 */
export function suggestHooks(writer, hits, { mood = '', n = 6, most = 8, seed = 1 } = {}) {
  const { rules, vars } = writer.mode;
  const moods = mood ? [mood] : vars.mood.values;
  const kept = writer.vars.mood;
  const pools = {};
  const stocks = new Map(); // mood -> wordings by the slot they end in
  for (const m of moods) {
    writer.vars.mood = m;
    for (const p of ['end', 'cend', 'mend', 'go', 'look']) { pools[p] ??= new Set(); writer.words(p).forEach(w => pools[p].add(w.text)); }
    const bySlot = {};
    for (const rule of ['hook', `hook_${m}`, 'idea_noun', 'idea_verb', 'idea_adj'].filter(r => rules[r])) {
      for (const group of writer.stock(rule)) {
        const [line] = group[0];
        const last = line.items[line.items.length - 1];
        if (last.pool) (bySlot[last.pool === 'idea' ? rule : last.pool] ??= []).push(group);
      }
    }
    stocks.set(m, bySlot);
  }
  RiTa.randomSeed(seed); // after the stocks, which use a seed of their own

  const usable = hits.filter(x => !SKIP.has(x.word) && (x.why === 'your word' || isCommon(x.word.split(' ').pop())));
  const near = usable.filter(x => x.closeness < 3);
  // words in the same family can be opposites (fear and liking), so only when there's nothing else
  const words = (near.some(x => slotsFor(x, pools).length) ? near : usable).map(x => ({ ...x, slots: slotsFor(x, pools) })).filter(x => x.slots.length);
  // closest in meaning first, with a little shuffling so asking again brings up others
  const order = words.map(x => [x, x.closeness + (x.score < 100 ? 0.5 : 0) + RiTa.random() * 1.5]).sort((a, b) => a[1] - b[1]).map(p => p[0]);
  const out = [];
  const said = new Set();
  for (let round = 0; round < MOST_PER_WORD && out.length < most; round++) {
    for (const x of order) {
      if (out.length >= most) break;
      const got = hookFor(x);
      if (got) { out.push(got); said.add(got.wording); }
    }
  }
  if (kept !== undefined) writer.vars.mood = kept;
  return out.map(({ wording, ...x }) => x);

  function hookFor({ word, why, slots }) {
    const lengths = lengthsFrom(n);
    for (let i = 0; i < TRIES; i++) {
      const m = moods[below(moods.length)];
      writer.vars.mood = m;
      const groups = stocks.get(m)[slots[below(slots.length)]];
      if (!groups) continue;
      const group = groups[below(groups.length)];
      const [line] = group[below(group.length)];
      const at = line.items.length - 1;
      const { form } = line.items[at];
      const wording = line.items.map(it => it.word || `<${it.pool}>`).join(' ');
      if (said.has(wording)) continue;
      const items = [...line.items.slice(0, at), { word: form ? inflect(word, { s: 'vbz', ed: 'vbd', ing: 'vbg', pp: 'vbn' }[form]) : word }];
      if (items.slice(0, at).some(it => it.word?.toLowerCase() === word)) continue;
      // the length asked for gets the first half of the tries to itself
      const size = lengths[i < TRIES / 2 ? 0 : below(lengths.length)];
      const got = fillLine(writer, { items, gaps: line.gaps }, steady(size), { used: new Set([word]), bound: {} }, null);
      if (got && readHook(got.text)) return { text: tidy(got.text), word, why, n: got.n, wording };
    }
    return null;
  }
}
