// Parts of a kit's tables on a page of their own: rumors and hooks (M12.3), and roleplay prompts (M12.8). The names come from a session sheet.
import { openSet } from '../lib/tables.js';

// the tables are in every kit's own set, under the same names
export const HOOKS = [
  { id: 'rumors', title: 'Rumors', note: 'The party hears the first line of each. The second is for you.', lines: [1, 2, 3, 4].flatMap(() => [['They say', '{Rumor}'], ['In truth', '{Rumor truth}']]) },
  { id: 'hooks', title: 'Hooks', note: 'Ways in, for one of the party or for all of them.', lines: [['One way in', '{Hook}'], ['Another', '{Hook}'], ['Or', '{Hook}']] },
  { id: 'twists', title: 'Complications', note: 'For the middle of the game, whichever way it’s going.', lines: ['If it’s slow', 'If they’re winning', 'If they’re stuck'].map(t => [t, `{${t}}`]) },
];

// Scene opens, Scene closes and First words are in every kit's own set. The rest are in “Any game”
export const PROMPTS = [
  { id: 'scene', title: 'Set the scene', note: 'Say one, and then stop talking. The last two are for ending on.', lines: [['Open on', '{Scene opens}'], ['Or', '{Scene opens}'], ['Or', '{Scene opens}'], ['Leave on', '{Scene closes}'], ['Or', '{Scene closes}']] },
  { id: 'words', title: 'First words', note: 'Somebody speaks to them first.', lines: [['Somebody says', '{First words}'], ['Or', '{First words}'], ['Or', '{First words}']] },
  { id: 'react', title: 'They’ve asked for something', note: 'What you get back depends on who’s being asked.', lines: [['Hostile', 'hostile'], ['Wary', 'wary']].map(([l, t]) => [l, `{If they’re ${t}}`]).concat([['Doesn’t care', '{If they don’t care}'], ['Friendly', '{If they’re friendly}'], ['Devoted', '{If they’d do anything}']]) },
  { id: 'ask', title: 'Ask each other', note: 'For the players, in character, when it’s quiet.', lines: [['Ask', '{Ask each other}'], ['Or', '{Ask each other}'], ['Or', '{Ask each other}']] },
];

/** A kit with other sections, for newSheet() and sheetText(). also: other sets it needs tables from. heading: the title over the parts. */
export async function partsKit(whole, { sections, also = [], heading }) {
  const more = (await Promise.all(also.map(openSet))).flatMap(s => s.tables);
  return { ...whole, set: { ...whole.set, tables: [...whole.set.tables, ...more.filter(t => !whole.set.tables.some(x => x.name === t.name))] }, heading, sections };
}
