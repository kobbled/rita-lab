// The verse editor shared by Scansion and the Lyric fitter. It is the same text as the draft pad.
import { h } from './dom.js';
import { load, save } from './store.js';

/** Textarea bound to the draft. onchange(text) runs shortly after typing stops, and once at the start if asked. */
export function verseBox(example, onchange) {
  const own = load('tools.draft', '');
  const box = h('textarea', { class: 'draft verse', 'aria-label': 'Verse', spellcheck: 'false', placeholder: 'Paste a poem or lyric, one line per line', value: own.trim() ? own : example });
  let timer;
  box.addEventListener('input', () => {
    save('tools.draft', box.value);
    clearTimeout(timer);
    timer = setTimeout(() => onchange(box.value), 250);
  });
  return {
    el: box,
    get value() { return box.value; },
    /** Change the text from code (a swap or an undo). */
    set(text) { box.value = text; save('tools.draft', text); onchange(text); },
    stop: () => clearTimeout(timer),
  };
}

/** A line with a mark over every syllable: / strong, x weak. feet adds the bars between feet. */
export function markedLine(marked, feet = null) {
  const ends = new Set();
  if (feet) { let n = 0; for (const f of feet.slice(0, -1)) ends.add(n += f.pattern.length); }
  let k = 0;
  return h('div', { class: 'scan' }, marked.map(({ word, syls }) => h('a', { class: 'sw', href: `#/tools/sound/${encodeURIComponent(word.text.toLowerCase())}`, title: 'How this word is sounded' },
    syls.map(s => {
      k += 1;
      return [h('span', { class: `sy${s.beat === '1' ? ' on' : ''}${s.clash ? ' clash' : ''}` }, h('i', {}, s.beat === null ? '' : s.beat === '1' ? '/' : 'x'), h('b', {}, s.text || '·')),
        ends.has(k) ? h('span', { class: 'bar', 'aria-hidden': 'true' }, h('i', {}, '|')) : null];
    }))));
}
