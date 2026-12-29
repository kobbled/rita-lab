// Roleplay prompts (M12.8): lines to say at the table, with the names from your session sheet.
//   #/ttrpg/prompts/<kit>
import { h, route } from '../lib/dom.js';
import { PROMPTS } from '../gen/parts.js';
import { namedPage } from './hooks.js';

export const render = args => namedPage(args, {
  at: 'prompts', title: 'Roleplay prompts', sections: PROMPTS, also: ['any'], heading: () => 'Things to say', fresh: 'New prompts',
  lede: 'Lines to say at the table: to start a scene or end it, to answer the party, and to get the players talking to each other.',
  foot: kit => ['The scenes and first words are in the ', h('a', { href: route('ttrpg', 'tables', kit.tables, 'scene-opens') }, `${kit.set.title} dice tables`), ', and the rest are in ', h('a', { href: route('ttrpg', 'tables', 'any', 'ask-each-other') }, 'Any game'), '. For somebody to say them, see ', h('a', { href: route('ttrpg', 'npc') }, 'NPCs'), '.'],
});
