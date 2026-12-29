// Draft doctor (T11, M13.1): what's going on in a draft, and what might want another look. Nothing here changes the text.
//   examine(text, 'auto' | 'verse' | 'prose') -> { verse, lines, rhyme, words, readable, findings }
// Every place in the text is a range, [start, end], so the page can show it.
import { scanVerse, wordsOf } from './scan.js';
import { distance, isVowel, score, soundOf } from './sound.js';
import { wordKinds } from './morph.js';

// ---------- rhyme ----------

/** The last syllable's vowel and what follows it. */
function ending(e) {
  const syl = e.syl.at(-1), v = syl.findIndex(isVowel);
  return v < 0 ? '' : syl.slice(v).join('-');
}
// fire and power can be one syllable or two, and the lexicon has some of each: aspire / fire
const closed = key => key.replace(/\b(ay|aw)-er\b/g, '$1-r');
const spelledEnd = w => w.match(/[aeiouy]+[^aeiouy]+e?$/)?.[0] || '';

// words said two ways, with a word that rhymes with each
const TWO_WAYS = { read: ['need', 'bed'], lead: ['need', 'bed'], live: ['give', 'dive'], lives: ['gives', 'dives'], wind: ['kind', 'pinned'], winds: ['kinds', 'thinned'], bow: ['cow', 'go'], bows: ['cows', 'goes'], row: ['go', 'cow'], tear: ['near', 'care'], tears: ['nears', 'cares'], wound: ['sound', 'tuned'], close: ['nose', 'dose'], use: ['news', 'loose'], dove: ['love', 'drove'], again: ['men', 'rain'], sow: ['go', 'cow'], bass: ['face', 'mass'], been: ['bin', 'seen'] };
/** The sound of a line's last word. devis’d is devised. */
export function endSound(word) {
  const e = soundOf(word);
  const old = e?.guessed && /[^aeiou]['’]d$/i.test(word) ? soundOf(word.replace(/['’]d$/i, 'ed')) : null;
  const got = old && !old.guessed ? { ...old, w: e.w } : e;
  return got && Object.hasOwn(TWO_WAYS, got.w) ? { ...got, ways: TWO_WAYS[got.w].map(soundOf) } : got;
}

/** How two line endings go together: { kind, score, sure }. sure: enough to call it a rhyme wherever it is. */
export function rhymeOf(a, b) {
  if (!a || !b) return { kind: 'none', score: 0, sure: false };
  if (a.w !== b.w && (a.ways || b.ways)) return (a.ways || [a]).flatMap(x => (b.ways || [b]).map(y => rhymeOf({ ...x, w: a.w, ways: null }, { ...y, w: b.w, ways: null }))).sort((x, y) => y.score - x.score)[0];
  if (a.w === b.w) return { kind: 'same word', score: 100, sure: true };
  if (a.key && closed(a.key) === closed(b.key)) return { kind: 'rhyme', score: 100, sure: true };
  const strong = e => e.st.at(-1) === '1';
  // me / eternity: the last syllable rhymes, but it's lighter in one of them
  if (ending(a) && ending(a) === ending(b) && (strong(a) || strong(b) || (a.n > 2 && b.n > 2)) && !/^ah/.test(ending(a))) return { kind: 'light rhyme', score: 90, sure: true };
  const close = a.rhyme.v.length === b.rhyme.v.length ? score(distance(a.rhyme, b.rhyme)) : 0;
  // eye / symmetry, die / memory: these rhymed once, and still look as if they do
  const old = (x, y) => ending(x) === 'iy' && !strong(x) && /(?:y|ies)$/.test(x.w) && ending(y) === 'ay' && strong(y);
  if (old(a, b) || old(b, a)) return { kind: 'eye rhyme', score: 60, sure: false };
  const eye = spelledEnd(a.w);
  if (eye.length > 2 && eye === spelledEnd(b.w)) return { kind: 'eye rhyme', score: Math.max(close, 60), sure: false };
  return { kind: close >= 55 ? 'near rhyme' : 'none', score: close, sure: false };
}

// the patterns to look for, by the number of lines. X doesn't rhyme
const SHAPES = {
  2: [['AA', 'couplets']],
  3: [['AAA', 'triplets'], ['AXA', 'first and last lines rhyme']],
  4: [['ABAB', 'alternate rhyme'], ['AABB', 'couplets'], ['ABBA', 'enclosed rhyme'], ['XAXA', 'ballad rhyme'], ['AABA', 'rubaiyat'], ['AAAA', 'one rhyme']],
  5: [['AABBA', 'limerick rhyme'], ['ABAAB', ''], ['ABABB', ''], ['ABBAB', '']],
  6: [['AABBCC', 'couplets'], ['ABABCC', 'alternate rhyme and a couplet'], ['AABCCB', 'tail rhyme'], ['XAXAXA', 'every second line rhymes'], ['ABABAB', 'alternate rhyme'], ['ABCABC', ''], ['XAXAAA', '']],
  7: [['ABABBCC', 'rhyme royal']],
  8: [['ABABCDCD', 'alternate rhyme'], ['AABBCCDD', 'couplets'], ['ABABABCC', 'ottava rima'], ['ABBACDDC', 'enclosed rhyme'], ['XAXAXBXB', 'ballad rhyme'], ['ABBAABBA', 'enclosed rhyme'], ['AAABCCCB', '']],
  14: [['ABABCDCDEFEFGG', 'Shakespearean sonnet'], ['ABBAABBACDECDE', 'Petrarchan sonnet'], ['ABBAABBACDCDCD', 'Petrarchan sonnet'], ['ABABBCBCCDCDEE', 'Spenserian sonnet'], ['ABBACDDCEFEFGG', 'sonnet'], ['ABBAABBACDDCEE', 'sonnet']],
};
/** Patterns for a stanza of n lines, with the simple ones repeated for a long one. */
function shapesFor(n) {
  const out = [...(SHAPES[n] || [])];
  if (n > 8) for (const [unit, name] of [...SHAPES[4].filter(([, x]) => x !== 'one rhyme'), ...SHAPES[2]]) {
    if (n % unit.length) continue;
    let s = '';
    for (let i = 0; i < n / unit.length; i++) s += unit.replace(/[AB]/g, c => String.fromCharCode(0x400 + i * 2 + (c === 'B')));
    out.push([s, name]);
  }
  return out;
}
/** Each line with the one before it that it should rhyme with. */
const pairsIn = shape => [...shape].map((c, i) => [c === 'X' ? -1 : shape.lastIndexOf(c, i - 1), i]).filter(([a, b]) => a >= 0 && b > 0 && a < b);

const letterFor = i => String.fromCharCode(65 + (i % 26)) + (i >= 26 ? Math.floor(i / 26) : '');
const list = xs => (xs.length < 2 ? xs.join('') : `${xs.slice(0, -1).join(', ')} and ${xs.at(-1)}`);

/** The rhymes in some lines: each has { stanza, end: the last word's sound }. Adds letter and rhyme to each. */
export function findRhymes(lines) {
  const stanzas = [];
  for (const l of lines) (stanzas[l.stanza] ??= []).push(l);
  const group = lines.map((_, i) => i);
  const root = i => (group[i] === i ? i : root(group[i]));
  const at = new Map(lines.map((l, i) => [l, i]));
  const join = (a, b, r) => {
    const [x, y] = [root(at.get(a)), root(at.get(b))];
    if (x !== y) group[Math.max(x, y)] = Math.min(x, y);
    if (!b.rhyme) b.rhyme = { ...r, with: a };
  };
  const single = l => { const r = root(at.get(l)); return !lines.some((x, i) => x !== l && root(i) === r); };

  // sure rhymes: anywhere in a stanza, or a little further back
  lines.forEach((l, i) => {
    for (let j = i - 1; j >= Math.max(0, i - 13); j--) {
      if (lines[j].stanza !== l.stanza && i - j > 6 && lines.length > 24) continue;
      const r = rhymeOf(lines[j].end, l.end);
      if (r.sure) { join(lines[j], l, r); break; }
    }
  });

  // the pattern that the stanzas of each length keep to
  const breaks = [];
  const names = new Map();
  const whole = lines.length === 14 && stanzas.length > 1 ? [lines] : null;
  const fits = (set, shape) => {
    let good = 0, bad = 0;
    for (const s of set) for (const [a, b] of pairsIn(shape)) { const x = rhymeOf(s[a].end, s[b].end); if (x.sure) good++; else if (x.score >= 55) { good += 0.5; bad += 0.5; } else bad++; }
    return { good, bad, share: good / (good + bad) };
  };
  const best = (set, shapes) => shapes.map(([shape, name]) => ({ shape, name, set, ...fits(set, shape) })).filter(x => x.share >= 0.6 && (x.good > 1 || x.bad === 0))
    .sort((a, b) => (b.good - b.bad) - (a.good - a.bad))[0];
  const found = [];
  const sonnet = whole && best(whole, SHAPES[14]);
  if (sonnet) found.push(sonnet);
  else for (const n of new Set(stanzas.map(s => s.length))) {
    const got = best(stanzas.filter(s => s.length === n), shapesFor(n));
    if (got) found.push(got);
  }
  for (const f of found) {
    names.set(f.set[0].length, f);
    for (const s of f.set) for (const [a, b] of pairsIn(f.shape)) {
      const r = rhymeOf(s[a].end, s[b].end);
      if (r.sure || !s[a].end || !s[b].end) continue;
      if (r.score >= 55) join(s[a], s[b], r); else breaks.push({ a: s[a], b: s[b], score: r.score });
    }
  }
  // and the near ones that belong to no pattern: only close by, and only for lines with no other rhyme
  for (const s of stanzas) for (const [i, l] of s.entries()) {
    if (!single(l)) continue;
    const near = s.slice(Math.max(0, i - 3), i).filter(single).map(p => [p, rhymeOf(p.end, l.end)]).filter(([, r]) => r.score >= 80).sort((x, y) => y[1].score - x[1].score)[0];
    if (near && !found.some(f => f.set.includes(s))) join(near[0], l, near[1]);
  }

  const letters = new Map();
  lines.forEach((l, i) => {
    if (single(l)) { l.letter = ''; return; }
    const r = root(i);
    if (!letters.has(r)) letters.set(r, letterFor(letters.size));
    l.letter = letters.get(r);
  });
  const rhymed = lines.filter(l => l.letter).length;
  // each stanza by itself, from A
  const schemes = stanzas.map(s => {
    const own = new Map();
    return s.map(l => { if (!l.letter || s.filter(x => x.letter === l.letter).length < 2) return 'X'; if (!own.has(l.letter)) own.set(l.letter, letterFor(own.size)); return own.get(l.letter); }).join('');
  });
  return { schemes, breaks, rhymed, name: nameOf({ lines, stanzas, schemes, found, sonnet, rhymed }) };
}

/** ABCB for any four marks where the second and last are alike; X stays. */
const relabel = shape => { const m = new Map(); return [...shape].map(c => { if (c === 'X') return c; if (!m.has(c)) m.set(c, letterFor(m.size)); return m.get(c); }).join(''); };
function nameOf({ lines, stanzas, schemes, found, sonnet, rhymed }) {
  if (lines.length < 2) return '';
  const plain = l => l.text.toLowerCase().replace(/[^\p{L} ]/gu, '').trim();
  const same = (...at) => at.every(i => plain(lines[i]) === plain(lines[at[0]]));
  if (lines.length === 19 && same(0, 5, 11, 17) && same(2, 8, 14, 18)) return 'Villanelle';
  const threes = stanzas.filter(s => s.length === 3);
  if (threes.length > 1 && threes.slice(1).filter((s, i) => s[0].letter && s[0].letter === threes[i][1].letter).length >= (threes.length - 1) * 0.6) return 'Terza rima: each middle line rhymes with the next stanza';
  if (sonnet) return `${sonnet.name[0].toUpperCase()}${sonnet.name.slice(1)}: ${sonnet.shape}`;
  if (!rhymed) return 'No end rhymes';
  if (found.length) {
    const main = found.sort((a, b) => b.set.flat().length - a.set.flat().length)[0];
    if (main.set.flat().length >= lines.length * 0.5) {
      const text = main.shape.length > 16 ? '' : relabel(main.shape);
      if (/sonnet$/.test(main.name)) return `${main.name[0].toUpperCase()}${main.name.slice(1)}: ${text}`;
      const all = main.set.length === stanzas.length;
      return `${main.name ? `${main.name[0].toUpperCase()}${main.name.slice(1)}` : 'A steady pattern'}${text ? `: ${text}` : ''}${all ? '' : `, in ${main.set.length} of ${stanzas.length} stanzas`}`;
    }
  }
  if (rhymed < lines.length * 0.3) return `Mostly unrhymed: ${rhymed} of ${lines.length} lines rhyme`;
  return `Rhymes with no steady pattern: ${rhymed} of ${lines.length} lines${stanzas.length === 1 && schemes[0].length <= 16 ? ` (${schemes[0]})` : ''}`;
}

// ---------- words ----------

const STOP = new Set(`thee thou thy thine ye hath doth upon whose still back again could would should shall can cannot will may might must one two us me him them her his its our your my mine yours their theirs ours hers
am be been being have has had having do does did done doing get got gets go goes went going gone come came comes say says said let lets like just even much many more most such
who whom which what when where why how there here then than though although yet nor ever never always also too very own same other another every each both few some any all none no not
into onto over under after before while until till through about against between among without within toward towards around away down up out off if because as at by for from in of on to with and or but so
oh o ah tis twas i you he she it we they this that these those a an the is are was were something nothing anything everything someone anyone everyone nobody somebody nay yea unto lo`.split(/\s+/));
const isStop = w => STOP.has(w) || STOP.has(w.replace(/'.*$/, '')) || /^\w+n't$/.test(w) || w.length < 2;
// words that can nearly always go
const FILLER = new Set('very really just quite rather somewhat somehow suddenly basically actually literally simply totally completely absolutely definitely certainly seemed seem seems'.split(' '));
const PHRASES = ['began to', 'started to', 'kind of', 'sort of', 'a bit', 'in order to', 'the fact that', 'all of a sudden', 'could see', 'could hear', 'could feel', 'at this point'];
// end in -ly, and aren't adverbs
const NOT_ADVERB = new Set('only early family holy lonely lovely ugly silly friendly deadly lively likely unlikely elderly curly chilly belly jelly bully rally ally reply apply supply rely fly july italy lily melancholy assembly anomaly homely timely costly cowardly ghostly heavenly earthly worldly godly manly womanly motherly fatherly brotherly sisterly saintly beastly ghastly grisly gristly prickly wobbly bubbly wrinkly sparkly crumbly woolly hilly smelly burly surly comely stately sickly kindly daily weekly monthly yearly nightly hourly folly golly holly jolly dolly trolly sly ply poly imply comply multiply butterfly dragonfly firefly gully tally wily oily'.split(' '));

const FAMILY = [['nn', 'nouns'], ['vb', 'verbs'], ['md', 'verbs'], ['jj', 'adjectives'], ['rb', 'adverbs'], ['prp', 'pronouns'], ['wp', 'pronouns']];
function family(w, tag) {
  if (/ly$/.test(w) && w.length > 4) return NOT_ADVERB.has(w) ? (tag.startsWith('nn') || tag.startsWith('vb') ? FAMILY.find(([t]) => tag.startsWith(t))[1] : 'adjectives') : 'adverbs';
  return FAMILY.find(([t]) => tag.startsWith(t))?.[1] || 'others';
}

/** wolves -> wolf, sang -> sing: only for counting a word with its other forms. */
const known = new Map();
function baseForm(w, kind) {
  const k = `${kind} ${w}`;
  if (!known.has(k)) known.set(k, findBase(w, kind));
  return known.get(k);
}
function findBase(w, kind) {
  const plain = w.replace(/'s?$/, '');
  if (!RiTa.hasWord(plain) && !/(?:s|ed|ing)$/.test(plain)) return plain;
  if (kind === 'nouns' && /s$/.test(plain) && !/(?:ss|us|is)$/.test(plain)) { const one = RiTa.singularize(plain); return RiTa.hasWord(one) ? one : plain; }
  if (kind === 'verbs') return wordKinds(plain).verb || plain;
  return plain;
}

const SHORT = /(?:^|[\s(“"‘'])(?:Mr|Mrs|Ms|Dr|St|Prof|Capt|Lt|Sgt|Rev|Jr|Sr|vs|etc|e\.g|i\.e|No|[A-Z])\.$/;
/** Sentences, as ranges. A blank line ends one as well. */
export function sentencesOf(text) {
  const out = [];
  let start = 0;
  const push = end => { const s = text.slice(start, end), lead = s.match(/^\s*/)[0].length; if (/[\p{L}\p{N}]/u.test(s)) out.push([start + lead, start + s.trimEnd().length]); start = end; };
  for (const m of text.matchAll(/[.!?…]+["”’')\]]*(?=\s|$)|\n[ \t]*\n/g)) {
    const end = m.index + m[0].length;
    if (/^\n/.test(m[0])) { push(end); continue; }
    if (/^\.["”’')\]]*$/.test(m[0]) && SHORT.test(text.slice(start, m.index + 1))) continue;
    // “Stop!” he said: it goes on
    if (/^\s+\p{Ll}/u.test(text.slice(end, end + 4))) continue;
    push(end);
  }
  push(text.length);
  return out;
}

function examineWords(text, lines, verse) {
  const sentences = sentencesOf(text);
  const words = [];
  for (const [n, [a, b]] of sentences.entries()) {
    const own = wordsOf(text.slice(a, b)).map(w => ({ text: w.text, w: w.text.toLowerCase().replace(/’/g, "'").replace(/^'+/, ''), at: [a + w.start, a + w.end], sentence: n })).filter(w => w.w);
    const tags = own.length ? RiTa.pos(own.map(w => w.w)) : [];
    own.forEach((w, i) => { w.kind = family(w.w, tags[i] || ''); w.first = !i; w.i = words.length + i; });
    words.push(...own);
  }
  const names = new Set();
  // always a capital, and at least once where it needn't be: a name
  const caps = new Map();
  const starts = new Set(lines.map(l => l.words[0] && l.at[0] + l.words[0].start));
  for (const w of words) { const c = caps.get(w.w) || [0, 0]; c[0] += /^\p{Lu}/u.test(w.text) ? 0 : 1; c[1] += /^\p{Lu}/u.test(w.text) && !w.first && !starts.has(w.at[0]) ? 1 : 0; caps.set(w.w, c); }
  for (const [w, [low, mid]] of caps) if (!low && mid) names.add(w);

  // a line that's said again (a refrain) is counted once
  const said = new Set(), again = new Set();
  if (verse) for (const l of lines) { const k = l.words.map(w => w.text.toLowerCase()).join(' '); if (k && said.has(k)) again.add(l); said.add(k); }
  const skip = new Set(again.size ? words.filter(w => [...again].some(l => w.at[0] >= l.at[0] && w.at[1] <= l.at[1])) : []);

  const kinds = {};
  for (const w of words) kinds[w.kind] = (kinds[w.kind] || 0) + 1;
  const content = words.filter(w => !isStop(w.w) && !names.has(w.w) && !skip.has(w));
  const bases = new Map();
  for (const w of content) { w.base = baseForm(w.w, w.kind); if (!bases.has(w.base)) bases.set(w.base, []); bases.get(w.base).push(w); }
  const label = ws => { const c = new Map(); for (const w of ws) c.set(w.w, (c.get(w.w) || 0) + 1); return [...c].sort((a, b) => b[1] - a[1])[0][0]; };
  const enough = Math.max(3, Math.round(0.35 * Math.sqrt(content.length)));
  const top = [...bases.values()].filter(ws => ws.length >= enough).sort((a, b) => b.length - a.length).slice(0, 15)
    .map(ws => ({ word: label(ws), forms: [...new Set(ws.map(w => w.w))], count: ws.length, at: ws.map(w => w.at) }));

  // the same word again, a few words on
  const close = [];
  for (const ws of bases.values()) for (let i = 1; i < ws.length; i++) {
    const gap = ws[i].i - ws[i - 1].i;
    // hand in hand, day by day
    if (gap === 2 && /^(?:to|by|in|after|and|upon|for|on|of|or)$/.test(words[ws[i].i - 1].w)) continue;
    if (gap > 1 && gap <= 12) close.push({ word: ws[i].w, was: ws[i - 1].w, gap, at: [ws[i - 1].at, ws[i].at] });
  }
  close.sort((a, b) => a.gap - b.gap);

  const pick = f => { const m = new Map(); for (const w of words.filter(f)) { if (!m.has(w.w)) m.set(w.w, []); m.get(w.w).push(w.at); } return [...m].map(([word, at]) => ({ word, count: at.length, at })).sort((a, b) => b.count - a.count || a.at[0][0] - b.at[0][0]); };
  const filler = pick(w => FILLER.has(w.w));
  for (const p of PHRASES) { const at = [...text.matchAll(new RegExp(`\\b${p.replace(/ /g, '\\s+')}\\b`, 'gi'))].map(m => [m.index, m.index + m[0].length]); if (at.length) filler.push({ word: p, count: at.length, at }); }

  // whole phrases that come back
  const seen = new Map();
  const size = 4;
  for (let i = 0; i + size <= words.length; i++) {
    const run = words.slice(i, i + size);
    if (run[0].sentence !== run.at(-1).sentence || run.some(w => skip.has(w)) || run.filter(w => !isStop(w.w)).length < 1) continue;
    const k = run.map(w => w.w).join(' ');
    if (!seen.has(k)) seen.set(k, []);
    seen.get(k).push([run[0].at[0], run.at(-1).at[1], i]);
  }
  const phrases = [];
  const taken = new Set(); // words already in a phrase
  for (const [phrase, at] of [...seen].filter(([, x]) => x.length > 1).sort((a, b) => b[1].length - a[1].length)) {
    if (phrases.length === 10) break;
    if (at.filter(([, , i]) => [0, 1, 2, 3].some(k => taken.has(i + k))).length > at.length / 2) continue;
    for (const [, , i] of at) for (let k = 0; k < size; k++) taken.add(i + k);
    phrases.push({ word: phrase, count: at.length, at: at.map(([a, b]) => [a, b]) });
  }

  // three sentences running that start alike
  const openers = [];
  const firsts = words.filter(w => w.first);
  for (let i = 0; i < firsts.length;) { let j = i; while (firsts[j + 1]?.w === firsts[i].w && firsts[j + 1].sentence === firsts[j].sentence + 1) j++; if (j - i >= 2) openers.push({ word: firsts[i].text, count: j - i + 1, at: firsts.slice(i, j + 1).map(w => w.at) }); i = j + 1; }

  return {
    count: words.length, unique: new Set(words.map(w => w.w)).size, sentences, words, kinds, top, close, filler, phrases, openers, enough,
    ly: pick(w => w.kind === 'adverbs' && /ly$/.test(w.w)), adjectives: pick(w => w.kind === 'adjectives' && !isStop(w.w)), refrains: again.size,
  };
}

// ---------- reading ----------

const EASE = [[90, 'very easy'], [80, 'easy'], [70, 'fairly easy'], [60, 'plain'], [50, 'fairly hard'], [30, 'hard'], [-Infinity, 'very hard']];
function readability(text, w) {
  const stops = w.sentences.filter(([, b]) => /[.!?…]["”’')\]]*$/.test(text.slice(0, b))).length;
  const lengths = w.sentences.map((at, n) => ({ at, words: w.words.filter(x => x.sentence === n).length }));
  const syllables = w.words.reduce((t, x) => t + (soundOf(x.w)?.n || 1), 0);
  if (!stops || !w.count) return { none: true, lengths, syllables };
  const perSentence = w.count / w.sentences.length, perWord = syllables / w.count;
  const ease = Math.round(206.835 - 1.015 * perSentence - 84.6 * perWord);
  return { ease: Math.min(100, Math.max(0, ease)), says: EASE.find(([min]) => ease >= min)[1], grade: Math.max(0, Math.round(0.39 * perSentence + 11.8 * perWord - 15.59)), perSentence, rough: w.count < 100 || w.sentences.length < 3, lengths, syllables };
}

// ---------- the whole draft ----------

export const MAX_LINES = 200; // of verse to scan; the words are read to the end

/** Is it set out as verse? Short lines, and more than one of them. */
export function looksLikeVerse(text) {
  const lines = text.split('\n').filter(l => l.trim());
  if (lines.length < 2) return false;
  const long = lines.filter(l => l.trim().length > 85).length;
  return long / lines.length < 0.15;
}

export function examine(text, as = 'auto') {
  const verse = as === 'auto' ? looksLikeVerse(text) : as === 'verse';
  let at = 0, stanza = 0, gap = false;
  const lines = [];
  for (const raw of text.split('\n')) {
    const range = [at, at + raw.length];
    at += raw.length + 1;
    if (!raw.trim()) { gap = lines.length > 0; continue; }
    // [Chorus] and the like aren't sung
    if (/^\s*[[(][^\])]*[\])]:?\s*$/.test(raw) && /^\s*\[|verse|chorus|bridge|hook|intro|outro/i.test(raw)) { gap = lines.length > 0; lines.push({ text: raw, at: range, words: [], label: true, stanza: -1 }); continue; }
    if (gap) { stanza++; gap = false; }
    lines.push({ text: raw, at: range, words: wordsOf(raw), stanza });
  }
  const sung = lines.filter(l => !l.label && l.words.length);
  // stanza numbers with no holes in them
  const order = [...new Set(sung.map(l => l.stanza))];
  for (const l of sung) l.stanza = order.indexOf(l.stanza);
  const words = examineWords(text, lines, verse);
  const readable = readability(text, words);
  const out = { verse, lines, words, readable, rhyme: null, meter: null, stanzas: order.length, scanned: 0 };
  if (verse && sung.length) {
    const some = sung.slice(0, MAX_LINES);
    for (const l of some) l.end = endSound(l.words.at(-1).text);
    out.scanned = some.length;
    out.rhyme = findRhymes(some);
    const scan = scanVerse(some.map(l => l.text).join('\n'));
    out.meter = scan.meter;
    some.forEach((l, i) => { l.scan = scan.lines[i]; });
    // the usual number of beats, when most lines have it
    const real = some.filter(l => l.scan.feet && !l.scan.short);
    out.steady = !!scan.meter && !/^No steady|^Mixed/.test(scan.meter);
    for (const l of real) l.offMeter = out.steady && !l.scan.regular;
    // lines all alike, or turn about in each stanza, like the 4 and 3 of a ballad
    if (out.steady && real.length >= 4) {
      const usual = ls => { const m = new Map(); for (const l of ls) m.set(l.scan.feet.length, (m.get(l.scan.feet.length) || 0) + 1); const [feet, k] = [...m].sort((a, b) => b[1] - a[1])[0] || [0, 0]; return { feet, k, ls }; };
      const place = new Map();
      for (const s of new Set(some.map(l => l.stanza))) some.filter(l => l.stanza === s).forEach((l, i) => place.set(l, i % 2));
      const one = [usual(real)], two = [0, 1].map(p => usual(real.filter(l => place.get(l) === p)));
      const share = gs => gs.reduce((t, g) => t + g.k, 0) / real.length;
      const use = real.length >= 6 && two.every(g => g.k > 1) && share(two) > share(one) + 0.1 ? two : one;
      if (share(use) >= 0.75) for (const g of use) for (const l of g.ls) if (l.scan.feet.length !== g.feet) l.beats = [l.scan.feet.length, g.feet, use === two];
      if (use === two && !/^Common/.test(out.meter)) { const all = real.map(l => l.scan.meter), m = [...new Set(all)].sort((a, b) => all.filter(x => x === b).length - all.filter(x => x === a).length)[0]; out.meter = `Mostly ${m}, ${two[0].feet} and ${two[1].feet} beats in turn`; }
    }
  }
  out.findings = findingsOf(text, out);
  return out;
}

const times = n => (n === 2 ? 'twice' : `${n} times`);
/** What might want another look, the most useful first: [{ kind, says, at: [ranges], rhyme?: a word to find rhymes for }] */
function findingsOf(text, d) {
  const out = [];
  const add = (kind, says, at, more = {}) => out.push({ kind, says, at, ...more });
  const lineNo = l => d.lines.filter(x => !x.label).indexOf(l) + 1;
  const lastWord = l => { const w = l.words.at(-1); return [l.at[0] + w.start, l.at[0] + w.end]; };
  if (d.rhyme) for (const b of d.rhyme.breaks.slice(0, 6)) add('Rhyme', `Lines ${lineNo(b.a)} and ${lineNo(b.b)} should rhyme, going by the rest, and “${b.a.words.at(-1).text}” and “${b.b.words.at(-1).text}” don’t.`, [lastWord(b.a), lastWord(b.b)], { rhyme: b.a.words.at(-1).text.toLowerCase() });
  if (d.steady) {
    const off = d.lines.filter(l => l.offMeter), odd = d.lines.filter(l => l.beats && !l.offMeter);
    for (const l of off.slice(0, 4)) add('Meter', `Line ${lineNo(l)} doesn’t keep the beat of the others.`, [l.at]);
    for (const l of odd.slice(0, 4)) add('Meter', `Line ${lineNo(l)} has ${l.beats[0]} beat${l.beats[0] === 1 ? '' : 's'}, and ${l.beats[2] ? 'lines in its place' : 'most'} have ${l.beats[1]}.`, [l.at]);
  }
  if (!d.verse) {
    for (const s of [...d.readable.lengths].filter(s => s.words > 40).sort((a, b) => b.words - a.words).slice(0, 3)) add('Length', `A sentence of ${s.words} words.`, [s.at]);
    const runs = new Map();
    for (const o of d.words.openers) { const x = runs.get(o.word); if (x) { x.places++; x.count = Math.max(x.count, o.count); x.at.push(...o.at); } else runs.set(o.word, { ...o, places: 1, at: [...o.at] }); }
    for (const o of [...runs.values()].slice(0, 3)) add('Openings', o.places > 1 ? `“${o.word}” starts three or more sentences in a row, in ${o.places} places.` : `${o.count} sentences in a row start with “${o.word}”.`, o.at);
  }
  // a word that's all over the draft is said once, as overused
  const often = d.words.top.slice(0, 3), told = new Set();
  const close = d.words.close.filter(c => !often.some(o => o.forms.includes(c.word)) && !told.has(c.word) && told.add(c.word));
  for (const c of close.slice(0, d.verse ? 3 : 5)) add('Repeat', c.word === c.was ? `“${c.word}” twice, ${c.gap} words apart.` : `“${c.was}” and “${c.word}”, ${c.gap} words apart.`, c.at);
  for (const t of often) add('Overused', `“${t.word}” is there ${times(t.count)}${t.forms.filter(f => f !== t.word && !/'/.test(f)).length ? `, with ${list(t.forms.filter(f => f !== t.word && !/'/.test(f)).slice(0, 3).map(f => `“${f}”`))}` : ''}.`, t.at);
  const total = xs => xs.reduce((n, x) => n + x.count, 0);
  if (total(d.words.filler) >= 3 && total(d.words.filler) / d.words.count > 0.01) add('Filler', `${total(d.words.filler)} words and phrases that you may not need: ${list(d.words.filler.slice(0, 4).map(x => `“${x.word}”`))}.`, d.words.filler.flatMap(x => x.at));
  const ly = total(d.words.ly);
  if (ly >= 4 && ly / d.words.count > 0.02) add('Adverbs', `${ly} adverbs that end in -ly, or 1 word in ${Math.round(d.words.count / ly)}.`, d.words.ly.flatMap(x => x.at));
  return out;
}
