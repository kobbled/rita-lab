// Stories (M11): linked cards from the premise to the ending. Lock the ones you like, re-roll the rest.
//   #/stories/<structure>/<genre>   a whole story      #/stories/card/<type>/<genre>   several of one kind of card
//   #/stories/voice/<way of speaking>/<name>   how a character talks (voice.js)
// The genre is left out of the address when it's everyday.
import { h, copyWithToast, download, route, toast } from '../lib/dom.js';
import { load, save } from '../lib/store.js';
import { isPinned, nextSeed, seedBar } from '../lib/seed.js';
import { outputPanel } from '../lib/output.js';
import { toMarkdown } from '../lib/markdown.js';
import { isFavourite, toggleFavourite } from '../lib/favourites.js';
import { textInput } from '../lib/toolkit.js';
import { cardText, genres, loadStories, makeStory, storyText } from '../gen/engine-story.js';
import { field, options } from '../poems/shared.js';
import * as voice from './voice.js';

const TONES = [['', 'Any'], ['warm', 'Warm'], ['wry', 'Wry'], ['dark', 'Dark']];
const ENDINGS = [['', 'Any'], ['win', 'They get it'], ['cost', 'They get it, at a price'], ['trade', 'They get something better'], ['lose', 'They lose'], ['open', 'Left open']];
const PRONOUNS = [['', 'Any'], ['she', 'She'], ['he', 'He'], ['they', 'They']];
const EXTRAS = [['scene', 'Scene'], ['dialogue', 'Line of dialogue'], ['twist', 'Plot twist']];
const MOST_EXTRAS = 12;
const COUNTS = [3, 5, 10];
const PLAIN = 'everyday'; // the genre the others are laid over
const DEFAULTS = { genre: PLAIN, structure: 'three-act', picks: {}, tone: '', ending: '', name: '', pronoun: '', seed: 0, seeds: {}, rolls: {}, locks: {}, extras: [], count: 5, from: '' };

const select = (list, value) => h('select', {}, options(list, value));
const without = (o, id) => Object.fromEntries(Object.entries(o).filter(([k]) => k !== id));
const only = (o, ids) => Object.fromEntries(Object.entries(o).filter(([k]) => ids.includes(k)));

/** Links between a whole story and the cards that can be written on their own. */
const pills = (kit, at, set) => h('div', { class: 'row', role: 'group', style: 'margin-bottom:12px', 'aria-label': 'What to write' },
  [['', 'Whole story', address(set.genre, set.structure)], ...Object.entries(kit.cards).filter(([, c]) => c.alone).map(([id, c]) => [id, c.alone === true ? c.title : c.alone, address(set.genre, 'card', id)]), ['voice', 'Voice lines', route('stories', 'voice')]]
    .map(([id, label, href]) => h('a', { class: `pill${id === at ? ' on' : ''}`, 'aria-current': id === at ? 'page' : null, href }, label)));

const address = (genre, ...parts) => route('stories', ...parts, ...(genre === PLAIN ? [] : [genre]));
/** What a card's extra copies are called: scene-1, scene-2... or just ship, when a story can only have one. */
const once = (kit, type) => !!kit.cards[type]?.once;
const typeOf = id => id.replace(/-\d+$/, '');

export async function render(args = []) {
  const all = await genres();
  const set = { ...DEFAULTS, ...load('story', {}) };
  const isGenre = id => all.some(g => g.id === id);
  if (!isGenre(set.genre)) set.genre = PLAIN;
  if (args[0] === 'voice') return voice.render(args.slice(1), { genre: set.genre, links: pills(await loadStories(set.genre), 'voice', set) });
  const lost = what => ({ title: 'Stories', el: h('p', {}, `There’s no ${what}. `, h('a', { href: '#/stories' }, 'Stories')) });
  const asked = args[0] === 'card' ? args[2] : args[1];
  if (asked && !isGenre(asked)) return lost(`genre called “${asked}”`);
  // an address without a genre means everyday; no address at all means the last one used
  const genre = args[0] ? asked || PLAIN : set.genre;
  const kit = await loadStories(genre);
  if (!kit.structures.some(s => s.id === set.structure)) set.structure = DEFAULTS.structure;
  if (args[0] === 'card') return kit.cards[args[1]]?.alone && Object.hasOwn(kit.cards, args[1]) ? oneKind(kit, { ...set, genre }, args[1], all) : lost('such card in this genre');
  if (args[0] && !kit.structures.some(s => s.id === args[0])) return lost(`structure called “${args[0]}”`);
  if (genre !== set.genre) {
    // locked cards are held by facts of the world they came from
    const dropped = Object.keys(set.locks).length;
    Object.assign(set, { genre, locks: {}, seeds: {}, rolls: {}, extras: set.extras.filter(id => kit.cards[typeOf(id)]) });
    if (dropped) toast(`Your ${dropped} locked card${dropped > 1 ? 's belong' : ' belongs'} to another genre, so ${dropped > 1 ? 'they’re' : 'it’s'} unlocked`);
  }
  return wholeStory(kit, set, args[0], all);
}

/** A menu for each thing the genre lets you choose, like the era. onchange() after set.picks is up to date. */
function pickers(kit, set, onchange) {
  return (kit.world.choose || []).map(({ fact, label }) => {
    const list = kit.facts.find(f => f.name === fact).rule;
    const sel = select([['', 'Any'], ...list.map(c => [c.text, c.title])], list.some(c => c.text === set.picks[fact]) ? set.picks[fact] : '');
    sel.addEventListener('change', () => { set.picks = { ...set.picks, [fact]: sel.value }; onchange(); });
    return field(label, sel);
  });
}
/** The genre and what was chosen in it, for the Markdown. */
const genreParams = (kit, set) => ({
  ...(set.genre === PLAIN ? {} : { genre: set.genre }),
  ...Object.fromEntries((kit.world.choose || []).filter(c => set.picks[c.fact]).map(c => [c.fact, set.picks[c.fact]])),
});

function wholeStory(kit, set, wanted, all) {
  const genreSel = select(all.map(g => [g.id, g.title]), set.genre);
  const structureSel = select(kit.structures.map(s => [s.id, s.title]), set.structure);
  const toneSel = select(TONES, set.tone);
  const endingSel = select(ENDINGS, set.ending);
  const nameBox = textInput(set.name, 'Main character’s name', 'Any');
  const pronounSel = select(PRONOUNS, set.pronoun);
  const about = h('p', { class: 'small muted' });
  const news = h('div', { class: 'msgs', 'aria-live': 'polite' });
  const page = h('div', { class: 'story' });
  const go = h('button', { type: 'button', onclick: () => write() });
  let story;

  const make = (state = set) => makeStory(kit, state);
  const cardOf = (s, id) => (id === 'title' ? s.titleCard : s.cards.find(c => c.id === id));

  /** A new story round the locked cards. */
  function write() {
    const held = Object.keys(set.locks);
    const was = story.text;
    set.seed = nextSeed();
    set.seeds = only(set.seeds, held);
    set.rolls = only(set.rolls, held);
    paint();
    if (isPinned() && story.text === was) toast('The seed is pinned, so it’s the same story. Unpin it, or press New seed');
  }

  function setStructure(id) {
    set.structure = id;
    // a locked card that this structure doesn't have can't hold anything
    const ids = ['title', ...make().cards.map(c => c.id)];
    const dropped = Object.keys(set.locks).filter(k => !ids.includes(k)).length;
    set.locks = only(set.locks, ids);
    // and one that it has may now be written from more facts: hold those too
    const now = make();
    for (const k of Object.keys(set.locks)) set.locks[k] = cardOf(now, k).hold;
    if (dropped) toast(`${dropped} locked card${dropped > 1 ? 's aren’t' : ' isn’t'} in this structure`);
  }

  function lock(id) {
    const card = cardOf(story, id);
    if (card.locked) {
      // it stays as it is until it's re-rolled
      set.seeds = { ...set.seeds, [id]: card.hold.seed };
      set.rolls = { ...set.rolls, [id]: card.hold.roll };
      set.locks = without(set.locks, id);
    } else set.locks = { ...set.locks, [id]: card.hold };
    paint(`${id}-lock`);
  }

  function reroll(id) {
    const was = cardText(cardOf(story, id));
    const from = set.rolls[id] || 0;
    for (let n = 1; n <= 12; n++) {
      set.rolls = { ...set.rolls, [id]: from + n };
      if (cardText(cardOf(make(), id)) !== was) return paint(`${id}-roll`);
    }
    set.rolls = { ...set.rolls, [id]: from };
    const card = cardOf(story, id);
    const names = card.from.map(k => cardOf(story, k)?.title).filter(Boolean).map(t => `“${t}”`);
    toast(card.held || !names.length ? 'Locked cards hold all of this one' : `This card comes from ${names.slice(0, 2).join(' and ')}. Re-roll that instead`);
  }

  const buttons = card => [
    h('button', {
      type: 'button', class: `icon${card.locked ? ' locked' : ''}`, id: `${card.id}-lock`, 'aria-pressed': String(card.locked), 'aria-label': `Lock ${card.title}`,
      title: card.locked ? 'Locked: click to let it change' : 'Lock: keep this card as it is', onclick: () => lock(card.id),
    }, card.locked ? '🔒' : '🔓'),
    h('button', { type: 'button', class: 'icon', id: `${card.id}-roll`, disabled: card.locked, 'aria-label': `Re-roll ${card.title}`, title: 'Re-roll this card', onclick: () => reroll(card.id) }, '🎲'),
  ];

  function linesOf(card) {
    const out = [];
    for (const l of card.lines) {
      if (!l.label) { out.push(h('p', { class: 'prose' }, l.text)); continue; }
      if (out[out.length - 1]?.tagName !== 'DL') out.push(h('dl', { class: 'kv' }));
      out[out.length - 1].append(h('dt', {}, l.label), h('dd', {}, l.text));
    }
    return out;
  }

  /** A link to hear them talk, on the cards that say how. */
  const hear = card => {
    const [who, how] = { protagonist: ['hero', 'heroVoice'], antagonist: ['rival', 'rivalVoice'], culprit: ['rival', 'rivalVoice'] }[card.type] || [];
    return who ? h('p', { class: 'small hear' }, h('a', { href: route('stories', 'voice', story.facts[how], story.facts[who]) }, `Hear ${story.facts[who]} talk`)) : null;
  };

  const cardNode = card => h('section', { class: `card${card.locked ? ' kept' : ''}`, 'aria-label': card.title },
    h('div', { class: 'cardhead' }, h('h2', {}, card.title), buttons(card),
      card.extra ? h('button', { type: 'button', class: 'icon', 'aria-label': `Remove ${card.title}`, title: 'Remove this card', onclick: () => { set.extras = set.extras.filter(x => x !== card.id); set.locks = without(set.locks, card.id); paint(); } }, '✕') : null),
    card.note ? h('p', { class: 'small muted cardnote' }, card.note) : null,
    linesOf(card),
    hear(card),
    card.held ? h('p', { class: 'small muted cardnote' }, 'A locked card holds part of this one.') : null);

  /** Draw the story as set, and give the focus back to the button that was pressed. */
  function paint(focus) {
    try { story = make(); } catch (e) {
      // cards locked before a genre was rewritten may not fit it any more
      if (!Object.keys(set.locks).length) throw e;
      Object.assign(set, { locks: {}, seeds: {}, rolls: {} });
      story = make();
      toast('The locked cards were from an older version of this genre, so they’re unlocked');
    }
    save('story', set);
    const structure = story.structure;
    structureSel.value = structure.id;
    const quiet = structure.kind === 'quiet';
    endingSel.disabled = quiet;
    endingSel.title = quiet ? 'Kishōtenketsu has an ending of its own' : '';
    about.textContent = `${all.find(g => g.id === set.genre).about} ${structure.title}: ${structure.about[0].toLowerCase()}${structure.about.slice(1)}`;
    const locked = Object.keys(set.locks).length;
    go.textContent = locked ? 'Re-roll the rest' : 'New story';
    const asked = [...(set.tone && story.kept.includes('tone') ? ['tone'] : []), ...(set.ending && !quiet && story.kept.includes('ending') ? ['ending'] : []),
      ...(kit.world.choose || []).map(c => c.fact).filter(f => set.picks[f] && story.kept.includes(f))];
    news.replaceChildren(...asked.map(k => {
      const by = ['title', ...story.cards.map(c => c.id)].filter(id => set.locks[id]?.facts[k]).map(id => `“${cardOf(story, id).title}”`);
      return h('div', { class: 'msg info' }, `The ${k === 'mode' ? 'kind' : k} can’t change while ${by.join(' and ')} ${by.length > 1 ? 'are' : 'is'} locked.`);
    }));

    const text = story.text = storyText(story);
    const generator = `Story: ${structure.title}${set.genre === PLAIN ? '' : `, ${genreSel.selectedOptions[0].textContent.toLowerCase()}`}`;
    const changed = Object.values(set.rolls).some(Boolean) || Object.values(set.seeds).some(s => s !== set.seed) || locked > 0;
    const params = { ...genreParams(kit, set), structure: structure.id, ...(set.tone ? { tone: set.tone } : {}), ...(set.ending && !quiet ? { ending: set.ending } : {}), ...(set.name.trim() ? { name: set.name.trim() } : {}), ...(set.pronoun ? { pronoun: set.pronoun } : {}), ...(changed ? { note: 'changed card by card, so the seed alone won’t bring it back' } : {}) };
    const markdown = () => toMarkdown([{ text }], { generator, seed: set.seed, params });
    const star = h('button', { type: 'button', class: 'icon' });
    const paintStar = () => {
      const on = isFavourite(text, set.seed);
      star.textContent = on ? '★' : '☆';
      star.classList.toggle('starred', on);
      star.title = on ? 'Remove from favourites' : 'Add to favourites';
      star.setAttribute('aria-label', star.title);
    };
    star.addEventListener('click', () => { toast(toggleFavourite({ text, seed: set.seed, generator }) ? 'Added to favourites' : 'Removed from favourites'); paintStar(); });
    paintStar();

    const nodes = [
      h('div', { class: 'output-head' },
        h('span', { class: 'meta' }, `Seed ${set.seed}${changed ? ', changed since' : ''}${locked ? ` · ${locked} locked` : ''}`),
        h('button', { type: 'button', class: 'ghost', onclick: () => copyWithToast(markdown(), 'Copied as Markdown') }, 'Copy as Markdown'),
        h('button', { type: 'button', class: 'linkish', title: 'Download as Markdown', onclick: () => download(`story-${set.seed}.md`, markdown()) }, '.md'),
        star),
      h('div', { class: `cardhead storytitle${story.titleCard.locked ? ' kept' : ''}` }, h('h2', {}, story.title), buttons(story.titleCard)),
    ];
    let act = '';
    for (const c of story.cards) {
      if (c.act && c.act !== act) nodes.push(h('h3', {}, act = c.act));
      nodes.push(cardNode(c));
    }
    page.replaceChildren(...nodes);
    for (const b of adders) b.el.hidden = once(kit, b.type) && set.extras.includes(b.type);
    if (focus) document.getElementById(focus)?.focus();
  }

  function add(type) {
    if (set.extras.length >= MOST_EXTRAS) { toast(`${MOST_EXTRAS} extra cards is the most`); return; }
    const n = 1 + Math.max(0, ...set.extras.filter(x => typeOf(x) === type).map(x => Number(x.split('-').pop()) || 0));
    set.extras = [...set.extras, once(kit, type) ? type : `${type}-${n}`];
    paint();
    page.lastElementChild.scrollIntoView({ block: 'nearest' });
  }

  const adders = [...EXTRAS, ...(kit.world.extras || []).map(id => [id, kit.cards[id].title])].map(([type, label]) => ({ type, el: h('button', { type: 'button', class: 'ghost', onclick: () => add(type) }, `+ ${label}`) }));

  // the address follows the menus, so a structure and genre can be linked to and Back works
  for (const sel of [structureSel, genreSel]) sel.addEventListener('change', () => { location.hash = address(genreSel.value, structureSel.value); });
  for (const [sel, key] of [[toneSel, 'tone'], [endingSel, 'ending'], [pronounSel, 'pronoun']]) sel.addEventListener('change', () => { set[key] = sel.value; paint(); });
  nameBox.addEventListener('change', () => { set.name = nameBox.value.trim(); paint(); });
  const seeds = seedBar({ onRun: write });

  if (!set.seed) set.seed = nextSeed();
  if (wanted && wanted !== set.structure) setStructure(wanted);
  // name the structure in the address, so Back returns to it
  if (!wanted) history.replaceState(history.state, '', address(set.genre, set.structure));
  paint();

  return {
    title: 'Stories',
    el: h('div', {},
      h('h1', {}, 'Stories'),
      h('p', { class: 'lede' }, 'A story as a set of linked cards, to write from. Lock the ones you like, and re-roll the rest round them.'),
      pills(kit, '', set),
      h('section', { class: 'card' },
        h('div', { class: 'fields' }, field('Genre', genreSel), pickers(kit, set, () => paint()), field('Structure', structureSel), field('Tone', toneSel), field('Ending', endingSel), field('Main character', nameBox), field('Pronoun', pronounSel)),
        about,
        h('div', { class: 'row' }, go, seeds.el), news),
      page,
      h('div', { class: 'row' }, h('span', { class: 'small muted' }, 'Add a card:'), adders.map(b => b.el))),
  };
}

/** Several titles, loglines, characters... each from a story of its own. */
function oneKind(kit, set, type, all) {
  const spec = kit.cards[type];
  const genreSel = select(all.map(g => [g.id, g.title]), set.genre);
  genreSel.addEventListener('change', async () => {
    const other = await loadStories(genreSel.value);
    const has = other.cards[type]?.alone;
    if (!has) toast(`There’s no ${label.toLowerCase()} card in this genre`);
    location.hash = address(genreSel.value, 'card', has ? type : 'premise');
  });
  const label = spec.alone === true ? spec.title : spec.alone;
  const toneSel = select(TONES, set.tone);
  const fromSel = select([['', 'Any'], ...kit.structures.map(s => [s.id, s.title])], set.from);
  const countSel = select(COUNTS.map(n => [n, String(n)]), set.count);
  const out = outputPanel({ generator: `Story card: ${label}` });

  function write() {
    Object.assign(set, { tone: toneSel.value, from: fromSel.value, count: Number(countSel.value) });
    save('story', set);
    const seed = nextSeed();
    const texts = [], seen = new Set();
    // each is the card of story seed, seed + 1...; a repeat is skipped
    for (let n = 0; texts.length < set.count && n < set.count * 8; n++) {
      const at = seed + n;
      const structure = set.from || kit.structures[at % kit.structures.length].id;
      const text = cardText(makeStory(kit, { seed: at, structure, tone: set.tone, picks: set.picks, only: type }).cards[0]);
      if (!seen.has(text)) { seen.add(text); texts.push(text); }
    }
    out.show(texts, { seed, params: { card: type, ...genreParams(kit, set), ...(set.from ? { structure: set.from } : {}), ...(set.tone ? { tone: set.tone } : {}) } });
  }
  for (const sel of [toneSel, fromSel, countSel]) sel.addEventListener('change', write);
  const seeds = seedBar({ onRun: write });
  write();

  return {
    title: `${label} · Stories`,
    el: h('div', {},
      h('h1', {}, 'Stories'),
      h('p', { class: 'lede' }, `One kind of card on its own: ${label.toLowerCase()}. Each comes from a different story.`),
      pills(kit, type, set),
      h('section', { class: 'card' },
        h('div', { class: 'fields' }, field('Genre', genreSel), pickers(kit, set, write), field('Structure', fromSel), field('Tone', toneSel), field('How many', countSel)),
        h('div', { class: 'row' }, h('button', { type: 'button', onclick: write }, 'Write more'), seeds.el)),
      out.el),
  };
}
