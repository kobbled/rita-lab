import { h } from '../lib/dom.js';

const SECTIONS = [
  { href: '#/tools/word', title: 'Word', ms: 'M4', done: true, text: 'Syllables, stress, phones, rhymes and sounds-like from RiTa, plus WordNet senses from wordtools. Works for invented words too.' },
  { href: '#/workbench', title: 'Workbench', ms: 'M4 → M5', done: true, text: 'Write a RiScript grammar and expand it. Seeded, so you can reproduce a result. The full workbench (trace, cheat sheet, custom transforms) is M5.' },
  { href: '#/library', title: 'Library', ms: 'M4', done: true, text: 'Your starred results. Copy or download them as Markdown for the vault.' },
  { href: '#/tools/rhymes', title: 'Writer’s search tools', ms: 'M6–M7', text: 'Rhyme finder, rhymes-that-mean, meter matcher, mosaic rhymes, sound palette, syllable fitter for lyrics.' },
  { href: '#/corpora', title: 'Corpora & Markov', ms: 'M8', text: 'Generate in the style of a text: your own writing, Wikipedia articles, later Gutenberg authors.' },
  { href: '#/poems', title: 'Poems', ms: 'M9–M10', text: 'Nature, mystic, romantic, surrealist, visual and ekphrastic modes in forms from haiku to sonnet.' },
  { href: '#/stories', title: 'Stories', ms: 'M11–M12', text: 'Premises, characters, scenes; literary, contemporary, historical, SF; TTRPG kits.' },
];

export function render() {
  return {
    title: 'Home',
    el: h('div', {},
      h('h1', {}, 'RiTa Lab'),
      h('p', { class: 'lede' }, 'Offline tools for poetry, song lyrics and fiction. Everything runs in this browser with RiTa; word data comes from wikipi.'),
      h('div', { class: 'grid' }, SECTIONS.map(s => h('a', { class: 'card', href: s.href },
        h('div', { class: 'row', style: 'justify-content:space-between' },
          h('strong', {}, s.title),
          h('span', { class: `tag${s.done ? ' done' : ''}` }, s.done ? 'ready' : s.ms)),
        h('p', { class: 'small muted', style: 'margin:6px 0 0' }, s.text),
      ))),
    ),
  };
}
