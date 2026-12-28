// Letter-to-sound inspector (M7.1), pronounceability (M7.4) and "say it" (M7.5) for real or invented words.
import { h, copyWithToast, route } from '../lib/dom.js';
import { arpabetOf, ipaOf, soundOf, taughtSpelling, teach } from '../lib/sound.js';
import { spellSyllables } from '../lib/spell.js';
import { pronounceability } from '../lib/pronounceable.js';
import { checkGuesses } from '../lib/lookup.js';
import { sayButton, stop, tapButton, voiceBar } from '../lib/speak.js';
import { alsoTry, searchForm, textInput } from '../lib/toolkit.js';

const wordsIn = s => [...new Set(String(s).toLowerCase().replace(/’/g, "'").match(/[a-z][a-z']*/g) || [])].slice(0, 60);

/** Where the pronunciation came from: [badge text, class, explanation]. */
function origin(s) {
  if (s.source === 'yours') return ['your pronunciation', 'mine', 'You taught RiTa Lab how to say this.'];
  if (s.source === 'cmudict') return ['in CMUdict', 'done', 'RiTa doesn’t know this word, but CMUdict (on wikipi) does.'];
  if (s.source === 'inflected') return ['in lexicon', 'done', `Worked out from “${s.base}”.`];
  if (s.source === 'guess' && !RiTa.hasWord(s.w)) return ['not in lexicon', 'guess', 'Guessed from the spelling by RiTa’s letter-to-sound rules.'];
  if (s.source === 'guess') return ['form of a known word', 'done', 'RiTa knows its base word; the sound follows the spelling.'];
  return ['in lexicon', 'done', 'From RiTa’s lexicon.'];
}

const stressed = s => spellSyllables(s.w, s.n).map((t, i, all) => (all.length === s.n && s.n > 1 && s.st[i] === '1' ? t.toUpperCase() : t)).join('·');
const meter = p => h('span', { class: `score s-${p.verdict}`, title: p.reasons.join('; ') || 'Follows English sound patterns' }, `${p.score} ${p.verdict}`);

function detail(w, repaint) {
  const s = soundOf(w);
  if (!s) return h('p', { class: 'empty' }, `“${w}” has no vowel sound to say.`);
  const [badge, cls, why] = origin(s);
  const p = pronounceability(w);
  const copy = text => h('button', { class: 'icon', type: 'button', title: 'Copy', 'aria-label': `Copy ${text}`, onclick: () => copyWithToast(text) }, '⧉');
  const rows = [
    ['syllables', `${stressed(s)}  (${s.n})`],
    ['stress', `${[...s.st].map(b => (b === '1' ? 'DUM' : 'da')).join(' ')}  (${s.st})`],
    ['IPA', [`/${ipaOf(s)}/`, copy(ipaOf(s))]],
    ['ARPAbet', [arpabetOf(s), copy(arpabetOf(s))]],
    ['RiTa phones', s.syl.map(x => x.join('-')).join(' / ')],
    ['source', why],
    ['easy to say?', [meter(p), p.reasons.length ? h('ul', { class: 'reasons' }, p.reasons.map(r => h('li', {}, r))) : null]],
  ];
  const fix = textInput(taughtSpelling(w), 'Respelling', 'no-KO-mis', { class: 'short' });
  const msg = h('span', { class: 'small err' });
  const form = h('form', { class: 'row' }, h('span', { class: 'small muted' }, 'Say it differently? Respell it, stress in capitals:'), fix, h('button', { class: 'ghost' }, 'Use this'),
    s.source === 'yours' ? h('button', { class: 'linkish', type: 'button', onclick: () => { teach(w, ''); repaint(); } }, 'Forget mine') : null, msg);
  form.addEventListener('submit', e => {
    e.preventDefault();
    if (!fix.value.trim()) return;
    if (teach(w, fix.value.trim())) repaint();
    else msg.textContent = 'Use one vowel sound per piece, like no-KO-mis.';
  });
  return h('div', {},
    h('div', { class: 'row' }, h('h2', { class: 'bigword' }, w), h('span', { class: `tag ${cls}` }, badge), sayButton(w), tapButton(s.st)),
    h('dl', { class: 'kv' }, rows.map(([k, v]) => [h('dt', {}, k), h('dd', {}, v)])),
    form);
}

function list(words) {
  const rows = words.map(w => ({ w, s: soundOf(w), p: pronounceability(w) })).sort((a, b) => b.p.score - a.p.score);
  return h('div', { class: 'scrollx' }, h('table', { class: 'tx' },
    h('thead', {}, h('tr', {}, ['Word', 'Easy to say?', 'Syllables', 'IPA', 'Source', ''].map(t => h('th', {}, t)))),
    h('tbody', {}, rows.map(({ w, s, p }) => h('tr', {},
      h('td', {}, h('a', { href: route('tools', 'sound', w) }, w)), h('td', {}, meter(p)),
      h('td', {}, s ? stressed(s) : '—'), h('td', {}, s ? ipaOf(s) : '—'), h('td', { class: 'small muted' }, s ? origin(s)[0] : ''), h('td', {}, sayButton(w, '🔊')))))));
}

export function render([raw = 'glimmerous']) {
  const words = wordsIn(raw);
  const input = textInput(words.join(' '), 'Words', 'A word, or several to compare. Real or invented');
  const form = searchForm(input, 'Inspect', () => { const v = wordsIn(input.value).join(' '); if (v) location.hash = route('tools', 'sound', v); });
  const out = h('section', { class: 'card' });
  const paint = () => out.replaceChildren(!words.length ? h('p', { class: 'empty' }, 'Type a word made of letters.')
    : words.length === 1 ? detail(words[0], paint) : list(words));
  paint();
  // names and rare words: CMUdict may know better than the guess
  checkGuesses(words).then(better => { if (better) paint(); });
  return {
    title: `Sound: ${words.join(', ')}`,
    cleanup: stop,
    el: h('div', {},
      h('h1', {}, 'Pronunciation'),
      h('p', { class: 'lede' }, 'How any word sounds, including ones you make up, and how easy it is to say.'),
      form, voiceBar(), out, words.length === 1 && soundOf(words[0]) ? alsoTry(words[0], 'sound') : null),
  };
}
