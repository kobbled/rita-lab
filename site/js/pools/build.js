// Pool builder (M9.1): gather words from WordNet, RiTa's lexicon, other lists and typing; filter, prune and save.
import { h, route, toast } from '../lib/dom.js';
import { load, save } from '../lib/store.js';
import { api } from '../lib/api.js';
import { allPools, itemLabel, poolIndex, refreshPools, resolveItem, saveOwn, slug } from '../lib/pools.js';
import { allCommon, explain, isName, isPhrase, wordnetBranch } from '../lib/poolsources.js';
import { PALETTES, soundOf } from '../lib/sound.js';
import { select, textInput } from '../lib/toolkit.js';
import { field } from '../corpora/shared.js';
import { count, nounSelect, posSelect, savedToast, splitWords, useButtons } from './shared.js';

const BLANK = { file: '', title: '', theme: '', pos: 'nn', noun: 'count', items: [], removed: [], common: true, phrases: false, main: false, syl: '', saved: '' };
const HOW = [['wordnet', 'By meaning'], ['search', 'By sound or shape'], ['type', 'Type words'], ['file', 'From a list']];
const PAGE = 400;
const POS_OF = { noun: 'nn', verb: 'vb', adj: 'jj', adv: 'rb' };

export function render([mode = '', arg = ''] = []) {
  let o = { ...BLANK, ...load('pools.build', {}) };
  let how = load('pools.how', 'wordnet');
  let gathered = [], shown = [], limit = PAGE, run = 0, alive = true;
  const snap = () => JSON.stringify([o.title, o.theme, o.pos, o.noun, o.items, o.removed, o.common, o.phrases, o.main, o.syl]);
  const keep = () => save('pools.build', o);
  const dirty = () => (o.items.length || o.title) && snap() !== o.saved;

  // ---------- 1. sources ----------
  const adder = h('div');
  const sources = h('div');

  function addItem(it) {
    if (o.items.some(x => itemLabel(x) === itemLabel(it))) { toast('Already added'); return; }
    o.items.push(it);
    keep();
    gather();
  }

  function wordnetForm() {
    const input = textInput(load('pools.sense', ''), 'A word for the kind of thing', 'A kind of thing: tree, bird, weather, move…');
    const out = h('div');
    const form = h('form', { class: 'row' }, input, h('button', {}, 'Find meanings'));
    const find = async () => {
      const w = input.value.trim().toLowerCase();
      if (!w) return;
      save('pools.sense', w);
      out.replaceChildren(h('p', { class: 'empty' }, 'Looking…'));
      try {
        const { senses } = await api.senses(w);
        if (!senses.length) { out.replaceChildren(h('p', { class: 'empty' }, `WordNet doesn’t have “${w}”. Try a more general word.`)); return; }
        const use = s => {
          if (POS_OF[s.pos] && !o.items.length) o.pos = POS_OF[s.pos];
          addItem({ source: 'wordnet', spec: s.root });
          paintDetails();
        };
        const row = s => h('div', { class: 'sense' }, h('div', { class: 'row', style: 'flex-wrap:nowrap;align-items:flex-start' },
          h('button', { type: 'button', class: 'ghost', 'aria-label': `Add ${s.root}`, onclick: () => use(s) }, 'Add'),
          h('div', {}, h('span', { class: 'pos' }, s.pos), s.definition, h('div', { class: 'small muted' }, `${s.root} · ${s.words.join(', ')} · ${s.narrower ? count(s.narrower, s.pos === 'adj' ? 'similar word' : 'kind') : 'nothing under it'}`))));
        // senses with something under them are the useful ones
        const full = senses.filter(s => s.narrower), bare = senses.filter(s => !s.narrower);
        out.replaceChildren(...full.map(row), bare.length ? h('details', { open: !full.length }, h('summary', {}, `${count(bare.length, 'meaning')} with nothing under ${bare.length === 1 ? 'it' : 'them'}`), bare.map(row)) : '');
      } catch (e) {
        out.replaceChildren(h('p', { class: 'err' }, explain(e)));
      }
    };
    form.addEventListener('submit', e => { e.preventDefault(); find(); });
    return h('div', {}, form, out);
  }

  function searchPanel() {
    const q = { pos: 'nn', stress: '', syl: '', like: '', sound: '', palette: '', ...load('pools.search', {}) };
    const set = k => v => { q[k] = v; save('pools.search', q); };
    const text = (k, label, hint) => { const t = textInput(q[k], label, hint); t.addEventListener('input', () => set(k)(t.value.trim())); return field(label, t); };
    const form = h('form', {},
      h('div', { class: 'fields' },
        field('Part of speech', select([['', 'Any'], ['nn', 'Noun'], ['vb', 'Verb'], ['jj', 'Adjective'], ['rb', 'Adverb']], q.pos, 'Part of speech', set('pos'))),
        field('Syllables', select([['', 'Any'], ...[1, 2, 3, 4].map(n => [n, n])], q.syl, 'Syllables', set('syl'))),
        field('Sound', select([['', 'Any'], ...Object.entries(PALETTES).map(([id, p]) => [id, p.label])], q.palette, 'Sound', set('palette'))),
        text('stress', 'Stress', '10 or DUM da'), text('like', 'Spelling', 'gl* or *ness'), text('sound', 'Contains sounds', 'sh or ow-l')),
      h('button', {}, 'Add search'));
    form.addEventListener('submit', e => {
      e.preventDefault();
      const spec = Object.entries(q).filter(([, v]) => v !== '' && v != null).map(([k, v]) => `${k}=${String(v).replace(/[&,#]/g, '')}`).join('&');
      if (!spec) { toast('Choose at least one thing to search for'); return; }
      addItem({ source: 'search', spec });
    });
    return form;
  }

  function typePanel() {
    const box = h('textarea', { class: 'paste', 'aria-label': 'Words', placeholder: 'One per line, or separated by commas' });
    return h('div', {}, box, h('div', { class: 'row', style: 'margin-top:8px' }, h('button', { type: 'button', onclick: () => {
      const list = splitWords(box.value);
      const have = new Set(o.items.filter(i => i.word).map(i => i.word));
      const fresh = list.filter(w => !have.has(w));
      if (!fresh.length) { toast(list.length ? 'Already added' : 'Type some words first'); return; }
      o.items.push(...fresh.map(word => ({ word })));
      o.removed = o.removed.filter(w => !fresh.includes(w));
      box.value = '';
      keep();
      gather();
    } }, 'Add words')));
  }

  function filePanel() {
    const box = h('div', {}, h('p', { class: 'empty' }, 'Loading…'));
    allPools().then(({ themes, pools }) => {
      const mine = pools.filter(p => p.own && p.file !== o.file);
      const sel = h('select', { 'aria-label': 'List' },
        mine.length ? h('optgroup', { label: 'Yours' }, mine.map(p => h('option', { value: p.file }, p.title))) : null,
        themes.map(t => h('optgroup', { label: t.title }, pools.filter(p => !p.own && p.theme === t.id).map(p => h('option', { value: p.file }, p.title)))));
      box.replaceChildren(h('div', { class: 'row' }, sel, h('button', { type: 'button', onclick: () => sel.value && addItem({ file: sel.value }) }, 'Add list')));
    });
    return box;
  }

  const PANELS = { wordnet: wordnetForm, search: searchPanel, type: typePanel, file: filePanel };
  function paintAdder() {
    adder.replaceChildren(
      h('div', { class: 'segs wrap', role: 'group', 'aria-label': 'Add words' }, HOW.map(([id, label]) =>
        h('button', { type: 'button', class: `seg${id === how ? ' on' : ''}`, 'aria-pressed': String(id === how), onclick: () => { how = id; save('pools.how', id); paintAdder(); } }, label))),
      h('div', { style: 'margin-top:12px' }, PANELS[how]()));
  }

  const depthOf = spec => Number(/&depth=(\d+)/.exec(spec)?.[1]) || 12;
  function paintSources() {
    const typed = o.items.filter(i => i.word);
    const others = o.items.filter(i => !i.word);
    const drop = f => () => { o.items = o.items.filter(i => !f(i)); keep(); gather(); };
    const line = (it, g) => h('div', { class: 'mrow' },
      h('code', {}, itemLabel(it).replace(/&depth=\d+/, '')),
      g?.error ? h('span', { class: 'small err' }, g.error) : h('span', { class: 'small muted' }, g ? `${count(g.words.length)}${g.truncated ? ' (a very big branch: only the nearest 2,000 meanings)' : ''}` : '…'),
      it.source === 'wordnet' ? select([[12, 'Everything under it'], [1, 'Direct kinds only'], [2, '2 steps down'], [3, '3 steps down']], depthOf(it.spec), 'How far down', v => {
        it.spec = it.spec.replace(/&depth=\d+/, '') + (Number(v) === 12 ? '' : `&depth=${v}`);
        keep(); gather();
      }) : null,
      h('button', { type: 'button', class: 'linkish', 'aria-label': `Remove ${itemLabel(it)}`, onclick: drop(x => x === it) }, 'Remove'));
    sources.replaceChildren(...(o.items.length ? [
      ...others.map(it => line(it, gathered.find(g => g.it === it))),
      typed.length ? h('div', { class: 'mrow' }, h('span', {}, 'Typed words'), h('span', { class: 'small muted' }, count(typed.length)), h('button', { type: 'button', class: 'linkish', onclick: drop(x => x.word) }, 'Remove')) : '',
    ] : [h('p', { class: 'empty' }, 'Nothing yet. Add a source above.')]));
  }

  // ---------- 2. gather and filter ----------
  const result = h('section', { class: 'card' });

  /** Words of one source with what the filters need: [{ word, main, free }]. free: skip the filters (you chose it). */
  async function read(it) {
    if (it.source === 'wordnet') {
      const [root] = it.spec.split('&');
      const b = await wordnetBranch(root);
      const depth = depthOf(it.spec);
      return { words: b.words.filter(x => x.depth <= depth && !isName(x.word) && !/\d/.test(x.word)).map(x => ({ word: x.word, main: x.main })), truncated: b.truncated };
    }
    return { words: (await resolveItem(it)).map(word => ({ word, main: true, free: true })) };
  }

  async function gather() {
    const mine = ++run;
    paintSources();
    const next = await Promise.all(o.items.filter(i => !i.word).map(async it => {
      try { return { it, ...await read(it) }; } catch (e) { return { it, words: [], error: e.message }; }
    }));
    if (mine !== run || !alive) return;
    gathered = [...next, { it: null, words: o.items.filter(i => i.word).map(i => ({ word: i.word, main: true, free: true })) }];
    limit = PAGE;
    paintSources();
    paintResult();
  }

  function apply() {
    const all = new Map();
    for (const g of gathered) for (const x of g.words) {
      const had = all.get(x.word);
      all.set(x.word, had ? { word: x.word, main: had.main || x.main, free: had.free || x.free } : x);
    }
    const hidden = { rare: 0, phrases: 0, main: 0, syl: 0 };
    const keepIt = x => {
      if (!x.free) {
        if (!o.phrases && isPhrase(x.word)) { hidden.phrases++; return false; }
        if (o.common && !allCommon(x.word)) { hidden.rare++; return false; }
        if (o.main && !x.main) { hidden.main++; return false; }
      }
      if (o.syl) {
        const n = x.word.split(/[\s-]+/).reduce((t, p) => t + (soundOf(p)?.n || 0), 0);
        if (n > Number(o.syl)) { hidden.syl++; return false; }
      }
      return true;
    };
    const removed = new Set(o.removed);
    const fit = [...all.values()].filter(keepIt).map(x => x.word);
    shown = fit.filter(w => !removed.has(w)).sort((a, b) => a.localeCompare(b));
    return { total: all.size, hidden, cut: fit.filter(w => removed.has(w)) };
  }

  function paintResult() {
    const { total, hidden, cut } = apply();
    const box = (key, label, title) => { const c = h('input', { type: 'checkbox', checked: o[key] }); c.addEventListener('change', () => { o[key] = c.checked; keep(); paintResult(); }); return h('label', { class: 'check', title }, c, label); };
    const why = [[hidden.rare, 'uncommon'], [hidden.phrases, 'phrases'], [hidden.main, 'secondary meanings'], [hidden.syl, 'too long']].filter(([n]) => n).map(([n, t]) => `${n.toLocaleString('en-CA')} ${t}`);
    const chip = w => h('button', { type: 'button', class: 'word cut', title: `Leave out “${w}”`, 'aria-label': `Leave out ${w}`, onclick: () => { o.removed.push(w); keep(); paintResult(); } }, w, h('small', { 'aria-hidden': 'true' }, '✕'));
    result.replaceChildren(
      h('h2', {}, `2. Prune: ${count(shown.length)}`),
      h('div', { class: 'row filters' },
        box('common', 'Common words only', 'Hide words RiTa’s 22,000-word lexicon doesn’t know'),
        box('phrases', 'Include phrases', 'Such as “morning star”'),
        box('main', 'Main meaning only', 'Hide words that usually mean something else, like “crane” for a bird'),
        select([['', 'Any length'], ...[1, 2, 3, 4].map(n => [n, `Up to ${n} syllable${n === 1 ? '' : 's'}`])], o.syl, 'Longest', v => { o.syl = v; keep(); paintResult(); })),
      why.length ? h('p', { class: 'small muted flush' }, `Hidden by these filters: ${why.join(', ')}. Typed words and lists only follow the length filter.`) : '',
      shown.length ? h('div', { class: 'wordlist' }, shown.slice(0, limit).map(chip),
        shown.length > limit ? h('button', { type: 'button', class: 'linkish', onclick: () => { limit += PAGE; paintResult(); } }, `Show more (${(shown.length - limit).toLocaleString('en-CA')} left)`) : null)
        : h('p', { class: 'empty' }, !o.items.length ? 'Words will appear here.' : total ? 'No words get through the filters.' : 'No words found.'),
      cut.length ? h('details', {}, h('summary', {}, `Left out by you (${cut.length})`), h('div', { class: 'wordlist' }, cut.map(w => h('button', { type: 'button', class: 'word dim', 'aria-label': `Put back ${w}`, onclick: () => { o.removed = o.removed.filter(x => x !== w); keep(); paintResult(); } }, w, h('small', { 'aria-hidden': 'true' }, '↩'))))) : '');
    paintStatus();
  }

  // ---------- 3. save ----------
  const details = h('div');
  const status = h('p', { class: 'small muted' });
  const uses = h('div', { class: 'row' });
  function paintStatus() {
    status.textContent = !shown.length ? '' : dirty() || !o.file ? '● Not saved' : `Saved as @${o.file}`;
    status.className = `small ${dirty() || !o.file ? 'warn-text' : 'muted'}`;
    uses.replaceChildren(...(o.file && !dirty() ? useButtons(o.file, o.title, () => shown) : []));
  }
  async function paintDetails() {
    const { themes } = await poolIndex();
    if (!alive) return;
    const name = textInput(o.title, 'Name', 'e.g. Nature: river birds');
    name.addEventListener('input', () => { o.title = name.value; keep(); hint(); paintStatus(); });
    const ref = h('span', { class: 'small muted' });
    const hint = () => { ref.textContent = slug(o.title) ? `Grammars will call it @${slug(o.title)}` : ''; };
    hint();
    details.replaceChildren(
      h('div', { class: 'fields' }, field('Name', name),
        field('Theme', select([['', 'None'], ...themes.map(t => [t.id, t.title])], o.theme, 'Theme', v => { o.theme = v; keep(); paintStatus(); })),
        field('Part of speech', posSelect(o.pos, v => { o.pos = v; keep(); paintDetails(); paintStatus(); })),
        o.pos === 'nn' ? field('With “a” or without', nounSelect(o.noun, v => { o.noun = v; keep(); paintStatus(); })) : null),
      ref);
  }

  const saveBtn = h('button', { type: 'button', onclick: doSave }, 'Save list');
  async function doSave() {
    const title = o.title.trim(), file = slug(title);
    if (!file) { toast('Give the list a name first'); details.querySelector('input')?.focus(); return; }
    if (!shown.length) { toast('The list is empty'); return; }
    // a source that failed to load would quietly save a shorter list
    if (gathered.some(g => g.error) && !confirm('Some sources didn’t load, so their words would be missing. Save anyway?')) return;
    saveBtn.disabled = true;
    try {
      refreshPools();
      const { pools } = await allPools();
      if (file !== o.file && pools.some(p => p.own && p.file === file) && !confirm(`You already have a list called “${file}”. Replace it?`)) return;
      const recipe = { items: o.items, common: o.common, phrases: o.phrases, main: o.main, syl: o.syl };
      const res = await saveOwn({ file, name: title, theme: o.theme, pos: o.pos, noun: o.pos === 'nn' ? o.noun : undefined, words: shown, removed: o.removed, recipe });
      if (res.local || res.server) { o.file = file; o.title = title; o.saved = snap(); keep(); }
      savedToast(res, 'Saved');
      paintStatus();
    } catch (e) { toast(e.message); } finally { saveBtn.disabled = false; }
  }

  function start(next) {
    o = { ...BLANK, items: [], removed: [], ...next };
    keep();
    paintDetails();
    gather();
  }

  async function openSaved(file) {
    const p = (await allPools()).pools.find(x => x.own && x.file === file);
    if (!alive) return;
    if (!p?.doc.recipe) { toast('That list can’t be opened in the builder'); return; }
    if (dirty() && o.file !== file && !confirm('The list in the builder isn’t saved. Discard it?')) return;
    // words added on the list's own page aren't in the recipe, so bring them along as typed words
    start({ ...p.doc.recipe, items: p.doc.recipe.items.map(i => ({ ...i })), file, title: p.title, theme: p.theme, pos: p.pos, noun: p.noun || 'count', removed: [...(p.doc.removed || [])] });
    await gather();
    if (!alive || gathered.some(g => g.error)) return;
    const missing = p.doc.words.filter(w => !shown.includes(w));
    if (missing.length) { o.items.push(...missing.map(word => ({ word }))); await gather(); }
    if (!alive) return;
    o.saved = snap();
    keep();
    paintStatus();
  }

  paintAdder();
  paintDetails();
  if (mode === 'edit') openSaved(arg).then(() => { if (alive) history.replaceState(history.state, '', '#/pools/build'); });
  gather();

  return {
    title: 'Pool builder',
    cleanup: () => { alive = false; },
    el: h('div', {},
      h('h1', {}, 'Pool builder'),
      h('p', { class: 'lede' }, 'Gather words by meaning, sound or hand, take out the ones that don’t fit, and save the list for your grammars.'),
      h('section', { class: 'card' }, h('div', { class: 'row', style: 'justify-content:space-between' }, h('h2', {}, '1. Gather'),
        h('button', { type: 'button', class: 'linkish', onclick: () => { if (!dirty() || confirm('The list in the builder isn’t saved. Start a new one?')) start({}); } }, 'Start a new list')), adder, h('h3', {}, 'Sources'), sources),
      result,
      h('section', { class: 'card' }, h('h2', {}, '3. Save'), details, h('div', { class: 'row', style: 'margin-top:10px' }, saveBtn, status), uses)),
  };
}
