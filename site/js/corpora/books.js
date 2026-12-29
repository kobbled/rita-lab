// Finding a Project Gutenberg book on wikipi (M14.2, M14.8). Used by the Texts and Erasure pages.
import { h } from '../lib/dom.js';
import { api } from '../lib/api.js';
import { textInput } from '../lib/toolkit.js';
import { count } from './shared.js';

/** An error from wikipi, in plain words. */
export const plain = (e, what) => (/HTTP 404/.test(e.message) ? new Error(`wordtools on wikipi is an older version without ${what}.`)
  : e instanceof TypeError || /timed out|HTTP 50[234]/.test(e.message) ? new Error('wikipi didn’t answer. Check you’re on the home network, then try again.') : e);

/** "Frankenstein; Or, The Modern Prometheus" -> "Frankenstein": old titles can fill a page. */
export const short = title => (title.length <= 60 ? title : title.split(/[;:]|, or,? /i)[0].slice(0, 60).trim());
/** "E. M. (Edward Morgan) Forster" -> "E. M. Forster" */
export const byline = author => author.replace(/\s*\([^)]*\)/g, '');

// Reading a book takes the Pi a second or two, so keep the last ones
const read = new Map();
/** A book: { id, title, author, text, words, verse, rights, truncated }. */
export async function fetchBook(id, title = '') {
  const got = read.get(Number(id));
  if (got) return got;
  let r;
  try { r = await api.book(id); } catch (e) { throw plain(e, 'Project Gutenberg'); }
  if (!r.found || r.words < 50) throw new Error(`${title ? `“${short(title)}”` : `Book ${id}`} has no text to read here.`);
  read.set(r.id, r);
  if (read.size > 2) read.delete(read.keys().next().value);
  return r;
}

/** Any one of the most read English and American literature. */
async function anyBook() {
  const r = await api.books({ shelf: Math.random() < 0.65 ? 'PR' : 'PS' }, 1, Math.floor(Math.random() * 1000));
  if (!r.books.length) throw new Error('No book turned up. Try again.');
  return r.books[0];
}

/**
 * Project Gutenberg: search 60,000 books on wikipi and take one. label is what its button says; take(book) gets the whole book;
 * surprise adds a button for a book at random. Messages go in msg.
 */
export function bookSearch({ msg, label, take: use, surprise = false }) {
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
        h('button', { type: 'button', class: 'ghost', 'aria-label': `${label} ${short(b.title)}`, onclick: e => take(b, e.currentTarget) }, label)));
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
      await use(await fetchBook(b.id, b.title));
      msg.replaceChildren();
    } catch (e) { msg.replaceChildren(h('div', { class: 'msg err' }, plain(e, 'Project Gutenberg').message)); }
    finally { btn.disabled = false; }
  }

  const lucky = surprise ? h('button', { type: 'button', class: 'ghost', title: 'One of the 2,000 most read novels, poems and plays', onclick: async () => {
    lucky.disabled = true;
    say('info', 'Picking a book…');
    try { await take(await anyBook(), lucky); } catch (e) { msg.replaceChildren(h('div', { class: 'msg err' }, plain(e, 'Project Gutenberg').message)); } finally { lucky.disabled = false; }
  } }, 'Surprise me') : null;

  return h('div', {}, h('form', { class: 'row', onsubmit: e => { e.preventDefault(); if (/[\p{L}\p{N}]/u.test(q.value)) search({ [where.value]: q.value.trim() }); else say('warn', 'Type a title, an author or a subject.'); } }, q, where, button, lucky), list);
}
