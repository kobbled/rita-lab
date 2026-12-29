// Roleplay prompts (M12.8): lines to say at the table, with the names from your session sheet.
//   #/ttrpg/prompts/<kit>
import { h, route } from '../lib/dom.js';
import { namedPage } from './hooks.js';

// Scene opens, Scene closes and First words are in every kit's own set. The rest are in “Any game”
const SECTIONS = [
  { id: 'scene', title: 'Set the scene', note: 'Say one, and then stop talking. The last two are for ending on.', lines: [['Open on', '{Scene opens}'], ['Or', '{Scene opens}'], ['Or', '{Scene opens}'], ['Leave on', '{Scene closes}'], ['Or', '{Scene closes}']] },
  { id: 'words', title: 'First words', note: 'Somebody speaks to them first.', lines: [['Somebody says', '{First words}'], ['Or', '{First words}'], ['Or', '{First words}']] },
  { id: 'react', title: 'They’ve asked for something', note: 'What you get back depends on who’s being asked.', lines: [['Hostile', 'hostile'], ['Wary', 'wary']].map(([l, t]) => [l, `{If they’re ${t}}`]).concat([['Doesn’t care', '{If they don’t care}'], ['Friendly', '{If they’re friendly}'], ['Devoted', '{If they’d do anything}']]) },
  { id: 'ask', title: 'Ask each other', note: 'For the players, in character, when it’s quiet.', lines: [['Ask', '{Ask each other}'], ['Or', '{Ask each other}'], ['Or', '{Ask each other}']] },
];

export const render = args => namedPage(args, {
  at: 'prompts', title: 'Roleplay prompts', sections: SECTIONS, also: ['any'], heading: () => 'Things to say', fresh: 'New prompts',
  lede: 'Lines to say at the table: to start a scene or end it, to answer the party, and to get the players talking to each other.',
  foot: kit => ['The scenes and first words are in the ', h('a', { href: route('ttrpg', 'tables', kit.tables, 'scene-opens') }, `${kit.set.title} dice tables`), ', and the rest are in ', h('a', { href: route('ttrpg', 'tables', 'any', 'ask-each-other') }, 'Any game'), '. For somebody to say them, see ', h('a', { href: route('ttrpg', 'npc') }, 'NPCs'), '.'],
});
