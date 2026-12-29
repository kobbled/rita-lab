// Ekphrastic poems (M10.9): poems about a picture you describe.   #/poems/ekphrastic/<form>
// or about an artwork, described in the words of its Wikipedia article on wikipi.   #/poems/ekphrastic/<form>/<article>
import { copyWithToast, h, route } from '../lib/dom.js';
import { api } from '../lib/api.js';
import { load, save } from '../lib/store.js';
import { nextSeed, seedBar } from '../lib/seed.js';
import { outputPanel } from '../lib/output.js';
import { checkGuesses } from '../lib/lookup.js';
import { countWords } from '../lib/render.js';
import { searchForm, textInput } from '../lib/toolkit.js';
import { canWrite, loadForms, loadMode, makePoem, prepare } from '../gen/engine-poem.js';
import { readArtwork } from '../gen/artwork.js';
import { bodyOf, booksNear, lookFor, passagesLike, readYear, sayYear } from '../gen/period.js';
import { fetchBook } from '../corpora/books.js';
import { foundIn, MEDIUMS, readScene, sceneMode, trimScene } from '../gen/scene.js';
import { field, linesOf, modePills, options } from './shared.js';

const COUNTS = [1, 3, 6, 12];
const MOST_WORDS = 300;
const LOOK_IN = 3; // books from the picture's time to look through
const KINDS = { figure: 'Who', doing: 'Doing', thing: 'Things', where: 'Where', event: 'Going on' };
const PRONOUNS = { she: 'she', he: 'he', they: 'they', it: 'it' };
const EXAMPLES = [
  { id: 'letter', title: 'Woman Reading a Letter (Vermeer)', artist: 'Johannes Vermeer', year: '1663', medium: 'painting', text: 'A woman in a blue jacket is reading a letter by the window. Pale light falls on the wall behind her. There is a table with a dark cloth, two empty chairs, and an old map.' },
  { id: 'wheat', title: 'Wheatfield with Crows (Van Gogh)', artist: 'Vincent van Gogh', year: '1890', medium: 'painting', text: 'Black crows are flying over a yellow wheat field under a dark and stormy sky. A red path runs through the field and stops.' },
  { id: 'wave', title: 'The Great Wave (Hokusai)', artist: 'Hokusai', year: '1831', medium: 'painting', text: 'A huge wave is curling over three small boats. White foam hangs in the air like claws. The rowers are bending low, and a tiny mountain waits in the distance.' },
  { id: 'porch', title: 'A photo of a dog (made up)', artist: '', medium: 'photo', text: 'An old dog is sleeping on a wooden porch. Rain is falling on the road, and a red bicycle leans against the fence.' },
  { id: 'statue', title: 'A statue in a park (made up)', artist: '', year: '', medium: 'sculpture', text: 'A young man is leaning on a tree stump and looking away from the sea. His arm is broken. Moss grows on his shoulder, and a pigeon sits on his hand.' },
];
const DEFAULTS = { text: EXAMPLES[0].text, artist: EXAMPLES[0].artist, year: EXAMPLES[0].year, medium: EXAMPLES[0].medium, form: 'free', count: 3, stanzas: 3, slant: false, off: [], pronoun: '', source: null, named: false, dated: false };

const exampleSource = x => (x ? { example: x.id, text: x.text } : null);

/** Is this still the example or article, with a few changes? At least half of its words are there. */
function stillAbout(source, text) {
  const words = s => new Set(s.toLowerCase().match(/\p{L}+/gu) || []);
  const now = words(text);
  const then = [...words(source.text)];
  return then.filter(w => now.has(w)).length >= then.length / 2;
}

export async function render([formId, article] = []) {
  const saved = load('ekphrastic', {});
  const set = { ...DEFAULTS, ...saved };
  // source: what the description started from, { example, text } or { article, text }; named and dated: you typed the artist or the year yourself
  if (saved.source === undefined) set.source = exampleSource(EXAMPLES.find(x => x.id === saved.from) || EXAMPLES.find(x => x.text === set.text));
  if (saved.named === undefined) set.named = saved.from === '' && !!saved.artist;
  // saved before pictures had years
  if (saved.source !== undefined && saved.year === undefined) set.year = EXAMPLES.find(x => x.id === set.source?.example)?.year || '';
  delete set.from;
  const [{ forms }, modes, mode, gallery, { books }] = await Promise.all([loadForms(), fetch('generators/poem/index.json').then(r => r.json()), loadMode('ekphrastic'), fetch('generators/poem/gallery.json').then(r => r.json()), fetch('generators/poem/period.json').then(r => r.json()).catch(() => ({ books: [] }))]);
  const writable = forms.filter(f => canWrite(mode, f));
  const pick = x => writable.find(f => f.id === x);
  if (formId && !forms.some(f => f.id === formId)) return { title: 'Ekphrastic poems', el: h('p', {}, `There’s no form called “${formId}”. `, h('a', { href: '#/poems/ekphrastic' }, 'Ekphrastic poems')) };
  let form = pick(formId) || pick(set.form) || writable[0];

  const out = outputPanel({ generator: 'Ekphrastic', emptyText: 'Press Write.' });
  const box = h('textarea', { class: 'paste', placeholder: 'A girl in a blue dress is reading a letter by the window…' });
  box.value = set.text;
  // examples by id, artworks by "wiki:" and the article's title
  const startSel = h('select', {}, options([['', 'My own']]),
    h('optgroup', { label: 'Examples' }, options(EXAMPLES.map(x => [x.id, x.title]))),
    gallery.map(g => h('optgroup', { label: g.group }, options(g.articles.map(a => [`wiki:${a}`, a.replace(/ \([^()]*\)$/, '')])))));
  const other = h('option', { hidden: true }); // an artwork you looked up that isn't in the list
  startSel.append(other);
  const lookInput = textInput('', 'Artwork', 'The Hay Wain, Bedroom in Arles…');
  const lookForm = searchForm([lookInput], 'Look it up', () => { if (lookInput.value.trim()) look(lookInput.value.trim()); });
  const looked = h('div', { 'aria-live': 'polite' });
  const credit = h('p', { class: 'small muted' });
  const mediumSel = h('select', {}, options(Object.entries(MEDIUMS).map(([k, m]) => [k, m.title]), set.medium));
  const artistInput = textInput(set.artist, 'Artist', 'if you know');
  const yearInput = textInput(set.year, 'Made in', '1665, 130 BC');
  const formSel = h('select', {}, options(writable.map(f => [f.id, f.title]), form.id));
  const countSel = h('select', {}, options(COUNTS.map(n => [n, n]), set.count));
  const stanzaSel = h('select', {});
  const slantBox = h('input', { type: 'checkbox' });
  slantBox.checked = !!set.slant;
  const slantField = h('label', { class: 'check' }, slantBox, 'Allow slant rhymes');
  const stanzaField = field('Stanzas', stanzaSel);
  const about = h('p', { class: 'small muted' });
  const found = h('div', { class: 'found', role: 'group', 'aria-label': 'What it found' });
  const status = h('p', { class: 'small muted', 'aria-live': 'polite', hidden: true });
  const stanzas = () => (form.stanzas ? Math.min(form.stanzas, set.stanzas) : 1);

  const address = () => route('poems', 'ekphrastic', form.id, ...(set.source?.article ? [set.source.article] : []));
  /** Show where the description came from: in the list, the credit and the address. */
  function paintSource() {
    const title = set.source?.article;
    if (title && ![...startSel.options].some(o => o !== other && o.value === `wiki:${title}`)) {
      other.value = `wiki:${title}`;
      other.textContent = title;
      other.hidden = false;
    }
    startSel.value = title ? `wiki:${title}` : EXAMPLES.find(x => x.text === set.text)?.id || '';
    credit.hidden = !title;
    credit.textContent = title ? `Sentences from “${title}” on Wikipedia, trimmed (CC BY-SA 4.0). Change them as you like.` : '';
  }

  let scene = null; // as read
  function readBox() {
    set.text = box.value.trim();
    scene = countWords(set.text) <= MOST_WORDS ? readScene(set.text, { not: artistInput.value }) : null;
    const ids = scene ? foundIn(scene).map(f => f.id) : [];
    set.off = set.off.filter(id => ids.includes(id));
    paintFound();
    paintSource();
  }
  /** Everything the poems will use. Tap one to leave it out. */
  function paintFound() {
    const all = scene ? foundIn(scene) : [];
    found.hidden = !all.length;
    found.replaceChildren(...Object.entries(KINDS).map(([kind, title]) => {
      const list = all.filter(f => f.kind === kind);
      if (!list.length) return null;
      const off = id => set.off.includes(id);
      const chips = list.map(f => h('button', {
        type: 'button', class: `pill${off(f.id) ? '' : ' on'}`, 'aria-pressed': String(!off(f.id)), 'data-id': f.id, title: off(f.id) ? 'Left out. Press to use it' : 'Used. Press to leave it out',
        onclick: () => {
          set.off = off(f.id) ? set.off.filter(x => x !== f.id) : [...set.off, f.id];
          paintFound();
          found.querySelector(`[data-id="${CSS.escape(f.id)}"]`)?.focus();
          write();
        },
      }, f.text));
      if (kind === 'figure') {
        const sel = h('select', { 'aria-label': `What to call ${list[0].text}` }, options(Object.entries(PRONOUNS), set.pronoun || scene.figure.pronoun));
        sel.addEventListener('change', () => { set.pronoun = sel.value === scene.figure.pronoun ? '' : sel.value; write(); });
        chips.push(sel);
      }
      return h('div', { class: 'row small' }, h('span', { class: 'muted' }, title), ...chips);
    }).filter(Boolean));
  }

  function keep() {
    Object.assign(set, { artist: artistInput.value.trim(), year: yearInput.value.trim(), medium: mediumSel.value, form: form.id, count: Number(countSel.value), slant: slantBox.checked });
    if (form.stanzas) set.stanzas = Number(stanzaSel.value);
    save('ekphrastic', set);
  }
  function paintForm() {
    about.textContent = `${form.title}: ${form.about}.`;
    stanzaField.hidden = !form.stanzas;
    slantField.hidden = !form.scheme;
    stanzaSel.replaceChildren(...options(Array.from({ length: form.stanzas || 1 }, (_, i) => [i + 1, i + 1]), stanzas()));
  }

  // ---------- something to read from the picture's own time ----------

  const beside = h('section', { class: 'card', hidden: true, 'aria-live': 'polite' });
  const besideHead = () => h('h2', {}, 'From the same time');
  let period = { key: '' }; // the books near the year, which one is open, its passages and which is shown
  let turnRead = 0;
  /** A book's passages like the picture. They're kept, but not the book: some are 3 MB. */
  async function passagesOf(p, b) {
    if (!p.lists.has(b.id)) {
      const { text, verse } = await fetchBook(b.id, b.title);
      p.lists.set(b.id, { verse, list: passagesLike(bodyOf(text, { ...b, verse }), p.look, { verse }) });
    }
    return p.lists.get(b.id);
  }
  /** Find a passage for the picture as it is now. The same picture keeps the one it has. */
  async function readBeside() {
    const year = readYear(set.year);
    const look = scene && year !== null ? lookFor(foundIn(scene).filter(f => !set.off.includes(f.id))) : new Set();
    const key = look.size ? `${year} ${[...look].sort().join(' ')}` : '';
    if (key === period.key) return;
    const turn = ++turnRead;
    const p = period = { key, year, look, near: key && books.length ? booksNear(books, year) : [], lists: new Map(), at: 0, shown: 0 };
    beside.hidden = !p.near.length;
    if (!p.near.length) return;
    // look through the nearest few, and start with the one that has most in common with the picture
    const first = p.near.slice(0, LOOK_IN);
    let failed = null;
    for (const b of first) {
      beside.replaceChildren(besideHead(), h('p', { class: 'small muted' }, `Looking in ${b.title}…`));
      try { await passagesOf(p, b); } catch (e) { failed = e; break; }
      if (turn !== turnRead) return;
    }
    if (turn !== turnRead) return;
    const most = b => p.lists.get(b.id)?.list[0]?.has.length || 0;
    p.near = [...first.sort((a, b) => most(b) - most(a) || a.gap - b.gap), ...p.near.slice(LOOK_IN)];
    if (failed && !most(p.near[0])) { sorry(failed); return; }
    openBook(0);
  }
  function sorry(e) {
    period.key = ''; // ask again next time
    beside.replaceChildren(besideHead(), h('p', { class: 'small muted' }, `No passage this time. ${e.message}`));
  }
  /** Open the nth of the books near the year. One with nothing like the picture is passed over. */
  async function openBook(n, tries = 1) {
    const turn = ++turnRead, p = period, at = n % p.near.length;
    try {
      const { list, verse } = await passagesOf(p, p.near[at]);
      if (turn !== turnRead) return;
      if (list.length) { Object.assign(p, { at, list, verse, shown: 0 }); paintBeside(); }
      else if (tries < p.near.length) await openBook(n + 1, tries + 1);
      else beside.replaceChildren(besideHead(), h('p', { class: 'small muted' }, 'Nothing in the books of that time is much like this picture.'));
    } catch (e) { if (turn === turnRead) sorry(e); }
  }
  function paintBeside(focus) {
    const { near, at, list, shown, year, verse } = period;
    const b = near[at], passage = list[shown];
    const by = `${b.title}, ${b.author}, ${sayYear(b.year)}`;
    const gap = b.year - year;
    const when = !gap ? 'the same year' : `${Math.abs(gap)} year${Math.abs(gap) === 1 ? '' : 's'} ${gap < 0 ? 'before' : 'after'} the picture`;
    const act = (id, label, title, go) => h('button', { type: 'button', class: 'linkish', 'data-act': id, title, onclick: go }, label);
    beside.replaceChildren(
      h('h2', {}, Math.abs(gap) > 25 ? 'From the nearest time on the shelf' : 'From the same time'),
      h('blockquote', { class: `beside${verse ? ' verse' : ''}` }, passage.text),
      h('p', { class: 'small muted' }, `${by} (${when}). It mentions: ${passage.has.join(', ')}.`),
      h('div', { class: 'row small' },
        list.length > 1 ? act('passage', 'Another passage', `One of ${list.length} from this book`, () => { period.shown = (shown + 1) % list.length; paintBeside('passage'); }) : null,
        near.length > 1 ? act('book', 'Another book', near.map(x => `${x.title} (${sayYear(x.year)})`).join(', '), async () => { await openBook(at + 1); beside.querySelector('[data-act="book"]')?.focus({ preventScroll: true }); }) : null,
        act('copy', 'Copy', '', () => copyWithToast(`${passage.text}\n— ${by}`, 'Copied the passage')),
        h('a', { href: route('poems', 'erasure', `pg-${b.id}`) }, 'Make an erasure from this book')));
    if (focus) beside.querySelector(`[data-act="${focus}"]`)?.focus({ preventScroll: true });
  }

  let run = 0;
  const button = h('button', { type: 'button', onclick: () => write() }, 'Write');
  async function write() {
    keep();
    readBeside();
    const turn = ++run;
    status.hidden = true;
    const n = countWords(set.text);
    if (!n) { out.error(set.source?.article ? 'Describe it in the box above, or pick another artwork.' : 'Describe a picture in the box above, or pick one from the list.'); return; }
    if (n > MOST_WORDS) { out.error(`That’s ${n} words. The most that fits is ${MOST_WORDS}, so keep the part you’d point at first.`); return; }
    const seed = nextSeed();
    const poems = [];
    button.textContent = 'Writing…';
    try {
      const using = trimScene(scene, set.off, set.pronoun);
      const things = using.one.length + using.many.length;
      // names and rare words: ask CMUdict how they sound, if wordtools is there
      await checkGuesses([...new Set(`${set.text} ${set.artist}`.toLowerCase().match(/[a-z']+/g) || [])]);
      const writer = await prepare(sceneMode(mode, using, set));
      if (turn !== run) return;
      if (things < 3) {
        status.textContent = `${things ? 'There isn’t much here to write from' : 'No things turned up in that'}, so the poems lean on the lab’s own words. Say what’s in the picture, where, and what’s happening.`;
        status.hidden = false;
      }
      for (let i = 0; i < set.count; i++) {
        await new Promise(r => setTimeout(r)); // let the page repaint
        if (turn !== run) return;
        const p = makePoem(writer, form, { seed: seed + i, stanzas: stanzas(), slant: set.slant });
        if (p) poems.push(p);
      }
      out.setGenerator(`Ekphrastic: ${form.title}`);
      if (!poems.length) { out.error('No poem fit this form. Try another seed or form, or describe a little more.'); return; }
      out.show(poems.map(p => p.text), {
        seed, seeds: poems.map(p => p.seed),
        params: { mode: 'ekphrastic', form: form.id, ...(set.source?.article ? { article: `“${set.source.article}”, Wikipedia, CC BY-SA 4.0` } : {}), picture: set.text.replace(/\s+/g, ' '), medium: set.medium, ...(set.artist ? { artist: set.artist } : {}), ...(set.year ? { year: set.year } : {}), ...(stanzas() > 1 ? { stanzas: stanzas() } : {}), ...(form.scheme && set.slant ? { slant: 'yes' } : {}), ...(set.off.length ? { 'left out': set.off.map(x => x.split(':')[1]).join(', ') } : {}), ...(using.figure && set.pronoun ? { pronoun: set.pronoun } : {}) },
        notes: poems.map(p => [p.slant ? 'has slant rhymes' : '', `seed ${p.seed}`].filter(Boolean).join(' · ')),
        extras: poems.map(linesOf),
      });
    } catch (e) {
      console.error(e);
      out.error(e.message);
    } finally {
      if (turn === run) button.textContent = 'Write';
    }
  }

  /** Put a new description in the box, from an example, an article or (null) nowhere. */
  function start(source, { artist = '', medium = '', year = '' } = {}) {
    box.value = source?.text || '';
    artistInput.value = artist;
    yearInput.value = typeof year === 'number' ? sayYear(year) : year || '';
    if (medium) mediumSel.value = medium;
    Object.assign(set, { off: [], pronoun: '', named: false, dated: false, source });
    readBox();
    history.replaceState(history.state, '', address());
  }

  let turnOf = 0; // lookups: only the last one asked for counts
  /** Read an artwork's article and describe the picture in its words. */
  async function look(title, tried = []) {
    const turn = ++turnOf;
    const say = (kind, text, choices = []) => looked.replaceChildren(h('div', { class: `msg ${kind}` }, text),
      choices.length ? h('div', { class: 'row', style: 'margin-top:6px' }, choices.slice(0, 16).map(x => h('button', { type: 'button', class: 'pill', onclick: () => { lookInput.value = x; look(x); } }, x))) : '');
    say('info', `Looking up “${title}”. The first look at an article can take up to a minute.`);
    const giveUp = (...args) => { say(...args); paintSource(); };
    try {
      const r = await api.wiki(title);
      if (turn !== turnOf) return;
      if (!r.found) {
        const near = (r.suggestions || []).filter(x => x !== title);
        const same = near.find(x => x.toLowerCase() === title.toLowerCase());
        if (same && !tried.includes(same)) { look(same, [...tried, title]); return; }
        giveUp('warn', near.length ? `There’s no article called “${title}”. Did you mean:` : `There’s no article called “${title}”. Check the spelling, or describe the picture yourself.`, near);
        return;
      }
      const art = r.disambiguation ? { art: false } : readArtwork(r);
      if (!art.art) {
        // "The Hay Wain" is the painting, but "Automat" is a restaurant
        const next = `${title.replace(/ \([^()]*\)$/, '')} (painting)`;
        if (!tried.length && next !== title) {
          const p = await api.wiki(next);
          if (turn !== turnOf) return;
          if (p.found && !p.disambiguation && readArtwork(p).art) { look(next, [title]); return; }
        }
        giveUp('warn', r.disambiguation ? `“${title}” could mean several things:` : `“${r.title}” doesn’t seem to be about a picture or a statue. Try the title with the artist’s name, like “The Kiss (Klimt)”.`, r.disambiguation ? r.options : []);
        return;
      }
      start({ article: r.title, text: art.description }, art);
      const n = countWords(art.description);
      if (n < 25) say('info', n ? `The article on “${r.title}” says little about what the picture looks like. Add what you can see.` : `The article on “${r.title}” doesn’t say what the picture looks like. Describe it in the box, and the rest is filled in.`);
      else looked.replaceChildren();
      write();
    } catch (e) {
      if (turn !== turnOf) return;
      giveUp('warn', e instanceof TypeError || /timed out|HTTP 5/.test(e.message) ? 'Wikipedia lives on wikipi, which didn’t answer. You can still use the examples or describe a picture yourself.' : e.message);
    }
  }

  startSel.addEventListener('change', () => {
    const value = startSel.value;
    if (value.startsWith('wiki:')) { look(value.slice(5)); return; }
    turnOf += 1;
    looked.replaceChildren();
    const x = EXAMPLES.find(e => e.id === value);
    start(exampleSource(x), x);
    if (x) write(); else { run += 1; keep(); box.focus(); }
  });
  box.addEventListener('change', () => {
    turnOf += 1; // a lookup that's still running mustn't overwrite what you typed
    looked.replaceChildren();
    // your own picture now: not by the example's artist, unless you named them
    if (set.source?.text && box.value.trim() && !stillAbout(set.source, box.value)) {
      if (!set.named) artistInput.value = '';
      if (!set.dated) yearInput.value = '';
      set.source = null;
      history.replaceState(history.state, '', address());
    }
    const was = scene?.figure?.head;
    readBox();
    if (scene?.figure?.head !== was) set.pronoun = ''; // someone else now
    paintFound();
    write();
  });
  formSel.addEventListener('change', () => {
    form = pick(formSel.value);
    history.replaceState(history.state, '', address());
    paintForm();
    write();
  });
  artistInput.addEventListener('change', () => { set.named = !!artistInput.value.trim(); readBox(); }); // you've named the artist, so it stays
  yearInput.addEventListener('change', () => { set.dated = !!yearInput.value.trim(); });
  for (const el of [mediumSel, yearInput, artistInput, countSel, stanzaSel, slantBox]) el.addEventListener('change', () => write());
  paintForm();
  readBox();

  return {
    title: `Ekphrastic: ${form.title}`,
    cleanup: () => { run += 1; turnOf += 1; turnRead += 1; },
    mounted: () => {
      if (article && article !== set.source?.article) { look(article); return; }
      history.replaceState(history.state, '', address());
      write();
    },
    el: h('div', {},
      h('h1', {}, 'Ekphrastic poems'),
      h('p', { class: 'lede' }, mode.note),
      modePills(modes, 'ekphrastic', form.id),
      h('section', { class: 'card' },
        h('div', { class: 'fields' }, field('Start from', startSel), field('It’s a', mediumSel), field('Artist', artistInput), field('Made in', yearInput)),
        h('div', { class: 'field', style: 'margin-bottom:10px' }, h('span', {}, 'Or look up any artwork on Wikipedia'), lookForm, looked),
        h('label', { class: 'field', style: 'margin-bottom:10px' }, h('span', {}, 'What’s in the picture? A few plain sentences work best'), box),
        credit, found, status,
        h('div', { class: 'fields' }, field('Form', formSel), stanzaField, field('How many', countSel)),
        about,
        h('div', { class: 'row', style: 'margin-bottom:10px' }, button, slantField),
        seedBar({ onRun: write }).el),
      out.el, beside),
  };
}
