// Tools → Word: the v0 playground's word lookup, plus WordNet senses from wordtools.
import { h, route } from '../lib/dom.js';
import { api, wordToolsUrl } from '../lib/api.js';
import { alsoTry } from '../lib/toolkit.js';

const wordLinks = words => (words.length
  ? h('span', { class: 'words' }, words.map(w => h('a', { href: route('tools', 'word', w) }, w)))
  : h('span', { class: 'muted' }, '—'));

function stressMarks(stresses) {
  // '1/0/0' -> 'ˈ · ·'
  return stresses.split(/[/ ]/).map(d => (d === '1' ? 'ˈ' : d === '2' ? 'ˌ' : '·')).join(' ');
}

async function lexiconPanel(w) {
  const [rhymes, sounds, spells] = await Promise.all([
    RiTa.rhymes(w, { limit: 60 }),
    RiTa.soundsLike(w, { limit: 24 }),
    RiTa.spellsLike(w, { limit: 16 }),
  ]);
  const known = RiTa.hasWord(w);
  const analysis = RiTa.analyze(w, { ipaPhones: true }) || {};
  const rows = [
    ['in lexicon', known ? 'yes' : 'no, pronunciation guessed by letter-to-sound rules'],
    ['syllables', `${RiTa.syllables(w)}  (${RiTa.syllables(w).split('/').length})`],
    ['stress', `${RiTa.stresses(w)}   ${stressMarks(RiTa.stresses(w))}`],
    ['phones', RiTa.phones(w)],
    analysis.phones && analysis.phones !== RiTa.phones(w) ? ['IPA', analysis.phones] : null,
    ['part of speech', RiTa.pos(w).join(', ')],
  ].filter(Boolean);
  return h('section', { class: 'card' },
    h('h2', {}, 'RiTa lexicon'),
    h('dl', { class: 'kv' },
      rows.flatMap(([k, v]) => [h('dt', {}, k), h('dd', {}, v)]),
      h('dt', {}, `rhymes (${rhymes.length})`), h('dd', {}, wordLinks(rhymes)),
      h('dt', {}, 'sounds like'), h('dd', {}, wordLinks(sounds)),
      h('dt', {}, 'spells like'), h('dd', {}, wordLinks(spells)),
    ),
  );
}

function wordnetPanel(w) {
  const body = h('div', { class: 'empty' }, 'Looking up…');
  const panel = h('section', { class: 'card' },
    h('div', { class: 'row', style: 'justify-content:space-between' },
      h('h2', {}, 'WordNet'),
      h('a', { class: 'small', href: wordToolsUrl(w), target: '_blank', rel: 'noopener' }, 'Full entry in Word Tools ↗')),
    body);
  const posName = { n: 'noun', v: 'verb', a: 'adj', s: 'adj', r: 'adv' };
  api.thesaurus(w).then(d => {
    if (!d.senses.length) { body.textContent = 'Not in WordNet.'; return; }
    body.className = '';
    const shown = d.senses.slice(0, 6);
    body.replaceChildren(...shown.map(s => h('div', { class: 'sense' },
      h('span', { class: 'pos' }, posName[s.pos] || s.pos), s.definition || '',
      s.synonyms.length ? h('div', { class: 'chips' }, s.synonyms.map(x => h('a', { href: route('tools', 'word', x) }, x))) : null,
    )), d.senses.length > shown.length ? h('p', { class: 'small muted' }, `+${d.senses.length - shown.length} more senses in Word Tools`) : null);
  }).catch(e => { body.className = 'err'; body.textContent = `${e.message}. Is wordtools running?`; });
  return panel;
}

export async function render([raw = 'light']) {
  const w = raw.trim().toLowerCase();
  const input = h('input', { value: w, 'aria-label': 'Word', autocomplete: 'off', autocapitalize: 'off', spellcheck: 'false', placeholder: 'Any word, real or invented' });
  const form = h('form', { class: 'row', style: 'margin-bottom:14px' }, input, h('button', {}, 'Look up'));
  form.addEventListener('submit', e => {
    e.preventDefault();
    const v = input.value.trim().toLowerCase();
    if (v) location.hash = route('tools', 'word', v);
  });
  const el = h('div', {},
    h('h1', {}, 'Word'),
    h('p', { class: 'lede' }, 'Sound and sense for any word. Try an invented one, like “glimmerous”.'),
    form,
    w ? alsoTry(w, 'word') : null,
    w ? await lexiconPanel(w) : null,
    w ? wordnetPanel(w) : null,
  );
  return { title: w || 'Word', el, mounted: () => { if (!w) input.focus(); } };
}
