// A character's lines (M11.8): a new line in the style of a text (Markov, js/lib/markov.js), bent by their way of speaking (generators/story/voices.json).
import { HURTFUL } from '../lib/leaveout.js';
import { generate, isWord, join } from '../lib/markov.js';

let file = null;
/** The ways of speaking: { voices: { text: [templates] }, suggest: { genre: text id }, you, absent }. */
export function loadVoices() {
  file ??= fetch('generators/story/voices.json').then(r => {
    if (!r.ok) throw new Error(`Couldn’t load the voices (HTTP ${r.status})`);
    return r.json();
  }).catch(e => { file = null; throw e; });
  return file;
}

const WEAK = new Set('a an the of and or but nor to in on at by for from with into upon unto as if than that which who whose whom when while where my thy thine your his her its our their is are was were be been am i he she we they it so no not very shall will would should could can may might must do does did has have had this these those every each some any all o oh'.split(' '));
const cap = s => s.replace(/\p{L}/u, c => c.toUpperCase());

/** Can this be said aloud as a whole line? */
function sayable(tokens) {
  const text = join(tokens);
  if (/[“”"()[\]{}_*<>|$@&\\/\d]/.test(text) || /\b(?!I\b)[A-Z]{2,}\b/.test(text)) return false;
  if (/(?:^|\s)['‘’](?!t(?:is|was|will|were)\b)/i.test(text)) return false; // the start of a quotation
  if (HURTFUL.test(text)) return false;
  const words = tokens.filter(isWord);
  return !WEAK.has(words[words.length - 1].toLowerCase());
}

/** The words of a line without the punctuation at its ends. */
const bare = tokens => cap(join(tokens).replace(/'/g, '’').replace(/, — /g, ' — ').replace(/^[^\p{L}]+/u, '').replace(/[^\p{L}\p{N}]+$/u, ''));

/** Everything a text holds, so a line that's only copied out can be refused. Make it once per text. */
export const linesIn = model => new Set(model.units().map(plain));
const plain = tokens => tokens.filter(isWord).join(' ').toLowerCase();

/**
 * One line of speech, or null if the text can't give one. RiTa's seed decides it, so set that first.
 * voice: a key of voices. known: linesIn(model). you: a name to be spoken to by, if the voice uses one.
 */
export function speak({ voices, you, absent }, { model, known, voice, name = '' }) {
  const templates = voices[voice];
  if (!templates) throw new Error(`There’s no voice called “${voice}”`);
  const line = () => generate([{ model, weight: 1 }], { n: 3, copyLimit: 5, min: 4, max: 12, ending: 2, ms: 1200, accept: t => sayable(t) && !known.has(plain(t)) })
    // a very small or strange text may only have short lines
    || generate([{ model, weight: 1 }], { n: 2, min: 2, max: 12, ms: 800, accept: sayable });
  const template = RiTa.random(templates);
  const a = line();
  const b = a && (template.includes('LINE2') ? line() : a);
  if (!b) return null;
  const words = bare(a.tokens).split(' ');
  const some = n => words.slice(0, n).join(' ').replace(/[^\p{L}\p{N}]+$/u, '');
  // stop before a weak word where possible: “The rose”, not “The rose of”
  let first = Math.max(2, Math.min(4, words.length - 2));
  while (first > 2 && WEAK.has(words[first - 1].toLowerCase())) first--;
  let last = Math.max(1, words.length - 2);
  while (last < words.length - 1 && WEAK.has(words[last].toLowerCase())) last++;
  const filled = { LINE: bare(a.tokens), LINE2: bare(b.tokens), START: some(first), END: cap(words.slice(last).join(' ')), YOU: name || RiTa.random(you), ABSENT: RiTa.random(absent) };
  const text = RiTa.evaluate(template).replace(/\b(?:LINE2?|START|END|YOU|ABSENT)\b/g, k => filled[k]);
  return cap(text.replace(/([?!])\?/g, '$1').replace(/([?!…])\./g, '$1').replace(/ {2,}/g, ' ').trim());
}
