// Voice lines (M11.8): how a character talks. New lines in the style of any text, bent by a way of speaking.
//   #/stories/voice/<way of speaking>/<name>
import { h } from '../lib/dom.js';
import { load, save } from '../lib/store.js';
import { nextSeed, seedBar } from '../lib/seed.js';
import { outputPanel } from '../lib/output.js';
import { openCorpus } from '../lib/corpora.js';
import { textInput } from '../lib/toolkit.js';
import { fillPicker } from '../corpora/shared.js';
import { linesIn, loadVoices, speak } from '../gen/voice.js';
import { cap, field, options } from '../poems/shared.js';

const COUNTS = [3, 5, 10];

export async function render([wanted, name], { genre, links }) {
  const book = await loadVoices();
  const set = { voice: '', text: '', you: '', count: 5, ...load('story.voice', {}) };
  if (Object.hasOwn(book.voices, wanted || '')) set.voice = wanted;
  if (!Object.hasOwn(book.voices, set.voice)) [set.voice] = Object.keys(book.voices);
  const who = (name || '').trim().slice(0, 60);

  const voiceSel = h('select', {}, options(Object.keys(book.voices).map(v => [v, cap(v)]), set.voice));
  const textSel = h('select');
  const youBox = textInput(set.you, 'Who they’re talking to', 'Anyone');
  const countSel = h('select', {}, options(COUNTS.map(n => [n, String(n)]), set.count));
  const status = h('span', { class: 'small muted', 'aria-live': 'polite' });
  const out = outputPanel({ generator: 'Voice lines' });
  // until you choose one, the text follows the genre: a novelist of the time if the whole authors are here
  const period = book.authors[genre];
  const texts = await fillPicker(textSel, set.text || period || book.suggest[genre] || '', { authors: true });
  if (!set.text && period && textSel.value !== period && texts.some(t => t.id === book.suggest[genre])) textSel.value = book.suggest[genre];

  let running = 0;
  async function write() {
    const mine = ++running;
    Object.assign(set, { voice: voiceSel.value, you: youBox.value.trim(), count: Number(countSel.value) });
    save('story.voice', set);
    if (!textSel.value) { out.error('There are no texts to learn from. Add one under Corpora → Texts.'); return; }
    status.textContent = 'Reading…';
    try {
      const { model, name: title } = await openCorpus(textSel.value);
      if (mine !== running) return;
      const known = linesIn(model);
      const seed = nextSeed();
      const lines = [];
      const stop = performance.now() + 6000;
      for (let n = 0; lines.length < set.count && n < set.count * 6 && performance.now() < stop; n++) {
        RiTa.randomSeed(seed + n);
        // names go in after RiScript has run, so any will do
        const said = speak(book, { model, known, voice: set.voice, name: set.you });
        if (said && !lines.includes(said)) lines.push(said);
        await new Promise(f => setTimeout(f));
        if (mine !== running) return;
      }
      if (lines.length) out.show(lines.map(l => (who ? `${who}: ${l}` : l)), { seed, params: { voice: set.voice, text: title, ...(set.you ? { to: set.you } : {}) } });
      else out.error('This text is too short to make a new line from. Try another.');
    } catch (e) {
      if (mine === running) out.error(e.message);
    } finally {
      if (mine === running) status.textContent = '';
    }
  }
  textSel.addEventListener('change', () => { set.text = textSel.value; write(); });
  for (const el of [voiceSel, youBox, countSel]) el.addEventListener('change', write);
  const seeds = seedBar({ onRun: write });
  if (texts.length || !textSel.value) write();

  return {
    title: 'Voice lines · Stories',
    cleanup: () => { running++; },
    el: h('div', {},
      h('h1', {}, 'Stories'),
      h('p', { class: 'lede' }, who ? `How ${who} talks: new lines in the style of a text, said the way ${who} would say them.` : 'How a character talks: new lines in the style of a text, bent by a way of speaking.'),
      links,
      h('section', { class: 'card' },
        h('div', { class: 'fields' }, field('Way of speaking', voiceSel), field('Words like', textSel), field('Talking to', youBox), field('How many', countSel)),
        h('p', { class: 'small muted' }, 'The text decides the words and the tic decides the manner. The lines won’t be about your story: take the rhythm, and swap in what they need to say.'),
        h('div', { class: 'row' }, h('button', { type: 'button', onclick: write }, 'Say more'), seeds.el, status)),
      out.el),
  };
}
