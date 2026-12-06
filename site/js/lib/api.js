// wordtools client. Caddy proxies /words/* to wordtools on both rita.lab and
// wikipi.local, so the same absolute path is same-origin everywhere (no CORS).
const BASE = '/words/api/';

async function get(path, params, timeout = 10000) {
  const url = BASE + path + (params ? `?${new URLSearchParams(params)}` : '');
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), timeout);
  try {
    const r = await fetch(url, { signal: ctl.signal });
    if (!r.ok) throw new Error(`wordtools ${path}: HTTP ${r.status}`);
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
  thesaurus: word => get('thesaurus', { word }),
  define: word => get('define', { word }, 25000), // Wiktionary can be slow on a cold disk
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
