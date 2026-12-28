// Lyric fitter (M7.3): fit lines to a syllable count or a stress grid, with same-meaning swaps.
import { h } from '../lib/dom.js';
import { api } from '../lib/api.js';
import { load, save } from '../lib/store.js';
import { scanVerse, wordsOf } from '../lib/scan.js';
import { applySwap, measure, parseTarget, suggest, targetsFor } from '../lib/fit.js';
import { checkGuesses } from '../lib/lookup.js';
import { sayButton, stop, tapButton, voiceBar } from '../lib/speak.js';
import { markedLine, verseBox } from '../lib/verse.js';
import { plural, textInput } from '../lib/toolkit.js';

const EXAMPLE = 'I walked alone beneath the stars\nThe night was beautiful and cold\nI heard the sound of passing cars\nAnd felt so very old';
const PRESETS = [['8 6 8 6', 'Common meter'], ['8 8 8 8', 'Long meter'], ['6 6 8 6', 'Short meter'], ['5 7 5', 'Haiku'], ['x X x X x X x X', 'Stress grid']];

const cache = new Map();
/** WordNet words for a swap: synonyms, or narrower terms on the second pass. */
function related(rel) {
  return async word => {
    const key = `${rel}:${word}`;
    if (!cache.has(key)) cache.set(key, api.related(word, rel, rel === 'synonyms' ? 2 : 1).then(d => d.words));
    try { return await cache.get(key); } catch (e) { cache.delete(key); throw e; }
  };
}

export function render() {
  let goal = load('tools.fit.target', '8 6 8 6');
  const undo = [];
  const input = textInput(goal, 'Target', '8 6 8 6, or a stress grid: x X x X');
  input.addEventListener('input', () => setGoal(input.value, false));
  const summary = h('p', { class: 'small' });
  const out = h('section', { class: 'card' });
  const undoButton = h('button', { class: 'ghost', type: 'button', disabled: true, onclick: () => { const last = undo.pop(); if (last != null) verse.set(last); } }, 'Undo swap');
  const verse = verseBox(EXAMPLE, t => fit(t));

  function setGoal(text, write = true) {
    goal = text;
    save('tools.fit.target', goal);
    if (write) input.value = goal;
    paint(verse.value);
  }

  /** Use the first verse's own syllable counts (as its meter reads them), so later verses can match it. */
  function fromFirstVerse() {
    const counts = scanVerse(verse.value.trim().split(/\n\s*\n/)[0]).lines.map(l => l.sung).filter(Boolean);
    if (counts.length) setGoal(counts.join(' '));
  }

  function swapLine(lines, i, target, box, button) {
    button.disabled = true;
    box.replaceChildren(h('span', { class: 'empty small' }, 'Looking for swaps…'));
    const line = lines[i];
    (async () => {
      let { swaps, failed } = await suggest(line, target, related('synonyms'));
      if (!swaps.some(s => !s.badness)) {
        const more = await suggest(line, target, related('narrower'));
        const have = new Set(swaps.map(s => `${s.start}:${s.to}`));
        swaps = [...swaps, ...more.swaps.filter(s => !have.has(`${s.start}:${s.to}`)).map(s => ({ ...s, why: s.why.replace(/^means/, 'a kind of') }))].sort((a, b) => a.badness - b.badness);
        failed ||= more.failed;
      }
      if (!box.isConnected) return; // the text changed meanwhile
      const chip = s => h('button', {
        class: `word${s.badness ? ' dim' : ''}`, type: 'button', title: `${s.why}${s.badness ? '; closer, but not there yet' : '; fits'}`,
        onclick: () => {
          const now = verse.value.split('\n');
          if (now[i] !== line) return;
          undo.push(verse.value);
          now[i] = applySwap(line, s);
          verse.set(now.join('\n'));
        },
      }, `${s.from} → ${s.to}`, s.badness ? null : h('small', {}, '✓'));
      box.replaceChildren(
        swaps.length ? h('div', { class: 'wordlist' }, swaps.slice(0, 24).map(chip)) : h('span', { class: 'empty small' }, 'No same-meaning swap helps. Try adding or cutting a word.'),
        failed ? h('p', { class: 'small muted' }, 'wordtools didn’t answer, so synonyms may be missing.') : '');
      button.disabled = false;
    })().catch(e => { box.replaceChildren(h('span', { class: 'err small' }, e.message)); button.disabled = false; });
  }

  function paint(text) {
    undoButton.disabled = !undo.length;
    const targets = parseTarget(goal);
    if (!targets) {
      summary.textContent = '';
      out.replaceChildren(h('p', { class: 'err' }, 'Write the target as syllables per line (8 6 8 6) or as a stress grid (x X x X). Separate grids for different lines with |.'));
      return;
    }
    const lines = text.split('\n');
    const goals = targetsFor(lines, targets);
    let good = 0, total = 0;
    out.replaceChildren(...lines.map((line, i) => {
      const target = goals[i];
      if (!target) return h('div', { class: 'gap' });
      const m = measure(line, target);
      total += 1;
      if (!m.badness) good += 1;
      const verdict = m.off > 0 ? `${m.off} over` : m.off < 0 ? `${-m.off} short` : m.clashes ? `${plural(m.clashes, 'stress', 'stresses')} off` : 'fits';
      const box = h('div', { class: 'swaps' });
      const button = m.badness ? h('button', { class: 'linkish', type: 'button', onclick: () => swapLine(lines, i, target, box, button) }, 'Suggest swaps') : null;
      return h('div', { class: `vline${m.badness ? ' bad' : ''}` }, markedLine(m.marked),
        h('div', { class: 'row small' },
          h('span', { class: `score ${m.badness ? 's-awkward' : 's-easy'}` }, `${m.n}/${target.n} ${verdict}`),
          m.squeezed.length ? h('span', { class: 'muted' }, `if “${m.squeezed.join('”, “')}” is sung short`) : null,
          m.line.unknown.length ? h('span', { class: 'warn-text' }, `skipped ${m.line.unknown.join(', ')}: write it as words`) : null,
          sayButton(line.trim(), '🔊'), target.beats ? tapButton(target.beats) : null, button),
        box);
    }));
    summary.textContent = total ? `${good} of ${plural(total, 'line')} fit.` : 'Write a line to fit.';
  }

  let run = 0;
  async function fit(text) {
    paint(text);
    const mine = ++run;
    if (await checkGuesses(wordsOf(text).map(w => w.text)) && mine === run) paint(text);
  }
  fit(verse.value);
  return {
    title: 'Lyric fitter',
    cleanup: () => { verse.stop(); stop(); },
    el: h('div', {},
      h('h1', {}, 'Lyric fitter'),
      h('p', { class: 'lede' }, 'Fit each line to a melody: syllables per line, or a grid of strong and weak beats. The text is your draft.'),
      h('div', { class: 'row toolform' }, input, h('button', { class: 'ghost', type: 'button', title: 'Count the first verse and make the others match it', onclick: fromFirstVerse }, 'Match first verse')),
      h('div', { class: 'row presets' }, PRESETS.map(([t, name]) => h('button', { class: 'pill', type: 'button', onclick: () => setGoal(t) }, `${name} `, h('code', {}, t)))),
      verse.el, voiceBar(),
      h('div', { class: 'row', style: 'justify-content:space-between' }, summary, undoButton),
      out, h('p', { class: 'small muted' }, 'The target repeats, and starts again after a blank line. Click a word to correct how it’s said.')),
  };
}
