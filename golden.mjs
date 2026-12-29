#!/usr/bin/env node
// Golden tests (M13.5): does every generator still write what it did? Run this before you publish.
//   node golden.mjs                check everything, and show what's different
//   node golden.mjs story voice    only the cases whose name starts with one of these words
//   node golden.mjs --update       keep what they write now as the expected results (with words: only those cases)
// The same tests run in a browser at #/tests. Expected results: site/golden/expected.json. Cases: site/js/golden/cases.js.
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { runInThisContext } from 'node:vm';
import { compare, pack, unpack } from './site/js/golden/compare.js';
import { runCase, setUp } from './site/js/golden/setup.js';

const site = path => new URL(`site/${path}`, import.meta.url);
const file = site('golden/expected.json');
const args = process.argv.slice(2);
const update = args.includes('--update');
const words = args.filter(a => !a.startsWith('--'));
if (args.some(a => a.startsWith('--') && a !== '--update')) { console.error('Usage: node golden.mjs [--update] [case names]'); process.exit(2); }

runInThisContext(readFileSync(site('vendor/rita-4.1.0/rita.min.js'), 'utf8'));
RiTa.SILENCE_LTS = true;
setUp(async path => {
  const at = site(path);
  const ok = existsSync(at);
  return { ok, status: ok ? 200 : 404, text: async () => readFileSync(at, 'utf8'), json: async () => JSON.parse(readFileSync(at, 'utf8')) };
});

const { allCases } = await import('./site/js/golden/cases.js');
const every = await allCases();
const picked = every.filter(c => !words.length || words.some(w => c.id.startsWith(w)));
if (!picked.length) { console.error(`No case starts with ${words.join(' or ')}`); process.exit(2); }
const expected = existsSync(file) ? unpack(JSON.parse(readFileSync(file, 'utf8'))) : {};

const got = {}, unsteady = [];
for (const c of picked) {
  got[c.id] = await runCase(c);
  // about to be kept, so make sure it comes out the same twice
  if (update && got[c.id] !== await runCase(c)) unsteady.push(c.id);
}
const { same, changed, added, gone } = compare(expected, got, words.length ? words : null);
const broken = picked.filter(c => /^\((error|nothing|no poem|doesn’t fit)/.test(got[c.id])).map(c => c.id);

if (update) {
  if (unsteady.length) { console.error(`Not saved. These come out different each time, so they don’t follow their seed: ${unsteady.join(', ')}`); process.exit(1); }
  const next = { ...expected, ...got };
  for (const id of gone) delete next[id];
  writeFileSync(file, pack(next, every.map(c => c.id)));
  console.log(`Saved: ${changed.length} changed, ${added.length} new, ${gone.length} removed, ${same.length} the same.`);
  if (broken.length) console.log(`These wrote nothing, or failed: ${broken.join(', ')}`);
} else {
  for (const { id, lines } of changed) {
    console.log(`\n${id}`);
    for (const l of lines) if (l.kind !== 'same') console.log(`  ${l.kind === 'out' ? '-' : '+'} ${l.text}`);
  }
  if (added.length) console.log(`\nNo expected result yet: ${added.join(', ')}`);
  if (gone.length) console.log(`\nExpected, but there’s no such case now: ${gone.join(', ')}`);
  const bad = changed.length + added.length + gone.length;
  console.log(`${bad ? '\n' : ''}${same.length} the same, ${changed.length} changed, ${added.length} new, ${gone.length} gone.`);
  if (bad) console.log('If that’s what you meant to change, keep it with: node golden.mjs --update');
  process.exitCode = bad ? 1 : 0;
}
