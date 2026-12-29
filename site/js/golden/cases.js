// Golden tests (M13.5): fixed seeds for every generator. What each one should write is in golden/expected.json.
// Forms, genres, kits and so on are read from the lab's own lists, so a new one gets a test by itself.
// Import this after setup.js has run.
import { cutMode } from '../gen/cutup.js';
import { canWrite, loadForms, loadMode, makePoem, prepare, stanzasOf } from '../gen/engine-poem.js';
import { cardText, genres, loadStories, makeStory, storyText } from '../gen/engine-story.js';
import { fitState, rollTable, trailText } from '../gen/engine-table.js';
import { chooseWords, findPassage, readPoem, tokensOf } from '../gen/erase.js';
import { suggestHooks } from '../gen/hooks.js';
import { loadKit, newSheet, sheetText } from '../gen/kit.js';
import { loadNpcs, npcText, writeCrowd } from '../gen/npc.js';
import { loadClues, mysteryText, newMystery } from '../gen/clues.js';
import { HOOKS, PROMPTS, partsKit } from '../gen/parts.js';
import { loadTellers, writeRecap } from '../gen/recap.js';
import { readArtwork } from '../gen/artwork.js';
import { bodyOf, booksNear, lookFor, passagesLike, readYear } from '../gen/period.js';
import { foundIn, readScene, sceneMode } from '../gen/scene.js';
import { SHAPES as SONGS, makeSong, readHook } from '../gen/song.js';
import { linesIn, loadVoices, speak } from '../gen/voice.js';
import { readWords } from '../gen/yourwords.js';
import { modelOf, nameLists, namesOf, openCorpus, readCorpus } from '../lib/corpora.js';
import { route } from '../lib/dom.js';
import { CHEATS } from '../lib/cheatsheet.js';
import { parseTarget } from '../lib/fit.js';
import { generate, isWord, join } from '../lib/markov.js';
import { buildPhrases } from '../lib/phrases.js';
import { buildContext } from '../lib/pools.js';
import { poetRhymes } from '../lib/poets.js';
import { pronounceability } from '../lib/pronounceable.js';
import { LAYOUTS, arrange } from '../lib/render.js';
import { run } from '../lib/riscript.js';
import { SHAPES, shapeUp } from '../lib/shapes.js';
import { PALETTES, soundOf } from '../lib/sound.js';
import { gameIndex, openSet, wordsFor } from '../lib/tables.js';
import { registerTransforms } from '../lib/transforms.js';
import { collect } from '../tools/rhymes.js';

registerTransforms();

const once = make => { let got; return () => (got ??= make()); };
const memo = make => { const got = new Map(); return k => { if (!got.has(k)) got.set(k, make(k)); return got.get(k); }; };
const parts = list => list.join('\n\n---\n\n');
const each = (from, count, make) => Array.from({ length: count }, (_, i) => make(from + i));

// ---------- what they write from ----------

const PICTURE = 'An old dog is sleeping on a wooden porch. Rain is falling on the road, and a red bicycle leans against the fence.';
const ARTICLE = {
  title: 'The Orchard Gate',
  text: 'The Orchard Gate is an 1871 oil painting by the invented artist Edna Marlow. It was bought by a museum in 1902. The painting shows a girl in a yellow dress standing by a wooden gate. Behind her, three white geese are walking through long grass. A dark cloud hangs over the hills in the background. Critics disliked it when it was first shown in 1872.',
};
const PASSAGE = ['The river was high that spring, and the ferryman kept a lantern burning all night.', 'Nobody crossed after dark unless they had bad news or a good reason.', 'My mother had both, and she held my hand so hard that I still feel it when it rains.'];
const TYPED = 'the boats come home at evening\nwith nothing in the nets\nbut stars, and one old shoe\n\nwe count the stars again';
const NOTES = 'We got to the mill after dark\nThe miller lied about the key\nIlse fell in the river and lost the map\nWho rang the bell?\nWe burned the bridge behind us';
const HITS = [['rain', 'noun', 100, 1], ['forgive', 'verb', 90, 2], ['alone', 'adjective', 80, 2]];
const GRAMMAR = { start: '$opening.cap() $ending.', opening: 'the $color $bird (2) | $bird.art() in the $tree', ending: 'waits | sings twice | is gone by $time', time: 'noon | dusk' };
const SCRIPT = '#name=[Ada | Bea | Col]\n$thing=[$color stone | $bird]\n#name kept $thing.art(). #name never said why.';
const POOLS = 'color: crimson, amber, slate\nbird: @birds\ntree: @trees, rowan';

const forms = once(async () => (await loadForms()).forms);
const mode = memo(async id => prepare(await loadMode(id)));
const cut = memo(async text => prepare(cutMode(await loadMode('surreal'), (await readCorpus(text)).lines)));
const phrases = memo(async id => { const [m, ...texts] = id.split(' '); return prepare(cutMode(await loadMode(m), ...(await Promise.all(texts.map(readCorpus))).map(t => t.lines))); });
const kit = memo(loadKit);
const genre = memo(loadStories);
const people = memo(id => loadNpcs(id));

const poem = p => (p ? `${p.text}\n\n[${[...Object.values(p.vars), p.slant ? 'slant' : '', p.missed?.length ? `missed ${p.missed.join(', ')}` : ''].filter(Boolean).join(', ')}]` : '(no poem)');
/** A picture: the words, then where they are, to the nearest unit. */
const picture = pic => (pic ? `${pic.text}\n\n[${pic.width} × ${Math.round(pic.height)}, ${pic.items.length} pieces: ${pic.items.slice(0, 12).map(i => `${Math.round(i.x)},${Math.round(i.y)}`).join(' ')}]` : '(doesn’t fit)');

// ---------- the cases ----------

/** Every case: [{ id, group, title, href, run }]. run() gives text, or a promise of it. */
export async function allCases() {
  const out = [];
  const add = (group, id, title, href, go) => out.push({ id, group, title, href, run: go });
  const list = await forms();

  for (const id of ['nature', 'mystic', 'romantic', 'surreal']) {
    const spec = await loadMode(id);
    for (const f of list.filter(x => canWrite(spec, x))) {
      add('Poems', `poem ${id} ${f.id}`, `${spec.title}: ${f.title}`, route('poems', id, f.id), async () => poem(makePoem(await mode(id), f, { seed: 101, stanzas: stanzasOf(f, 2) })));
    }
  }
  const form = id => list.find(f => f.id === id);
  add('Poems', 'poem slant', 'With slant rhymes', '#/poems/nature/ballad', async () => poem(makePoem(await mode('nature'), form('ballad'), { seed: 5, stanzas: 2, slant: true })));
  add('Poems', 'poem yourwords', 'With your own words', '#/poems/nature/quatrain-abab', async () => poem(makePoem(await mode('nature'), form('quatrain-abab'), { seed: 7, stanzas: 2, words: readWords('lantern, forgive, Edmonton').words })));
  for (const text of ['blake', 'dickinson']) add('Poems', `poem cutup ${text}`, `Cut up from ${text === 'blake' ? 'Blake' : 'Dickinson'}`, route('poems', 'surreal', 'free', text), async () => poem(makePoem(await cut(text), form('free'), { seed: 11, stanzas: 2 })));

  for (const [m, f, ...texts] of [['romantic', 'ode', 'dickinson'], ['romantic', 'haiku', 'sonnets'], ['mystic', 'quatrain-abab', 'blake'], ['mystic', 'free', 'gibran'], ['surreal', 'free', 'gibran', 'sonnets']]) {
    add('Poems', `poem phrases ${m} ${texts.join(' ')} ${f}`, `${m[0].toUpperCase()}${m.slice(1)}, with phrases from ${texts.join(' and ')}`, route('poems', m, f, ...texts), async () => poem(makePoem(await phrases([m, ...texts].join(' ')), form(f), { seed: 12, stanzas: 2 })));
  }
  for (const [id, s] of Object.entries(SONGS)) {
    add('Lyrics', `song ${id}`, s.title || id, route('poems', 'lyric', id), async () => makeSong(await mode('lyric'), { seed: 21, vars: { mood: '' }, shape: id, verse: parseTarget('8 6 8 6'), chorus: parseTarget('6 6 8 6'), bridge: parseTarget('8 8'), rhyme: 'XAXA', hook: null, hookAt: '', slant: false, words: [] })?.text);
  }
  add('Lyrics', 'song ownhook', 'With your own hook', '#/poems/lyric', async () => makeSong(await mode('lyric'), { seed: 22, vars: { mood: '' }, shape: Object.keys(SONGS)[0], verse: parseTarget('8 6 8 6'), chorus: parseTarget('6 6 8 6'), bridge: parseTarget('8 8'), rhyme: 'ABAB', hook: readHook('Leave the porch light on'), hookAt: 'both', slant: true, words: [] })?.text);
  add('Lyrics', 'song hooks', 'Hook ideas', '#/poems/lyric', async () => suggestHooks(await mode('lyric'), HITS.map(([word, pos, score, closeness]) => ({ word, pos: [pos], score, closeness, why: 'your word', e: soundOf(word) })), { n: 6, seed: 23 }).map(x => `${x.text} (${x.word}, ${x.n})`).join('\n'));

  for (const [layout, spec] of Object.entries(LAYOUTS)) for (const [way, label] of Object.entries(spec.ways)) {
    add('Visual poems', `visual ${layout} ${way}`, `${spec.title}: ${label}`, route('poems', 'visual', layout), () => picture(arrange(TYPED, { layout, way, seed: 31, sizes: true, tilt: true })));
  }
  for (const [layout, spec] of Object.entries(SHAPES)) for (const [way, label] of Object.entries(spec.ways)) {
    add('Visual poems', `visual ${layout} ${way}`, `${spec.title}: ${label}`, route('poems', 'visual', layout), () => picture(shapeUp(TYPED, { layout, way })));
  }

  for (const [id, title, options] of [['lines', 'Small phrases', { style: 'lines' }], ['theme', 'About the sea', { style: 'lines', theme: new Set(['sea', 'wave', 'water', 'ship']) }], ['sound', 'Soft sounds', { style: 'lines', phones: PALETTES.soft.phones }], ['words', 'Single words', { style: 'words' }]]) {
    add('Erasure poems', `erase ${id}`, `${title}, from Blake`, '#/poems/erasure/blake', async () => parts(await Promise.all(each(41, 2, async seed => {
      const at = findPassage((await readCorpus('blake')).lines, { words: 100, theme: options.theme, seed });
      const tokens = tokensOf(at.lines);
      return `[line ${at.at + 1}]\n${readPoem(tokens, chooseWords(tokens, { lines: 4, ...options, seed }), 4)}`;
    }))));
  }
  add('Erasure poems', 'erase own', 'From a passage of your own', '#/poems/erasure', () => { const tokens = tokensOf(PASSAGE); return readPoem(tokens, chooseWords(tokens, { lines: 3, seed: 43 }), 3); });

  const pictureMode = await loadMode('ekphrastic');
  for (const f of list.filter(x => canWrite(pictureMode, x))) {
    add('Ekphrastic poems', `ekphrastic ${f.id}`, f.title, route('poems', 'ekphrastic', f.id), async () => poem(makePoem(await prepare(sceneMode(pictureMode, readScene(PICTURE), { medium: 'photo' })), f, { seed: 51, stanzas: stanzasOf(f, 2) })));
  }
  add('Ekphrastic poems', 'ekphrastic beside', 'Something to read beside a picture', '#/poems/ekphrastic', async () => {
    const { books } = await fetch('generators/poem/period.json').then(r => r.json());
    const look = lookFor(foundIn(readScene(PICTURE)));
    const text = (await readCorpus('blake')).lines.join('\n');
    return [`The article says ${readArtwork(ARTICLE).year}`, ...['1665', 'c. 1500', '130 BC', '1942'].map(y => `${y}: ${booksNear(books, readYear(y)).map(b => `${b.title} (${b.year})`).join(', ')}`), `Looking for ${[...look].join(', ')}`,
      ...passagesLike(bodyOf(text, { verse: true }), look, { verse: true, most: 2 }).map(p => p.text)].join('\n\n');
  });
  add('Ekphrastic poems', 'ekphrastic article', 'What’s read from an article', '#/poems/ekphrastic', () => { const a = readArtwork(ARTICLE); return `${a.medium}, by ${a.artist}\n\n${a.description}`; });

  const worlds = await genres();
  for (const g of worlds) {
    const spec = await genre(g.id);
    const end = g.id === 'everyday' ? [] : [g.id];
    for (const s of spec.structures) add('Stories', `story ${g.id} ${s.id}`, `${g.title}: ${s.title}`, route('stories', s.id, ...end), () => storyText(makeStory(spec, { seed: 61, structure: s.id })));
    for (const { fact } of spec.world.choose || []) for (const c of spec.facts.find(f => f.name === fact).rule) {
      add('Stories', `story ${g.id} ${fact} ${c.title.toLowerCase()}`, `${g.title}: ${c.title}`, route('stories', 'three-act', ...end), () => storyText(makeStory(spec, { seed: 62, structure: 'three-act', picks: { [fact]: c.text } })));
    }
    // the kinds of card that can be written on their own; the shared ones are tried in the first genre only
    const shared = g.id === 'everyday' ? {} : (await genre('everyday')).cards;
    for (const [type, c] of Object.entries(spec.cards).filter(([k, x]) => x.alone && !shared[k]?.alone)) {
      add('Stories', `card ${g.id} ${type}`, `${g.title}: ${c.title} cards`, route('stories', 'card', type, ...end), () => parts(each(63, 5, seed => cardText(makeStory(spec, { seed, structure: spec.structures[seed % spec.structures.length].id, only: type }).cards[0]))));
    }
  }
  const book = await loadVoices();
  for (const voice of Object.keys(book.voices)) {
    add('Voice lines', `voice ${voice}`, voice[0].toUpperCase() + voice.slice(1), route('stories', 'voice', voice), async () => {
      const { model } = await openCorpus('gibran');
      const known = linesIn(model);
      return each(71, 2, seed => { RiTa.randomSeed(seed); return speak(book, { model, known, voice, name: 'Ilse' }) || '(nothing)'; }).join('\n');
    });
  }

  const game = await gameIndex();
  for (const n of game.npcs) add('NPCs', `npc ${n.id}`, n.title, route('ttrpg', 'npc', n.id), async () => parts(writeCrowd(await people(n.id), 81, 3).map(x => npcText(x.card))));
  for (const k of game.kits) {
    add('Session sheets', `sheet ${k.id}`, k.title, route('ttrpg', 'kit', k.id), async () => { const whole = await kit(k.id); return sheetText(whole, newSheet(whole, 82)); });
    const page = async spec => { const whole = await kit(k.id); const some = await partsKit(whole, spec(whole)); return sheetText(some, newSheet(some, 83, { facts: newSheet(whole, 83).facts })); };
    add('Rumors, hooks and prompts', `hooks ${k.id}`, `Rumors & hooks: ${k.title}`, route('ttrpg', 'hooks', k.id), () => page(whole => ({ sections: HOOKS, heading: whole.talk })));
    add('Rumors, hooks and prompts', `prompts ${k.id}`, `Roleplay prompts: ${k.title}`, route('ttrpg', 'prompts', k.id), () => page(() => ({ sections: PROMPTS, also: ['any'], heading: 'Things to say' })));
  }
  for (const n of game.npcs) add('Three clues', `clues ${n.id}`, n.title, '#/ttrpg/clues', async () => mysteryText(newMystery(await loadClues(), await people(n.id), 84)));
  for (const t of await loadTellers()) add('Session recap', `recap ${t.id}`, t.title, '#/ttrpg/recap', () => writeRecap(t, NOTES, { seed: 85, where: 'the old mill' }).text);
  for (const t of game.tables) {
    add('Dice tables', `tables ${t.id}`, `${t.title}: every table once`, route('ttrpg', 'tables', t.id), async () => {
      const set = await openSet(t.id);
      const { words } = await wordsFor(set);
      return set.tables.map(table => { const got = rollTable(set, table, { seed: 86, state: fitState(set), words }); return `${got.text}\n    ${trailText(got.trail)}`; }).join('\n');
    });
  }

  for (const [id, title, o] of [['json', 'A grammar', { mode: 'json', text: JSON.stringify(GRAMMAR) }], ['script', 'A script', { mode: 'script', text: SCRIPT }]]) {
    add('Grammars', `grammar ${id}`, title, '#/workbench', async () => { const { context } = await buildContext(POOLS); return (await run({ ...o, context, count: 8, seed: 91 })).texts.join('\n'); });
  }
  // the cheat sheet's examples, except the ones that need WordNet or are there because they don't work
  for (const c of CHEATS.filter(x => x.works !== false && !/WordNet|wordtools/i.test(`${x.title} ${x.note}`) && !/@(wordnet|search):/.test(x.pools || ''))) {
    add('Grammars', `cheat ${c.title.toLowerCase()}`, `Cheat sheet: ${c.title}`, '#/workbench', async () => { const { context } = await buildContext(c.pools || ''); return (await run({ mode: c.group === 'Grammar JSON' && c.code.trim().startsWith('{') ? 'json' : 'script', text: c.code, context, count: 10, seed: 91 })).texts.join('\n'); });
  }
  for (const [id, title] of [['letter', 'Same first letter'], ['onset', 'Same stressed consonant'], ['assonance', 'Same vowel']]) {
    add('Alliteration', `phrases ${id}`, title, '#/tools/alliteration/silver', () => { RiTa.randomSeed(92); return buildPhrases({ seed: 'silver', mode: id, pattern: 'jj nn', count: 10 }).phrases.join('\n'); });
  }

  const lines = (sources, options = {}) => { RiTa.randomSeed(93); return each(0, 6, () => { const g = generate(sources, { n: 3, copyLimit: 5, min: 4, max: 12, ...options }); return g ? join(g.tokens) : '(nothing)'; }).join('\n'); };
  const model = async (id, weight = 1) => ({ model: (await openCorpus(id)).model, weight });
  for (const w of ['night', 'love', 'byte']) {
    add('Rhymes', `rhymes ${w}`, `“${w}”, without wordtools`, route('tools', 'rhymes', w), async () => {
      const found = collect(w, null, null, await poetRhymes());
      return Object.entries(found).map(([k, list]) => `${k}: ${list.slice(0, 25).map(x => `${x.word}${x.note ? ` (${x.note})` : ''}`).join(', ') || 'none'}`).join('\n');
    });
  }
  add('New lines from a text', 'lines blake', 'From Blake', '#/corpora/generate/blake', async () => lines([await model('blake')]));
  add('New lines from a text', 'lines mixed', 'Blake and Shakespeare mixed', '#/corpora/generate/blake', async () => lines([await model('blake', 0.5), await model('sonnets', 0.5)], { n: 2, temp: 1.4 }));
  add('New lines from a text', 'lines ending', 'Dickinson, ending on -ing', '#/corpora/generate/dickinson', async () => lines([await model('dickinson')], { until: t => isWord(t) && /ing$/i.test(t) }));
  for (const l of await nameLists()) {
    add('Name forge', `names ${l.id}`, l.name || l.title || l.id, '#/corpora/names', async () => {
      const real = await namesOf(l);
      const sources = [{ model: await modelOf(real, { chars: true }), weight: 1 }];
      const low = real.map(s => s.toLowerCase());
      RiTa.randomSeed(94);
      return each(0, 8, () => generate(sources, { n: 3, min: 4, max: 10, ending: 2, accept: t => { const w = t.join(''); return !low.some(r => r.startsWith(w)) && pronounceability(w).score >= 50; } })?.tokens.join('') || '(nothing)').join('\n');
    });
  }
  return out;
}
