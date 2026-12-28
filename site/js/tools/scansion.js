// T4 Scansion (M7.2): stress marks, feet and the meter of each line.
import { h, copyWithToast } from '../lib/dom.js';
import { scanVerse, wordsOf } from '../lib/scan.js';
import { checkGuesses } from '../lib/lookup.js';
import { sayButton, stop, tapButton, voiceBar } from '../lib/speak.js';
import { markedLine, verseBox } from '../lib/verse.js';

const EXAMPLE = 'Shall I compare thee to a summer’s day?\nThou art more lovely and more temperate:\nRough winds do shake the darling buds of May,\nAnd summer’s lease hath all too short a date';

/** Plain-text scansion, marks above the words, for pasting into a note. */
function asText(lines) {
  return lines.map(l => {
    if (l.blank || !l.marked) return '';
    let top = '', low = '';
    for (const { syls } of l.marked) {
      for (const s of syls) { const w = Math.max(s.text.length, 1); top += (s.beat === '1' ? '/' : 'x').padEnd(w); low += s.text.padEnd(w); }
      top += ' '; low += ' ';
    }
    return `${top.trimEnd()}\n${low.trimEnd()}`;
  }).join('\n');
}

export function render() {
  const out = h('div', {});
  const verse = verseBox(EXAMPLE, t => scan(t));

  function paint(text) {
    const { lines, meter } = scanVerse(text);
    const guessed = new Set(lines.flatMap(l => (l.words || []).filter(w => w.s.e.guessed && !RiTa.hasWord(w.s.e.w)).map(w => w.text)));
    if (!lines.some(l => l.marked)) { out.replaceChildren(h('p', { class: 'empty' }, 'Write a line to scan.')); return; }
    out.replaceChildren(h('section', { class: 'card' },
      h('div', { class: 'row', style: 'justify-content:space-between' }, h('h2', {}, meter || 'Scansion'),
        h('button', { class: 'ghost', type: 'button', onclick: () => copyWithToast(`\`\`\`\n${asText(lines)}\n\`\`\``, 'Copied with marks') }, 'Copy with marks')),
      lines.map((l, i) => {
        if (l.blank) return h('div', { class: 'gap' });
        if (!l.marked) return h('p', { class: 'small muted' }, `“${l.text.trim()}”: nothing to scan`);
        const label = l.short ? `${l.sung} syllable${l.sung === 1 ? '' : 's'}` : l.regular ? [l.label, ...l.notes].join(', ') : `no clear meter (nearest: ${l.label})`;
        return h('div', { class: 'vline' }, markedLine(l.marked, l.short ? null : l.feet),
          h('div', { class: 'row small' }, h('span', { class: 'muted' }, `${l.sung} · ${label}`),
            l.unknown.length ? h('span', { class: 'warn-text' }, `skipped ${l.unknown.join(', ')}: write it as words`) : null,
            sayButton(l.text.trim(), '🔊'), tapButton(l.beats)));
      }),
      guessed.size ? h('p', { class: 'small muted' }, `Guessed from spelling: ${[...guessed].join(', ')}. Click a word to correct how it’s said.`) : null,
      h('p', { class: 'small muted' }, '/ strong, x weak, | between feet. Red marks a word whose natural stress fights the meter.')));
  }

  let run = 0;
  async function scan(text) {
    paint(text);
    const mine = ++run;
    if (await checkGuesses(wordsOf(text).map(w => w.text)) && mine === run) paint(text);
  }
  scan(verse.value);
  return {
    title: 'Scansion',
    cleanup: () => { verse.stop(); stop(); },
    el: h('div', {},
      h('h1', {}, 'Scansion'),
      h('p', { class: 'lede' }, 'Finds the beats and the meter of each line. The text is your draft, shared with the other tools.'),
      verse.el, voiceBar(), out),
  };
}
