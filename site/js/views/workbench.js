// Workbench (M5): write, run, debug and save RiScript grammars.
//   Editor: Grammar (JSON rules) or Script mode, with conversion between them
//   Run: ×1–250, unique, sort, trace; seeded; lab transforms (.rhyme() .syn() …) and word pools
//   Tabs: Output · Trace · Rules · Pools · Transforms · Cheat sheet
//   Library: save/open/rename/duplicate/delete, in this browser and on wikipi; import/export JSON
import { h, toast, download, today } from '../lib/dom.js';
import { load, save } from '../lib/store.js';
import { nextSeed, seedBar } from '../lib/seed.js';
import { outputPanel } from '../lib/output.js';
import { run, analyze, jsonToScript, scriptToJson, LabError } from '../lib/riscript.js';
import { LAB_TRANSFORMS, BUILTIN_TRANSFORMS } from '../lib/transforms.js';
import { allPools, buildContext, poolNames, poolVar } from '../lib/pools.js';
import { CHEATS } from '../lib/cheatsheet.js';
import * as lib from '../lib/library.js';

const EXAMPLE = {
  start: '$line1\n$line2',
  line1: '$Det $adj $noun $verb [in | beneath | beyond] the $place',
  line2: '[and | while | as] $pronoun $verb2 of $abstract',
  Det: '[The | A | My]',
  adj: '[pale | restless | golden | hollow]',
  noun: '[moon | river | lantern | sparrow]',
  verb: '[drifts | sleeps | burns | waits]',
  place: '[night | orchard | frozen hills]',
  pronoun: '[I | you | we]',
  verb2: '[dream | sing | speak]',
  abstract: '[distance | silence | a fading light]',
};
const exampleDoc = () => lib.blankDoc({ name: 'Night lines (example)', text: JSON.stringify(EXAMPLE, null, 2) });

const snap = d => JSON.stringify([d.name, d.mode, d.text, d.pools || '', d.notes || '']);
const COUNTS = [1, 5, 10, 20, 50, 100, 250];

function restore() {
  const cur = load('workbench.current', null);
  if (cur?.doc) return cur;
  const legacy = load('workbench.draft', null); // M4 draft
  const doc = legacy ? lib.blankDoc({ name: 'Draft', text: legacy }) : exampleDoc();
  return { doc, saved: legacy ? null : snap(doc) };
}

export function render(args = []) {
  let { doc, saved } = restore();
  const opts = load('workbench.opts', { count: 5, unique: false, sort: 'none', trace: false, tab: 'output' });
  const persist = () => { save('workbench.current', { doc, saved }); paintStatus(); };
  const dirty = () => snap(doc) !== saved;
  let lastSaveInfo = null;

  // ---------- library bar ----------
  const nameInput = h('input', { type: 'text', 'aria-label': 'Grammar name', class: 'name-input', value: doc.name });
  nameInput.addEventListener('input', () => { doc.name = nameInput.value; persist(); });
  const openSel = h('select', { 'aria-label': 'Open a saved grammar' });
  const status = h('span', { class: 'small muted' });
  const fileInput = h('input', { type: 'file', accept: '.json,application/json', hidden: true });

  function paintStatus() {
    if (dirty()) { status.textContent = doc.id ? '● Unsaved changes' : '● Not saved yet'; status.className = 'small warn-text'; return; }
    status.className = 'small muted';
    status.textContent = !doc.id ? 'Example (not saved)' : lastSaveInfo === false ? 'Saved in this browser only (wikipi unreachable)' : 'Saved';
  }

  async function refreshList() {
    const { items, serverOk } = await lib.listGrammars();
    openSel.replaceChildren(
      h('option', { value: '' }, items.length ? `Open… (${items.length} saved)` : 'No saved grammars yet'),
      ...items.map(it => h('option', { value: it.id }, `${it.name}${it.server ? '' : '  · this browser only'}`)),
    );
    openSel.value = '';
    openSel.title = serverOk ? 'Saved grammars on wikipi and in this browser' : 'wikipi unreachable: showing this browser’s grammars';
  }

  const okToLeave = () => !dirty() || confirm(`“${doc.name}” has unsaved changes. Discard them?`);

  function loadDoc(d, { isSaved }) {
    doc = { ...lib.blankDoc(), ...d };
    saved = isSaved ? snap(doc) : null;
    lastSaveInfo = null;
    nameInput.value = doc.name;
    editor.value = doc.text;
    poolsBox.value = doc.pools || '';
    paintMode();
    persist();
    refreshRules();
    refreshPools();
    msg.clear();
  }

  async function doSave(asCopy = false) {
    if (!doc.name.trim()) { toast('Give the grammar a name first'); nameInput.focus(); return; }
    if (asCopy) {
      const name = prompt('Name for the copy:', `${doc.name} (copy)`);
      if (!name) return;
      doc = { ...doc, id: null, name, created: Date.now() };
      nameInput.value = name;
    }
    if (!doc.id) doc.id = lib.newId(doc.name);
    const res = await lib.saveGrammar(doc);
    doc = { ...doc, ...res.doc };
    saved = snap(doc);
    lastSaveInfo = res.server;
    persist();
    toast(res.server ? 'Saved to wikipi and this browser' : 'Saved in this browser (wikipi unreachable)');
    refreshList();
  }

  async function doDelete() {
    if (!doc.id) { toast('This grammar isn’t saved'); return; }
    if (!confirm(`Delete “${doc.name}” from this browser and from wikipi? This can’t be undone (wikipi’s nightly backups keep a copy for 14 days).`)) return;
    const res = await lib.deleteGrammar(doc.id);
    toast(res.server ? 'Deleted' : 'Deleted here; wikipi unreachable, so it may still be there');
    loadDoc({ ...doc, id: null }, { isSaved: false });
    refreshList();
  }

  openSel.addEventListener('change', async () => {
    const id = openSel.value;
    if (!id) return;
    if (!okToLeave()) { openSel.value = ''; return; }
    try { loadDoc(await lib.openGrammar(id), { isSaved: true }); } catch (e) { toast(e.message); }
    refreshList();
  });

  fileInput.addEventListener('change', async () => {
    const f = fileInput.files[0];
    fileInput.value = '';
    if (!f) return;
    try {
      const docs = lib.fromImport(JSON.parse(await f.text()), f.name);
      if (docs.length === 1) {
        if (!okToLeave()) return;
        loadDoc(docs[0], { isSaved: false });
        toast('Imported. Save to keep it');
      } else {
        if (!confirm(`Import ${docs.length} grammars into the library?`)) return;
        let server = true;
        for (const d of docs) { const r = await lib.saveGrammar({ ...d, id: lib.newId(d.name) }); server &&= r.server; }
        toast(`Imported ${docs.length} grammars${server ? '' : ' (this browser only)'}`);
        refreshList();
      }
    } catch (e) { toast(`Import failed: ${e.message}`); }
  });

  const slugName = s => String(s).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'grammar';
  const libraryBar = h('section', { class: 'card libbar' },
    h('div', { class: 'row' },
      nameInput, openSel,
      h('button', { class: 'ghost', type: 'button', onclick: () => { if (okToLeave()) loadDoc(lib.blankDoc({ text: '{\n  "start": ""\n}' }), { isSaved: false }); } }, 'New'),
      h('button', { type: 'button', onclick: () => doSave(false) }, 'Save'),
    ),
    h('div', { class: 'row small', style: 'margin-top:6px' },
      status,
      h('span', { style: 'flex:1' }),
      h('button', { class: 'linkish', type: 'button', onclick: () => doSave(true) }, 'Save a copy'),
      h('button', { class: 'linkish', type: 'button', onclick: doDelete }, 'Delete'),
      h('button', { class: 'linkish', type: 'button', onclick: () => fileInput.click() }, 'Import'),
      h('button', { class: 'linkish', type: 'button', onclick: () => download(`${slugName(doc.name)}.json`, JSON.stringify(lib.tidy({ ...doc, id: undefined }), null, 2), 'application/json') }, 'Export'),
      h('button', { class: 'linkish', type: 'button', onclick: async () => download(`rita-lab-grammars-${today()}.json`, JSON.stringify({ grammars: (await lib.allGrammars()).map(d => lib.tidy({ ...d, id: undefined })) }, null, 2), 'application/json') }, 'Export all'),
      fileInput,
    ),
  );

  // ---------- editor ----------
  const editor = h('textarea', { spellcheck: 'false', 'aria-label': 'Grammar', class: 'editor' });
  editor.value = doc.text;
  const modeBtns = { json: h('button', { type: 'button' }, 'Grammar (JSON)'), script: h('button', { type: 'button' }, 'Script') };
  const modeHelp = h('span', { class: 'small muted' });
  function paintMode() {
    for (const [m, b] of Object.entries(modeBtns)) { b.setAttribute('aria-pressed', String(doc.mode === m)); b.className = doc.mode === m ? 'seg on' : 'seg'; }
    modeHelp.textContent = doc.mode === 'json'
      ? 'A JSON object of rules; expansion starts at "start".'
      : 'RiScript text. Lines like $name=[a | b] define variables; the rest is output.';
  }
  for (const [m, b] of Object.entries(modeBtns)) {
    b.addEventListener('click', () => {
      if (doc.mode === m) return;
      let converted = null;
      try { converted = doc.text.trim() ? (m === 'script' ? jsonToScript(doc.text) : scriptToJson(doc.text)) : ''; } catch (e) {
        if (!confirm(`Couldn’t convert (${e.message}). Switch mode without converting?`)) return;
      }
      if (converted !== null) { doc.text = converted; editor.value = converted; }
      doc.mode = m;
      paintMode(); persist(); refreshRules();
    });
  }
  let rulesTimer;
  editor.addEventListener('input', () => {
    doc.text = editor.value; persist();
    clearTimeout(rulesTimer); rulesTimer = setTimeout(refreshRules, 400);
  });
  editor.addEventListener('keydown', e => {
    if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); runNow(); return; }
    if (e.key === 'Tab' && !e.shiftKey) {
      e.preventDefault();
      editor.setRangeText('  ', editor.selectionStart, editor.selectionEnd, 'end');
      editor.dispatchEvent(new Event('input'));
    }
  });

  const msgEl = h('div', { class: 'msgs' });
  const msg = {
    clear() { msgEl.replaceChildren(); },
    add(kind, text) { msgEl.append(h('div', { class: `msg ${kind}` }, text)); },
  };

  // run controls
  const countSel = h('select', { 'aria-label': 'How many' }, COUNTS.map(n => h('option', { value: n, selected: n === opts.count }, `×${n}`)));
  const uniqueBox = h('input', { type: 'checkbox', checked: opts.unique });
  const sortSel = h('select', { 'aria-label': 'Sort results' },
    [['none', 'In order'], ['short', 'Shortest first'], ['long', 'Longest first'], ['az', 'A–Z']].map(([v, l]) => h('option', { value: v, selected: v === opts.sort }, l)));
  const traceBox = h('input', { type: 'checkbox', checked: opts.trace });
  let activeTab = 'output';
  const saveOpts = () => save('workbench.opts', { count: Number(countSel.value), unique: uniqueBox.checked, sort: sortSel.value, trace: traceBox.checked, tab: activeTab });
  for (const el of [countSel, uniqueBox, sortSel, traceBox]) el.addEventListener('change', saveOpts);
  const expandBtn = h('button', { type: 'button', title: 'Expand (Ctrl+Enter)', 'aria-keyshortcuts': 'Control+Enter', onclick: () => runNow() }, 'Expand');

  const out = outputPanel({ generator: 'workbench', emptyText: 'Press Expand (or Ctrl+Enter) to generate.' });
  const traceHint = 'Tick “Trace” and expand to see how the first result was built.';
  const tracePre = h('pre', { class: 'trace' }, traceHint);

  async function runNow() {
    msg.clear();
    expandBtn.disabled = true;
    expandBtn.textContent = 'Expanding…';
    try {
      const { context, errors: poolErrors } = await buildContext(doc.pools);
      for (const e of poolErrors) msg.add('warn', `Pools: ${e}`);
      const seed = nextSeed();
      const count = Number(countSel.value);
      const res = await run({ mode: doc.mode, text: doc.text, context, count, unique: uniqueBox.checked, sort: sortSel.value, trace: traceBox.checked, seed });
      out.setGenerator(`workbench · ${doc.name}`);
      out.show(res.texts, { seed });
      for (const w of res.warnings) msg.add('warn', w.replace(/^Unresolved symbol\(s\) in/, 'Undefined name(s) in'));
      if (res.unresolved.length) msg.add('warn', `No WordNet match (or wordtools unreachable), left unchanged: ${res.unresolved.slice(0, 8).join(', ')}${res.unresolved.length > 8 ? '…' : ''}`);
      if (uniqueBox.checked && res.texts.length < count) msg.add('info', `Only ${res.texts.length} different results in ${res.attempts} tries: the grammar doesn’t have more variety.`);
      tracePre.textContent = traceBox.checked ? (res.trace.join('\n') || '(no trace output)') : traceHint;
      if (traceBox.checked && activeTab !== 'trace') tabs.trace.btn.classList.add('ping');
    } catch (e) {
      const stage = e instanceof LabError ? e.stage : 'Error';
      msg.add('err', `${stage}: ${e.message}`);
      out.error(`${stage}: ${e.message}`);
    } finally {
      expandBtn.disabled = false;
      expandBtn.textContent = 'Expand';
    }
  }

  const bar = seedBar({ onRun: runNow });
  const editorCard = h('section', { class: 'card' },
    h('div', { class: 'row', style: 'margin-bottom:8px' }, h('div', { class: 'segs', role: 'group', 'aria-label': 'Mode' }, modeBtns.json, modeBtns.script), modeHelp),
    editor,
    msgEl,
    h('div', { class: 'row', style: 'margin-top:8px' },
      expandBtn, countSel,
      h('label', { class: 'check' }, uniqueBox, 'Unique'),
      sortSel,
      h('label', { class: 'check' }, traceBox, 'Trace'),
    ),
    h('div', { style: 'margin-top:10px' }, bar.el),
  );

  // ---------- rules tab ----------
  const rulesBody = h('div');
  function refreshRules() {
    let a;
    try { a = analyze(doc.mode, doc.text, poolNames(doc.pools)); } catch (e) {
      rulesBody.replaceChildren(h('p', { class: 'err' }, `${e.stage || 'Error'}: ${e.message}`));
      return;
    }
    const parts = [];
    if (a.undefined.length) {
      parts.push(h('div', { class: 'msg warn' }, 'Undefined: ', a.undefined.map((u, i) => [i ? ', ' : '', h('code', {}, `$${u.name}`), u.usedBy.length ? ` (in ${u.usedBy.join(', ')})` : ''])));
    }
    if (a.mode === 'json') {
      const unreachable = a.rules.filter(r => !r.reachable && r.name !== 'start');
      if (unreachable.length) parts.push(h('div', { class: 'msg info' }, 'Never used from start: ', unreachable.map((r, i) => [i ? ', ' : '', h('code', {}, r.name)])));
      if (!a.undefined.length && !unreachable.length) parts.push(h('div', { class: 'msg ok' }, `All ${a.rules.length} rules are defined and reachable from start.`));
      const node = n => h('li', {},
        h('code', { class: `k-${n.kind}` }, n.name),
        n.kind !== 'rule' ? h('span', { class: 'tag' }, n.kind) : null,
        n.children.length ? h('ul', {}, n.children.map(node)) : null);
      parts.push(h('h3', {}, 'From start'), h('ul', { class: 'tree' }, node(a.tree)));
    } else {
      parts.push(h('p', { class: 'small muted' }, `Defines: ${a.assigned.map(n => `$${n}`).join(', ') || '—'}`));
      if (!a.undefined.length) parts.push(h('div', { class: 'msg ok' }, 'Every $name used is defined (or is a pool).'));
    }
    rulesBody.replaceChildren(...parts);
  }

  // ---------- pools tab ----------
  const poolsBox = h('textarea', { spellcheck: 'false', class: 'pools', 'aria-label': 'Word pools', placeholder: 'color: crimson, amber, slate\nbird: @birds' });
  poolsBox.value = doc.pools || '';
  const poolInfo = h('div');
  const poolFiles = h('div');
  let poolTimer;
  poolsBox.addEventListener('input', () => { doc.pools = poolsBox.value; persist(); clearTimeout(poolTimer); poolTimer = setTimeout(() => { refreshPools(); refreshRules(); }, 400); });
  async function refreshPools() {
    const { info, errors } = await buildContext(doc.pools);
    poolInfo.replaceChildren(
      ...errors.map(e => h('div', { class: 'msg warn' }, e)),
      info.length ? h('table', { class: 'tx' }, h('tbody', {}, info.map(p => h('tr', {},
        h('td', {}, h('code', {}, `$${p.name}`)), h('td', { class: 'muted' }, `${p.count} words`), h('td', { class: 'small muted' }, `${p.sample.join(', ')}…`))))) : h('p', { class: 'empty' }, 'No pools yet.'),
    );
  }
  /** Add "bird: @birds" to the pools, unless a line already uses that list. */
  function addPool(file) {
    if (new RegExp(`@${file}\\s*(,|#|$)`, 'm').test(poolsBox.value)) { toast(`@${file} is already here`); return; }
    const taken = new Set(poolNames(poolsBox.value));
    let name = poolVar(file);
    for (let i = 2; taken.has(name); i++) name = `${poolVar(file)}${i}`;
    poolsBox.value = `${poolsBox.value.replace(/\s*$/, '')}${poolsBox.value.trim() ? '\n' : ''}${name}: @${file}`;
    poolsBox.dispatchEvent(new Event('input'));
    toast(`Added $${name}`);
  }
  allPools().then(({ themes, pools }) => {
    const group = (title, list, open = false) => (list.length ? h('details', { open }, h('summary', {}, `${title} (${list.length})`),
      h('div', { class: 'chips' }, list.map(p => h('a', { href: '#', title: `Add @${p.file}`, onclick: e => { e.preventDefault(); addPool(p.file); } }, `+ ${p.title}`)))) : '');
    poolFiles.replaceChildren(group('Yours', pools.filter(p => p.own), true), ...themes.map(t => group(t.title, pools.filter(p => !p.own && p.theme === t.id))));
  });
  const poolsTab = h('div', {},
    h('p', { class: 'small muted', style: 'margin-top:0' }, 'Named word lists your grammar can use as ', h('code', {}, '$name'), '. One per line: ', h('code', {}, 'name: word, word'), ' or ', h('code', {}, 'name: @list'), '. Also ', h('code', {}, '@nature:nn'), ' (all of a theme’s nouns), ', h('code', {}, '@wordnet:bird.n.01'), ' and ', h('code', {}, '@search:pos=jj&stress=10'), '. Saved with the grammar.'),
    poolsBox,
    h('h3', {}, 'Lists to add'), poolFiles,
    h('p', { class: 'small muted' }, h('a', { href: '#/pools' }, 'Browse and edit the lists'), ' · ', h('a', { href: '#/pools/build' }, 'Build a new one')),
    h('h3', {}, 'Loaded'), poolInfo,
  );

  // ---------- transforms + cheat sheet tabs ----------
  async function tryCode(code, mode, pools, outEl) {
    outEl.className = 'try muted';
    outEl.textContent = '…';
    try {
      const { context } = await buildContext(pools || '');
      const res = await run({ mode: mode || 'script', text: code, context, count: 3, seed: 1 + Math.floor(Math.random() * 999999) });
      outEl.className = 'try';
      outEl.textContent = res.texts.join('\n');
    } catch (e) {
      outEl.className = 'try err';
      outEl.textContent = e.message.split('\n')[0];
    }
  }
  const tryRow = (code, mode, pools) => {
    const o = h('pre', { class: 'try muted' }, '');
    return { btn: h('button', { class: 'icon', type: 'button', title: 'Try it', onclick: () => tryCode(code, mode, pools, o) }, '▶'), out: o };
  };

  const txRows = [];
  let lastGroup = null;
  for (const t of LAB_TRANSFORMS) {
    if (t.group !== lastGroup) { txRows.push(h('tr', {}, h('th', { colspan: 2 }, t.group))); lastGroup = t.group; }
    const { btn, out: o } = tryRow(t.example);
    txRows.push(h('tr', {}, h('td', {}, h('code', {}, `.${t.name}()`)), h('td', {}, t.does, h('div', {}, h('code', { class: 'small' }, t.example), ' ', btn), o)));
  }
  txRows.push(h('tr', {}, h('th', { colspan: 2 }, 'Built into RiTa')));
  for (const t of BUILTIN_TRANSFORMS) {
    const { btn, out: o } = tryRow(t.example);
    txRows.push(h('tr', {}, h('td', {}, h('code', {}, `.${t.name.split(' ')[0]}()`), t.name.includes('/') ? h('div', { class: 'small muted' }, t.name) : null), h('td', {}, t.does, h('div', {}, h('code', { class: 'small' }, t.example), ' ', btn), o)));
  }
  const transformsTab = h('div', {},
    h('p', { class: 'small muted', style: 'margin-top:0' }, 'Lab transforms act on the last word of their input and keep its capitalisation: ', h('code', {}, '[the dark night].rhyme()'), ' → “the dark flight”. Meter and syllable transforms take a part-of-speech tag or a word. RiTa 4.1.0 transforms can’t take arguments.'),
    h('table', { class: 'tx' }, h('tbody', {}, txRows)),
  );

  const cheatCards = [];
  lastGroup = null;
  for (const c of CHEATS) {
    if (c.group !== lastGroup) { cheatCards.push(h('h3', {}, c.group)); lastGroup = c.group; }
    const { btn, out: o } = tryRow(c.code, c.mode, c.pools);
    cheatCards.push(h('div', { class: `cheat${c.works === false ? ' broken' : ''}` },
      h('div', { class: 'row', style: 'justify-content:space-between' }, h('strong', {}, c.title),
        h('span', {}, btn, h('button', {
          class: 'icon', type: 'button', title: 'Open in the editor as a new grammar',
          onclick: () => {
            if (!okToLeave()) return;
            loadDoc(lib.blankDoc({ name: c.title, mode: c.mode || 'script', text: c.code, pools: c.pools || '' }), { isSaved: false });
            editor.scrollIntoView({ behavior: 'smooth', block: 'center' });
          },
        }, '✎'))),
      h('pre', { class: 'code' }, c.code),
      h('div', { class: 'small muted' }, c.note),
      o,
    ));
  }
  const cheatTab = h('div', {}, h('p', { class: 'small muted', style: 'margin-top:0' }, 'Every example was tested against RiTa 4.1.0. ▶ runs it three times; ✎ opens it in the editor.'), cheatCards);

  // ---------- tabs ----------
  const tabs = {
    output: { label: 'Output', el: out.el },
    trace: { label: 'Trace', el: h('section', { class: 'card' }, tracePre) },
    rules: { label: 'Rules', el: h('section', { class: 'card' }, rulesBody) },
    pools: { label: 'Pools', el: h('section', { class: 'card' }, poolsTab) },
    transforms: { label: 'Transforms', el: h('section', { class: 'card' }, transformsTab) },
    cheats: { label: 'Cheat sheet', el: h('section', { class: 'card' }, cheatTab) },
  };
  const tabBar = h('div', { class: 'tabs', role: 'tablist' });
  for (const [id, t] of Object.entries(tabs)) {
    t.btn = h('button', { type: 'button', role: 'tab', class: 'tab', onclick: () => showTab(id) }, t.label);
    tabBar.append(t.btn);
  }
  const tabBody = h('div');
  function showTab(id) {
    activeTab = id;
    for (const [k, t] of Object.entries(tabs)) { t.btn.classList.toggle('on', k === id); t.btn.setAttribute('aria-selected', String(k === id)); }
    tabs[id].btn.classList.remove('ping');
    tabBody.replaceChildren(tabs[id].el);
    if (id === 'rules') refreshRules();
    saveOpts();
  }

  paintMode();
  paintStatus();
  refreshRules();
  refreshPools();
  refreshList();
  showTab(tabs[opts.tab] ? opts.tab : 'output');

  // #/workbench/open/<id> (from the Library page)
  if (args[0] === 'open' && args[1]) {
    const id = args[1];
    setTimeout(async () => {
      if (doc.id !== id && okToLeave()) {
        try { loadDoc(await lib.openGrammar(id), { isSaved: true }); } catch (e) { toast(e.message); }
      }
      history.replaceState(history.state, '', '#/workbench');
      refreshList();
    });
  }

  // #/workbench/pool/<list> (from the word pool pages)
  if (args[0] === 'pool' && args[1]) {
    setTimeout(() => { addPool(args[1]); showTab('pools'); history.replaceState(history.state, '', '#/workbench'); });
  }

  const beforeUnload = e => { if (dirty() && doc.id) { e.preventDefault(); e.returnValue = ''; } };
  window.addEventListener('beforeunload', beforeUnload);

  return {
    title: 'Workbench',
    el: h('div', {},
      h('h1', {}, 'Workbench'),
      h('p', { class: 'lede' }, 'Write a RiScript grammar, expand it, debug it, save it. Your working copy is kept in this browser between visits.'),
      libraryBar,
      editorCard,
      tabBar,
      tabBody,
    ),
    cleanup: () => window.removeEventListener('beforeunload', beforeUnload),
  };
}
