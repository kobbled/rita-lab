// Golden tests (M13.5): every generator with a fixed seed, against what it's expected to write.
//   #/tests
// The cases are in golden/cases.js and run in golden/worker.js. golden.mjs runs the same ones, and saves new results.
import { h, download } from '../lib/dom.js';
import { compare, pack, unpack } from '../golden/compare.js';

const many = (n, one) => `${n} ${one}${n === 1 ? '' : 's'}`;
const NEAR = 2; // unchanged lines shown round a change

/** The changed lines, with a few round them. */
function diffNode(lines) {
  const near = lines.map((_, i) => lines.slice(Math.max(0, i - NEAR), i + NEAR + 1).some(l => l.kind !== 'same'));
  const out = [];
  lines.forEach((l, i) => {
    if (!near[i]) { if (i && near[i - 1]) out.push(h('div', { class: 'gap' }, '⋯')); return; }
    out.push(h('div', { class: l.kind }, h('span', { 'aria-hidden': 'true' }, { same: '  ', out: '− ', in: '+ ' }[l.kind]), l.kind === 'same' ? null : h('span', { class: 'sr' }, l.kind === 'out' ? 'expected: ' : 'now: '), l.text || ' '));
  });
  return h('div', { class: 'diff' }, out);
}

export function render() {
  let worker = null, cases = [], got = {}, expected = {};
  const status = h('p', { class: 'meta', role: 'status' }, 'Starting…');
  const bar = h('progress', { max: 1, value: 0, 'aria-label': 'Tests run' });
  const again = h('button', { type: 'button', onclick: () => run() }, 'Run again');
  const results = h('div');
  const stop = () => { worker?.terminate(); worker = null; };
  const finish = text => { stop(); status.textContent = text; bar.hidden = true; again.disabled = false; };

  async function run() {
    stop();
    cases = []; got = {};
    results.replaceChildren();
    bar.hidden = false; bar.value = 0;
    again.disabled = true;
    status.textContent = 'Starting…';
    const mine = worker = new Worker(new URL('../golden/worker.js', import.meta.url), { type: 'module' });
    mine.onerror = e => { e.preventDefault(); if (worker === mine) finish(`The tests couldn’t start${e.message ? `: ${e.message}` : ' in this browser'}.`); };
    // the worker is already going, so its messages wait until the expected results are here
    const ready = fetch('golden/expected.json', { cache: 'no-cache' }).then(r => { if (!r.ok) throw new Error(`HTTP ${r.status}`); return r.json(); }).then(x => { expected = unpack(x); });
    ready.catch(e => { if (worker === mine) finish(`Couldn’t load the expected results: ${e.message}`); });
    mine.onmessage = async ({ data }) => {
      try { await ready; } catch { return; }
      if (worker !== mine) return;
      if (data.failed) finish(`The tests stopped: ${data.failed}`);
      else if (data.cases) { cases = data.cases; bar.max = cases.length; }
      else if (data.id) {
        got[data.id] = data.text;
        bar.value = Object.keys(got).length;
        status.textContent = `${bar.value} of ${cases.length}`;
      } else if (data.done) { show(); }
    };
  }

  function show() {
    const { same, changed, added, gone } = compare(expected, got);
    const by = new Map(cases.map(c => [c.id, c]));
    const bad = changed.length + added.length + gone.length;
    finish(bad ? [changed.length && `${changed.length} changed`, added.length && `${added.length} new`, gone.length && `${gone.length} gone`, `${same.length} the same`].filter(Boolean).join(', ') : `All ${same.length} are the same`);
    const name = c => h('div', { class: 'savedname' }, h('a', { href: c.href }, `${c.group}: ${c.title}`));
    const nodes = [];
    if (bad) {
      nodes.push(h('div', { class: 'msg info' }, 'If that’s what you meant to change, keep the new results: run ', h('code', {}, 'node golden.mjs --update'), ' in the rita-lab folder, or ',
        h('button', { type: 'button', class: 'linkish', onclick: () => download('expected.json', pack(got, cases.map(c => c.id))) }, 'download expected.json'), ' and put it in site/golden.'));
    }
    if (changed.length) nodes.push(h('h2', {}, `Changed (${changed.length})`), h('p', { class: 'small muted' }, '− is what’s expected, + is what it writes now.'), ...changed.map(({ id, lines }) => h('article', { class: 'result' }, name(by.get(id)), diffNode(lines))));
    if (added.length) nodes.push(h('h2', {}, `New, with nothing to compare (${added.length})`), ...added.map(id => h('article', { class: 'result' }, name(by.get(id)), h('pre', {}, got[id]))));
    if (gone.length) nodes.push(h('h2', {}, `Gone (${gone.length})`), h('p', {}, `These have an expected result, but the lab doesn’t have them any more: ${gone.join(', ')}.`));

    nodes.push(h('h2', {}, 'The same'));
    const kept = new Set(same);
    for (const group of new Set(cases.map(c => c.group))) {
      const list = cases.filter(c => c.group === group && kept.has(c.id));
      if (!list.length) continue;
      const box = h('details', { class: 'card' }, h('summary', {}, `${group} (${list.length})`));
      // hundreds of texts, so each group is filled when it's opened
      box.addEventListener('toggle', () => { if (box.open && box.children.length === 1) box.append(...list.map(c => h('article', { class: 'result' }, h('div', { class: 'savedname' }, h('a', { href: c.href }, c.title)), h('pre', {}, got[c.id])))); });
      nodes.push(box);
    }
    results.replaceChildren(...nodes);
  }

  return {
    title: 'Golden tests',
    cleanup: stop,
    mounted: () => run(),
    el: h('div', {},
      h('h1', {}, 'Golden tests'),
      h('p', { class: 'lede' }, 'Every generator writes something from a fixed seed, and it’s compared with what it wrote last time. After an edit, this shows what else changed.'),
      h('section', { class: 'card' }, h('div', { class: 'row' }, again, status), bar,
        h('p', { class: 'small muted' }, 'They use the lab as it comes: your own word lists, tables and pronunciations are left out, and so is anything that needs wordtools.')),
      results),
  };
}
