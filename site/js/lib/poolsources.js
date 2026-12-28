// Where pool words come from, apart from files and typed words:
//   @wordnet:tree.n.01          words under one WordNet sense (needs wordtools). Options: &depth=2 &rare &main &phrases
//   @search:pos=jj&stress=10    words from RiTa's lexicon. Options: pos stress syl like sound palette
import { api } from './api.js';
import { PALETTES, density, isCommon, isVowel, CONSONANTS, lexicon } from './sound.js';

/** "tree.n.01&depth=2&rare" -> { root: 'tree.n.01', depth: '2', rare: true } */
function options(text, first) {
  const out = {};
  text.split('&').map(s => s.trim()).filter(Boolean).forEach((part, i) => {
    const at = part.indexOf('=');
    if (at > 0) out[part.slice(0, at).trim()] = part.slice(at + 1).trim();
    else if (first && i === 0) out[first] = part;
    else out[part] = true;
  });
  return out;
}

// ---------- WordNet ----------

/** A wordtools error in words that say what to do. */
export function explain(e) {
  if (/HTTP 404 \(no WordNet/.test(e.message)) return e.message.replace(/^.*\((.*)\)$/, '$1');
  if (/HTTP 404/.test(e.message)) return 'wordtools on wikipi is an older version without this lookup';
  return 'WordNet lookups need wordtools, which isn’t answering';
}

const branches = new Map();
/** Raw branch: { definition, words: [{word, depth, main}], truncated }. Kept for the session. */
export async function wordnetBranch(root) {
  if (!/^.+\.[nvar]\.\d{1,2}$/.test(root)) throw new Error(`"${root}" isn’t a WordNet sense. Write it like tree.n.01`);
  if (!branches.has(root)) branches.set(root, api.branch(root));
  try { return await branches.get(root); } catch (e) { branches.delete(root); throw new Error(explain(e)); }
}

export const isName = w => /[A-Z]/.test(w);
export const isPhrase = w => /\s/.test(w);
/** RiTa knows it, or every word of the phrase. WordNet is full of words nobody would recognise (break-axe, protoavis). */
export const allCommon = w => w.toLowerCase().split(/\s+/).filter(Boolean).every(isCommon);

/** Pick from a branch. rare: keep words RiTa doesn't know. main: only words whose first sense is in the branch. */
export function pickFromBranch(words, { depth = 12, rare = false, main = false, phrases = false } = {}) {
  return words.filter(x => x.depth <= depth && !isName(x.word) && !/\d/.test(x.word)
    && (phrases || !isPhrase(x.word)) && (!main || x.main) && (rare || allCommon(x.word))).map(x => x.word);
}

async function fromWordnet(spec) {
  const { root, depth, rare, main, phrases } = options(spec, 'root');
  const found = await wordnetBranch(String(root || '').toLowerCase());
  return pickFromBranch(found.words, { depth: Number(depth) || 12, rare: !!rare, main: !!main, phrases: !!phrases });
}

// ---------- RiTa's lexicon ----------

const SEARCH = ['pos', 'stress', 'syl', 'like', 'sound', 'palette'];

/** "x X x" or "01" or "da DUM" -> "01". Empty if there is no pattern. */
export const stressDigits = s => (String(s).match(/da\b|dum\b|[01xX/]/gi) || []).map(t => (/^(dum|1|\/)$/i.test(t) || t === 'X' ? '1' : '0')).join('');

/** Lexicon words that fit: { pos: 'jj', stress: '10', syl: 2, like: 'gl*', sound: 'sh-l', palette: 'soft' }. */
export function searchWords(q) {
  for (const k of Object.keys(q)) if (!SEARCH.includes(k)) throw new Error(`unknown search option "${k}" (use ${SEARCH.join(', ')})`);
  const stress = q.stress ? stressDigits(q.stress) : '';
  const syl = Number(q.syl) || 0;
  const like = q.like ? new RegExp(`^${String(q.like).toLowerCase().replace(/[^a-z*?'-]/g, '').replace(/\*/g, '.*').replace(/\?/g, '.')}$`) : null;
  const sounds = q.sound ? String(q.sound).toLowerCase().split(/[\s-]+/).filter(Boolean) : [];
  const bad = sounds.find(p => !isVowel(p) && !(p in CONSONANTS));
  if (bad) throw new Error(`unknown sound "${bad}"`);
  if (q.palette && !Object.hasOwn(PALETTES, q.palette)) throw new Error(`unknown palette "${q.palette}" (use ${Object.keys(PALETTES).join(', ')})`);
  if (!stress && !syl && !like && !sounds.length && !q.palette && !q.pos) throw new Error('a search needs at least one option, such as pos=jj');
  const run = `-${sounds.join('-')}-`;
  return lexicon().filter(e => e.w.length > 2
    && (!q.pos || e.pos.includes(q.pos))
    && (!stress || e.st === stress)
    && (!syl || e.n === syl)
    && (!like || like.test(e.w))
    && (!sounds.length || `-${e.ph.join('-')}-`.includes(run))
    && (!q.palette || (d => d.hits > 1 && d.share >= 0.75)(density(e, PALETTES[q.palette].phones)))).map(e => e.w);
}

export const SOURCES = {
  wordnet: fromWordnet,
  search: async spec => searchWords(options(spec)),
};
