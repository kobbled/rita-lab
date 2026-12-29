// T11 Draft doctor (M13.1): rhyme, meter, repeated words, parts of speech and readability of your draft.
// The checks are in lib/doctor.js. This page only shows them: it never changes the draft.
import { h, copyWithToast, route } from '../lib/dom.js';
import { load, save } from '../lib/store.js';
import { MAX_LINES, examine } from '../lib/doctor.js';
import { wordsOf } from '../lib/scan.js';
import { checkGuesses } from '../lib/lookup.js';
import { verseBox } from '../lib/verse.js';
import { field, options } from '../poems/shared.js';

const EXAMPLE = `The moon came up above the hill,
The river turned to white,
The mill was dark, the wheel was still,
And we were lost that night.

The owl went by without a sound,
The road was very long and cold,
We laid our lantern on the ground
And waited for the morning.`;

const KINDS = ['nouns', 'verbs', 'adjectives', 'adverbs', 'pronouns', 'others'];
const n = (count, one, many = `${one}s`) => `${count.toLocaleString('en')} ${count === 1 ? one : many}`;
function aloud(words) {
  const s = words / 2.4;
  return s < 55 ? `${Math.max(5, Math.round(s / 5) * 5)} seconds` : n(Math.max(1, Math.round(s / 60)), 'minute');
}
const easeText = r => (r.none ? 'No full stops, so there are no sentences to measure' : `${r.says[0].toUpperCase()}${r.says.slice(1)}: ${r.ease} out of 100, about school grade ${Math.max(1, r.grade)}${r.rough ? ' (a rough guess, as it’s short)' : ''}`);

/** [label, text] for the summary, on the page and in the copy. */
function summary(d) {
  const w = d.words;
  return [
    ['Length', d.verse ? `${n(w.count, 'word')}, ${n(d.lines.filter(l => !l.label).length, 'line')}, ${n(d.stanzas, 'stanza')}` : `${n(w.count, 'word')}, ${n(w.sentences.length, 'sentence')}, ${Math.round(w.count / Math.max(1, w.sentences.length))} words in each on average`],
    ['Out loud', `About ${aloud(w.count)}`],
    d.rhyme?.name ? ['Rhyme', d.rhyme.name] : null,
    d.meter ? ['Meter', d.meter] : null,
    ['Reading', easeText(d.readable)],
    ['Variety', `${n(w.unique, 'different word')}, ${Math.round(100 * w.unique / w.count)}% of them all${d.verse && w.refrains ? `. ${n(w.refrains, 'line')} said again, and counted once below` : ''}`],
  ].filter(Boolean);
}

function report(d) {
  const w = d.words;
  const words = xs => xs.map(x => (x.count > 1 ? `${x.word} (${x.count})` : x.word)).join(', ');
  return ['## Draft report', summary(d).map(([k, v]) => `- **${k}:** ${v}`).join('\n'),
    d.findings.length ? `### Worth a look\n\n${d.findings.map(f => `- [ ] **${f.kind}:** ${f.says}`).join('\n')}` : '',
    `### Words\n\n${[`- **Kinds:** ${KINDS.filter(k => w.kinds[k]).map(k => `${k} ${Math.round(100 * w.kinds[k] / w.count)}%`).join(', ')}`,
      ...[['Most used', w.top], ['Phrases', w.phrases], ['Filler', w.filler], ['-ly adverbs', w.ly], ['Adjectives', w.adjectives.slice(0, 30)]].filter(([, x]) => x.length).map(([k, x]) => `- **${k}:** ${words(x)}`)].join('\n')}`,
  ].filter(Boolean).join('\n\n') + '\n';
}

export function render() {
  let as = load('tools.doctor.as', 'auto');
  if (!['auto', 'verse', 'prose'].includes(as)) as = 'auto';
  let d = null, marks = [], on = '';
  const out = h('div', {});
  const draft = h('div', {});
  const verse = verseBox(EXAMPLE, t => check(t));
  verse.el.setAttribute('aria-label', 'Your draft');
  verse.el.placeholder = 'Paste a poem, a lyric or a chapter';
  const asSel = h('select', {}, options([['auto', 'Work it out'], ['verse', 'Verse: check rhyme and meter'], ['prose', 'Prose: check sentences']], as));
  asSel.addEventListener('change', () => { as = asSel.value; save('tools.doctor.as', as); check(verse.value); });

  /** A piece of the draft, with the marked ranges in it marked. */
  function pieces([a, b]) {
    const text = verse.value, bits = [];
    let i = a;
    for (const [x, y] of marks) {
      if (y <= i || x >= b) continue;
      const from = Math.max(x, i), to = Math.min(y, b);
      if (from > i) bits.push(text.slice(i, from));
      bits.push(h('mark', {}, text.slice(from, to)));
      i = to;
    }
    if (i < b) bits.push(text.slice(i, b));
    return bits;
  }

  function paintDraft() {
    if (!d.verse) { draft.replaceChildren(h('div', { class: 'prosedraft' }, d.lines.map(l => h('p', {}, pieces(l.at))))); return; }
    let stanza = 0;
    draft.replaceChildren(...d.lines.flatMap(l => {
      if (l.label || !l.words.length) return [h('p', { class: 'small muted' }, pieces(l.at))];
      const gap = l.stanza !== stanza ? [h('div', { class: 'gap' })] : [];
      stanza = l.stanza;
      const s = l.scan;
      const odd = s && (l.beats ? `${l.beats[0]} beats, not ${l.beats[1]}` : l.offMeter ? 'off the beat' : '');
      const mates = l.letter ? d.lines.filter(x => x.letter === l.letter) : [];
      const how = l.rhyme && l.rhyme.kind !== 'rhyme' ? l.rhyme.kind : '';
      return [...gap, h('div', { class: 'dline' },
        l.letter ? h('button', { type: 'button', class: 'icon letter', title: `Show the lines that rhyme with this${how ? ` (${how})` : ''}`, 'aria-label': `Rhyme ${l.letter}: show the lines`, onclick: () => show(`rhyme ${l.letter}`, mates.map(x => [x.at[0] + x.words.at(-1).start, x.at[0] + x.words.at(-1).end])) }, l.letter) : h('span', { class: 'letter muted', title: s ? 'Rhymes with nothing near' : '' }, s ? '·' : ''),
        h('div', {}, pieces(l.at)),
        h('span', { class: 'small muted' }, s?.sung ? [`${s.sung}`, h('span', { class: 'sr' }, s.sung === 1 ? ' syllable' : ' syllables')] : '', odd ? [' · ', h('span', { class: 'warn-text' }, odd)] : null, how ? ` · ${how}` : null))];
    }));
  }

  /** Mark places in the draft, or clear them if they're marked already. */
  function show(name, at) {
    const off = on === name;
    on = off ? '' : name;
    marks = off ? [] : [...at].sort((a, b) => a[0] - b[0]);
    paintDraft();
    for (const b of out.querySelectorAll('[data-mark]')) { const is = b.dataset.mark === on; b.classList.toggle('on', is); b.setAttribute('aria-pressed', String(is)); }
    const first = draft.querySelector('mark');
    if (first) first.scrollIntoView({ block: 'center', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  }
  const chip = (name, label, at) => h('button', { type: 'button', class: 'pill', 'data-mark': name, 'aria-pressed': 'false', onclick: () => show(name, at) }, label);
  const chips = (title, note, xs, max = 24) => (xs.length ? [h('h3', {}, title), note ? h('p', { class: 'small muted flush' }, note) : null,
    h('div', { class: 'row' }, xs.slice(0, max).map(x => chip(`${title} ${x.word}`, x.count > 1 ? `${x.word} ×${x.count}` : x.word, x.at)), xs.length > max ? h('span', { class: 'small muted' }, `and ${xs.length - max} more`) : null)] : null);

  function paint() {
    const w = d.words;
    marks = [];
    on = '';
    if (!w.count) { out.replaceChildren(h('p', { class: 'empty' }, 'Write or paste something to check.')); return; }
    paintDraft();
    const many = d.lines.filter(l => !l.label && l.words.length).length;
    out.replaceChildren(
      h('section', { class: 'card', 'aria-label': 'Worth a look' },
        h('div', { class: 'row', style: 'justify-content:space-between' }, h('h2', {}, 'Worth a look'),
          h('button', { type: 'button', class: 'ghost', onclick: () => copyWithToast(report(d), 'Copied as Markdown') }, 'Copy the report')),
        d.findings.length ? [h('p', { class: 'small muted' }, 'Some of these will be on purpose. Press one to see where it is.'),
          h('ul', { class: 'findings' }, d.findings.map((f, i) => h('li', {}, h('button', { type: 'button', class: 'finding', 'data-mark': `finding ${i}`, 'aria-pressed': 'false', onclick: () => show(`finding ${i}`, f.at) }, h('span', { class: 'what' }, f.kind), h('span', {}, f.says)),
            f.rhyme ? h('a', { class: 'small', href: route('tools', 'rhymes', f.rhyme) }, `Rhymes for “${f.rhyme}”`) : null)))]
          : h('p', { class: 'empty' }, 'Nothing stands out.')),
      h('section', { class: 'card', 'aria-label': 'The whole draft' }, h('h2', {}, 'The whole draft'),
        h('dl', { class: 'kv' }, summary(d).map(([k, v]) => [h('dt', {}, k), h('dd', {}, v)]))),
      h('section', { class: 'card', 'aria-label': d.verse ? 'Line by line' : 'Your draft' }, h('h2', {}, d.verse ? 'Line by line' : 'Your draft'),
        d.verse ? h('p', { class: 'small muted' }, 'Lines with the same letter rhyme. The number is syllables. For the beats, see ', h('a', { href: '#/tools/scansion' }, 'Scansion'), '; to fix a length, ', h('a', { href: '#/tools/fitter' }, 'Lyric fitter'), '.') : null,
        many > d.scanned && d.verse ? h('p', { class: 'small muted' }, `Rhyme and meter are checked in the first ${MAX_LINES} lines. The words are checked to the end.`) : null,
        draft),
      h('section', { class: 'card', 'aria-label': 'Words' }, h('h2', {}, 'Words'),
        h('div', { class: 'kinds' }, KINDS.filter(k => w.kinds[k]).map(k => { const p = 100 * w.kinds[k] / w.count; return [h('span', {}, k[0].toUpperCase() + k.slice(1)), h('div', { class: 'kindbar', 'aria-hidden': 'true' }, h('i', { style: `width:${p.toFixed(1)}%` })), h('span', { class: 'muted' }, `${p < 1 ? '<1' : Math.round(p)}%`)]; })),
        h('p', { class: 'small muted' }, 'RiTa works out the kind of each word, and gets some wrong. Others are words like “the”, “and” and “of”.'),
        chips('Most used', `Said ${w.enough} times or more, with all their forms. Small words and names are left out.`, w.top),
        chips('Phrases that come back', '', w.phrases),
        chips('Filler', 'Try the line without them.', w.filler),
        chips('Adverbs in -ly', 'A stronger verb can often do the work of two words.', w.ly),
        chips('Adjectives', '', w.adjectives)));
  }

  let run = 0;
  async function check(text) {
    d = examine(text, as);
    paint();
    const mine = ++run;
    // names and rare words at the ends of lines matter most
    if (d.verse && await checkGuesses([...d.lines.filter(l => l.words.length).map(l => l.words.at(-1).text), ...wordsOf(text).map(x => x.text)]) && mine === run && !on) { d = examine(text, as); paint(); }
  }
  check(verse.value);

  return {
    title: 'Draft doctor',
    cleanup: () => { run++; verse.stop(); },
    el: h('div', {},
      h('h1', {}, 'Draft doctor'),
      h('p', { class: 'lede' }, 'Checks a poem, a lyric or a chapter: rhyme, meter, words that come up too often, and how hard it is to read. It never changes your text, which is the draft shared with the other tools.'),
      verse.el,
      h('section', { class: 'card' }, h('div', { class: 'fields' }, field('Read it as', asSel))),
      out),
  };
}
