// How easy an invented word is to say (0-100), from which sounds English words start, end and join with.
// Used by the sound inspector; M8.8's name forge will filter with it.
import { isVowel, lexicon, soundOf, split } from './sound.js';

let stats = null;
function build() {
  if (stats) return stats;
  const start = new Map(), end = new Map(), middle = new Map(), pair = new Map(), first = new Map();
  const add = (m, k, n = 1) => m.set(k, (m.get(k) || 0) + n);
  const seqs = [];
  for (const e of lexicon()) {
    const s = split(e.ph);
    if (!s.v.length) continue;
    add(start, s.onset);
    s.c.forEach((c, i) => add(i === s.c.length - 1 ? end : middle, c));
    const seq = ['#', ...e.ph, '#'];
    seqs.push(seq);
    for (let i = 1; i < seq.length; i++) { add(pair, `${seq[i - 1]} ${seq[i]}`); add(first, seq[i - 1]); }
  }
  stats = { start, end, middle, pair, first };
  // how ordinary real words' sound sequences are, to compare against
  const all = seqs.map(flow).sort((a, b) => a - b);
  stats.p1 = all[Math.floor(all.length * 0.01)];
  stats.p5 = all[Math.floor(all.length * 0.05)];
  return stats;
}

/** Average log-probability of each sound following the one before. */
function flow(seq) {
  const { pair, first } = stats;
  let sum = 0;
  for (let i = 1; i < seq.length; i++) sum += Math.log(((pair.get(`${seq[i - 1]} ${seq[i]}`) || 0) + 0.1) / ((first.get(seq[i - 1]) || 0) + 4));
  return sum / (seq.length - 1);
}

const RARE = 3; // seen in fewer words than this
const show = c => c.replace(/-/g, '');

/** Can a consonant cluster end one syllable and start the next? */
function joins(cluster) {
  const { start, end, middle } = build();
  if (!cluster || (middle.get(cluster) || 0) >= RARE) return true;
  const c = cluster.split('-');
  for (let i = 0; i <= c.length; i++) {
    const a = c.slice(0, i).join('-'), b = c.slice(i).join('-');
    if ((!a || (end.get(a) || 0) >= RARE) && (!b || (start.get(b) || 0) >= RARE)) return true;
  }
  return false;
}

/** An ending is fine if English has it, or has it without a final -s, -z, -t or -d. */
function endCount(c) {
  const { end } = build();
  const direct = end.get(c) || 0;
  if (direct >= RARE || !/-?[sztd]$/.test(c)) return direct;
  return Math.max(direct, end.get(c.replace(/-?[sztd]$/, '')) || 0);
}

/** { score, verdict, reasons, sound } for any word; score 0 if there's no vowel to sing. */
export function pronounceability(word) {
  const sound = soundOf(word);
  if (!sound || !sound.ph.some(isVowel)) return { score: 0, verdict: 'unsayable', reasons: ['no vowel sound'], sound };
  const { start, p1, p5 } = build();
  const s = split(sound.ph);
  const reasons = [];
  let score = 100;
  const lose = (n, why) => { score -= n; reasons.push(why); };

  const opens = start.get(s.onset) || 0;
  if (!opens) lose(45, `no English word starts with the sound “${show(s.onset)}”`);
  else if (opens < RARE) lose(15, `very few words start with “${show(s.onset)}”`);
  const last = s.c[s.c.length - 1];
  const closes = endCount(last);
  if (last && !closes) lose(40, `no English word ends with the sound “${show(last)}”`);
  else if (last && closes < RARE) lose(12, `very few words end with “${show(last)}”`);
  for (const c of s.c.slice(0, -1)) if (!joins(c)) lose(30, `“${show(c)}” is hard to say between vowels`);
  let run = 0;
  for (const c of s.c.slice(0, -1)) { run = c ? 0 : run + 1; if (run === 2) lose(20, 'three vowel sounds in a row'); }
  const f = flow(['#', ...sound.ph, '#']);
  if (f < p1) lose(20, 'an unusual run of sounds for English');
  else if (f < p5) lose(10, 'a slightly unusual run of sounds');
  score = Math.max(0, score);
  const verdict = score >= 85 ? 'easy' : score >= 65 ? 'sayable' : score >= 40 ? 'awkward' : 'hard';
  return { score, verdict, reasons, sound };
}
