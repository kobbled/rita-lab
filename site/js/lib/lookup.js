// Ask wordtools (CMUdict) about words RiTa would only guess, so names and rare words scan properly.
import { api, wordtoolsOnline } from './api.js';
import { learn, soundOf } from './sound.js';

const asked = new Set();
/** Look up any guessed words. Resolves to true if a pronunciation was learned, so the caller can redraw. */
export async function checkGuesses(words) {
  const todo = [...new Set(words.map(w => soundOf(w)).filter(s => s?.guessed).map(s => s.w))].filter(w => !asked.has(w)).slice(0, 40);
  if (!todo.length || wordtoolsOnline() === false) return false;
  let found = false;
  todo.forEach(w => asked.add(w));
  const next = async () => {
    for (let w = todo.shift(); w; w = todo.shift()) {
      try {
        const p = (await api.pronounce(w)).pronunciations[0];
        if (p) { learn(w, p.phones); found = true; }
      } catch { asked.delete(w); }
    }
  };
  await Promise.all([next(), next(), next()]);
  return found;
}
