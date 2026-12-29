// Erasure poems (M10.8c): keep a few words of a passage, in the order they come, and cover the rest.
// The passage is split into as many stretches as the poem has lines, and each stretch gives up one line: the best
// path through its words that makes a small sentence or phrase. Your theme and sound push words forward.
import { HURTFUL } from '../lib/leaveout.js';
import { density, soundOf } from '../lib/sound.js';
import { dice } from '../lib/render.js';

const set = s => new Set(s.split(/\s+/));
const PREPS = set('in on at by from into over under through across along among around behind before after beneath beside between beyond above below near toward towards upon with within without against like until');
const ONE = set('the my your his her its our their this that every each no'); // goes with one thing
const MANY = set('the my your his her its our their these those all no some many');
const WE = set('i you we they');
const HE = set('he she it');
const MODALS = set('will would could should can may might must shall cannot');
const BE = { one: set('is was'), many: set('are were'), i: set('am was') };
// real words, but nothing to build a line on
const WEAK = set("one other thing things something nothing anything everything such same own much more most many few less least very so too also even just only ever never still yet then thus there here now not oh o ah lo ye thee thou thy thine unto hath doth dost hast art wilt shalt be been being have has had do does did done said says say saith got get let lot kind sort way ways etc twas tis self last seem seems seemed become becomes became mr mrs chapter");
// verbs that can't take an object ("she went the flower"), and ones that are lost without one ("my heart may make")
const ALONE = set('go goes went gone come comes came sit sits sat stand stands stood lie lies lay sleep sleeps slept smile smiles smiled weep weeps wept fall falls fell rise rises rose stay stays stayed live lives lived die dies died arrive arrives arrived appear appears appeared exist exists existed happen happens happened laugh laughs laughed gallop gallops galloped skip skips skipped frown frowns frowned sigh sighs sighed groan groans groaned ache aches ached wander wanders wandered fade fades faded glide glides glided creep creeps crept crawl crawls crawled roam roams roamed toil toils toiled kneel kneels knelt gaze gazes gazed glow glows glowed dwell dwells dwelt wait waits waited remain remains remained vanish vanishes vanished tremble trembles trembled look looks looked');
const NEEDS = set('make makes made take takes took give gives gave put puts bring brings brought keep keeps kept find finds found hold holds held get gets send sends sent tell tells told lay lays laid set sets let lets want wants wanted need needs needed like likes liked build builds built raise raises raised show shows showed use uses used mean means meant');
const DROPS_A = /(ness|ity|tude|ment|dom|ship|hood|ance|ence|ing)$/; // mostly things you can't have one of

/** Words of a passage: [{ text (as printed), before, core, after, low, line, tag, can (its usual parts of speech), name }]. */
export function tokensOf(lines) {
  const out = [];
  lines.forEach((line, at) => {
    const row = [];
    for (const chunk of line.replace(/’/g, "'").split(/\s+/).flatMap(w => w.split(/(?<=--|—|–)(?=.)/)).filter(Boolean)) {
      const m = /^([^\p{L}\p{N}]*)(.*?)([^\p{L}\p{N}]*)$/su.exec(chunk);
      row.push({ text: chunk, before: m[1], core: m[2], after: m[3], low: m[2].toLowerCase(), line: at });
    }
    const real = row.filter(t => t.core);
    const tags = real.length ? RiTa.pos(real.map(t => t.low)) : [];
    real.forEach((t, i) => {
      const e = soundOf(t.low);
      t.tag = tags.length === real.length ? tags[i] : '';
      t.can = e && !e.guessed ? e.pos || [] : [];
      // a capital in the middle of a line is a name, or "I"
      const starts = i === 0 || /[.!?:"]/.test(real[i - 1].after) || /["(]/.test(t.before);
      t.name = /^I('|$)/.test(t.core) || (!starts && /^\p{Lu}/u.test(t.core) && !RiTa.isStopWord(t.low));
    });
    out.push(...row);
  });
  return out;
}

/** frowning -> frown, smiling -> smile, sitting -> sit */
const bare = w => { const b = w.replace(/ing$/, ''); return [b, `${b}e`, b.slice(0, -1)].find(x => ALONE.has(x) || NEEDS.has(x)) || b; };
const is = (t, ...tags) => tags.includes(t.tag) && t.can.some(c => tags.includes(c));
const solid = t => t.low.length > 2 && !/'/.test(t.low) && !WEAK.has(t.low) && !t.name && !RiTa.isStopWord(t.low) && !HURTFUL.test(t.low);
/** What each kind of slot takes. */
const SLOTS = {
  one: t => ONE.has(t.low) || t.low === 'a' || t.low === 'an',
  many: t => MANY.has(t.low),
  noun: t => solid(t) && is(t, 'nn'),
  nouns: t => solid(t) && is(t, 'nns'),
  adj: t => solid(t) && is(t, 'jj'),
  does: t => solid(t) && is(t, 'vbz') && !NEEDS.has(t.low),
  do: t => solid(t) && is(t, 'vb', 'vbp') && !NEEDS.has(t.low),
  did: t => solid(t) && is(t, 'vbd') && !NEEDS.has(t.low),
  // the same with an object to come
  'does+': t => solid(t) && is(t, 'vbz') && !ALONE.has(t.low),
  'do+': t => solid(t) && is(t, 'vb', 'vbp') && !ALONE.has(t.low),
  'did+': t => solid(t) && is(t, 'vbd') && !ALONE.has(t.low),
  doing: t => solid(t) && is(t, 'vbg') && !NEEDS.has(bare(t.low)),
  'doing+': t => solid(t) && is(t, 'vbg') && !ALONE.has(bare(t.low)),
  prep: t => PREPS.has(t.low),
  of: t => t.low === 'of',
  and: t => t.low === 'and',
  we: t => WE.has(t.low),
  he: t => HE.has(t.low),
  I: t => t.low === 'i',
  modal: t => MODALS.has(t.low),
  isOne: t => BE.one.has(t.low),
  areMany: t => BE.many.has(t.low),
  amI: t => BE.i.has(t.low),
};
const LITTLE = new Set(['one', 'many', 'prep', 'of', 'and', 'we', 'he', 'I', 'modal', 'isOne', 'areMany', 'amI']);

/** The shapes a line can take, by family, so a family with many versions isn't picked more often. */
const FAMILIES = (() => {
  const thing = ['one noun', 'one adj noun'];
  const things = ['many nouns', 'many adj nouns', 'adj nouns', 'nouns'];
  const any = [...thing, ...things];
  const short = ['one noun', 'many nouns', 'nouns'];
  const join = (...parts) => parts.reduce((all, p) => all.flatMap(a => p.map(b => `${a} ${b}`.trim())), ['']);
  const make = {
    does: [...join(thing, ['does', 'did']), ...join(things, ['do', 'did'])],
    goes: [...join(['one noun'], ['does', 'did'], ['prep'], short), ...join(['many nouns', 'nouns'], ['do', 'did'], ['prep'], short)],
    takes: [...join(['we'], ['do+', 'did+'], any), ...join(['he'], ['does+', 'did+'], any)],
    moves: [...join(['we'], ['do', 'did'], ['prep'], short), ...join(['he'], ['does', 'did'], ['prep'], short)],
    is: [...join(thing, ['isOne'], ['adj']), ...join(things, ['areMany'], ['adj']), 'I amI adj', 'he isOne adj'],
    will: join(['we', 'he', ...short], ['modal'], ['do']),
    willTake: join(['we', 'he'], ['modal'], ['do+'], short),
    where: join(['prep'], any),
    what: ['one adj noun', 'many adj nouns', 'adj nouns'],
    of: join(['one noun', 'many nouns', 'nouns'], ['of', 'prep'], short),
    pair: ['noun and noun', 'nouns and nouns', 'one noun and one noun', 'many nouns and many nouns'],
    doing: [...join(['doing'], ['prep'], any), ...join(['doing+'], ['one noun', 'many nouns'])],
  };
  return Object.entries(make).map(([name, list]) => ({ name, list: list.map(s => s.split(' ')) }));
})();
const WHOLE = new Set(['does', 'goes', 'takes', 'moves', 'is', 'will', 'willTake']); // these end a poem better than a phrase does

/** Can b come right after a in the finished line? */
function follow(a, b, slot) {
  if (a.low === 'a') return /^[^aeiou]/.test(b.low) && !(slot === 'noun' && DROPS_A.test(b.low));
  if (a.low === 'an') return /^[aeiou]/.test(b.low) && !(slot === 'noun' && DROPS_A.test(b.low));
  return a.low !== b.low;
}
/** Close neighbours read as one phrase, but a line lifted whole isn't an erasure. */
const stride = d => (d === 1 ? -0.35 : d <= 6 ? 0 : -0.03 * (d - 6));

/** The best way through tokens[from..to) for one shape, or null. */
function path(tokens, from, to, shape, worth) {
  let last = null;
  const back = [];
  for (let s = 0; s < shape.length; s++) {
    const now = new Map();
    const came = new Map();
    for (let i = from + s; i < to; i++) {
      const t = tokens[i];
      if (!t.core || !SLOTS[shape[s]](t)) continue;
      const own = LITTLE.has(shape[s]) ? 0 : worth(t);
      if (!last) { now.set(i, own); continue; }
      let best = -Infinity, via = -1;
      for (const [p, v] of last) {
        if (p >= i) break;
        const total = v + stride(i - p);
        if (total > best && follow(tokens[p], t, shape[s])) { best = total; via = p; }
      }
      if (via >= 0) { now.set(i, best + own); came.set(i, via); }
    }
    if (!now.size) return null;
    back.push(came);
    last = now;
  }
  let [end, score] = [...last].reduce((a, b) => (b[1] > a[1] ? b : a));
  const picks = [end];
  for (let s = shape.length - 1; s > 0; s--) picks.unshift(end = back[s].get(end));
  if (picks.length > 3 && picks.every((p, i) => !i || p === picks[i - 1] + 1)) return null; // straight out of the text
  return { picks, score: score / shape.filter(s => !LITTLE.has(s)).length };
}

/** Where each line's stretch starts and ends. */
export function stretches(tokens, lines) {
  const n = Math.max(1, Math.min(lines, Math.floor(tokens.length / 4)));
  return Array.from({ length: n }, (_, i) => [Math.round((i * tokens.length) / n), Math.round(((i + 1) * tokens.length) / n)]);
}

/**
 * Choose the words to keep. style: 'lines' for small sentences and phrases, 'words' for single strong words.
 * theme: Set of word stems to lean towards. phones: sounds to lean towards. Returns a Set of token numbers.
 */
export function chooseWords(tokens, { lines = 4, style = 'lines', theme = new Set(), phones = [], seed = 1 } = {}) {
  const roll = dice(seed);
  const keep = new Set();
  const said = new Set();
  const luck = tokens.map(() => roll());
  const worth = t => {
    const e = phones.length ? soundOf(t.low) : null;
    return luck[t.i] + (theme.size && theme.has(stemOf(t.low)) ? 2.5 : 0) + (e ? density(e, phones).share * 1.8 : 0) - (said.has(stemOf(t.low)) ? 4 : 0);
  };
  tokens.forEach((t, i) => { t.i = i; });
  const parts = stretches(tokens, lines);
  let before = '';
  parts.forEach(([from, to], n) => {
    let picks = null;
    if (style === 'lines') {
      const found = FAMILIES.map(f => {
        const options = f.list.map(shape => path(tokens, from, to, shape, worth)).filter(Boolean);
        if (!options.length) return null;
        const best = options.reduce((a, b) => (b.score > a.score ? b : a));
        const last = n === parts.length - 1;
        return { ...best, name: f.name, score: best.score + roll() * 0.9 + (WHOLE.has(f.name) ? (last ? 0.5 : 0.25) : 0) - (f.name === before ? 0.8 : 0) };
      }).filter(Boolean);
      if (found.length) {
        const best = found.reduce((a, b) => (b.score > a.score ? b : a));
        before = best.name;
        picks = best.picks;
      }
    }
    if (!picks) {
      // single words, or nothing there makes a phrase
      const want = style === 'words' ? 2 + Math.floor(roll() * 2) : 1;
      const good = [];
      for (let i = from; i < to; i++) if (tokens[i].core && ['noun', 'nouns', 'adj', 'does', 'did', 'doing'].some(s => SLOTS[s](tokens[i]))) good.push([i, worth(tokens[i])]);
      picks = [];
      for (const [i] of good.sort((a, b) => b[1] - a[1])) {
        if (picks.length >= want) break;
        if (!picks.some(p => Math.abs(p - i) < 2 || tokens[p].low === tokens[i].low)) picks.push(i);
      }
    }
    for (const i of picks) { keep.add(i); if (SLOTS.noun(tokens[i]) || solid(tokens[i])) said.add(stemOf(tokens[i].low)); }
  });
  return keep;
}

const stems = new Map();
/** night, nights -> night; burn, burned, burning -> burn. */
export function stemOf(w) {
  if (!stems.has(w)) stems.set(w, /^[a-z]+$/.test(w) ? RiTa.stem(w) : w);
  return stems.get(w);
}

/** The poem that's left, a line for each stretch. */
export function readPoem(tokens, keep, lines) {
  return stretches(tokens, lines).map(([from, to]) => tokens.slice(from, to).filter((t, i) => keep.has(from + i)).map(t => (t.name ? t.core : t.low)).join(' '))
    .filter(Boolean).join('\n');
}

const PLENTY = 30;
const wordsIn = line => line.split(/\s+/).filter(w => /\p{L}/u.test(w)).length;
/**
 * A passage of about `words` words from a text's lines. theme: stems to look for, so the passage has something to keep.
 * begins: which pieces start a paragraph, if known: a passage starts at one of those.
 * Returns { lines, at, hits }: at is the first line's number, hits how many theme words it has.
 */
export function findPassage(pieces, { words = 100, theme = new Set(), seed = 1, begins = null } = {}) {
  const roll = dice(seed);
  const sizes = pieces.map(wordsIn);
  const hits = theme.size ? pieces.map(p => (p.toLowerCase().match(/[a-z]+/g) || []).filter(w => theme.has(stemOf(w))).length) : null;
  const starts = [];
  let end = 0, size = 0, found = 0;
  for (let i = 0; i < pieces.length; i++) {
    while (end < pieces.length && size < words) { size += sizes[end]; found += hits ? hits[end] : 0; end += 1; }
    if (size < words * 0.9 && i > 0) break; // too near the end
    // somewhere a sentence starts, if there is one
    const clean = begins ? begins[i] : i === 0 || /[.!?;:]["”’')]*$/.test(pieces[i - 1]);
    if (sizes[i]) starts.push({ i, end, hits: found, clean });
    size -= sizes[i];
    found -= hits ? hits[i] : 0;
  }
  const most = Math.max(...starts.map(s => s.hits));
  const rich = starts.filter(s => s.hits >= most * 0.7);
  const good = rich.filter(s => s.clean);
  let from = good.length ? good : rich;
  if (begins && theme.size && from.length < PLENTY) {
    // a whole book has more than a page or two about it, so don't keep landing on the same one
    const more = starts.filter(s => s.clean && s.hits >= Math.max(1, most / 3)).sort((a, b) => b.hits - a.hits).slice(0, PLENTY);
    if (more.length > from.length) from = more;
  }
  const s = from[Math.floor(roll() * from.length)];
  return { lines: pieces.slice(s.i, s.end), at: s.i, hits: s.hits };
}
