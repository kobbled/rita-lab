// T13 Inflector: every form of a verb or noun, for one word or a list, ready to paste into a grammar.
import { h, copyWithToast, route } from '../lib/dom.js';
import { nounForms, verbForms, wordKinds } from '../lib/morph.js';
import { clickBar, searchForm, textInput, wordList } from '../lib/toolkit.js';

const unique = list => [...new Set(list.filter(Boolean))];

export function render([raw = 'sing']) {
  const words = [...new Set(raw.toLowerCase().match(/[a-z][a-z'-]*/g) || [])].slice(0, 40);
  const input = textInput(words.join(', '), 'Words', 'sing, drift, wolf…');
  const form = searchForm(input, 'Inflect', () => { const v = (input.value.toLowerCase().match(/[a-z][a-z'-]*/g) || []).join(' '); if (v) location.hash = route('tools', 'inflect', v); });

  function table(title, list, formsOf, rule) {
    if (!list.length) return null;
    const rows = formsOf(list[0]).map((f, i) => ({ ...f, forms: list.map(w => formsOf(w)[i].form) }));
    const choice = r => (r.forms.length > 1 ? `[${r.forms.join(' | ')}]` : r.forms[0]);
    const json = () => rows.filter(r => /^(nn|vb)/.test(r.tag)).map(r => `  "${rule}_${r.tag}": ${JSON.stringify(choice(r))}`).join(',\n');
    return h('section', { class: 'card' },
      h('div', { class: 'row', style: 'justify-content:space-between' }, h('h2', {}, title),
        h('button', { class: 'ghost', type: 'button', title: 'JSON rules to paste into a Workbench grammar', onclick: () => copyWithToast(json(), 'Copied as grammar rules') }, 'Copy as grammar rules')),
      h('table', { class: 'tx' }, h('tbody', {}, rows.map(r => h('tr', {},
        h('td', {}, r.name, r.hint ? h('div', { class: 'small muted' }, r.hint) : null),
        h('td', {}, wordList(r.forms.map(word => ({ word })))),
        list.length > 1 ? h('td', {}, h('button', { class: 'icon', type: 'button', title: `Copy as a choice: ${choice(r)}`, onclick: () => copyWithToast(choice(r), 'Copied as a choice') }, '[ | ]')) : null)))));
  }
  const kinds = words.map(w => ({ w, ...wordKinds(w) }));
  // a word RiTa tags as neither (tall, quickly) has nothing to inflect
  const neither = kinds.filter(k => !k.verb && !k.noun).map(k => k.w);
  return {
    title: `Inflect: ${words.join(', ')}`,
    el: h('div', {},
      h('h1', {}, 'Inflector'),
      h('p', { class: 'lede' }, 'All the forms of a verb or noun. Enter several to build choices for a grammar.'),
      form, clickBar(),
      table('As verbs', unique(kinds.map(k => k.verb)), verbForms, 'verb'),
      table('As nouns', unique(kinds.map(k => k.noun)), nounForms, 'noun'),
      neither.length ? h('p', { class: 'empty' }, `No verb or noun forms for ${neither.join(', ')}.`) : null),
  };
}
