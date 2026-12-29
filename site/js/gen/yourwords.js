// "Your words" (M10.11): up to five words of yours that a poem must use.
// Here: what each word is, and which slots of a line it can go in. The engine does the placing.
import { inflect, plural, wordKinds } from '../lib/morph.js';
import { soundOf } from '../lib/sound.js';
import { wordsOf } from '../lib/scan.js';

export const MOST_WORDS = 5;
export const KINDS = { noun: 'thing', being: 'person or animal', name: 'name', verb: 'verb', adjective: 'adjective', adverb: 'adverb' };

const set = s => new Set(s.trim().split(/\s+/));
// verbs that don't act on anything; every other verb is taken to ("she forgives the river")
export const ALONE = set(`ache agree appear apologize arise arrive ascend awaken beckon bleed blink bloom blossom blush boil breathe bow collapse come crawl creep cry cough
crumble dance daydream depart descend die disappear dissolve doze dream drift droop drown echo emerge evaporate exist fade fall falter flicker flinch float flourish flutter
fly gleam glide glimmer glisten glitter glow go grieve growl hesitate hover howl hum hurry kneel languish laugh lean leap leave lie linger listen live loiter march matter
meander melt meditate moan multiply murmur nod pause persist pray quiver rage rain rejoice remain rest retreat return rise roam roar rot run rust sag scream shimmer shine
shiver shrivel shudder sigh sing sink sit sleep slide slip slumber smile smolder smoulder snarl sneeze snore snow soar sob sparkle speak sprout stand stare starve stay stir
stumble subside swarm sway sweat swim swoon talk thaw thrive throb tingle tiptoe toil travel tremble trudge vanish vibrate wait wake walk waltz wander wane weep whimper
whisper whistle wilt wither wobble wonder work yawn yearn yell`);
export const EITHER = set('begin bend boil break burn change close drown echo end follow grow leave melt move open read remember rest ring sing swim turn wake whisper write');
// nouns without "a" or a plural
export const MASS = set(`air anger arithmetic ash blood bread butter chaos clay coal confetti coffee cotton courage darkness daylight despair dew dirt dust electricity envy faith fire fog
forgiveness frost gold gossip grace grammar grass gravity grief guilt happiness hair hail homework honey hope hunger ice ink insomnia iron ivy jazz joy justice kindness laughter lead lightning
linen loneliness longing love luck magic marble mercy milk mist money moonlight moss mud music nostalgia nothing oil oxygen paper patience peace petrichor plastic poetry rage rain regret rice
rust sadness salt sand shade silence silk silver sleep smoke snow solitude sorrow soup starlight static steam steel sugar sunlight sunshine tea thunder time truth velvet water weather wine wisdom wonder wool`);
export const BEINGS = set(`angel aunt baby bear bee bird boy brother cat child cousin cow crow dad daughter deer doctor dog dragon father fox friend ghost girl god goddess grandfather grandma
grandmother grandpa hero horse husband king kid lover man mom moth mother mum neighbour neighbor nurse owl poet prince princess queen rabbit raven robot sailor saint sister soldier son
spider stranger swan teacher thief uncle whale widow wife witch wizard wolf woman`);
const THE = set('the my your his her its our their this that no all any some');
const COUNTED = set('a an one every each another');

// verbs written into the modes' rules that one of yours can stand in for: "has known the lake" -> "has forgiven the lake"
const DO = set('love know keep hold hear find touch reach cover gather carry hide take fear miss mourn need');
const DID = set('found lost kept burned heard known left learned crossed seen loved held broke blessed bore watched');

const SMALL = set(`a an the and or but nor so yet if as at by for from in into of off on onto to with than that this these those because although though unless until while
whereas i me my mine you your yours he him his she her hers it its we us our ours they them their theirs who whom whose which what when where why how is am are was were
be been being has have had do does did will would shall should can could may might must not no very too`);

const isName = w => /^\p{Lu}/u.test(w);

/** The likeliest kind of a word or phrase, from RiTa's lexicon. */
function guessKind(text) {
  const words = text.split(/\s+/);
  const w = words[words.length - 1].toLowerCase();
  if (isName(words[words.length - 1])) return 'name'; // the box doesn't add capitals, so one was meant
  if (words.length > 1) return 'noun';
  const { verb } = wordKinds(w);
  if (!RiTa.hasWord(w)) return /ly$/.test(w) ? 'adverb' : 'noun';
  const main = (soundOf(w)?.pos || RiTa.pos(w))[0] || '';
  if (/^vb/.test(main) && main !== 'vbn' && verb) return 'verb';
  if (main.startsWith('jj') || main === 'vbn') /* broken */ return 'adjective';
  if (main.startsWith('rb')) return 'adverb';
  return 'noun';
}

/** One of your words, ready for the engine. kind overrides the guess. */
function describe(text, kind) {
  const asked = Object.hasOwn(KINDS, kind) ? kind : guessKind(text);
  const k = asked === 'being' ? 'noun' : asked;
  let base = k === 'name' ? text : text.toLowerCase();
  if (!/\s/.test(base)) {
    const { noun, verb } = wordKinds(base);
    if (k === 'verb' && verb) base = verb; // wandered -> wander
    if (k === 'noun' && noun) base = noun; // wolves -> wolf
  }
  const low = base.toLowerCase();
  const last = low.split(/\s+/).pop();
  const forms = k === 'verb' ? ['vb', 'vbz', 'vbd', 'vbg', 'vbn'].map(t => inflect(low, t)) : k === 'noun' ? [low, plural(low)] : [low];
  const word = {
    text, kind: k, base, forms: [...new Set([...forms, text.toLowerCase()])],
    mass: k === 'noun' && (MASS.has(last) || /(ness|ship|hood|light)$/.test(last)),
    being: k === 'noun' && (asked === 'being' || (!kind && BEINGS.has(last))),
    alone: k === 'verb' && ALONE.has(low),
    acts: k === 'verb' && (!ALONE.has(low) || EITHER.has(low)),
    either: EITHER.has(low),
  };
  return { ...word, shown: word.being ? 'being' : k }; // shown: which of KINDS it counts as
}

/** "lantern, forgive, Edmonton" -> { words, problems }. Without commas, every word counts by itself. kinds: { lantern: 'noun' }. */
export function readWords(text, kinds = {}) {
  const parts = String(text || '').split(/[,;\n]/).length > 1 ? String(text).split(/[,;\n]/) : String(text || '').split(/\s+/);
  const problems = [];
  const words = [];
  for (const raw of parts) {
    const t = raw.replace(/’/g, "'").replace(/["“”.!?()]/g, '').replace(/\s+/g, ' ').trim();
    if (!t || words.some(w => w.text.toLowerCase() === t.toLowerCase())) continue;
    if (words.length >= MOST_WORDS) { problems.push(`Only the first ${MOST_WORDS} words are used.`); break; }
    const sounds = wordsOf(t).map(w => soundOf(w.text));
    if (!sounds.length || sounds.some(s => !s) || /\d/.test(t)) { problems.push(`“${t}” can’t be used: it has no sound to fit to a line.`); continue; }
    const kind = kinds[t.toLowerCase()];
    if (!kind && !isName(t) && SMALL.has(t)) { problems.push(`“${t}” is too small a word to ask for: the lines have their own.`); continue; }
    words.push(describe(t, kind));
  }
  return { words, problems };
}

// ---------- where a word can go ----------

/** What comes before a noun slot: 'the' (or my, your, no...), 'a' (one, every...), or '' for nothing. at: where it is. */
function determiner(items, k, isModifier) {
  let i = k - 1;
  while (i >= 0 && (items[i].pool ? isModifier(items[i].pool) : /^and$/i.test(items[i].word) && items[i - 1]?.pool && isModifier(items[i - 1].pool))) i--;
  const w = i >= 0 && items[i].word ? items[i].word.toLowerCase() : '';
  return { type: THE.has(w) ? 'the' : COUNTED.has(w) ? 'a' : '', at: i, word: w };
}

const without = ({ items, gaps }, i) => ({
  items: items.filter((_, j) => j !== i),
  gaps: [...gaps.slice(0, i), (gaps[i] + gaps[i + 1]).replace(/\s+/g, ' ').replace(/^ $/, i ? ' ' : ''), ...gaps.slice(i + 2)],
});
const swap = ({ items, gaps }, i, item) => ({ items: items.map((it, j) => (j === i ? item : it)), gaps });
const insertAfter = ({ items, gaps }, i, item) => ({ items: [...items.slice(0, i + 1), item, ...items.slice(i + 1)], gaps: [...gaps.slice(0, i + 1), ' ', ...gaps.slice(i + 1)] });

/**
 * Every way to work a word into a line: a list of new templates, each with a { yours, pool, form } item in it.
 * bound: names already given to a word (<who=who>), so "There once was a grandmother" can only happen the first time.
 * kindOf(pool) is what the mode says the pool holds: noun, being, place, adj, pred, mod, alone (verbs), acts (verbs), or a scrap pool.
 */
export function placings(template, word, yours, kindOf, bound = {}) {
  const { items } = template;
  if (items.some(it => it.word && word.forms.includes(it.word.toLowerCase()))) return []; // already said
  const out = [];
  items.forEach((it, k) => {
    const lit = it.word?.toLowerCase();
    if (word.acts && (DO.has(lit) || DID.has(lit)) && THE.has(items[k + 1]?.word?.toLowerCase())) {
      const had = items.slice(Math.max(0, k - 3), k).some(x => /^(has|have|had)$/i.test(x.word || ''));
      out.push(swap(template, k, { pool: '', form: DO.has(lit) ? '' : had ? 'pp' : 'ed', name: '', yours }));
    }
    if (!it.pool || it.yours !== undefined) return;
    const kind = kindOf(it.pool);
    if (it.name) {
      if (kind === 'being' && word.being && !bound[it.name] && items.findIndex(x => x.name === it.name) === k) out.push(swap(template, k, { ...it, yours }));
      return;
    }
    const mine = { pool: it.pool, form: it.form, name: '', yours };
    if (kind === 'scrap') { if (scrapForms(word, it.pool).length || word.kind === 'adjective' || word.kind === 'adverb') out.push(swap(template, k, mine)); return; }
    if (word.kind === 'adjective') { if (kind === 'adj' || kind === 'pred') out.push(swap(template, k, mine)); return; }
    if (word.kind === 'verb') { if (word[kind]) out.push(swap(template, k, mine)); return; }
    if (word.kind === 'adverb') { if (kind === 'alone' && it.form !== 'pp') out.push(insertAfter(template, k, { ...mine, form: '' })); return; }
    if (!(kind === 'noun' || (kind === 'place' && !word.being) || (kind === 'being' && (word.being || word.kind === 'name')))) return;
    const d = determiner(items, k, p => ['adj', 'mod'].includes(kindOf(p)));
    if (word.kind === 'name') {
      if (it.form) return;
      if (d.word === 'the') out.push(without(swap(template, k, mine), d.at)); // "beside the gate" -> "beside Edmonton"
      else if (!d.type) out.push(swap(template, k, mine));
    } else if (word.mass ? !it.form && d.type !== 'a' : it.form || (d.type && !/^all$/i.test(items[d.at - 1]?.word || ''))) // not "all the lantern"
      out.push(swap(template, k, mine));
  });
  return out;
}

/** Phrases for a cut-up: a word on its own can't stand where a scrap does. */
export function scrapForms(word, pool) {
  const b = word.base;
  const past = word.kind === 'verb' ? inflect(b, 'vbd') : '';
  if (pool === 'bare') return ['noun', 'name'].includes(word.kind) ? [b] : [];
  if (word.kind === 'noun') {
    if (pool === 'what') return ['the', 'my', 'your', 'our', 'this', ...(word.mass ? [] : ['a', 'one', 'every'])].map(d => `${d} ${b}`);
    if (pool === 'whats' && !word.mass) return ['the', 'my', 'your', 'our', 'these'].map(d => `${d} ${plural(b)}`);
    if (pool === 'where') return ['with', 'without', 'beside', 'beyond', 'near', 'like'].flatMap(p => [`${p} the ${b}`, `${p} my ${b}`]);
  }
  if (word.kind === 'name') {
    if (pool === 'what') return [b];
    if (pool === 'where') return ['with', 'without', 'beside', 'beyond', 'near', 'like'].map(p => `${p} ${b}`);
  }
  if (word.kind === 'verb') {
    const ends = word.alone && !word.either ? ['', ' again', ' alone'] : [' me', ' you', ' us', ' everything', ' no one'];
    if (pool === 'does') return ends.flatMap(e => [inflect(b, 'vbz') + e, past + e]);
    if (pool === 'did') return ends.map(e => past + e);
    if (pool === 'doing') return ends.map(e => inflect(b, 'vbg') + e);
  }
  return [];
}

/** Up to 150 of a list, taken evenly. */
const few = (list, most = 150) => (list.length <= most ? list : Array.from({ length: most }, (_, i) => list[Math.floor((i * list.length) / most)]));

/** Adjectives and adverbs join scraps of the text: "the heath" -> "the velvet heath", "wept" -> "wept slowly". */
export function joinScraps(word, pool, scraps) {
  if (word.kind === 'adjective' && (pool === 'what' || pool === 'whats')) {
    return few(scraps.map(s => s.text.split(' ')).filter(w => w.length === 2)).map(([d, n]) => `${d === 'an' ? 'a' : d} ${word.base} ${n}`);
  }
  if (word.kind === 'adverb' && ['does', 'did'].includes(pool)) {
    return few(scraps.filter(s => !s.text.includes(' '))).map(s => `${s.text} ${word.base}`);
  }
  return [];
}
