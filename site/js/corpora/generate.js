// Generate (M8.2, M8.9): new lines in the style of a text, or of two texts mixed.
import { h, route } from '../lib/dom.js';
import { load, save } from '../lib/store.js';
import { nextSeed, seedBar } from '../lib/seed.js';
import { outputPanel } from '../lib/output.js';
import { openCorpus, setCurrent } from '../lib/corpora.js';
import { capital, generate, isWord, join, tokenize } from '../lib/markov.js';
import { distance, score, soundOf } from '../lib/sound.js';
import { lastWord, select, textInput } from '../lib/toolkit.js';
import { field, fillPicker, numberField, wantedId } from './shared.js';

const MEMORY = [[1, '1: word salad'], [2, '2: loose'], [3, '3: balanced'], [4, '4: close to the source'], [5, '5: very close']];
const COPY = [[0, 'No limit'], [3, '3 words'], [4, '4 words'], [5, '5 words'], [6, '6 words'], [8, '8 words']];
const ENDS = [['', 'However it likes'], ['rhyme', 'Rhyming with…'], ['near', 'Nearly rhyming with…'], ['match', 'On this word or /pattern/']];
const BUDGET = 8000; // ms for a whole run

/** A test for the word a line ends on, or null. Throws a readable error. */
function ending(kind, text) {
  if (!kind || !text.trim()) return null;
  if (kind === 'match') {
    const re = /^\/(.+)\/i?$/.exec(text.trim());
    if (re) {
      let r;
      try { r = new RegExp(re[1], 'i'); } catch { throw new Error(`“${text.trim()}” isn’t a valid pattern.`); }
      return t => isWord(t) && r.test(t);
    }
    const w = text.trim().toLowerCase();
    return t => t.toLowerCase() === w;
  }
  const w = lastWord(text);
  const target = w && soundOf(w);
  if (!target?.key) throw new Error(`Can’t work out how “${text.trim()}” sounds.`);
  const memo = new Map();
  return t => {
    const k = t.toLowerCase();
    if (!memo.has(k)) {
      const e = isWord(t) && k !== w && !RiTa.isStopWord(k) ? soundOf(k) : null;
      memo.set(k, !!e?.key && (e.key === target.key || (kind === 'near' && e.rhyme.v.length === target.rhyme.v.length && score(distance(target.rhyme, e.rhyme)) >= 80)));
    }
    return memo.get(k);
  };
}

export function render([arg] = []) {
  const o = { n: 3, temp: 1, copy: 5, min: 4, max: 12, lines: 4, results: 3, start: '', end: '', endText: '', fresh: true, blend: '', mix: 50, ...load('corpora.generate', {}) };
  const keep = () => save('corpora.generate', o);
  const set = (key, number = false) => v => { o[key] = number ? Number(v) : v; keep(); };
  const out = outputPanel({ generator: 'markov', emptyText: 'Press Generate.' });
  const source = h('select', { 'aria-label': 'In the style of' });
  const blend = h('select', { 'aria-label': 'Blend with' });
  const status = h('span', { class: 'small muted', 'aria-live': 'polite' });
  const go = h('button', { type: 'button', onclick: () => run() }, 'Generate');

  const mixText = h('span', { class: 'small muted' });
  const mix = h('input', { type: 'range', min: 5, max: 95, step: 5, 'aria-label': 'Share of the second text' });
  mix.value = o.mix;
  const mixRow = h('div', { class: 'row' }, mix, mixText);
  const paintMix = () => {
    mixRow.hidden = !blend.value;
    const name = s => s.selectedOptions[0]?.textContent || '';
    mixText.textContent = `${100 - o.mix}% ${name(source)}, ${o.mix}% ${name(blend)}`;
    mix.setAttribute('aria-valuetext', mixText.textContent);
  };
  mix.addEventListener('input', () => { o.mix = Number(mix.value); keep(); paintMix(); });
  source.addEventListener('change', () => { setCurrent(source.value); paintMix(); });
  blend.addEventListener('change', () => { o.blend = blend.value; keep(); paintMix(); });

  const tempText = h('output', { class: 'small muted' });
  const temp = h('input', { type: 'range', min: 0.2, max: 2, step: 0.1, 'aria-label': 'Strangeness' });
  temp.value = o.temp;
  const paintTemp = () => {
    tempText.textContent = o.temp < 0.7 ? `${o.temp} safe` : o.temp <= 1.2 ? `${o.temp} like the source` : `${o.temp} strange`;
    temp.setAttribute('aria-valuetext', tempText.textContent);
  };
  temp.addEventListener('input', () => { o.temp = Number(temp.value); keep(); paintTemp(); });
  paintTemp();

  const start = textInput(o.start, 'Start with', 'any words');
  start.addEventListener('input', () => set('start')(start.value));
  const endText = textInput(o.endText, 'Ending', '');
  endText.addEventListener('input', () => set('endText')(endText.value));
  const paintEnd = () => { endText.hidden = !o.end; endText.placeholder = o.end === 'match' ? 'home, or /ing$/' : 'night'; };
  const end = select(ENDS, o.end, 'End', v => { set('end')(v); paintEnd(); });
  paintEnd();
  const fresh = h('input', { type: 'checkbox' });
  fresh.checked = o.fresh;
  fresh.addEventListener('change', () => set('fresh')(fresh.checked));

  let running = 0;
  async function run() {
    const mine = ++running;
    if (!source.value) return;
    status.textContent = 'Reading…';
    go.disabled = true;
    try {
      const until = ending(o.end, o.endText);
      const texts = [await openCorpus(source.value)];
      if (blend.value && blend.value !== source.value) texts.push(await openCorpus(blend.value));
      if (mine !== running) return;
      const share = texts.length > 1 ? [1 - o.mix / 100, o.mix / 100] : [1];
      const sources = texts.map((t, i) => ({ model: t.model, weight: share[i] }));
      const plain = tokens => tokens.filter(isWord).join(' ').toLowerCase();
      const known = new Set(o.fresh ? texts.flatMap(t => t.model.units().map(plain)) : []);
      const made = new Set(), ends = new Set(); // with an ending asked for, use each end word once before repeating
      const endOf = tokens => tokens.filter(isWord).pop()?.toLowerCase();
      // "the sea" may only be in the text as "The sea"
      const prompt = tokenize(o.start).map(t => (sources.some(s => s.model.has(t)) ? t : [t.toLowerCase(), capital(t)].find(x => sources.some(s => s.model.has(x))) || t));
      const settings = {
        n: o.n, temp: o.temp, copyLimit: o.copy || Infinity, min: Math.min(o.min, o.max), max: o.max, prompt, until,
        accept: tokens => { const p = plain(tokens); return !known.has(p) && !made.has(p) && !(until && ends.has(endOf(tokens))); },
      };
      const seed = nextSeed();
      const results = [], notes = [];
      const t0 = performance.now();
      let missed = 0;
      for (let r = 0; r < o.results && !missed; r++) {
        const lines = [];
        let copied = 0;
        while (lines.length < o.lines) {
          let g = generate(sources, { ...settings, ms: ends.size ? 400 : 1500 });
          if (!g && ends.size) { ends.clear(); g = generate(sources, settings); }
          if (g) {
            ends.add(endOf(g.tokens));
            made.add(plain(g.tokens));
            lines.push(join(g.tokens));
            copied = Math.max(copied, g.copied);
          }
          if (!g || performance.now() - t0 > BUDGET) { missed = 1; break; }
          status.textContent = `Writing… ${results.length * o.lines + lines.length} of ${o.results * o.lines}`;
          await new Promise(f => setTimeout(f));
          if (mine !== running) return;
        }
        if (lines.length) {
          results.push(lines.join(o.lines > 1 && texts[0].unit === 'sentences' ? ' ' : '\n'));
          notes.push(`longest copied run: ${copied} word${copied === 1 ? '' : 's'}`);
        }
      }
      out.setGenerator(`markov (${texts.map(t => t.name).join(' + ')})`);
      if (!results.length) {
        out.error(`No new line fits these settings.\nTry a lower memory, a higher copy limit, a wider length${until ? ', or another ending' : ''}${prompt.length ? ', or a different start' : ''}.`);
      } else out.show(results, { seed, notes });
      status.textContent = missed && results.length ? 'Ran out of new lines that fit. Loosen the settings for more.' : '';
    } catch (e) {
      out.error(e.message);
      status.textContent = '';
    } finally { if (mine === running) go.disabled = false; }
  }

  (async () => {
    const all = await fillPicker(source, wantedId(arg), { authors: true });
    await fillPicker(blend, o.blend, { none: 'Nothing', authors: true });
    if (source.value) setCurrent(source.value);
    paintMix();
    if (all.length) run();
  })().catch(e => out.error(e.message));

  return {
    title: 'Generate',
    cleanup: () => { running++; },
    el: h('div', {},
      h('h1', {}, 'Generate'),
      h('p', { class: 'lede' }, 'New lines in the style of a text, built from which words follow which. ', h('a', { href: route('corpora', 'texts') }, 'Add your own text')),
      h('section', { class: 'card' },
        h('div', { class: 'fields' }, field('In the style of', source), field('Blend with', blend)),
        mixRow,
        h('div', { class: 'fields' },
          field('Memory (n)', select(MEMORY, o.n, 'Memory', set('n', true))),
          field('Strangeness', temp, tempText),
          field('Never copy more than', select(COPY, o.copy, 'Copy limit', set('copy', true)))),
        h('div', { class: 'fields' },
          field('Words per line', h('span', { class: 'pair' }, numberField('Fewest words', o.min, 1, 40, set('min')), '–', numberField('Most words', o.max, 2, 60, set('max')))),
          field('Lines each', numberField('Lines each', o.lines, 1, 14, set('lines'))),
          field('Results', numberField('Results', o.results, 1, 20, set('results')))),
        h('div', { class: 'fields' }, field('Start each line with', start), field('End each line', end, endText)),
        h('label', { class: 'check' }, fresh, 'Skip lines that are already in the text'),
        h('div', { class: 'row', style: 'margin-top:12px' }, go, seedBar({ onRun: run }).el, status)),
      out.el),
  };
}
