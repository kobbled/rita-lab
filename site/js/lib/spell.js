// Cut a word's spelling into as many pieces as it has syllables, so marks can sit over the right letters.
// It's a display aid: a readable cut (sum-mer, gli-mmer-ous), not a dictionary hyphenation.
const V = /[aeiouy]/i;

/** Pieces that join back to the word; fewer than n (just [word]) if the spelling can't be cut that way. */
export function spellSyllables(word, n) {
  if (n <= 1) return [word];
  // vowel groups as [start, end)
  let groups = [];
  for (let i = 0; i < word.length; i++) {
    if (!V.test(word[i]) || (/y/i.test(word[i]) && i === 0)) continue;
    const last = groups[groups.length - 1];
    if (last && last[1] === i) last[1] = i + 1;
    else groups.push([i, i + 1]);
  }
  // too many: silent e goes first (ends in e, es, ed), then an e inside the word (lonely), then the shortest
  const silent = g => g[1] - g[0] === 1 && /e/i.test(word[g[0]]);
  while (groups.length > n) {
    const tail = groups.length - 1;
    let drop = silent(groups[tail]) && /^e(s|d|'s)?$/i.test(word.slice(groups[tail][0])) && !/[^aeiouy]le$/i.test(word) ? tail : -1;
    if (drop < 0) drop = groups.findIndex((g, i) => i > 0 && silent(g));
    if (drop < 0) drop = tail;
    groups.splice(drop, 1);
  }
  // too few: split the longest vowel run (qui-et, po-em)
  while (groups.length < n) {
    let k = -1;
    groups.forEach((g, i) => { if (g[1] - g[0] > 1 && (k < 0 || g[1] - g[0] >= groups[k][1] - groups[k][0])) k = i; });
    if (k < 0) return [word];
    const [a, b] = groups[k];
    groups.splice(k, 1, [a, b - 1], [b - 1, b]);
  }
  const cuts = [0];
  for (let i = 0; i < groups.length - 1; i++) {
    const from = groups[i][1], to = groups[i + 1][0];
    const gap = word.slice(from, to).toLowerCase();
    // one consonant (or a pair that spells one sound) goes right; otherwise cut after the first
    cuts.push(gap.length <= 1 || /^(sh|ch|th|ph|wh|ck)$/.test(gap) ? from + (gap === 'ck' || gap === 'x' ? gap.length : 0) : from + 1);
  }
  return cuts.map((c, i) => word.slice(c, cuts[i + 1]));
}
