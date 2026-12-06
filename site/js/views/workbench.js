// Workbench (M4 version): the v0 grammar expander, now seeded, with the output panel.
// M5 grows this into the full RiScript workbench.
import { h } from '../lib/dom.js';
import { load, save } from '../lib/store.js';
import { nextSeed, seedBar } from '../lib/seed.js';
import { outputPanel } from '../lib/output.js';

const EXAMPLE = {
  start: '$line1\n$line2',
  line1: '$Det $adj $noun $verb [in | beneath | beyond] the $place',
  line2: '[and | while | as] $pronoun $verb2 of $abstract',
  Det: '[The | A | My]',
  adj: '[pale | restless | golden | hollow]',
  noun: '[moon | river | lantern | sparrow]',
  verb: '[drifts | sleeps | burns | waits]',
  place: '[night | orchard | frozen hills]',
  pronoun: '[I | you | we]',
  verb2: '[dream | sing | speak]',
  abstract: '[distance | silence | a fading light]',
};
const exampleText = () => JSON.stringify(EXAMPLE, null, 2);

export function render() {
  const rules = h('textarea', { spellcheck: 'false', 'aria-label': 'Grammar rules as JSON' });
  rules.value = load('workbench.draft', null) ?? exampleText();
  rules.addEventListener('input', () => save('workbench.draft', rules.value));

  const count = h('select', { 'aria-label': 'How many' }, [1, 5, 10, 20].map(n => h('option', { value: n, selected: n === 5 }, `×${n}`)));
  const out = outputPanel({ generator: 'workbench', emptyText: 'Press Expand to generate.' });

  function run() {
    let grammar;
    try {
      grammar = RiTa.grammar(JSON.parse(rules.value));
    } catch (e) {
      out.error(`Grammar error: ${e.message}`);
      return;
    }
    const seed = nextSeed();
    try {
      const n = Number(count.value);
      const texts = Array.from({ length: n }, () => grammar.expand().trim());
      out.show(texts, { seed });
    } catch (e) {
      out.error(`Expansion error: ${e.message}`);
    }
  }

  const bar = seedBar({ onRun: run });
  return {
    title: 'Workbench',
    el: h('div', {},
      h('h1', {}, 'Workbench'),
      h('p', { class: 'lede' }, 'A RiScript grammar as JSON. ', h('code', {}, '$rule'), ' expands a rule, ', h('code', {}, '[a | b]'), ' picks one, ', h('code', {}, '.pluralize()'), ' and friends transform. Your draft is saved in this browser.'),
      h('section', { class: 'card' },
        rules,
        h('div', { class: 'row', style: 'margin-top:8px' },
          h('button', { type: 'button', onclick: run }, 'Expand'), count,
          h('button', { class: 'ghost', type: 'button', onclick: () => {
            if (rules.value !== exampleText() && !confirm('Replace your grammar with the example?')) return;
            rules.value = exampleText(); save('workbench.draft', rules.value);
          } }, 'Reset to example'),
        ),
      ),
      h('section', { class: 'card' }, bar.el),
      out.el,
    ),
  };
}
