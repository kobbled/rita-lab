// Inflection helpers around RiTa's conjugator.
import { lexicon, soundOf } from './sound.js';

const person = tense => ({ tense, person: RiTa.THIRD, number: RiTa.SINGULAR });

/** RiTa 4.1.0 writes "paniced", "panicing". English adds a k after a vowel + c. */
const fixC = (base, form) => (/[aeiou]c$/.test(base) ? form.replace(new RegExp(`^${base}(?=ed|ing)`), `${base}k`) : form);

/** RiTa gives "shamen", "talismen" and leaves "prism" as it is. */
export const plural = w => (/(shaman|talisman|caiman|ottoman|prism|schism|organism|mechanism)$/i.test(w) ? `${w}s` : RiTa.pluralize(w));

/** Inflect a base word to a Penn tag: nns, vbz, vbd, vbg, vbn. Other tags return it unchanged. */
export function inflect(base, tag) {
  try {
    switch (tag) {
      case 'nns': return plural(base);
      case 'vbz': return RiTa.conjugate(base, person(RiTa.PRESENT));
      case 'vbd': return fixC(base, RiTa.conjugate(base, person(RiTa.PAST)));
      case 'vbg': return fixC(base, RiTa.presentPart(base));
      case 'vbn': return fixC(base, RiTa.pastPart(base));
      default: return base;
    }
  } catch { return base; }
}

const VERB_FORMS = [
  ['vb', 'base', 'to …'], ['vbz', 'present, he/she/it', 'she …'], ['vbd', 'past', 'yesterday she …'],
  ['vbg', 'present participle', 'she is …'], ['vbn', 'past participle', 'she has …'],
];

let bases = null; // inflected verb form -> base (sang -> sing)
function baseOf(w) {
  if (!bases) {
    bases = new Map();
    for (const e of lexicon()) {
      if (!e.pos.includes('vb')) continue;
      for (const tag of ['vbz', 'vbd', 'vbg', 'vbn']) {
        const form = inflect(e.w, tag);
        if (form !== e.w && !bases.has(form)) bases.set(form, e.w);
      }
    }
  }
  return bases.get(w);
}

/**
 * What a word can be inflected as: { noun, verb } hold the base form, or null (sang -> verb "sing",
 * wolves -> noun "wolf"). Unknown words are treated as both.
 */
export function wordKinds(w) {
  if (!RiTa.hasWord(w)) return { noun: w, verb: w };
  const tags = soundOf(w)?.pos || RiTa.pos(w); // the lexicon lists every tag; RiTa.pos only the likeliest
  const verb = tags.some(t => t === 'vb' || t === 'vbp') ? w : baseOf(w) || null;
  const noun = tags.some(t => t === 'nn' || t === 'nns') ? RiTa.singularize(w) : null;
  return { noun, verb };
}

export const verbForms = w => VERB_FORMS.map(([tag, name, hint]) => ({ tag, name, hint, form: inflect(w, tag) }));

/** Forms of a singular noun. */
export function nounForms(w) {
  const single = w;
  const many = plural(single);
  const possessive = x => (x.endsWith('s') ? `${x}’` : `${x}’s`);
  return [
    { tag: 'nn', name: 'singular', hint: 'one …', form: single },
    { tag: 'nns', name: 'plural', hint: 'two …', form: many },
    { tag: 'art', name: 'with a/an', hint: '', form: RiTa.articlize(single) },
    { tag: 'poss', name: 'possessive', hint: '', form: `${single}’s` },
    { tag: 'poss2', name: 'plural possessive', hint: '', form: possessive(many) },
  ];
}
