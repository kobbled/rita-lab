// wordtools client. Caddy proxies /words/* to wordtools on both rita.lab and
// wikipi.local, so the same absolute path is same-origin everywhere (no CORS).
const BASE = '/words/api/';

async function get(path, params, timeout = 10000, init = {}) {
  const url = BASE + path + (params ? `?${new URLSearchParams(params)}` : '');
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), timeout);
  try {
    const r = await fetch(url, { ...init, signal: ctl.signal });
    if (!r.ok) {
      let detail = '';
      try { detail = (await r.json()).detail; } catch { /* not JSON */ }
      throw new Error(`wordtools ${path}: HTTP ${r.status}${typeof detail === 'string' && detail ? ` (${detail})` : ''}`);
    }
    return await r.json();
  } catch (e) {
    if (e.name === 'AbortError') throw new Error(`wordtools ${path}: timed out`);
    throw e;
  } finally {
    clearTimeout(t);
  }
}

export const api = {
  health: () => get('health', null, 3000),
  pronounce: word => get('pronounce', { word }),
  rhymes: word => get('rhymes', { word }),
  nearRhymes: (word, limit = 1000) => get('rhymes', { word, type: 'near', limit }),
  thesaurus: word => get('thesaurus', { word }),
  define: word => get('define', { word }, 25000), // Wiktionary can be slow on a cold disk
  // rel: synonyms, antonyms, related, broader, narrower, sisters. depth 2-4 follows the relation further out
  related: (word, rel = 'synonyms', depth = 1) => get('related', depth > 1 ? { word, rel, depth } : { word, rel }, 20000),
  // WordNet senses of a word, each with a root (tree.n.01), and every word under one root: {word, depth, main}
  senses: word => get('senses', { word }),
  branch: (root, depth = 12) => get('branch', { root, depth }, 30000),
  // Text of a Wikipedia article or Wiktionary entry. The Pi's disk can take 15 s to find a page the first time
  wiki: (title, book = 'wikipedia') => get('corpus/wiki', { title, book }, 90000),
  // Project Gutenberg. by: { q } looks in titles and authors, { subject } inside the books (several seconds on the Pi's disk)
  books: (by, limit = 20, offset = 0) => get('gutenberg/search', { ...by, limit, offset }, 90000),
  book: id => get('gutenberg/text', { id }, 120000),
  // Shared library (/srv/apps/wordtools/library on wikipi)
  libList: kind => get('library', kind ? { kind } : null, 5000),
  libGet: id => get(`library/${encodeURIComponent(id)}`),
  libPut: (id, doc) => get(`library/${encodeURIComponent(id)}`, null, 10000, {
    method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(doc),
  }),
  libDelete: id => get(`library/${encodeURIComponent(id)}`, null, 10000, { method: 'DELETE' }),
};

let status = { online: null, checked: 0 };

/** Check wordtools (at most once a minute unless forced) and update the header badge. */
export async function checkWordtools(force = false) {
  if (!force && Date.now() - status.checked < 60000) return status.online;
  status.checked = Date.now();
  try { await api.health(); status.online = true; } catch { status.online = false; }
  const b = document.getElementById('wtBadge');
  if (b) {
    b.className = `badge ${status.online ? 'on' : 'off'}`;
    b.textContent = status.online ? 'wordtools online' : 'wordtools offline';
  }
  return status.online;
}

export const wordtoolsOnline = () => status.online;

/** Link to the full Word Tools page for a word. */
export const wordToolsUrl = word =>
  (location.hostname.endsWith('.lab') ? `${location.protocol}//words.lab/` : '/words/') + `#${encodeURIComponent(word)}`;
