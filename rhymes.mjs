#!/usr/bin/env node
// Which words real poets rhymed (M14.7), so the Rhymes page can put those first.
//   node rhymes.mjs                make site/corpora/rhymes.txt from .corpus/ (run authors.mjs first: it fetches the texts)
//   node rhymes.mjs --from folder  use texts somewhere else
//   node rhymes.mjs --show light   also print what was found for a word
// Only out-of-copyright poets are counted, so the result is in the repo. Never add your own poems or anyone else's here.
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { runInThisContext } from 'node:vm';

// Whitman isn't here: he hardly rhymes, so what turned up would be chance.
const POETS = [
  ['shakespeare-sonnets', 'Shakespeare'], ['blake', 'Blake'], ['wordsworth', 'Wordsworth'], ['coleridge', 'Coleridge'], ['byron', 'Byron'],
  ['shelley', 'Shelley'], ['keats', 'Keats'], ['poe-poems', 'Poe'], ['dickinson', 'Dickinson'],
];
const REACH = 8;      // lines back that a rhyme can be
const RHYMED = 0.6;   // how much of a stanza has to rhyme. In blank verse the odd rhyme is an accident.
const NEAR = 75;       // how close a slant rhyme has to sound (0-100). Old and eye rhymes, like love / prove, count anyway.
const BATCH = 60;     // lines looked at together, so the pattern of the stanzas shows

const at = path => new URL(path, import.meta.url).pathname;
const args = process.argv.slice(2);
const after = flag => (args.includes(flag) ? args[args.indexOf(flag) + 1] : null);
const corpus = resolve(after('--from') || at('.corpus'));
if (!existsSync(`${corpus}/index.json`)) { console.error(`No index.json in ${corpus}. Fetch the texts first: node authors.mjs`); process.exit(1); }

runInThisContext(readFileSync(at('site/vendor/rita-4.1.0/rita.min.js'), 'utf8'));
RiTa.SILENCE_LTS = true;
const { wordsOf } = await import('./site/js/lib/scan.js');
const { endSound, findRhymes } = await import('./site/js/lib/doctor.js');
const { HURTFUL } = await import('./site/js/lib/leaveout.js');

const collections = new Map(JSON.parse(readFileSync(`${corpus}/index.json`, 'utf8')).collections.map(c => [c.id, c]));
const sounds = new Map();
const sound = w => { if (!sounds.has(w)) sounds.set(w, endSound(w)); return sounds.get(w); };
// devis'd is devised, and thro' is through
const plain = w => { const s = w.toLowerCase().replace(/’/g, "'").replace(/([^aeiou])'d$/, '$1ed').replace(/^'|'$/g, ''); return { thro: 'through', tho: 'though', altho: 'although' }[s] || s; };

const pairs = new Map(); // "a b" -> { n, by: bits }
let lineCount = 0, used = 0;
for (const [bit, [id]] of POETS.entries()) {
  const seen = new Set(); // a poem can be in two books
  for (const book of collections.get(id).books) {
    const stanzas = readFileSync(`${corpus}/${book.file}`, 'utf8').split(/\n\s*\n/).map(s => s.split('\n').map(l => l.trim()).filter(Boolean)).filter(s => s.length > 1)
      .flatMap(s => (s.length <= BATCH ? [s] : Array.from({ length: Math.ceil(s.length / BATCH) }, (_, i) => s.slice(i * BATCH, (i + 1) * BATCH)).filter(x => x.length > 1)));
    let batch = [], size = 0;
    const flush = () => {
      if (!batch.length) return;
      const lines = batch.flatMap((s, stanza) => s.map((text, i) => { const w = wordsOf(text).at(-1); const word = w && plain(typeof w === 'string' ? w : w.word || w.w || w.text); return { stanza, i, text, word, end: word ? sound(word) : null }; }));
      findRhymes(lines);
      const clear = r => r.sure || r.kind === 'eye rhyme' || r.score >= NEAR;
      const back = l => (l.rhyme && clear(l.rhyme) && l.rhyme.with.stanza === l.stanza && l.i - l.rhyme.with.i <= REACH ? l.rhyme.with : null);
      for (let k = 0; k < batch.length; k++) {
        const mine = lines.filter(l => l.stanza === k), hit = new Set();
        for (const l of mine) if (back(l)) { hit.add(l); hit.add(back(l)); }
        lineCount += mine.length;
        if (hit.size < mine.length * RHYMED) continue;
        used += mine.length;
        for (const l of mine) {
          const m = back(l);
          if (!m || m.word === l.word || HURTFUL.test(l.word) || HURTFUL.test(m.word)) continue;
          const both = `${m.text}|${l.text}`.toLowerCase().replace(/[^a-z|]/g, '');
          if (seen.has(both)) continue;
          seen.add(both);
          const key = [m.word, l.word].sort().join(' ');
          const p = pairs.get(key) || pairs.set(key, { n: 0, by: 0 }).get(key);
          p.n++; p.by |= 1 << bit;
        }
      }
      batch = []; size = 0;
    };
    for (const s of stanzas) { if (size + s.length > BATCH) flush(); batch.push(s); size += s.length; }
    flush();
  }
}

// one line a word: "bright light 34 ff night 38 1ff": partner, times, and who (a bit each, in hex). Each pair is kept once, under the word that comes first in the alphabet.
const under = new Map();
for (const [key, p] of pairs) { const [a, b] = key.split(' '); (under.get(a) || under.set(a, []).get(a)).push([b, p]); }
const text = [`# ${POETS.map(([, name]) => name).join(', ')}`, ...[...under].sort(([a], [b]) => (a < b ? -1 : 1))
  .map(([a, list]) => `${a} ${list.sort(([x, p], [y, q]) => q.n - p.n || (x < y ? -1 : 1)).map(([b, p]) => `${b} ${p.n} ${p.by.toString(16)}`).join(' ')}`)].join('\n');
writeFileSync(at('site/corpora/rhymes.txt'), `${text}\n`);
const times = [...pairs.values()].reduce((n, p) => n + p.n, 0);
console.log(`${times.toLocaleString('en')} rhymes, ${pairs.size.toLocaleString('en')} different pairs, from ${used.toLocaleString('en')} rhyming lines of ${lineCount.toLocaleString('en')}. ${Math.round(text.length / 1000)} KB.`);

const show = after('--show');
if (show) console.log([...pairs].filter(([k]) => k.split(' ').includes(show)).sort((a, b) => b[1].n - a[1].n).map(([k, p]) => `${k.split(' ').find(x => x !== show)} ${p.n}`).join(', '));
