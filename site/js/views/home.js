import { h } from '../lib/dom.js';

const SECTIONS = [
  { href: '#/tools/word', title: 'Word', ms: 'M4', done: true, text: 'Syllables, stress, phones, rhymes and sounds-like from RiTa, plus WordNet senses from wordtools. Works for invented words too.' },
  { href: '#/tools/rhymes', title: 'Rhymes', ms: 'M6', done: true, text: 'Perfect, slant and eye rhymes, filtered by part of speech, syllables and stress.' },
  { href: '#/tools/meaning', title: 'Rhymes that mean', ms: 'M6', done: true, text: 'Rhymes with one word, close in meaning to another.' },
  { href: '#/tools/mosaic', title: 'Mosaic rhymes', ms: 'M6', done: true, text: 'Two-word phrases that rhyme with a longer word: orange / door hinge.' },
  { href: '#/tools/meter', title: 'Meter Matcher', ms: 'M6', done: true, text: 'Words that fit a stress pattern, with an optional rhyme.' },
  { href: '#/tools/alliteration', title: 'Alliteration & assonance', ms: 'M6', done: true, text: 'Phrases whose words share a sound, built from a pattern.' },
  { href: '#/tools/palette', title: 'Sound palette', ms: 'M6', done: true, text: 'Words heavy in soft, harsh, dark or bright sounds.' },
  { href: '#/tools/ladder', title: 'Word ladder', ms: 'M6', done: true, text: 'One-letter changes, anagrams, near spellings, and chains between two words.' },
  { href: '#/tools/inflect', title: 'Inflector', ms: 'M6', done: true, text: 'Every form of a verb or noun, ready to paste into a grammar.' },
  { href: '#/tools/sound', title: 'Pronunciation', ms: 'M7', done: true, text: 'How any word sounds, real or invented, and how easy it is to say.' },
  { href: '#/tools/scansion', title: 'Scansion', ms: 'M7', done: true, text: 'Marks the beats in a verse and names each line’s meter.' },
  { href: '#/tools/fitter', title: 'Lyric fitter', ms: 'M7', done: true, text: 'Fit lines to a syllable count or stress grid, with same-meaning swaps.' },
  { href: '#/corpora/texts', title: 'Texts', ms: 'M8', done: true, text: 'The sources to write from: your own writing, poems, Wikipedia articles, or anything you paste.' },
  { href: '#/corpora/generate', title: 'Generate', ms: 'M8', done: true, text: 'New lines in the style of a text, or a blend of two.' },
  { href: '#/corpora/next', title: 'Next word', ms: 'M8', done: true, text: 'Write with suggestions for what a text would say next.' },
  { href: '#/corpora/concordance', title: 'Concordance', ms: 'M8', done: true, text: 'How a text uses a word: every line it’s in, and the company it keeps.' },
  { href: '#/corpora/names', title: 'Name forge', ms: 'M8', done: true, text: 'Invent sayable names for people, places and companies.' },
  { href: '#/workbench', title: 'Workbench', ms: 'M5', done: true, text: 'Write, debug and save RiScript grammars: trace, cheat sheet, word pools and transforms for rhyme, meter and meaning.' },
  { href: '#/pools', title: 'Word pools', ms: 'M9', done: true, text: 'Themed word lists, from nature to cyberpunk. Check, trim and add to them.' },
  { href: '#/pools/build', title: 'Pool builder', ms: 'M9', done: true, text: 'Make your own list from WordNet meanings, sounds and typed words.' },
  { href: '#/library', title: 'Library', ms: 'M4', done: true, text: 'Your starred results. Copy or download them as Markdown for the vault.' },
  { href: '#/poems', title: 'Poems', ms: 'M10', done: true, text: 'Nature, mystic, romantic and surrealist poems in forms from haiku to villanelle, with real rhyme and meter. Or cut up a text. More modes are coming.' },
  { href: '#/poems/lyric', title: 'Lyrics', ms: 'M10', done: true, text: 'Songs with verses, a chorus built on a hook, and a bridge. Bring your own hook, and set the syllables to fit a tune.' },
  { href: '#/poems/visual', title: 'Visual poems', ms: 'M10', done: true, text: 'Set a poem out as a staircase, a scatter, a silhouette or a spiral, then save it as a picture. Use a written one or your own.' },
  { href: '#/poems/erasure', title: 'Erasure poems', ms: 'M10', done: true, text: 'Black out a page of Blake, Shakespeare or your own text until a poem is left. Then tap words to change it.' },
  { href: '#/poems/ekphrastic', title: 'Ekphrastic poems', ms: 'M10', done: true, text: 'Pick a famous artwork, look one up on Wikipedia, or describe a picture. The poem looks at it, wonders what’s outside the frame, and talks to the artist.' },
  { href: '#/stories', title: 'Stories', ms: 'M11', done: true, text: 'A premise, its people and its beats as linked cards. Lock the ones you like and re-roll the rest. Everyday, literary, historical or science fiction, in three acts, as a mystery and more.' },
  { href: '#/ttrpg/tables', title: 'Dice tables', ms: 'M12', done: true, text: 'Random tables for the game table, that lead to each other and change with the party’s level, the threat or their sanity. Write your own, and copy any of them as Markdown.' },
  { href: '#/ttrpg/npc', title: 'NPCs', ms: 'M12', done: true, text: 'Somebody to meet: a name, a look, a voice, what they want, what they’re hiding, and what they think of the party. Lock a line and re-roll the rest.' },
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
