#!/usr/bin/env node
// Ready-made models of whole authors (M14.4), so a phone doesn't have to build them.
//   node authors.mjs           get the texts from wikipi and make site/corpora/authors/ (git-ignored)
//   node authors.mjs --push    also copy the models to wikipi
//   node authors.mjs --from ~/corpus    use texts already on this computer
// The texts come from wordtools: `python -m app.corpus` makes them out of Project Gutenberg. Run this again after that,
// and after changing how js/lib/markov.js splits words (its VERSION).
import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, readdirSync, unlinkSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { runInThisContext } from 'node:vm';

const HOST = process.env.RITA_HOST || 'wikipi@wikipi.local';
const DEST = process.env.RITA_DEST || '/srv/sites/rita-lab';
const CORPUS = process.env.CORPUS_DEST || '/srv/apps/wordtools/data/corpus';
const SSH = 'ssh -o HostKeyAlias=192.168.1.65';

// id, name, then the collections it's made of; { collection: [book numbers] } for only some books.
// Keep each under about a million words: that's a 7 MB file, and it all has to fit in a phone's memory.
const MODELS = [
  ['romantics', 'Romantic poets', 'keats', 'shelley', 'wordsworth', 'coleridge', 'byron'],
  ['keats', 'John Keats', 'keats'],
  ['shelley', 'Percy Bysshe Shelley', 'shelley'],
  ['wordsworth', 'William Wordsworth', 'wordsworth'],
  ['coleridge', 'Samuel Taylor Coleridge', 'coleridge'],
  ['byron', 'Lord Byron', 'byron'],
  ['dickinson', 'Emily Dickinson', 'dickinson'],
  ['whitman', 'Walt Whitman', 'whitman'],
  ['poe-poems', 'Edgar Allan Poe: poems', 'poe-poems'],
  ['poe-tales', 'Edgar Allan Poe: tales', 'poe-tales'],
  ['bible', 'King James Bible', 'king-james-bible'],
  ['austen', 'Jane Austen', 'austen'],
  ['dickens', 'Charles Dickens', { dickens: [98, 1400, 46, 730, 786] }],
  ['gothic', 'Gothic novels', 'gothic'],
  ['lovecraft', 'H. P. Lovecraft', 'lovecraft'],
  ['wells', 'H. G. Wells', 'wells'],
  ['verne', 'Jules Verne (translated)', 'verne'],
];

const SAMPLE = 3000; // lines

const at = path => new URL(path, import.meta.url).pathname;
const stop = why => { console.error(why); process.exit(1); };
const args = process.argv.slice(2);
const from = args.includes('--from') ? args[args.indexOf('--from') + 1] : null;
const push = args.includes('--push');
if (args.some(a => a.startsWith('--') && a !== '--from' && a !== '--push') || (args.includes('--from') && !from)) stop('Usage: node authors.mjs [--from folder] [--push]');

const OUT = at('site/corpora/authors');
if (spawnSync('git', ['check-ignore', '-q', `${OUT}/index.json`], { cwd: at('.') }).status !== 0) stop(`${OUT} isn’t git-ignored, so 60 MB would end up in the repo. Nothing written.`);
const corpus = from ? resolve(from) : at('.corpus');
if (!from) execFileSync('rsync', ['-rt', '--delete', '-e', SSH, `${HOST}:${CORPUS}/`, `${corpus}/`], { stdio: 'inherit' });
if (!existsSync(`${corpus}/index.json`)) stop(`No index.json in ${corpus}. Make the texts first: python -m app.corpus in wordtools.`);

runInThisContext(readFileSync(at('site/vendor/rita-4.1.0/rita.min.js'), 'utf8'));
RiTa.SILENCE_LTS = true;
const { Model, pieces, stats } = await import('./site/js/lib/markov.js');
const { HURTFUL } = await import('./site/js/lib/leaveout.js');

const collections = new Map(JSON.parse(readFileSync(`${corpus}/index.json`, 'utf8')).collections.map(c => [c.id, c]));
mkdirSync(OUT, { recursive: true });
const index = [];
let bytes = 0;
for (const [id, name, ...parts] of MODELS) {
  const books = parts.flatMap(part => {
    const [[key, only]] = typeof part === 'string' ? [[part, null]] : Object.entries(part);
    const c = collections.get(key) || stop(`There’s no collection “${key}” in ${corpus}.`);
    return (only || c.books.map(b => b.id)).map(n => ({ ...(c.books.find(b => b.id === n) || stop(`Book ${n} isn’t in “${key}”.`)), kind: c.kind }));
  });
  const kinds = new Set(books.map(b => b.kind));
  if (kinds.size > 1) stop(`“${name}” mixes verse and prose.`);
  const unit = kinds.has('verse') ? 'lines' : 'sentences';
  const lines = books.flatMap(b => pieces(readFileSync(`${corpus}/${b.file}`, 'utf8'), unit).filter(p => !/[~=%|\\]/.test(p)));
  const model = Model.build(lines);
  const { count, ...figures } = stats(model.units());
  const file = `${id}.bin`, sample = `${id}.txt`, data = model.toBytes();
  writeFileSync(`${OUT}/${file}`, data);
  // some of the lines, taken evenly, for the pages that cut a text up: they need the words, not the model
  const kind = lines.filter(l => !HURTFUL.test(l));
  const step = Math.max(1, kind.length / SAMPLE);
  writeFileSync(`${OUT}/${sample}`, Array.from({ length: Math.min(kind.length, SAMPLE) }, (_, i) => kind[Math.floor(i * step)]).join('\n'));
  bytes += data.length;
  const titles = books.map(b => b.title.split(/[;:]|, or,? /i)[0].trim());
  index.push({ id, name, file, sample, unit, stats: figures,
    note: `From ${books.length === 1 ? titles[0] : `${books.length} books: ${titles.join('; ')}`}. Project Gutenberg; public domain in the USA.` });
  console.log(`${name}: ${figures.words.toLocaleString('en')} words from ${books.length} book${books.length === 1 ? '' : 's'}, ${(data.length / 1e6).toFixed(1)} MB`);
}
writeFileSync(`${OUT}/index.json`, JSON.stringify(index, null, 1));
for (const f of readdirSync(OUT)) if (f !== 'index.json' && !index.some(e => e.file === f || e.sample === f)) unlinkSync(`${OUT}/${f}`);
console.log(`${index.length} models, ${(bytes / 1e6).toFixed(0)} MB, in ${OUT}`);

if (push) {
  const [cmd, ...opts] = SSH.split(' ');
  if (spawnSync(cmd, [...opts, HOST, `cd ${DEST} && git check-ignore -q site/corpora/authors/index.json`]).status !== 0) stop('The Pi’s copy of the site doesn’t ignore corpora/authors yet. Run ./deploy.sh first, then --push again.');
  execFileSync('rsync', ['-rt', '--delete', '-e', SSH, `${OUT}/`, `${HOST}:${DEST}/site/corpora/authors/`], { stdio: 'inherit' });
  console.log(`Copied to ${HOST}:${DEST}/site/corpora/authors/`);
}
