// NPC cards (M12.2): a name, who they are, look, voice, want, secret, and how they stand with the party.
// The lines are dice tables (generators/ttrpg/tables/people.txt), names come from the name forge's lists, and ways of
// speaking from Voice lines. Every line has a seed of its own, so one can be re-rolled and the rest stay.
import { rollTable } from './engine-table.js';
import { mix } from './engine-story.js';
import { loadVoices } from './voice.js';
import { gameIndex, openSet, wordsFor } from '../lib/tables.js';
import { modelOf, nameLists, namesOf } from '../lib/corpora.js';
import { generate } from '../lib/markov.js';
import { pronounceability } from '../lib/pronounceable.js';
import { dice } from '../lib/render.js';

export const LINES = [['name', 'Name'], ['role', 'Who'], ['look', 'Look'], ['voice', 'Voice'], ['want', 'Wants'], ['secret', 'Secret'], ['party', 'The party']];
const EASE = 70; // how sayable a name has to be, out of 100
const upper = s => s.charAt(0).toUpperCase() + s.slice(1);
const pick = (list, rnd) => list[Math.floor(rnd() * list.length)];

const forges = new Map(); // name list -> { model, real }
async function forgeOf(id) {
  if (!forges.has(id)) {
    const entry = (await nameLists()).find(l => l.id === id);
    if (!entry) throw new Error(`There’s no name list called “${id}”`);
    const names = await namesOf(entry);
    forges.set(id, { model: await modelOf(names, { chars: true }), real: names.map(s => s.toLowerCase()) });
  }
  return forges.get(id);
}

/** Everything one setting needs. style: a name list to use for first names instead of the setting's own. */
export async function loadNpcs(setting, style = '') {
  const { npcs, clashes } = await gameIndex();
  const world = npcs.find(s => s.id === setting) || npcs[0];
  const [set, book] = await Promise.all([openSet('people'), loadVoices()]);
  const { words } = await wordsFor(set);
  if (world.skip) for (const [k, list] of words) words.set(k, list.filter(w => !world.skip.includes(w)));
  const need = [...new Set([...(style ? [style] : world.forge || []), ...(world.surnames || [])])];
  const lists = new Map(await Promise.all(need.map(async id => [id, await forgeOf(id)])));
  const table = name => set.tables.find(t => t.name === name);
  return { world, style, set, words, lists, table, clashes, voices: Object.keys(book.voices).filter(v => !world.notVoices.includes(v)) };
}

/** An invented name that can be said, and isn't in the list or the dictionary. */
function forge({ model, real }, seed, max) {
  RiTa.randomSeed(seed);
  const fits = ease => letters => {
    const w = letters.join('');
    return !real.some(r => r.startsWith(w)) && !RiTa.hasWord(w) && /[aeiouy]/.test(w) && !/(.)\1\1/.test(w) && pronounceability(w).score >= ease;
  };
  for (const ease of [EASE, 50, 0]) {
    const got = generate([{ model, weight: 1 }], { n: 4, min: 4, max, ending: 3, accept: fits(ease) });
    if (got) return got.tokens.join('').replace(/(^|[\s'-])\p{L}/gu, c => c.toUpperCase());
  }
  return pick(real, dice(seed)).replace(/(^|[\s'-])\p{L}/gu, c => c.toUpperCase()); // never seen, but a card needs a name
}

/** One line of a card: { text, way? }. way: the way of speaking, for a link to Voice lines. */
export function writeLine(kit, id, seed) {
  const rnd = dice(mix(seed, id));
  const { world } = kit;
  const roll = (name, again = '') => rollTable(kit.set, kit.table(name), { seed: mix(seed, name + again), words: kit.words }).text;
  if (id === 'name') {
    const own = kit.style || !world.given;
    const first = own ? forge(kit.lists.get(kit.style || pick(world.forge, rnd)), mix(seed, 'first'), 8) : pick(world.given, rnd);
    const family = world.surnames && kit.lists.get(pick(world.surnames, rnd));
    let last = family ? forge(family, mix(seed, 'last'), 9) : '';
    if (last === first) last = forge(family, mix(seed, 'last again'), 9);
    const handle = world.handles && rnd() < 0.5 ? `“${pick(world.handles, rnd)}”` : '';
    return { text: [first, handle, last].filter(Boolean).join(' ') };
  }
  if (id === 'role') return { text: roll(`${world.word} role`) };
  if (id === 'party') return { text: roll('Party') };
  if (id === 'voice') {
    const way = pick(kit.voices, rnd);
    const say = upper(way);
    // a voice that's never raised can't be a loud one: pick another sound
    const not = (kit.clashes[way] || []).map(upper);
    let sound = roll('Sound');
    for (let n = 2; not.includes(sound) && n < 50; n++) sound = roll('Sound', ` ${n}`);
    return { text: `${sound.replace(/\.$/, '')}. ${say}${/[?!.]”$/.test(say) ? '' : '.'}`, way };
  }
  // half from anywhere, half from this setting
  const title = upper(id);
  return { text: roll(rnd() < 0.5 ? title : `${world.word} ${id}`) };
}

/** A whole card: { name: { text }, role: { text }, ... } */
export const writeNpc = (kit, seed) => Object.fromEntries(LINES.map(([id]) => [id, writeLine(kit, id, seed)]));

/** Several people who don't share a line: [{ seed, card }]. Each is the card of its own seed. */
export function writeCrowd(kit, seed, count) {
  const out = [], used = new Set();
  const own = LINES.filter(([id]) => id !== 'name' && id !== 'role').map(([id]) => id);
  for (let at = seed; out.length < count; at++) {
    const lines = own.map(id => `${id} ${writeLine(kit, id, at).text}`);
    if (at < seed + 400 && lines.some(l => used.has(l))) continue;
    lines.forEach(l => used.add(l));
    out.push({ seed: at, card: writeNpc(kit, at) });
  }
  return out;
}

/** A card as text, ready for a note. */
export const npcText = card => [`## ${card.name.text}`, `*${card.role.text}*`, LINES.slice(2).map(([id, label]) => `- **${label}:** ${card[id].text}`).join('\n')].join('\n\n');
