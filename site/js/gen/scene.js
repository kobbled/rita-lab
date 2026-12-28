// Ekphrastic poems (M10.9a): read a description of a picture and sort its words by what they can do in a line.
//   "A girl in a blue dress is reading a letter by the window. Light falls on the table."
//   figure: the girl (she)    things: blue dress, letter, window, light, table
//   where: by the window, on the table    doing: reading a letter    event: the light is falling on the table
// It's a small parser over RiTa's part-of-speech tags: noun phrases, the phrases a preposition starts, and who does what.
import { inflect, wordKinds } from '../lib/morph.js';
import { soundOf } from '../lib/sound.js';
import { ALONE, BEINGS, EITHER, MASS } from './yourwords.js';

const set = s => new Set(s.trim().split(/\s+/));
const SHE = set('woman women girl girls lady ladies mother grandmother wife queen princess goddess nun bride widow sister daughter aunt maid milkmaid actress ballerina mermaid heroine madonna nymph waitress seamstress');
const HE = set('man men boy boys gentleman gentlemen father grandfather husband king prince god monk groom widower brother son uncle knight shepherd fisherman fishermen sailor emperor pope bishop');
const PEOPLE = new Set([...SHE, ...HE, ...set(`person people figure figures child children baby couple crowd lover lovers friend friends stranger strangers dancer dancers worker workers farmer farmers peasant
peasants soldier soldiers sitter model saint saints angel angels ghost ghosts poet painter musician player players singer singers bather bathers rider riders traveller traveler hunter hunters priest doctor nurse teacher
student servant servants merchant beggar thief hero giant skater skaters swimmer reader sleeper walker walkers family twins kid kids passenger passengers driver customer customers waiter bartender astronaut guitarist pianist violinist drummer cook chef clown acrobat juggler rower gardener writer artist scientist judge lawyer butcher baker barber drinker smoker
clerk maestro tourist pilgrim pirate prisoner refugee slave witch wizard mourner guest neighbor neighbour teenager adult boxer wrestler athlete runner cyclist busker conductor orphan hermit philosopher scholar`)]);
/** Is it somebody? Plurals and -man, -woman count too. */
const isPerson = w => PEOPLE.has(w) || (/s$/.test(w) && PEOPLE.has(w.slice(0, -1))) || (/.(man|men|woman|women)$/.test(w) && !/^(human|german|roman|talisman|ottoman|caiman|specimen|abdomen|omen|semen|stamen)$/.test(w));
// names that are also ordinary words to RiTa, or that only start a sentence
const NAMED = { venus: 'she', mary: 'she', eve: 'she', judith: 'she', salome: 'she', leda: 'she', medusa: 'she', diana: 'she', ophelia: 'she', persephone: 'she', aphrodite: 'she', athena: 'she', magdalene: 'she', mars: 'he', apollo: 'he', adam: 'he', icarus: 'he', narcissus: 'he', christ: 'he', jesus: 'he', david: 'he', cupid: 'he', orpheus: 'he', bacchus: 'he', saturn: 'he', neptune: 'he', zeus: 'he', hercules: 'he' };
const NOT_PEOPLE = set('mount lake river'); // Mount Fuji
const ANIMALS = set('dog dogs cat cats horse horses bird birds crow crows owl swan swans cow cows sheep lamb goat bull deer stag fox wolf wolves lion lions tiger bear rabbit hare fish monkey elephant parrot peacock dove doves gull gulls raven eagle snake dragon unicorn butterfly moth bee');
const COLORS = set('red blue yellow green orange purple violet pink brown black white grey gray gold golden silver crimson scarlet ochre amber indigo turquoise teal ivory cream beige umber sienna vermilion cobalt azure emerald maroon olive navy rose lilac mauve');
const PREPS = set('in on at by beside near behind under beneath against over above across along between through outside inside beyond before below among around past into onto toward towards upon');
const OTHER_PREPS = set('of with from to for about like without off down up during after until as');
const DETS = set('a an the his her their its my your our this that these those some no each every several many few all both another two three four five six seven eight nine ten');
const OWNED = set('his her their its my your our');
const PRONOUNS = { she: 'she', he: 'he', they: 'they', her: 'she', him: 'he' };
const AUX = set('is are was were be been being am has have had do does did will would can could keep keeps may might must shall should');
const STOPS = set('and or but while as that which who whom whose where when because if then so than there here it we you i');
const LINKS = set('seem seems look looks appear appears feel feels'); // "the sky looks grey"
const VAGUE = set('painting picture photo photograph image scene view artwork work portrait canvas front back side middle center centre top bottom left right kind sort lot part way one something someone somebody nothing nobody everything thing things pair group number foreground background distance hint bit look style composition favourite favorite statue sculpture bust drawing sketch print fresco tapestry');
const CLOTHES = set('dress suit coat hat shirt cloak robe robes gown skirt jacket uniform scarf shawl apron veil clothes boots shoes gloves cap bonnet dresses suits coats hats jeans sweater armour armor rags silk velvet lace tutu tutus trousers pants tie jumper pyjamas pajamas'); // "in a blue dress" isn't a place
const ABSTRACT = set('perspective composition experience condition recreation reproduction parody interpretation change changes more most other others half portion addition fact order serve result type types sense degree use effect effects moment appearance indication indications place set position support original features feature details detail latter former example case time kinds sorts size scale look looks shows show lies forms stretches manner means purpose reference attention presence importance rest variety range extent aspect aspects element elements viewer viewers visitor visitors sublime sense action vision domination harvest');
const isAbstract = w => ABSTRACT.has(w) || /.{4}(ity|ism|escence|ology)$/.test(w);
// verbs that say nothing you could see, so "the bird is appearing" is left out
const WEAK = set('appear seem represent depict show include contain exist emphasize emphasise express create constitute suggest belong relate find portray indicate employ intensify embody convey illustrate measure become allow serve help continue defeat make have resemble refer mean consist derive tend begin start render use provide produce exemplify reveal contrast highlight add evoke accompany occur');
// nouns first, whatever the lexicon says they can do: rolling hills and wheat fields
const NOUNISH = set('house field form paint clothe head ship light eye thread feature colour color shadow shoulder hand face arm leg stone flower tree window floor bed book back');
const PARTICLES = set('van von der den de da di del della du la le el');
const NOT_A_LOOK = set('on off out in up down away seen shown visible present positioned painted assumed held built revealed dressed featured hung depicted placed located situated portrayed represented covered set made done found able likely similar various several other certain main'); // "a crucifix can be seen" doesn't make it a seen crucifix
const SPOTS = set('foreground background distance corner middle'); // no use as things, but "in the distance" is a place
const PEOPLE_BY_S = /^(men|women|children|people|feet|teeth|geese|mice|wolves|sheep)$/;

const MASS_TOO = set('foam moss air ivy music lightning traffic steam dusk dawn night fruit laughter hair skin grass sand paint oil wine water winter summer autumn spring evening morning');

const lower = w => w.toLowerCase();
const tagsOf = w => { const e = soundOf(w); return e && !e.guessed ? e.pos || [] : []; };
const canNoun = w => { if (/[^e]ed$/.test(w) && w.length > 5) return false; const t = tagsOf(w); return t.length ? t.some(x => x.startsWith('nn')) : !/(ly|ing|ed)$/.test(w); };
const canAdj = w => COLORS.has(w) || tagsOf(w).some(x => x === 'jj');
const small = w => PREPS.has(w) || OTHER_PREPS.has(w) || DETS.has(w) || AUX.has(w) || STOPS.has(w) || w in PRONOUNS || /^(not|very|quite|almost|just|only|still|also|too|out|away|alone|asleep|nowhere|everywhere|together|late|early)$/.test(w);
const isBeing = w => isPerson(w) || ANIMALS.has(w) || BEINGS.has(w) || BEINGS.has(w.replace(/s$/, ''));
const JUNK = set('idk lol kinda sorta gonna wanna um uh etc btw w ok okay really maybe');
const isIng = w => /ing$/.test(w) && w.length > 4 && !/^(bring|cling|fling|sling|spring|sting|string|swing|thing|wring|nothing|something|anything|everything|evening|morning|ceiling|railing|building|clothing|wedding|painting|earring|drawing|lightning|offspring|pudding|lining|opening|herring|engraving|carving)$/.test(w);
const isPlural = w => PEOPLE_BY_S.test(w) || (/s$/.test(w) && !/(ss|us|is)$/.test(w) && (!tagsOf(w).length || tagsOf(w)[0] === 'nns' || wordKinds(w).noun !== w));
const firstAdj = w => COLORS.has(w) || tagsOf(w)[0] === 'jj' || (w.includes('-') && !tagsOf(w).length);
const owns = w => /('s|s')$/.test(w); // the woman's hands
/** looks -> look, reading -> read, rises -> rise */
function baseVerb(w) {
  const known = wordKinds(w).verb;
  if (known && known !== w) return known;
  const tries = isIng(w) ? [w.slice(0, -3), `${w.slice(0, -3)}e`, w.slice(0, -4)] : /s$/.test(w) ? [w.slice(0, -1), ...(/es$/.test(w) ? [w.slice(0, -2)] : []), w.replace(/ies$/, 'y')] : [];
  return tries.find(x => x !== w && tagsOf(x).some(y => /^vb/.test(y))) || known;
}

/** Text -> clauses' tokens: [{ w (lower case), text, tag, name, end (punctuation after it) }]. */
function read(text) {
  // symbols mean something in pools and rules, so only words and punctuation get through
  let clean = String(text).replace(/’/g, "'").replace(/<[^>]*>/g, ' ').replace(/[^\p{L}\p{M}\p{N}\s.,;:!?'"“”()—–-]/gu, ' ').replace(/(\p{L})[.:;,!?](?=\p{L})/gu, '$1. ').replace(/\b(it|he|she|there|that|here|what|who)'s\b/gi, '$1 is').replace(/\b(they|we|you)'re\b/gi, '$1 are').replace(/\bI'm\b/g, 'I am').replace(/[–—]/g, ', ').replace(/\w+n't\b/gi, 'not');
  if (!/\p{Ll}/u.test(clean)) clean = clean.toLowerCase(); // ALL CAPITALS
  return clean.split(/(?<=[.!?;:])\s+|\n+/).map(s => {
    const tokens = [];
    for (const raw of s.split(/\s+|(?<=—|--)|(?=—|--)/).filter(Boolean)) {
      const core = raw.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, '');
      if (!core) { if (tokens.length) tokens[tokens.length - 1].end = true; continue; }
      if (JUNK.has(lower(core)) || /^[^aio]$/i.test(core) || /^\d+$/.test(core)) continue;
      if (/^["“(]/.test(raw) && tokens.length) tokens[tokens.length - 1].end = true;
      const particle = PARTICLES.has(core) && tokens[tokens.length - 1]?.name && !tokens[tokens.length - 1].end;
      tokens.push({ w: lower(core), text: core, end: /[,.;:!?)"”]$/.test(raw), name: particle || /^\p{Lu}/u.test(core) && core !== 'I' && (tokens.length > 0 || Object.hasOwn(NAMED, lower(core)) || (!RiTa.hasWord(lower(core)) && !tagsOf(lower(core)).length && !small(lower(core)) && !isBeing(lower(core)) && !/s$/.test(core))) });
    }
    if (tokens.length) RiTa.pos(tokens.map(t => t.w)).forEach((tag, i) => { if (tokens[i]) tokens[i].tag = tag; });
    return tokens;
  }).filter(s => s.length);
}

const verbForm = w => tagsOf(w).some(x => x === 'vbz' || x === 'vb');

/** Is the word at i a verb that says what the noun before it does? */
function verbAt(s, i, plural) {
  const t = s[i];
  if (!t || small(t.w) || t.name || isPerson(t.w) || owns(t.w)) return false;
  const before = s[i - 1];
  if (before && !before.end && (PREPS.has(before.w) || OTHER_PREPS.has(before.w) || DETS.has(before.w))) return false;
  const verbOf = baseVerb(t.w);
  if ((NOUNISH.has(verbOf) && !(s[i + 1] && !t.end && (DETS.has(s[i + 1].w) || isIng(t.w)))) || (s[i + 1]?.w === 'of' && !t.end)) return false;
  // "engulfed in shadow" is done to it; "walked over the hill" isn't
  if (/ed$/.test(t.w) && !ALONE.has(verbOf) && !(s[i + 1] && !t.end && DETS.has(s[i + 1].w))) return false;
  // icy mountains, winding paths
  if (isIng(t.w) && before?.end && (ALONE.has(verbOf) || /^(winding|rolling|flowing)$/.test(t.w)) && !t.end && s[i + 1] && !small(s[i + 1].w) && canNoun(s[i + 1].w) && !/ly$/.test(s[i + 1].w)) return false;
  if (isIng(t.w)) return !!baseVerb(t.w) && !(canNoun(t.w) && t.tag === 'nn' && !tagsOf(t.w).includes('vbg'));
  const tags = tagsOf(t.w);
  if (/^vb[zdp]?$/.test(t.tag) && tags.some(x => /^vb/.test(x))) return true;
  // "the girl looks", "the boats drift": a verb that could be a noun, with nothing left for it to belong to
  const next = s[i + 1];
  const open = t.end || !next || PREPS.has(next.w) || OTHER_PREPS.has(next.w) || DETS.has(next.w) || STOPS.has(next.w) || /^rb/.test(next.tag) || firstAdj(next.w) || small(next.w);
  if (!open) return false;
  if (tags.includes('nns') && !/^vb/.test(tagsOf(baseVerb(t.w) || '')[0]) && next && !t.end && tagsOf(next.w).some(x => x === 'vb' || x === 'vbp') && (!firstAdj(next.w) || PREPS.has(s[i + 2]?.w))) return false; // willow branches lean
  if (plural) return !firstAdj(t.w) && tags.some(x => x === 'vb' || x === 'vbp');
  const verb = baseVerb(t.w);
  return !!verb && verb !== t.w && /s$/.test(t.w) && tagsOf(verb).some(x => /^vb/.test(x));
}

/** The noun phrase starting at i: { det, adjs, head, words, to, plural, mass } or null. */
function phraseAt(s, i) {
  let k = i;
  let det = '';
  while (s[k] && DETS.has(s[k].w) && !s[k].name) { det = s[k].w; k += 1; if (s[k - 1].end) return null; }
  let from = k;
  let last = -1;
  for (; k < s.length; k++) {
    const { w, name, end } = s[k];
    if (owns(w)) { from = k + 1; last = -1; det = 'the'; if (end) return null; continue; }
    if (w === 'and' && last < 0 && k > from && canAdj(s[k + 1]?.w || '')) continue; // cold and empty street
    if (last < 0 && canAdj(w) && !end && s[k + 1]?.w === 'and' && canAdj(s[k + 2]?.w || '') && s[k + 3] && !s[k + 2].end && !small(s[k + 3].w)) continue; // a dark and stormy sky
    if (small(w)) break;
    if (name && last >= 0) break;
    if (last >= 0 && isIng(w)) break; // a woman lying on a bed
    if (last >= 0 && firstAdj(w) && !(firstAdj(s[last].w) && !s[last].end)) break; // hands open, but a white wooden house
    // two empty chairs: "chairs" isn't what the empty does
    if (last >= 0 && !(firstAdj(s[last].w) && !s[last].end && /^nn/.test(tagsOf(w)[0])) && verbAt(s, k, isPlural(s[last].w))) break;
    const next = s[k + 1];
    const more = next && !end && !small(next.w) && canNoun(next.w);
    if (canNoun(w) && !(firstAdj(w) && !more && !det && !COLORS.has(w))) {
      if (/ing$/.test(w) && !more && !det) break;
      last = k;
    } else if (!(canAdj(w) || /^(jj|vbn|vbd)/.test(s[k].tag) || (/(ing|ed)$/.test(w) && (det || k > from)) || !RiTa.hasWord(w))) break;
    if (end) { if (last === k || !(canAdj(next?.w || '') || canNoun(next?.w || '')) || last >= 0) break; }
  }
  if (last < 0) return null;
  // "a hand resting": a colour or adjective alone at the end isn't a thing ("dressed in blue")
  const words = s.slice(from, last + 1);
  const head = words[words.length - 1];
  if (!det && COLORS.has(head.w) && words.every(t => COLORS.has(t.w) || t.w === 'and')) return { colors: words.filter(t => t.w !== 'and').map(t => t.w), to: last + 1 };
  const adjs = words.slice(0, -1).filter(t => t.w !== 'and' && !(NOT_A_LOOK.has(t.w)) && !/ly$/.test(t.w)).map(t => (t.name ? t.text : t.w)); // Italian, not italian
  const plural = isPlural(head.w);
  const name = head.name && (!det || !RiTa.hasWord(head.w) || Object.hasOwn(NAMED, head.w));
  const mass = !plural && !/^(an?|one|each|every|another)$/.test(det) && (MASS.has(head.w) || MASS_TOO.has(head.w) || /(ness|light|shine)$/.test(head.w) || (!det && !name && !isBeing(head.w) && PREPS.has(s[i - 1]?.w))); // at dusk
  return { det, adjs, head: head.w, text: head.text, name, plural, mass, being: isBeing(head.w), to: last + 1, end: head.end };
}

/** What a verb phrase says from i on, as "reading a letter": [longest, shorter...], and where it stops. */
function actionAt(s, i) {
  const verb = baseVerb(s[i].w) || s[i].w;
  const ing = isIng(s[i].w) ? s[i].w : inflect(verb, 'vbg');
  const words = [ing];
  const stops = []; // lengths at which it can end
  if (ALONE.has(verb) || EITHER.has(verb) || s[i].end) stops.push(1);
  let k = i + 1;
  if (!s[i].end) {
    while (k < s.length && words.length < 7) {
      const { w, end } = s[k];
      if (STOPS.has(w) || AUX.has(w) || /^(she|he|they)$/.test(w) || (isIng(w) && verbAt(s, k))) break;
      if (DETS.has(w) || !small(w)) {
        const np = phraseAt(s, k);
        if (np && VAGUE.has(np.head) && words[words.length - 1] === 'with') break; // with his back to us
        if (!np && canAdj(w) && words.length === 1) { words.push(w); stops.push(words.length); k += 1; if (end) break; continue; } // hanging open
        if (!np || np.colors) { if (np || !/^(rb|rp|in)/.test(s[k].tag)) break; words.push(w); stops.push(words.length); if (end) { k += 1; break; } k += 1; continue; }
        for (; k < np.to; k++) words.push(s[k].name ? s[k].text : s[k].w);
        if (!(PREPS.has(s[k]?.w) && (s[k + 1]?.w === np.head || (words.includes('with') && !np.end)))) stops.push(words.length); // arm in arm
        if (np.end) break;
        if (s[k] && verbAt(s, k, np.plural)) break;
        continue;
      }
      words.push(w);
      k += 1;
      if (w in PRONOUNS || (/^(up|down|off|out|away)$/.test(w) && (end || !DETS.has(s[k]?.w)))) stops.push(words.length);
      if (end) break;
    }
  }
  return { texts: stops.filter(n => n <= 7).reverse().map(n => words.slice(0, n).join(' ')), to: Math.max(k, i + 1) };
}

/**
 * Read a description. Returns {
 *   figure: { she|he|they|it, plural, texts: ['the girl', 'the young girl'] } or null (the first person, or else the first animal),
 *   one, many, count: things to follow "the" (one of it, several) and "a"; where: 'by the window'; doing: 'reading a letter';
 *   event: 'the light is falling on the table'; color, adj }.
 */
export function readScene(text, { not = '' } = {}) {
  const skip = new Set(not.toLowerCase().split(/\s+/).filter(w => w.length > 3)); // the artist, who isn't in the picture
  const out = { one: new Set(), many: new Set(), count: new Set(), where: new Set(), doing: new Set(), event: new Set(), color: new Set(), adj: new Set() };
  const beings = [];
  const acts = []; // { who: a phrase or 'pronoun', texts }
  const said = {}; // the pronouns used
  const sentences = read(text);
  const nameOf = np => [...np.adjs.slice(-1), np.head];
  const add = np => {
    np = { ...np, adjs: np.adjs.filter(a => a !== 'own') };
    for (const a of np.adjs) { if (COLORS.has(a)) out.color.add(a); else if (canAdj(a) && tagsOf(a)[0]?.startsWith('jj')) out.adj.add(a); }
    if (np.being) beings.push(np);
    if (np.name || VAGUE.has(np.head) || isAbstract(np.head)) return;
    const texts = [np.head, ...(np.adjs.length ? [nameOf(np).join(' ')] : []), ...(np.of ? [`${np.head} of ${np.of}`] : [])];
    for (const t of texts) { out[np.plural ? 'many' : 'one'].add(t); if (!np.plural && !np.mass) out.count.add(t); }
  };
  for (const s of sentences) {
    let subject = null; // what the next verb belongs to
    let recent = null; // the last person or animal, for "who"
    let acted = false;
    let prep = '';
    let i = 0;
    while (i < s.length) {
      const { w, end } = s[i];
      if (w === 'who' && recent) { subject = recent; prep = ''; i += 1; continue; }
      if (w in PRONOUNS && !(OWNED.has(w) && s[i + 1] && !small(s[i + 1].w) && !end)) { said[PRONOUNS[w]] = true; if (!/^(her|him)$/.test(w)) subject = 'pronoun'; prep = ''; i += 1; continue; }
      if (/^(as|after|before|until)$/.test(w) && s[i + 1] && (DETS.has(s[i + 1].w) || s[i + 1].w in PRONOUNS)) { const np = phraseAt(s, i + 1); if (s[i + 1].w in PRONOUNS || (np && !np.colors && verbAt(s, np.to, np.plural))) { prep = ''; i += 1; continue; } } // as a small dog barks
      if (PREPS.has(w) || OTHER_PREPS.has(w)) { prep = w; i += 1; continue; }
      if (/^(i|we|you)$/.test(w)) { subject = null; prep = ''; i += 1; if (s[i] && !small(s[i].w)) i += 1; continue; } // "the lamp I hate"
      if (AUX.has(w) || LINKS.has(w)) {
        // "the sky is grey"
        const next = s[i + 1];
        if (next && subject?.head && canAdj(next.w) && !NOT_A_LOOK.has(next.w) && !verbAt(s, i + 1) && !(s[i + 2] && !next.end && !small(s[i + 2].w) && canNoun(s[i + 2].w))) { add({ ...subject, adjs: [next.w] }); i += 2; continue; }
        if (/^(is|are|was|were|be|been|being)$/.test(w) && next && !isIng(next.w) && /^vb[nd]$/.test(next.tag) && !verbForm(next.w)) { i += 2; prep = ''; continue; } // are wrapped in a robe
        if (AUX.has(w)) { i += 1; continue; }
        if (!subject && next && canAdj(next.w)) { out.adj.add(next.w); i += 2; continue; }
      }
      if (subject && !prep && verbAt(s, i, subject.plural)) {
        const act = actionAt(s, i);
        acted = true;
        if (act.texts.length && !WEAK.has(baseVerb(w))) acts.push({ who: subject, texts: act.texts });
        i += 1; // its things and places are read in their own right
        continue;
      }
      if (prep === 'to' && tagsOf(w).includes('vb') && !DETS.has(w) && !firstAdj(w) && s[i - 1]?.w === 'to') { prep = ''; i += 1; continue; } // bends to kiss her
      const np = small(w) && !DETS.has(w) ? null : phraseAt(s, i);
      if (!np) { if (!/^(rb|dt)/.test(s[i].tag || '')) prep = ''; i += 1; continue; }
      if (np.colors) { np.colors.forEach(c => out.color.add(c)); prep = ''; i = np.to; continue; }
      // bowl of fruit; but "a group of men" is about the men
      if (s[np.to]?.w === 'of' && !np.end) {
        const inner = phraseAt(s, np.to + 1);
        if (inner && !inner.colors && !inner.name) {
          if (VAGUE.has(np.head) || (inner.being && !np.being)) { i = np.to + 1; if (prep && SPOTS.has(np.head)) out.where.add(`${prep} the ${np.head}`); continue; }
          if (inner.mass || inner.plural) np.of = inner.head;
        }
      }
      if (NOT_PEOPLE.has(np.head) && s[np.to]?.name) { i = np.to + 1; prep = ''; continue; }
      if (np.name && skip.has(np.head)) { subject = null; prep = ''; i = np.to; continue; }
      if (np.name && !prep) np.being = true; // Ophelia floats
      add(np);
      if (np.being) recent = np;
      if (PREPS.has(prep)) {
        const det = OWNED.has(np.det) ? np.det : np.name || (!np.det && (np.plural || np.mass)) ? '' : 'the';
        const noun = np.name ? np.text : np.head;
        if ((!VAGUE.has(np.head) || SPOTS.has(np.head)) && !isAbstract(np.head) && !CLOTHES.has(np.head) && !np.being && s[i - 2]?.w !== np.head) {
          out.where.add([prep, det, noun].filter(Boolean).join(' '));
          if (np.adjs.length) out.where.add([prep, det, np.adjs[np.adjs.length - 1], noun].filter(Boolean).join(' '));
        }
      } else if (!prep && (!subject || (np.being && !acted) || s[np.to] && verbAt(s, np.to, np.plural) || AUX.has(s[np.to]?.w))) subject = np;
      // a thing in a place can still be doing something: "a boat on the lake, drifting" stays with the boat
      if (prep && verbAt(s, np.to, np.plural) && !np.end && !subject) subject = np;
      prep = '';
      i = np.to;
    }
  }
  const vague = b => /^figures?$/.test(b.head);
  const main = beings.find(b => !vague(b) && (b.name || isPerson(b.head))) || beings.find(b => b.name || isPerson(b.head) || BEINGS.has(b.head) && !ANIMALS.has(b.head)) || beings[0] || null;
  let figure = null;
  if (main) {
    const own = NAMED[main.head] || SHE.has(main.head) || /.woman$/.test(main.head) ? NAMED[main.head] || 'she' : HE.has(main.head) || /.man$/.test(main.head) ? 'he' : '';
    const kin = beings.filter(b => b.head === main.head);
    const pronoun = main.plural || /^(couple|crowd|family)$/.test(main.head) ? 'they' : own || ['she', 'he'].find(p => said[p]) || (ANIMALS.has(main.head) && !isPerson(main.head) ? 'it' : 'they');
    const number = /^(two|three|four|five|six|seven|eight|nine|ten|both)$/.test(main.det) ? ` ${main.det}`.replace(' both', '') : '';
    const texts = main.name ? [main.text] : [...new Set([`the ${main.head}`, ...(number ? [`the${number} ${main.head}`] : []), ...kin.flatMap(b => b.adjs.slice(-1).map(a => `the ${a} ${b.head}`))])];
    figure = { pronoun, plural: main.plural, texts, head: main.head };
    // the figure has lines of its own
    for (const k of ['one', 'many', 'count']) for (const t of [...out[k]]) if (t.split(' ').pop() === main.head) out[k].delete(t);
  } else if (said.she || said.he) figure = { pronoun: said.she ? 'she' : 'he', plural: false, texts: [said.she ? 'the woman' : 'the man'], head: '' };
  for (const { who, texts } of acts) {
    if (who === 'pronoun' || (figure && who.head === figure.head)) { if (figure) texts.forEach(t => out.doing.add(t)); } else if (!who.name && !VAGUE.has(who.head)) texts.slice(0, 3).forEach(t => out.event.add(`the ${who.head} ${who.plural ? 'are' : 'is'} ${t}`));
  }
  return { figure, ...Object.fromEntries(Object.entries(out).map(([k, v]) => [k, [...v]])) };
}

/** What a kind of picture is called, made of, and made by. */
export const MEDIUMS = {
  // frame: where the picture stops; a statue has none
  painting: { title: 'Painting', maker: 'painter', work: 'painting', made: 'painted', did: 'painted', frame: 'frame', stuff: 'paint, varnish, canvas, linen, pigment, oil, brushwork, glaze' },
  photo: { title: 'Photograph', maker: 'photographer', work: 'photograph', made: 'taken', did: 'took', frame: 'frame', stuff: 'film, silver, paper, emulsion, grain, lens, shutter' },
  print: { title: 'Print', maker: 'printmaker', work: 'print', made: 'printed', did: 'printed', frame: 'frame', stuff: 'ink, paper, indigo, pigment, cherrywood, line, pressure' },
  sculpture: { title: 'Sculpture', maker: 'sculptor', work: 'statue', made: 'carved', did: 'carved', frame: 'room', stuff: 'marble, plaster, bronze, stone, chisel, clay, dust' },
};

const list = words => words.join(', ');
const SPARE = { count: ['corner', 'shadow', 'surface', 'shape'], thing: ['corner', 'shadow', 'surface', 'shape', 'light'], one: ['corner', 'shadow', 'surface', 'light'], where: ['in the corner', 'near the edge', 'in the distance'] };
const PRONOUN = {
  she: { they: 'she', them: 'her', their: 'her' }, he: { they: 'he', them: 'him', their: 'his' },
  it: { they: 'it', them: 'it', their: 'its' }, they: { they: 'they', them: 'them', their: 'their' },
};

const FIRST_NAMED = /^(leonardo da|michelangelo|raphael|raffaello|rembrandt|titian|tiziano|donatello|artemisia|giotto)\b/i;

/**
 * The mode with a description's words in it. Lines that need something the description hasn't got are left out,
 * and {they}, {are}, {s}... are written in to agree with the figure. artist: a name, or '' for "painter".
 */
export function sceneMode(mode, scene, { medium = 'painting', artist = '' } = {}) {
  const m = MEDIUMS[medium] || MEDIUMS.painting;
  const f = scene.figure;
  const p = PRONOUN[f?.pronoun || 'they'];
  const several = !f || f.pronoun === 'they'; // "they are", also of one person
  const things = [...scene.one, ...scene.many];
  const name = artist.trim().replace(/[<>|[\]{}$#,/]/g, ' ').replace(/\s+/g, ' ').trim();
  // van Gogh and de la Tour, but Toulouse-Lautrec; Leonardo and Rembrandt go by their first names
  const last = FIRST_NAMED.test(name) ? name.split(' ')[0] : (name.match(/((?:van|von|der|den|de la|da|di|del|della|la|le|el)\s+)*\S+$/i) || [''])[0];
  // the short way of saying each action, for lines with a beat to keep
  const short = all => all.filter(t => !all.some(o => o !== t && t.startsWith(`${o} `)));
  // too short a description to write from is helped out with what any picture has
  const more = (all, spare, least = 1) => (all.length >= least ? all : [...new Set([...all, ...spare])]);
  const mine = {
    who: f?.texts || [], doing: scene.doing, one: more(scene.one, SPARE.one, 4), many: scene.many, count: more(scene.count, SPARE.count, 4), thing: more(things, SPARE.thing, 5), deed: short(scene.doing), act: short(scene.event),
    where: more(scene.where, SPARE.where, 2), event: scene.event, color: scene.color, artist: name ? [...new Set([name, last || name])] : [m.maker],
  };
  const words = {
    ...p, theyre: `${p.they}${several ? "'re" : "'s"}`, are: several ? 'are' : 'is', were: several ? 'were' : 'was', have: several ? 'have' : 'has', do: several ? 'do' : 'does', s: several ? '' : ':s',
    // the figure by name or noun: "the dancers are", but "the dancer is"
    is: f?.plural ? 'are' : 'is', has: f?.plural ? 'have' : 'has', v: f?.plural ? '' : ':s', work: m.work, made: m.made, did: m.did, frame: m.frame, paint: '',
  };
  const has = pool => !Object.hasOwn(mine, pool) || mine[pool].length > 0;
  const usable = line => (medium === 'painting' || !line.includes('{paint}')) && (f || !/\{(they|them|their|theyre|are|were|have|do|s|is|has|v)\}/.test(line)) && [...line.matchAll(/<([a-z_]\w*)/g)].every(x => has(x[1]));
  const fill = line => line.replace(/\{(\w+)\}/g, (_, k) => words[k]);
  const rules = Object.fromEntries(Object.entries(mode.rules).map(([k, v]) => {
    const all = [v].flat();
    return [k, all.filter(usable).map(fill)];
  }));
  // a plan is only as good as its rules
  const works = plan => plan.every(u => rules[u]?.length);
  const plans = Object.fromEntries(Object.entries(mode.plans).map(([k, v]) => [k, v.filter(works)]).filter(([, v]) => v.length));
  const arc = Object.fromEntries(Object.entries(mode.arc || {}).map(([k, stages]) => [k, stages.map(v => v.filter(works)).filter(v => v.length)]));
  const again = new Set([...things, ...mine.thing, ...scene.where].flatMap(t => t.toLowerCase().split(' ')));
  return { ...mode, rules, plans, arc, again, pools: { ...mode.pools, end: list([...new Set([mode.pools.end, ...things.filter(t => !t.includes(' '))])]), stuff: m.stuff, ...Object.fromEntries(Object.entries(mine).map(([k, v]) => [k, list(v)])) } };
}

/** What was found, for showing: [{ id, kind: figure|thing|where|doing|event, text }], one for each thing however many ways it can be said. */
export function foundIn(scene) {
  const out = new Map();
  const put = (kind, texts, keyOf) => {
    for (const t of texts) {
      const id = `${kind}:${keyOf(t)}`;
      if (!out.has(id) || out.get(id).text.length < t.length) out.set(id, { id, kind, text: t });
    }
  };
  if (scene.figure) put('figure', scene.figure.texts, () => scene.figure.head);
  put('thing', [...scene.one, ...scene.many], KEYS.thing);
  put('where', scene.where, KEYS.where);
  put('doing', scene.doing, KEYS.doing);
  put('event', scene.event, KEYS.event);
  return [...out.values()];
}
const KEYS = {
  thing: t => t.split(' of ')[0].split(' ').pop(),
  where: t => `${t.split(' ')[0]} ${t.split(' ').pop()}`,
  doing: t => t.split(' ')[0],
  event: t => t.split(' ').slice(0, 4).join(' '),
};

/** The scene without the ids in off, and with the figure's pronoun put right if one is given. */
export function trimScene(scene, off = [], pronoun = '') {
  const gone = new Set(off);
  const keep = (kind, list) => list.filter(t => !gone.has(`${kind}:${KEYS[kind](t)}`));
  const figure = scene.figure && !gone.has(`figure:${scene.figure.head}`) ? { ...scene.figure, ...(pronoun ? { pronoun } : {}) } : null;
  return {
    ...scene, figure, one: keep('thing', scene.one), many: keep('thing', scene.many), count: keep('thing', scene.count),
    where: keep('where', scene.where), doing: figure ? keep('doing', scene.doing) : [], event: keep('event', scene.event),
  };
}
