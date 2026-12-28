// Alliterative and assonant phrases (T6) from a pattern such as "jj nn" or "the jj nn vbz".
// Part-of-speech tags are filled with words that share the seed's sound; other words are kept as typed.
// Uses RiTa.random, so call nextSeed() first and results follow the seed.
import { lexicon, sharesSound, soundOf } from './sound.js';
import { inflect } from './morph.js';

// tag -> [tag of the base word to look for]
const SLOT = { nn: 'nn', nns: 'nn', jj: 'jj', rb: 'rb', vb: 'vb', vbz: 'vb', vbd: 'vb', vbg: 'vb', vbn: 'vb' };
export const TAG_HELP = 'nn noun · nns plural · jj adjective · rb adverb · vb verb · vbz sings · vbd sang · vbg singing · vbn sung';

export const PATTERNS = ['jj nn', 'jj nns', 'nn vbz', 'jj jj nn', 'the jj nn vbz', 'vbg nns', 'nn and nn', 'rb vbn', 'vb the nn'];

export function parsePattern(text) {
  const parts = String(text).trim().split(/\s+/).filter(Boolean);
  return parts.map(p => (Object.hasOwn(SLOT, p.toLowerCase()) ? { tag: p.toLowerCase() } : { text: p }));
}

/** { phrases, pool } where pool is the number of words available per slot. */
export function buildPhrases({ seed, mode, pattern, count = 12, keep = false }) {
  const slots = parsePattern(pattern);
  const match = sharesSound(seed, mode);
  const s = soundOf(seed);
  const pools = new Map();
  for (const { tag } of slots) {
    if (!tag || pools.has(SLOT[tag])) continue;
    // main part of speech only, so "light" isn't offered as a verb
    pools.set(SLOT[tag], lexicon().filter(e => e.pos[0] === SLOT[tag] && e.w.length > 2 && match(e)).map(e => e.w));
  }
  const pool = Object.fromEntries([...pools].map(([k, v]) => [k, v.length]));
  const tagged = slots.filter(x => x.tag);
  if (!tagged.length || [...pools.values()].some(p => !p.length)) return { phrases: [], pool };

  const kept = keep && s ? slots.findIndex(x => x.tag && s.pos.some(t => t === SLOT[x.tag])) : -1;
  const make = () => {
    const used = new Set([s?.w]);
    return slots.map((x, i) => {
      if (x.text) return x.text;
      if (i === kept) return inflect(s.w, x.tag);
      let form = null;
      for (let tries = 0; tries < 12; tries++) {
        const base = RiTa.random(pools.get(SLOT[x.tag]));
        if (used.has(base)) continue;
        form = inflect(base, x.tag);
        // irregular forms can lose the vowel: sing -> sang
        if (mode === 'assonance' && form !== base && soundOf(form)?.stressedVowel !== s?.stressedVowel) continue;
        used.add(base);
        break;
      }
      return form ?? RiTa.random(pools.get(SLOT[x.tag]));
    }).join(' ');
  };
  const phrases = new Set();
  for (let tries = 0; phrases.size < count && tries < count * 8; tries++) phrases.add(make());
  return { phrases: [...phrases], pool, keptWord: kept >= 0 };
}
