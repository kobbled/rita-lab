// Texts (M8.1, M8.6, M14.2): add a source by pasting, from a file, from Wikipedia or from Project Gutenberg, and see what's in it.
import { h, route, toast } from '../lib/dom.js';
import { api } from '../lib/api.js';
import { db } from '../lib/db.js';
import { load, save } from '../lib/store.js';
import { GROUPS, addCorpus, deleteCorpus, listCorpora, openCorpus, setCurrent, updateCorpus } from '../lib/corpora.js';
import { join, stats } from '../lib/markov.js';
import { plural, select, textInput } from '../lib/toolkit.js';
import { busy, count, wantedId } from './shared.js';

const UNITS = [['', 'Work it out'], ['lines', 'Verse: line by line'], ['sentences', 'Prose: sentence by sentence']];

/** An error from wikipi, in plain words. */
const plain = (e, what) => (/HTTP 404/.test(e.message) ? new Error(`wordtools on wikipi is an older version without ${what}.`)
  : e instanceof TypeError || /timed out|HTTP 50[234]/.test(e.message) ? new Error('wikipi didn’t answer. Check you’re on the home network, then try again.') : e);

/** "Frankenstein; Or, The Modern Prometheus" -> "Frankenstein": old titles can fill a page. */
const short = title => (title.length <= 60 ? title : title.split(/[;:]|, or,? /i)[0].slice(0, 60).trim());
/** "E. M. (Edward Morgan) Forster" -> "E. M. Forster" */
const byline = author => author.replace(/\s*\([^)]*\)/g, '');

/** Project Gutenberg: search 60,000 books on wikipi and add one. */
function books(add, msg) {
  const PAGE = 20;
  const q = textInput('', 'Book', 'Blake, Frankenstein, sea shanties…');
  const where = h('select', { 'aria-label': 'Look in' }, h('option', { value: 'q' }, 'Titles and authors'), h('option', { value: 'subject' }, 'Inside the books'));
  const button = h('button', {}, 'Search');
  const list = h('div', {});
  const say = (kind, text) => msg.replaceChildren(h('div', { class: `msg ${kind}` }, text));
  let run = 0;

  async function search(by, offset = 0) {
    const mine = ++run;
    button.disabled = true;
    say('info', by.subject ? 'Looking inside the books on wikipi. This can take up to a minute.' : 'Searching…');
    try {
      const r = await api.books(by, PAGE, offset);
      if (mine !== run) return;
      msg.replaceChildren();
      const rows = r.books.map(b => h('li', { class: 'book' },
        h('div', {}, h('div', {}, b.title), h('button', { type: 'button', class: 'linkish', 'aria-label': `More by ${byline(b.author)}`, onclick: () => { where.value = 'q'; q.value = byline(b.author); search({ author: b.author }); } }, byline(b.author)), h('span', { class: 'small muted' }, ` no. ${b.id}`)),
        h('button', { type: 'button', class: 'ghost', 'aria-label': `Add ${short(b.title)}`, onclick: e => take(b, e.currentTarget) }, 'Add')));
      if (!offset) {
        list.replaceChildren(h('p', { class: 'small muted', role: 'status' }, r.total ? `${count(r.total)} ${r.total === 1 ? 'book' : 'books'}${by.subject ? ', best match first' : ', most read first'}` : 'No books like that.'
          + (by.subject ? '' : ' “Inside the books” looks at what they say.')), h('ul', { class: 'books' }, rows));
      } else {
        list.querySelector('ul').append(...rows);
        rows[0]?.querySelector('button').focus();
      }
      list.querySelector('.more')?.remove();
      const seen = offset + r.books.length;
      if (seen < r.total) list.append(h('button', { type: 'button', class: 'linkish more', onclick: () => search(by, seen) }, `More (${count(r.total - seen)} left)`));
    } catch (e) { if (mine === run) msg.replaceChildren(h('div', { class: 'msg err' }, plain(e, 'Project Gutenberg').message)); }
    finally { if (mine === run) button.disabled = false; }
  }

  async function take(b, btn) {
    btn.disabled = true;
    say('info', `Fetching “${short(b.title)}” from wikipi…`);
    try {
      const r = await api.book(b.id);
      if (!r.found || r.words < 50) throw new Error(`“${short(b.title)}” has no text to read here.`);
      await add({ name: `${short(r.title)} (${byline(r.author)})`, text: r.text, unit: r.verse ? 'lines' : 'sentences',
        note: `“${r.title}” by ${r.author}, from Project Gutenberg (book ${r.id}). ${r.rights} Headings, notes and the licence are left out.${r.truncated ? ' Cut short because it’s very long.' : ''}` }, true);
      msg.replaceChildren();
    } catch (e) { msg.replaceChildren(h('div', { class: 'msg err' }, plain(e, 'Project Gutenberg').message)); }
    finally { btn.disabled = false; }
  }

  return h('div', {}, h('form', { class: 'row', onsubmit: e => { e.preventDefault(); if (/[\p{L}\p{N}]/u.test(q.value)) search({ [where.value]: q.value.trim() }); else say('warn', 'Type a title, an author or a subject.'); } }, q, where, button), list);
}

export function render([arg] = []) {
  const list = h('section', { class: 'card' });
  const detail = h('section', { class: 'card' }, busy('Reading…'));
  const adder = h('section', { class: 'card' });
  let current = null;
  let gone = false;

  async function refresh(id) {
    const all = await listCorpora({ authors: true });
    if (gone) return;
    current = all.find(c => c.id === id) || all[0];
    if (current) setCurrent(current.id);
    list.replaceChildren(h('h2', {}, 'Your sources'), ...Object.entries(GROUPS).map(([g, label]) => {
      const some = all.filter(c => c.group === g);
      return some.length ? [h('h3', {}, label), h('div', { class: 'row' }, some.map(c =>
        h('button', { type: 'button', class: `pill${c === current ? ' on' : ''}`, 'aria-pressed': String(c === current), onclick: () => refresh(c.id) }, c.name)))] : [];
    }).flat());
    if (!await db.persistent()) list.append(h('p', { class: 'small warn-text' }, 'This browser won’t store texts, so ones you add are lost when you reload.'));
    show();
  }

  async function show() {
    const mine = current;
    if (!mine) { detail.replaceChildren(busy('Add a text to begin.')); return; }
    detail.replaceChildren(h('h2', {}, mine.name), busy('Reading…'));
    let c;
    try { c = await openCorpus(mine.id); } catch (e) { detail.replaceChildren(h('h2', {}, mine.name), h('p', { class: 'err' }, e.message)); return; }
    if (gone || mine !== current) return;
    const s = c.stats || stats(c.model.units());
    const top = c.lines ? c.lines.slice(0, 80) : c.model.units(80).map(join);
    const unit = c.unit === 'lines' ? 'line' : 'sentence';
    const rows = [
      ['words', count(s.words)],
      ['different words', `${count(s.types)}, ${count(s.once)} of them used once`],
      ['type/token', [s.ttr.toFixed(2), h('span', { class: 'small muted' }, s.perThousand ? `  (${s.perThousand.toFixed(2)} per 1,000 words, the number to compare between texts)` : '  (short texts always score high)')]],
      [`${unit}s`, `${count(s.units)}, about ${s.average.toFixed(1)} words each`],
    ];
    const unitPick = c.group === 'mine' ? select(UNITS.slice(1), c.unit, 'Read as', async v => { await updateCorpus(c.id, { unit: v }); refresh(c.id); }) : null;
    detail.replaceChildren(...[
      h('h2', {}, c.name),
      h('dl', { class: 'kv' }, rows.map(([k, v]) => [h('dt', {}, k), h('dd', {}, v)])),
      s.words < 500 ? h('p', { class: 'small warn-text' }, 'This is a short text, so new lines will stay close to it. Blending it with a longer one helps.') : null,
      h('div', { class: 'row', style: 'margin:12px 0' },
        h('a', { class: 'btn', href: route('corpora', 'generate', c.id) }, 'Generate'),
        h('a', { class: 'btn ghost', href: route('corpora', 'next', c.id) }, 'Next word'),
        h('a', { class: 'btn ghost', href: route('corpora', 'concordance', c.id) }, 'Concordance'),
        unitPick,
        c.group === 'mine' ? h('button', { class: 'linkish', type: 'button', onclick: async () => {
          if (!confirm(`Delete “${c.name}” from this browser? This can’t be undone.`)) return;
          await deleteCorpus(c.id);
          toast('Deleted');
          refresh();
        } }, 'Delete') : null),
      h('details', {}, h('summary', {}, 'Look inside'), h('pre', { class: 'peek' }, top.join('\n') + (s.units > top.length ? `\n… ${count(s.units - top.length)} more` : ''))),
      c.note ? h('p', { class: 'small muted' }, c.note) : null,
    ].filter(Boolean));
  }

  // ---------- adding ----------

  let how = load('corpora.add', 'paste');
  const MODES = [['paste', 'Paste'], ['file', 'Text file'], ['wiki', 'Wikipedia'], ['books', 'Gutenberg']];

  /** stay: keep the form as it is, with its list of books. */
  async function add(doc, stay = false) {
    const made = await addCorpus(doc);
    toast(`Added “${made.name}”`);
    if (!stay) paintAdder();
    await refresh(made.id);
    detail.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }

  function paintAdder() {
    const msg = h('div', { class: 'msgs', 'aria-live': 'polite' });
    const fail = e => msg.replaceChildren(h('div', { class: 'msg err' }, e.message));
    let unit = '';
    const unitPick = select(UNITS, '', 'Read as', v => { unit = v; });
    const tabs = h('div', { class: 'segs', role: 'group', 'aria-label': 'Add a text from' }, MODES.map(([id, label]) =>
      h('button', { type: 'button', class: `seg${id === how ? ' on' : ''}`, 'aria-pressed': String(id === how), onclick: () => { how = id; save('corpora.add', id); paintAdder(); } }, label)));
    let body;
    if (how === 'paste') {
      const name = textInput('', 'Name', 'Name');
      const text = h('textarea', { class: 'paste', 'aria-label': 'Text', placeholder: 'Paste lyrics, poems, a story… Everything stays in this browser.' });
      body = h('form', { onsubmit: e => {
        e.preventDefault();
        add({ name: name.value || text.value.trim().split('\n')[0].slice(0, 40), text: text.value, unit }).catch(fail);
      } }, text, h('div', { class: 'row', style: 'margin-top:8px' }, name, unitPick, h('button', {}, 'Add')));
    } else if (how === 'file') {
      const file = h('input', { type: 'file', accept: '.txt,.md,.text,text/plain,text/markdown', multiple: true, 'aria-label': 'Text files' });
      file.addEventListener('change', async () => {
        try {
          for (const f of file.files) {
            if (f.size > 16e6) throw new Error(`${f.name} is too big (${(f.size / 1e6).toFixed(0)} MB).`);
            const text = await f.text();
            if (text.includes('\u0000')) throw new Error(`${f.name} isn’t a plain text file.`);
            await add({ name: f.name.replace(/\.\w+$/, ''), text: text.replace(/^---\n[\s\S]*?\n---\n/, ''), unit, note: `From ${f.name}` });
          }
        } catch (e) { fail(e); }
      });
      body = h('div', { class: 'row' }, file, unitPick);
    } else if (how === 'books') {
      body = books(add, msg);
    } else {
      const title = textInput('', 'Article', 'Byzantine Empire, Neon, Deep sea…');
      const book = h('select', { 'aria-label': 'Look in' }, h('option', { value: 'wikipedia' }, 'Wikipedia'), h('option', { value: 'wiktionary' }, 'Wiktionary'));
      const button = h('button', {}, 'Fetch');
      const go = async t => {
        title.value = t;
        button.disabled = true;
        msg.replaceChildren(h('div', { class: 'msg info' }, 'Fetching from wikipi. The first look at an article can take up to a minute.'));
        try {
          const r = await api.wiki(t, book.value);
          const choices = (r.found ? r.options : r.suggestions) || [];
          if (r.found && !r.disambiguation) {
            await add({ name: book.value === 'wiktionary' ? `${r.title} (Wiktionary)` : r.title, text: r.text, unit: 'sentences',
              note: `From the ${book.value === 'wiktionary' ? 'Wiktionary entry' : 'Wikipedia article'} “${r.title}”, ${r.licence}. Credit it if you publish long passages.${r.truncated ? ' Cut short because it’s very long.' : ''}` });
            return;
          }
          msg.replaceChildren(h('div', { class: 'msg warn' }, r.found ? `“${r.title}” could mean several things:` : choices.length ? `No page called “${t}”. Did you mean:` : `No page called “${t}”.`),
            choices.length ? h('div', { class: 'row' }, choices.slice(0, 24).map(x => h('button', { type: 'button', class: 'pill', onclick: () => go(x) }, x))) : '');
        } catch (e) {
          fail(plain(e, 'article lookup'));
        } finally { button.disabled = false; }
      };
      body = h('form', { class: 'row', onsubmit: e => { e.preventDefault(); if (title.value.trim()) go(title.value.trim()); } }, title, book, button);
    }
    adder.replaceChildren(h('h2', {}, 'Add a text'), h('div', { style: 'margin-bottom:10px' }, tabs), body, msg);
  }

  paintAdder();
  refresh(wantedId(arg)).catch(e => detail.replaceChildren(h('p', { class: 'err' }, e.message)));
  return {
    title: 'Texts',
    cleanup: () => { gone = true; },
    el: h('div', {},
      h('h1', {}, 'Texts'),
      h('p', { class: 'lede' }, 'Sources to write from. Pick one, then generate lines in its style, get next-word suggestions, or study how it uses words.'),
      list, detail, adder),
  };
}
