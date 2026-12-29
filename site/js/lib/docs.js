// Documents kept in two places: this browser (localStorage) and, when wordtools is reachable, wikipi
// (/srv/apps/wordtools/library, backed up nightly) so every device sees them. Used for grammars, word pools, dice tables and
// results. Merge rule: the copy with the newest `updated` wins.
// Every document can have tags. They're set with tag() only: put() keeps the ones that are there, so a page that
// knows nothing about tags can't lose them.
import { load, save } from './store.js';
import { api } from './api.js';

/**
 * kind: the type wordtools stores ('grammar', 'pool', 'table', 'output'). key: where the browser copies live.
 * fields: what's kept from a document. label: used in error messages.
 */
export function docStore({ kind, key, fields, label = kind }) {
  const local = () => load(key, {});
  const putLocal = doc => { const all = local(); all[doc.id] = doc; return save(key, all); };
  const dropLocal = id => { const all = local(); delete all[id]; save(key, all); };

  /** Clean a doc to the stored fields. */
  function tidy(doc) {
    const out = {};
    for (const f of fields) if (doc[f] !== undefined) out[f] = doc[f];
    if (Array.isArray(doc.tags) && doc.tags.length) out.tags = doc.tags;
    return out;
  }

  /** Merged list: [{id, name, updated, local, server}], plus whether the server answered. */
  async function list() {
    const map = new Map();
    for (const d of Object.values(local())) map.set(d.id, { id: d.id, name: d.name, updated: d.updated || 0, local: true, server: false });
    let serverOk = false;
    try {
      const { items } = await api.libList(kind);
      serverOk = true;
      for (const it of items) {
        const m = map.get(it.id);
        if (m) {
          m.server = true;
          if ((it.updated || 0) > m.updated) Object.assign(m, { name: it.name, updated: it.updated, stale: true });
          else if ((it.updated || 0) < m.updated) m.ahead = true; // changed here while wikipi was unreachable
        } else {
          map.set(it.id, { id: it.id, name: it.name, updated: it.updated || 0, local: false, server: true });
        }
      }
    } catch { /* offline: local only */ }
    return { items: [...map.values()].sort((a, b) => a.name.localeCompare(b.name)), serverOk };
  }

  async function open(id) {
    const loc = local()[id];
    try {
      const remote = await api.libGet(id);
      if (!loc || (remote.updated || 0) > (loc.updated || 0)) {
        const doc = tidy(remote);
        putLocal(doc);
        return doc;
      }
    } catch { /* use the local copy */ }
    if (loc) return loc;
    throw new Error(`That ${label} was not found in this browser or on wikipi.`);
  }

  /** Save locally, then to wikipi. Returns { doc, local: bool, server: bool, error? }. */
  async function put(doc, tags = local()[doc.id] ? local()[doc.id].tags : doc.tags) {
    const d = tidy({ ...doc, tags, updated: Date.now() });
    const kept = putLocal(d);
    try {
      await api.libPut(d.id, d);
      return { doc: d, local: kept, server: true };
    } catch (e) {
      return { doc: d, local: kept, server: false, error: e.message };
    }
  }

  /** Change a document's tags, on the newest copy of it. */
  const tag = async (id, tags) => put(await open(id), tags);

  async function remove(id) {
    dropLocal(id);
    try {
      await api.libDelete(id);
      return { server: true };
    } catch (e) {
      return { server: false, error: e.message };
    }
  }

  /** Every document in full. Only fetches the ones that are new or newer on wikipi. */
  async function all() {
    const { items, serverOk } = await list();
    const docs = [];
    for (const it of items) {
      try { docs.push(it.local && !it.stale ? local()[it.id] : await open(it.id)); } catch { /* skip */ }
    }
    return { docs, items, serverOk };
  }

  /** Send the browser copy to wikipi as it is. Returns true if it arrived. */
  async function push(id) {
    const doc = local()[id];
    if (!doc) return false;
    try { await api.libPut(id, doc); return true; } catch { return false; }
  }

  return { tidy, list, open, put, tag, remove, all, push, forget: dropLocal };
}
