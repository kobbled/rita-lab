// Placeholder pages that show what's coming, from the RiTa Lab Plan.
import { h } from '../lib/dom.js';

const PLANS = {
  poems: {
    title: 'Poems',
    intro: 'Coming in M10 (poem engine and modes). The theme word pools it will use are ready.',
    items: ['Forms: couplet, quatrain, haiku, tanka, cinquain, limerick, ballad stanza, free verse, sonnet, villanelle, pantoum, ghazal',
      'Modes: Nature, Mystic, Romantic, Surrealist (with cut-up), Visual / concrete (shape, erasure), Ekphrastic (from Wikipedia artworks)', 'Lyric mode: verse / chorus / bridge with syllable targets'],
  },
  stories: {
    title: 'Stories',
    intro: 'Coming in M11 (fiction) and M12 (TTRPG kits).',
    items: ['Story cards: premise, characters, setting, beats, twists', 'Literary, contemporary, historical (era word pools from Wikipedia), science fiction',
      'TTRPG kits: D&D-style fantasy, cyberpunk, Lovecraftian horror, Mothership-style sci-fi horror', 'Dice tables, NPCs, hooks, roleplay prompts; export to Markdown'],
  },
};

export function planned(key) {
  const p = PLANS[key];
  return {
    title: p.title,
    el: h('div', {},
      h('h1', {}, p.title),
      h('p', { class: 'lede' }, p.intro),
      h('section', { class: 'card' }, h('ul', { style: 'margin:0;padding-left:20px' }, p.items.map(i => h('li', {}, i)))),
      h('p', { class: 'small muted' }, 'Planned in the RiTa Lab Plan note in the vault (Personal/Computer/homelab).'),
    ),
  };
}
