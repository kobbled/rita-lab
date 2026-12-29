// A sentence nobody wrote, in a whole author's style (M14.5): for the horror kit's papers. Needs that author's model (authors.mjs).
import { generate, isWord, join } from '../lib/markov.js';
import { openCorpus } from '../lib/corpora.js';
import { HURTFUL } from '../lib/leaveout.js';

/** An author's model, or null if it isn't on this computer or can't be reached: a sheet does without. */
export const authorModel = id => openCorpus(`author-${id}`).then(c => c.model, () => null);

const LOOSE = /^(?:and|but|or|nor|the|a|an|of|to|in|on|at|by|with|from|for|as|that|which|who|had|was|were|is|his|her|my|their)$/i;
/** One whole sentence of ordinary words, with nobody's name in it. */
function stands(model, tokens) {
  const words = tokens.filter(isWord);
  return /^[.!]$/.test(tokens.at(-1)) && !LOOSE.test(words.at(-1)) && tokens.slice(0, -1).every(t => /^[\p{L}'-]+$|^[,;]$/u.test(t) && !/^'|'$/.test(t))
    && words.every((w, i) => !/^\p{Lu}/u.test(w) || /^I('|$)/.test(w) || (!i && model.has(w.toLowerCase())))
    && words.every(w => /['-]/.test(w) || RiTa.hasWord(w.toLowerCase())) && !HURTFUL.test(words.join(' '));
}

/** The same seed gives the same sentence. */
export function passage(model, seed) {
  RiTa.randomSeed(seed);
  const got = generate([{ model, weight: 1 }], { n: 4, copyLimit: 6, min: 7, max: 14, ending: 2, accept: t => stands(model, t) });
  return got && join(got.tokens);
}
