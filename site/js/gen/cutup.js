// Cut-ups (M10.7): snip a text into scraps that are whole phrases, sorted by the part they can play in a line.
// The poem engine then lays them out like any other words, so a cut-up keeps the form's syllables, beats and rhymes.
import { soundOf } from '../lib/sound.js';
import { wordsOf } from '../lib/scan.js';

const MOST_PIECES = 2500; // lines or sentences read, taken evenly from the whole text
const MOST_SCRAPS = 900; // of each kind
const MAX_WORDS = 7;
const MAX_SYLLABLES = 10;

const set = s => new Set(s.split(/\s+/));
const PREPS = set('in on at by from into onto of off over under through across along among around behind before after beneath beside between beyond above below near toward towards upon with within without against like till until');
const JOINERS = set('and but or nor for yet so that which if because though although as than while');
const WHEN = set('when where while');
const SUBJECTS = set('i he she we they thou');
const OWNERS = set('my your his her its our their thy the a an this these those each every no some');
const PLAIN_HELP = set('be am is are was were been do does did has have had shall will would could should can may might must art hath doth dost hast wilt shalt');
// words a scrap can't end on: they leave you waiting for the next one
const HANGING = new Set([...PREPS, ...JOINERS, ...WHEN, ...SUBJECTS, ...OWNERS, ...PLAIN_HELP, ...set('not very too who whom whose what how why there to let own such more most only even just ever never o oh the said')]);
const NOUN = /^nn/;
const FINITE = /^(vbz|vbd|vbp|md)$/;

/** Lines or sentences -> clauses, each a list of words in the case they'd have mid-sentence. */
function clausesOf(pieces) {
  const step = Math.max(1, pieces.length / MOST_PIECES);
  const some = Array.from({ length: Math.min(pieces.length, MOST_PIECES) }, (_, i) => pieces[Math.floor(i * step)]);
  const split = some.map(p => p.replace(/’/g, "'").replace(/--+/g, ',').split(/[^\p{L}' -]+|\s-+\s/u)
    .map(c => c.trim().split(/[\s-]+/).map(w => w.replace(/^'+(?!t(?:is|was|were|il)\b)|'+$/gi, '')).filter(Boolean)).filter(c => c.length));
  // a capital inside a line marks a name, unless the text also has the word without one
  const lower = new Set(split.flat(2).filter(w => /^\p{Ll}/u.test(w)));
  const names = new Set(split.flatMap(cs => cs.flatMap(c => c.slice(1))).filter(w => /^\p{Lu}/u.test(w) && !lower.has(w.toLowerCase())));
  return split.map(cs => cs.map(c => c.map(w => (/^I('|$)/.test(w) || names.has(w) ? w : w.toLowerCase()))));
}

/** Which part a run of words can play, or '' if it doesn't stand on its own. */
function kindOf(words, tags) {
  const first = words[0].toLowerCase();
  const last = words[words.length - 1].toLowerCase();
  if (HANGING.has(last) || /'s?$/.test(last) || /^(dt|in|cc|prp\$|md|to|wrb|wp|rb)$/.test(tags[tags.length - 1])) return '';
  const finite = tags.findIndex((t, i) => FINITE.test(t) || PLAIN_HELP.has(words[i]));
  const subject = words.findIndex(w => SUBJECTS.has(w.toLowerCase()));
  const endsNoun = NOUN.test(tags[tags.length - 1]);
  if (WHEN.has(first)) return finite > 1 ? 'when' : '';
  if (PREPS.has(first)) return finite < 0 && subject < 0 && (endsNoun || tags[tags.length - 1] === 'prp') && words.length > 1 ? 'where' : '';
  if (SUBJECTS.has(first)) return finite > 0 && finite < 3 && words.slice(1).every(w => !SUBJECTS.has(w.toLowerCase())) ? 'says' : '';
  if (subject >= 0) return '';
  if (OWNERS.has(first)) {
    if (finite > 1 && tags.slice(0, finite).some(t => NOUN.test(t))) return 'says';
    if (finite >= 0 || !endsNoun || words.length < 2) return '';
    // the noun it's about comes before any "of" or "in"
    const cut = words.findIndex((w, i) => i > 0 && PREPS.has(w));
    const head = cut < 0 ? tags.length - 1 : cut - 1;
    return !NOUN.test(tags[head]) || /^(these|those)$/.test(first) ? '' : /s$/.test(tags[head]) ? 'whats' : 'what';
  }
  // "walking round the fold", but not "howling storm"
  if (tags[0] === 'vbg' && finite < 0) return words.length > 2 ? 'doing' : '';
  if (finite === 0 && tags.slice(1).every(t => !FINITE.test(t))) {
    if (/^(were|are|am|art|have|do|shall|will|would|could|should|can|may|might|must|hast|dost|did|be|been)$/.test(first)) return '';
    if (tags[0] === 'vbd') return first === 'was' ? 'does' : 'did';
    return tags[0] === 'vbz' ? 'does' : '';
  }
  return '';
}

/** Scraps of a text: { what: [{ text, from }], whats, where, when, says, does, did, doing }. from: the line it came from. */
export function scrapsOf(pieces) {
  const found = { what: new Map(), whats: new Map(), where: new Map(), when: new Map(), says: new Map(), does: new Map(), did: new Map(), doing: new Map() };
  const sounds = new Map();
  // only words whose sound is known here, so a seed gives the same poem with or without wordtools
  const syllables = w => {
    if (!sounds.has(w)) {
      const s = wordsOf(w).map(x => soundOf(x.text));
      sounds.set(w, s.length && s.every(e => e && !e.guessed && e.source !== 'cmudict') ? s.reduce((t, e) => t + e.n, 0) : NaN);
    }
    return sounds.get(w);
  };
  clausesOf(pieces).forEach((clauses, from) => {
    for (const words of clauses) {
      if (words.length < 2) continue;
      const tags = RiTa.pos(words.map(w => w.toLowerCase()));
      if (tags.length !== words.length) continue;
      const low = words.map(w => w.toLowerCase());
      const starts = low.map((w, i) => i === 0 || PREPS.has(w) || SUBJECTS.has(w) || WHEN.has(w) || JOINERS.has(low[i - 1])
        || (OWNERS.has(w) && !PREPS.has(low[i - 1])) || (FINITE.test(tags[i]) && NOUN.test(tags[i - 1])) || tags[i] === 'vbg');
      const cuts = [...low.keys()].filter(i => starts[i] || JOINERS.has(low[i]));
      cuts.forEach((a, c) => {
        if (!starts[a] || (JOINERS.has(low[a]) && !WHEN.has(low[a]) && !PREPS.has(low[a]) && !OWNERS.has(low[a]))) return;
        for (const b of [...cuts.slice(c + 1, c + 4), words.length]) {
          const run = words.slice(a, b);
          if (run.length > MAX_WORDS) break;
          if (clauses.length === 1 && run.length > 3 && run.length >= words.length - (JOINERS.has(low[0]) ? 1 : 0)) continue; // a whole line isn't a scrap
          const n = run.reduce((t, w) => t + syllables(w), 0);
          if (!(n >= 2 && n <= MAX_SYLLABLES)) continue;
          const kind = kindOf(run, tags.slice(a, b));
          const text = run.join(' ');
          if (kind && !found[kind].has(text)) found[kind].set(text, { text, from });
        }
      });
    }
  });
  const kinds = Object.fromEntries(Object.entries(found).map(([k, m]) => [k, [...m.values()]]));
  kinds.does = [...kinds.does, ...kinds.did]; // "sang" suits one or many, "sings" only one
  return Object.fromEntries(Object.entries(kinds).map(([k, list]) => {
    const step = Math.max(1, list.length / MOST_SCRAPS);
    return [k, Array.from({ length: Math.min(list.length, MOST_SCRAPS) }, (_, i) => list[Math.floor(i * step)])];
  }));
}

// What fits after a mode's own words: "O <bare>", "I call <what>". Not "no man", "of sheep", or a phrase left open at the end
const PLACED = /^(?!(?:of|till|until|than|like|against|as|for|to|from)\b)/i;
const OWNED = /^(?:a|an|the|my|thy|thine|your|our|his|her|its|their)\s/i;
const OPEN_END = /\b(?:none|many|much|other|others|same|one|began|gave|made|took|put|seem|seems|seemed|became|becomes|said|saith|says|thing|things)$/i;
function neat(scraps) {
  const kept = (list, ok) => { const some = list.filter(s => !OPEN_END.test(s.text) && ok(s.text)); return some.length >= 20 ? some : list; };
  const what = kept(scraps.what, t => OWNED.test(t));
  const bare = what.filter(s => /^(?:a|an|the)\s/i.test(s.text) && !/\s(?:of|in|on|at|and|with|to)\s/i.test(s.text)).map(s => ({ ...s, text: s.text.replace(/^\S+\s/, '') }));
  return {
    ...Object.fromEntries(Object.entries(scraps).map(([k, list]) => [k, kept(list, () => true)])),
    what, whats: kept(scraps.whats, t => OWNED.test(t)), where: kept(scraps.where, t => PLACED.test(t)), bare: bare.length ? bare : what,
  };
}

/** Two texts' scraps shaken together, so a long one doesn't drown a short one. */
function mixed(a, b) {
  return Object.fromEntries(Object.keys(a).map(kind => {
    const most = Math.max(80, 2 * Math.min(a[kind].length, b[kind].length));
    const even = list => { const step = Math.max(1, list.length / most); return Array.from({ length: Math.min(list.length, most) }, (_, i) => list[Math.floor(i * step)]); };
    return [kind, [...even(a[kind]), ...even(b[kind]).map(s => ({ ...s, from: `b${s.from}` }))]];
  }));
}

/**
 * The mode's cut-up rules, with a text's scraps as their words. pieces: the text's lines or sentences; more: those of a
 * second text. A mode whose rules put scraps among its own words (cut.own) keeps its word lists and pickers too.
 */
export function cutMode(mode, pieces, more = null) {
  const scraps = more ? mixed(scrapsOf(pieces), scrapsOf(more)) : scrapsOf(pieces);
  if (!mode.cut.own) return { ...mode, vars: {}, pools: scraps, ...mode.cut };
  return { ...mode, ...mode.cut, pools: { ...mode.pools, ...neat(scraps) }, rules: { ...mode.rules, ...mode.cut.rules } };
}
