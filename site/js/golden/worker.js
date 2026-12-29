// Runs the golden tests away from the page, so it stays usable and your saved things can't change the results.
// Sends { cases }, then { id, text } for each, then { done: true }; or { failed: message }.
import { runCase, setUp } from './setup.js';

const site = new URL('../../', import.meta.url);
const get = globalThis.fetch.bind(globalThis);
const read = path => get(new URL(path, site), { cache: 'no-cache' });

try {
  const rita = await read('vendor/rita-4.1.0/rita.min.js');
  if (!rita.ok) throw new Error(`Couldn’t load RiTa (HTTP ${rita.status})`);
  (0, eval)(await rita.text()); // it's a classic script, which a module can't import
  RiTa.SILENCE_LTS = true;
  setUp(read);
  const { allCases } = await import('./cases.js');
  const cases = await allCases();
  postMessage({ cases: cases.map(({ run, ...c }) => c) });
  for (const c of cases) postMessage({ id: c.id, text: await runCase(c) });
  postMessage({ done: true });
} catch (e) {
  postMessage({ failed: e.message });
}
