// Lyrics (M10.10): songs with verses, a repeated chorus built on a hook, and a bridge.   #/poems/lyric/<shape>
import { h, route } from '../lib/dom.js';
import { load, save } from '../lib/store.js';
import { nextSeed, seedBar } from '../lib/seed.js';
import { outputPanel } from '../lib/output.js';
import { parseTarget } from '../lib/fit.js';
import { checkGuesses } from '../lib/lookup.js';
import { wordsOf } from '../lib/scan.js';
import { lastWord, textInput } from '../lib/toolkit.js';
import { meaningsOf, rhymesThatMean } from '../lib/meaning.js';
import { soundOf } from '../lib/sound.js';
import { cap, field, linesOf, modePills, options, wordsBox } from './shared.js';
import { loadMode, prepare } from '../gen/engine-poem.js';
import { suggestHooks } from '../gen/hooks.js';
import { HOOK_AT, MOST_LINES, RHYMES, SHAPES, makeSong, readHook } from '../gen/song.js';

const COUNTS = [1, 2, 3, 6];
const DEFAULTS = { shape: 'full', mood: '', rhyme: 'XAXA', hook: '', hookAt: '', verse: '8 6 8 6', chorus: '6 8 6 8', bridge: '7 7 7 7', slant: false, count: 2, words: '', kinds: {}, hookSound: '', hookMeans: '', hookOpen: false };
const TARGETS = { verse: 'Verse lines', chorus: 'Chorus lines', bridge: 'Bridge lines' };
const LETTERS = { V: 'verse', C: 'chorus', P: 'pre-chorus', B: 'bridge' };

/** What's wrong with a target, or '' if it can be used. */
function targetProblem(text) {
  const t = parseTarget(text);
  if (!t) return 'write syllables for each line (8 6 8 6), or a stress grid (x X x X), with | between lines.';
  if (t.length > MOST_LINES) return `${t.length} lines is too many. The most is ${MOST_LINES}.`;
  if (t.some(x => x.n < 4 || x.n > 11)) return 'lines can have 4 to 11 syllables.';
  return '';
}

/**
 * "Suggest hooks": a meaning, and a sound to rhyme with if you like -> hook lines to tap (words from Rhymes that mean).
 * wanted(): { mood, n } for the hooks. onpick(text) runs when one is tapped.
 */
function hookIdeas(writer, set, { wanted, onpick }) {
  const means = textInput(set.hookMeans, 'Hook means something like', 'leaving, regret…');
  const sound = textInput(set.hookSound, 'Hook rhymes with', 'any sound');
  const list = h('div', { class: 'row hooks', role: 'group', 'aria-label': 'Hook ideas' });
  const note = h('p', { class: 'small muted', 'aria-live': 'polite' }, 'Words come from Rhymes that mean. Leave the rhyme empty for any sound.');
  const button = h('button', { type: 'submit' }, 'Suggest');
  let turn = 0;
  let found = null; // the last search, so asking again only makes new lines
  async function suggest() {
    const meanings = meaningsOf(means.value);
    const target = lastWord(sound.value);
    set.hookMeans = means.value.trim();
    set.hookSound = sound.value.trim();
    save('lyrics', set);
    list.replaceChildren();
    if (!meanings.length) { note.textContent = 'Say what the hook should be about, in one to three words.'; return; }
    if (sound.value.trim() && !(target && soundOf(target))) { note.textContent = `Can’t work out how “${sound.value.trim()}” sounds. Try letters only.`; return; }
    const mine = ++turn;
    const key = `${target}|${meanings}`;
    button.textContent = 'Looking…';
    try {
      if (found?.key !== key) {
        const { hits } = await rhymesThatMean(target, meanings);
        await checkGuesses(hits.slice(0, 60).flatMap(x => wordsOf(x.word).map(w => w.text.toLowerCase())));
        if (mine !== turn) return;
        found = { key, hits, asked: 0 };
      }
      const opts = { ...wanted(), seed: ++found.asked };
      let hooks = suggestHooks(writer, found.hits.filter(x => x.score >= 80), opts);
      const loose = !hooks.length;
      if (loose) hooks = suggestHooks(writer, found.hits, opts); // looser slant rhymes, when nothing closer fits
      const words = new Set(hooks.map(x => x.word));
      const about = meanings.join(', ');
      note.textContent = !hooks.length ? `Nothing close to “${about}”${target ? ` rhymes with “${target}”` : ''}. Try a broader meaning${target ? ', another sound, or no sound' : ''}.`
        : `Tap one to use it. ${loose ? `Nothing near “${about}” rhymes closely with “${target}”, so these are looser slant rhymes. ` : words.size < 4 && target ? `Only ${words.size === 1 ? 'one word' : `${words.size} words`} near “${about}” ${words.size === 1 ? 'rhymes' : 'rhyme'} with “${target}”. ` : ''}Suggest again for others.`;
      list.replaceChildren(...hooks.map(x => h('button', { type: 'button', class: 'pill', title: `${x.word}: ${x.why}`, onclick: () => onpick(x.text) }, x.text)));
    } catch (e) {
      if (mine !== turn) return;
      console.warn(e);
      note.textContent = 'Couldn’t look up meanings: that needs wordtools, which isn’t answering. You can still type a hook, or have one written.';
    } finally {
      if (mine === turn) button.textContent = 'Suggest';
    }
  }
  const form = h('form', {}, h('div', { class: 'fields' }, field('About', means), field('Rhymes with', sound)), h('div', { class: 'row' }, button));
  form.addEventListener('submit', e => { e.preventDefault(); suggest(); });
  const box = h('details', { class: 'hookideas', open: !!set.hookOpen }, h('summary', {}, 'Suggest hooks'), form, note, list);
  box.addEventListener('toggle', () => { set.hookOpen = box.open; save('lyrics', set); });
  return { el: box, stop: () => { turn += 1; } };
}

export async function render([shapeId] = []) {
  const set = { ...DEFAULTS, ...load('lyrics', {}) };
  if (shapeId && !Object.hasOwn(SHAPES, shapeId)) return { title: 'Lyrics', el: h('p', {}, `There’s no song shape called “${shapeId}”. `, h('a', { href: '#/poems/lyric' }, 'Lyrics')) };
  const [mode, modes] = await Promise.all([loadMode('lyric'), fetch('generators/poem/index.json').then(r => r.json())]);
  const writer = await prepare(mode);
  const shape = shapeId || (Object.hasOwn(SHAPES, set.shape) ? set.shape : 'full');

  const out = outputPanel({ generator: 'Lyrics', emptyText: 'Press Write.' });
  const pick = (list, value) => h('select', {}, options(list, value));
  const shapeSel = pick(Object.entries(SHAPES).map(([k, s]) => [k, s.title]), shape);
  const moodSel = pick([['', 'Any'], ...mode.vars.mood.values.map(m => [m, cap(m)])], set.mood);
  const rhymeSel = pick(Object.entries(RHYMES), set.rhyme);
  const atSel = pick(Object.entries(HOOK_AT), set.hookAt);
  const countSel = pick(COUNTS.map(n => [n, n]), set.count);
  const slantBox = h('input', { type: 'checkbox' });
  slantBox.checked = !!set.slant;
  const hookInput = textInput(set.hook, 'Hook', 'Leave it empty to have one written', { autocapitalize: 'sentences' });
  hookInput.classList.add('wide');
  const lineInputs = Object.fromEntries(Object.entries(TARGETS).map(([k, label]) => [k, textInput(set[k], label, DEFAULTS[k])]));
  const bridgeField = field(TARGETS.bridge, lineInputs.bridge);
  const about = h('p', { class: 'small muted' });
  const status = h('p', { class: 'small err', 'aria-live': 'polite', hidden: true });
  const own = wordsBox(set, () => write());
  const ideas = hookIdeas(writer, set, {
    wanted: () => {
      const lines = parseTarget(lineInputs.chorus.value) || parseTarget(DEFAULTS.chorus);
      return { mood: moodSel.value, n: lines[atSel.value === 'last' ? lines.length - 1 : 0].n };
    },
    onpick: text => { hookInput.value = text; write(); hookInput.scrollIntoView({ block: 'nearest' }); },
  });

  const paintShape = () => {
    about.textContent = `${cap([...SHAPES[shapeSel.value].parts].map(p => LETTERS[p]).join(', '))}.`;
    bridgeField.hidden = !SHAPES[shapeSel.value].parts.includes('B');
  };
  function keep() {
    Object.assign(set, { shape: shapeSel.value, mood: moodSel.value, rhyme: rhymeSel.value, hook: hookInput.value.trim(), hookAt: atSel.value, slant: slantBox.checked, count: Number(countSel.value) });
    for (const [k, input] of Object.entries(lineInputs)) set[k] = input.value.trim() || DEFAULTS[k];
    own.keep();
    save('lyrics', set);
  }

  let run = 0;
  const button = h('button', { type: 'button', onclick: () => write() }, 'Write');
  async function write() {
    keep();
    const turn = ++run;
    const problem = Object.keys(TARGETS).filter(k => k !== 'bridge' || !bridgeField.hidden).map(k => [k, targetProblem(set[k])]).find(p => p[1]);
    status.hidden = !problem;
    status.textContent = problem ? `${TARGETS[problem[0]]}: ${problem[1]}` : '';
    if (problem) { button.textContent = 'Write'; return; }
    const seed = nextSeed();
    const songs = [];
    button.textContent = 'Writing…';
    try {
      await Promise.all([own.sounds(), checkGuesses(wordsOf(set.hook).map(w => w.text.toLowerCase()))]);
      if (turn !== run) return;
      const hook = readHook(set.hook);
      if (set.hook && !hook) { out.error('That hook has a part with no sound to sing, such as a number or a symbol. Spell it out in words.'); return; }
      const targets = Object.fromEntries(Object.keys(TARGETS).map(k => [k, parseTarget(set[k]) || parseTarget(DEFAULTS[k])]));
      for (let i = 0; i < set.count; i++) {
        await new Promise(r => setTimeout(r)); // let the page repaint
        if (turn !== run) return;
        const s = makeSong(writer, { seed: seed + i, vars: { mood: set.mood }, shape: set.shape, ...targets, rhyme: set.rhyme, hook, hookAt: set.hookAt, slant: set.slant, words: own.words() });
        if (s) songs.push(s);
      }
      if (!songs.length) { out.error('No song fit those lines. Try another seed, or lines of 6 to 8 syllables, which have the most to choose from.'); return; }
      out.show(songs.map(s => s.text), {
        seed, seeds: songs.map(s => s.seed),
        params: { mode: 'lyric', shape: set.shape, ...(set.mood ? { mood: set.mood } : {}), verse: set.verse, chorus: set.chorus, ...(bridgeField.hidden ? {} : { bridge: set.bridge }), rhyme: set.rhyme, ...(set.hook ? { hook: set.hook } : {}), ...(set.hookAt ? { hook_at: set.hookAt } : {}), ...(set.slant ? { slant: 'yes' } : {}), ...own.params() },
        notes: songs.map(s => [...Object.values(s.vars), s.moved ? 'too few rhymes for the hook there, so it starts the chorus' : '', s.slant ? 'has slant rhymes' : '', s.missed.length ? `didn’t fit: ${s.missed.join(', ')}` : '', `seed ${s.seed}`].filter(Boolean).join(' · ')),
        // the chorus is the same each time, so its beats are shown once
        extras: songs.map(s => linesOf({ lines: s.sections.filter((x, i, all) => all.findIndex(y => y.name === x.name) === i).flatMap(x => x.lines) })),
      });
    } catch (e) {
      console.error(e);
      out.error(e.message);
    } finally {
      if (turn === run) button.textContent = 'Write';
    }
  }

  shapeSel.addEventListener('change', () => { history.replaceState(history.state, '', route('poems', 'lyric', shapeSel.value)); paintShape(); write(); });
  for (const el of [moodSel, rhymeSel, atSel, countSel, slantBox, hookInput, ...Object.values(lineInputs)]) el.addEventListener('change', () => write());
  paintShape();

  return {
    title: 'Lyrics',
    cleanup: () => { run += 1; ideas.stop(); },
    mounted: () => write(),
    el: h('div', {},
      h('h1', {}, 'Lyrics'),
      h('p', { class: 'lede' }, mode.note),
      modePills(modes, 'lyric', load('poems', {}).form),
      h('section', { class: 'card' },
        h('div', { class: 'fields' }, field('Shape', shapeSel), field('Mood', moodSel), field('Verse rhymes', rhymeSel), field('How many', countSel)),
        about,
        h('div', { class: 'field', style: 'margin-bottom:10px' }, h('span', {}, 'Hook, the line the chorus is built on'), hookInput),
        ideas.el,
        h('div', { class: 'fields' }, field('The hook', atSel), field(TARGETS.verse, lineInputs.verse), field(TARGETS.chorus, lineInputs.chorus), bridgeField),
        h('p', { class: 'small muted' }, 'Lines are syllables (8 6 8 6) or a stress grid (x X x X | x X x), as in the ', h('a', { href: '#/tools/fitter' }, 'Lyric fitter'), '. Your own hook keeps its own length.'),
        status,
        own.el,
        h('div', { class: 'row', style: 'margin-bottom:10px' }, button, h('label', { class: 'check' }, slantBox, 'Allow slant rhymes')),
        seedBar({ onRun: write }).el),
      writer.problems.length ? h('p', { class: 'warn-text small' }, `Some words didn’t load: ${writer.problems.join('; ')}`) : null,
      out.el),
  };
}
