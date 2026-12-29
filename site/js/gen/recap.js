// Session recaps (M12.8): your notes, one to a line, told by somebody. The words round them are in generators/ttrpg/recap.txt.
// What happened is only ever what you wrote: a teller adds remarks, never events.
import { dice } from '../lib/render.js';
import { wordKinds } from '../lib/morph.js';

const KEYS = ['open', 'link', 'aside', 'loose', 'close'];
export function parseTellers(source) {
  const tellers = [];
  for (const line of source.split('\n')) {
    if (!line.trim() || line.startsWith('#')) continue;
    const head = line.match(/^== *(.+)$/);
    if (head) {
      const [id, title, party, layout] = head[1].split('|').map(s => s.trim());
      tellers.push({ id, title, party, layout, ...Object.fromEntries(KEYS.map(k => [k, []])) });
      continue;
    }
    const [, key, text] = line.match(/^(\w+):\s*(.+)$/) || [];
    if (!KEYS.includes(key) || !tellers.length) throw new Error(`recap.txt: can’t read “${line}”`);
    tellers.at(-1)[key].push(text.trim());
  }
  return tellers;
}

let book = null;
export function loadTellers() {
  book ??= fetch('generators/ttrpg/recap.txt').then(async r => { if (!r.ok) throw new Error(`Couldn’t load the recaps (HTTP ${r.status})`); return parseTellers(await r.text()); })
    .catch(e => { book = null; throw e; });
  return book;
}

// the party, as each teller says it: subject, object, whose, whose (alone), selves
const SAY = { you: ['you', 'you', 'your', 'yours', 'yourselves'], we: ['we', 'us', 'our', 'ours', 'ourselves'], they: ['they', 'them', 'their', 'theirs', 'themselves'] };
const GROUP = 'the (?:party|group|players|pcs)';
const like = (was, now) => (/^\p{Lu}/u.test(was) ? now[0].toUpperCase() + now.slice(1) : now);
// “the party finds” becomes “you find”
const PLURAL = { was: 'were', is: 'are', has: 'have', does: 'do', wasn: 'weren', isn: 'aren', hasn: 'haven', doesn: 'don' };
const many = v => PLURAL[v] || (/ies$/.test(v) && v.length > 4 ? `${v.slice(0, -3)}y` : /(?:s|x|z|ch|sh|o)es$/.test(v) ? v.slice(0, -2) : v.slice(0, -1));

/** The party's words in a piece of text, as this teller says them. What's in quotes stays as it was said. */
export function asTold(text, party) {
  const [subject, object, whose, alone, selves] = SAY[party];
  const swap = part => part
    .replace(new RegExp(`\\b(does|is|was|has|did|do|can|could|will|would|should|had|are|were|have) ${GROUP}\\b(?![’'])`, 'giu'), (_, aux) => `${like(aux, PLURAL[aux.toLowerCase()] || aux)} ${subject}`)
    .replace(new RegExp(`\\b(${GROUP})[’']s\\b(?= \\p{L})`, 'giu'), (_, g) => like(g, whose))
    .replace(new RegExp(`(^|[.!?] +|[,;:] *|\\b(?:and|but|so|then|when|while|that|because|if|as|where|before|after|until|what|how|why|who) +)(${GROUP})\\b(?: ([a-z]+)\\b)?`, 'giu'), (_, before, g, verb) => {
      const v = verb && (PLURAL[verb] || (/[^s]s$/.test(verb) && wordKinds(verb).verb)) ? many(verb) : verb;
      return `${before}${like(g, subject)}${verb ? ` ${v}` : ''}`;
    })
    .replace(new RegExp(`\\b${GROUP}\\b`, 'giu'), object)
    .replace(/\b(we|us|our|ours|ourselves|yourselves|yours|your)\b/giu, w => {
      if (w === 'US' || w === 'OURS') return w;
      const i = { we: 0, us: 1, our: 2, your: 2, ours: 3, yours: 3, ourselves: 4, yourselves: 4 }[w.toLowerCase()];
      return like(w, [subject, object, whose, alone, selves][i]);
    })
    // “you” is the party as well. In front of a verb it does something; after one, something's done to it
    .replace(/(^|[.!?] +|[,;:] *|\b(?:and|but|so|then|when|while|that|because|if|as|where|before|after|until|what|how|why|who|did|do|are|were|have|can|could|will|would|should) +)?\b(you)\b/giu, (_, before, w) => (party === 'you' ? `${before || ''}${w}` : `${before || ''}${like(w, before != null || /^You/.test(w) ? subject : object)}`));
  return text.split(/(“[^”]*”|"[^"]*")/).map((p, i) => (i % 2 ? p : swap(p))).join('');
}

const STARTS = new Set('the a an there it he she they we you somebody someone nobody everybody everyone one two three both all some most his her their our your my its this that these those in at on by after before when while'.split(' '));
const JOINED = /^(?:then|and|but|so|after|before|when|while|next|later|finally|meanwhile|eventually|first|once|suddenly|now|at last|in the end)\b/i;

/** Your notes: [{ text, question }], without bullets, ticks or numbers. */
export function readNotes(source) {
  return source.split('\n').map(l => l.replace(/^\s*(?:[-*+•]|\d+[.)]|#+)\s+/, '').replace(/^\[[ x]\]\s+/i, '').replace(/\*\*|__|\[\[(?:[^\]|]*\|)?|\]\]/g, '').replace(/\s+/g, ' ').trim())
    .filter(l => /[\p{L}\p{N}]/u.test(l)).map(text => ({ text, question: /\?["”’)]*$/.test(text) }));
}

// “Met the priest” is about the party: “You met the priest”
function pastVerb(word) {
  const w = word.toLowerCase();
  return /^\p{L}+$/u.test(w) && RiTa.pos(w)[0]?.startsWith('vb') && (/ed$/.test(w) || IRREGULAR.has(w));
}
const IRREGULAR = new Set('ate bought broke brought built burnt caught chose climbed came crept cut did dove drank drew drove dug fell felt fled flew followed forgot fought found gave got had heard held hid hit kept knew lost left let lit made met paid put ran read rode said sank sat saw sent set shot slept sold spent spoke stole stood stuck swam swore took taught thought threw told tore tried understood went were woke won wrote'.split(' '));

/** One note as a sentence: { text, joins: whether a link can go in front } */
export function sentenceOf(note, party) {
  let text = asTold(note.text, party);
  const first = text.match(/^\p{L}+/u)?.[0] || '';
  if (!note.question && pastVerb(first) && !/^left (?:hand|side|wing|door|half|leg|arm|eye|foot)\b/i.test(text)) text = `${SAY[party][0]} ${first.toLowerCase()}${text.slice(first.length)}`;
  const word = text.match(/^[\p{L}]+/u)?.[0] || '';
  const joins = !JOINED.test(text) && (STARTS.has(word.toLowerCase()) || /^\p{Ll}/u.test(text));
  const body = text.replace(/[\s,;:–—-]+$/, '');
  return { text: body[0].toUpperCase() + body.slice(1) + (/[.!?…]["”’)]*$/.test(body) ? '' : '.'), joins };
}

/** { text, seconds: how long it takes to read out, mine: whether a note says “I” } */
export function writeRecap(teller, source, { seed, where = '' }) {
  const next = dice(seed);
  const used = new Set();
  const place = where.trim().replace(/[.\s]+$/, '');
  const pick = key => {
    let from = teller[key].filter(t => !used.has(t));
    if (key === 'open') from = teller.open.filter(t => t.includes('{where}') === !!place);
    if (!from.length && key === 'link') { for (const t of teller.link) used.delete(t); from = teller.link; }
    if (!from.length) return '';
    const got = from[Math.floor(next() * from.length)];
    used.add(got);
    return got.split('{where}').join(place).replace(/(^|[.!?] )(\p{Ll})/gu, (_, a, b) => a + b.toUpperCase());
  };
  const notes = readNotes(source);
  const events = notes.filter(n => !n.question).map(n => sentenceOf(n, teller.party));
  const asked = notes.filter(n => n.question).map(n => sentenceOf(n, teller.party).text);

  const said = [];
  let link = 'x', quiet = 0;
  for (const [i, e] of events.entries()) {
    let text = e.text;
    if (teller.layout === 'talk' && i && e.joins && !link && next() < 0.75) {
      link = pick('link');
      text = `${link} ${text[0].toLowerCase()}${text.slice(1)}`;
    } else link = '';
    said.push({ text });
    // never straight after the last thing that happened: that's where the players come in
    if (++quiet >= 2 && i < events.length - 1 && next() < 0.55) { const aside = pick('aside'); if (aside) { said.push({ text: aside, aside: true }); link = 'x'; quiet = 0; } }
  }
  const out = [pick('open')];
  if (teller.layout === 'talk') {
    let para = [];
    for (const [i, s] of said.entries()) {
      para.push(s.text);
      if ((para.length >= 4 && !said[i + 1]?.aside && said.length - i > 2) || i === said.length - 1) { out.push(para.join(' ')); para = []; }
    }
  } else if (teller.layout === 'log') {
    let n = 0;
    const rows = [];
    for (const s of said) { if (s.aside) rows[rows.length - 1] += ` ${s.text}`; else rows.push(`${++n}. ${s.text}`); }
    if (rows.length) out.push(rows.join('\n'));
  } else out.push(...said.map(s => s.text));
  if (asked.length) { const lead = pick('loose'); out.push(teller.layout === 'talk' ? `${lead} ${asked.join(' ')}` : [lead, ...asked].join('\n')); }
  out.push(pick('close'));
  const text = out.filter(Boolean).join('\n\n');
  return { text, seconds: Math.round(text.split(/\s+/).length / 2.4), mine: notes.some(n => /\b(?:I|[Mm]y|me)\b/.test(n.text.replace(/“[^”]*”|"[^"]*"/g, ''))) };
}
