// T6 Alliteration & assonance builder: phrases from a pattern, plus the words behind them.
import { h, route } from '../lib/dom.js';
import { load, save } from '../lib/store.js';
import { nextSeed, seedBar } from '../lib/seed.js';
import { outputPanel } from '../lib/output.js';
import { lexicon, letterKey, sharesSound, soundOf } from '../lib/sound.js';
import { PATTERNS, TAG_HELP, buildPhrases } from '../lib/phrases.js';
import { clickBar, filters, item, lastWord, noSound, searchForm, select, textInput, wordList } from '../lib/toolkit.js';

const MODES = [['letter', 'Alliteration: same first letter'], ['onset', 'Alliteration: same stressed sound'], ['assonance', 'Assonance: same stressed vowel']];

export function render([raw = 'silver']) {
  const seed = lastWord(raw);
  const s = seed && soundOf(seed);
  const opts = { mode: 'letter', pattern: 'jj nn', keep: false, ...load('tools.allit.opts', {}) };
  const input = textInput(seed, 'Seed word', 'A word whose sound to repeat');
  const pattern = textInput(opts.pattern, 'Pattern', 'jj nn', { list: 'allit-patterns' });
  const form = searchForm([input, pattern], 'Build', () => {
    opts.pattern = pattern.value.trim() || 'jj nn';
    save('tools.allit.opts', opts);
    const w = lastWord(input.value);
    if (w && w !== seed) location.hash = route('tools', 'alliteration', w);
    else run();
  });
  const mode = select(MODES, opts.mode, 'Kind', v => { opts.mode = v; save('tools.allit.opts', opts); run(); });
  const keep = h('input', { type: 'checkbox' });
  keep.checked = opts.keep;
  keep.addEventListener('change', () => { opts.keep = keep.checked; save('tools.allit.opts', opts); run(); });

  const panel = outputPanel({ generator: 'alliteration' });
  const words = h('section', { class: 'card' });
  const f = filters('allit', () => paintWords());

  function paintWords() {
    const list = lexicon().filter(e => e.w !== seed).filter(sharesSound(seed, opts.mode)).filter(f.test);
    const what = { letter: `start with “${letterKey(seed)}”`, onset: `stress a syllable starting with the sound ${s.stressedOnset.split('-')[0] || '(a vowel)'}`, assonance: `stress the vowel ${s.stressedVowel}` }[opts.mode];
    words.replaceChildren(h('h2', {}, `${list.length} words ${what}`), h('div', { class: 'row filters' }, f.row), wordList(list.map(e => item(e))));
  }

  function run() {
    const n = nextSeed();
    const { phrases, pool } = buildPhrases({ seed, mode: opts.mode, pattern: opts.pattern, keep: opts.keep });
    panel.setGenerator(`${opts.mode === 'assonance' ? 'assonance' : 'alliteration'} ${seed}`);
    if (phrases.length) panel.show(phrases, { seed: n });
    else panel.error(Object.keys(pool).length ? `Not enough words with this sound for “${opts.pattern}”.` : `The pattern needs at least one part-of-speech tag: ${TAG_HELP}`);
    paintWords();
  }

  const el = h('div', {},
    h('h1', {}, 'Alliteration & assonance'),
    h('p', { class: 'lede' }, 'Phrases whose words share a sound. The pattern mixes tags with your own words, like “the jj nn vbz”.'),
    form,
    h('datalist', { id: 'allit-patterns' }, PATTERNS.map(p => h('option', { value: p }))),
    s ? [
      h('div', { class: 'row filters' }, mode, h('label', { class: 'check' }, keep, `Keep “${seed}” in the phrase`)),
      h('p', { class: 'small muted' }, TAG_HELP),
      seedBar({ onRun: run }).el, h('div', { style: 'height:10px' }),
      panel.el, clickBar(), words,
    ] : noSound(raw),
  );
  if (s) run();
  return { title: `Alliteration: ${seed}`, el };
}
