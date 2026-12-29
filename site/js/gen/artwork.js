// Ekphrastic poems from Wikipedia (M10.9b): find the sentences in an artwork's article that say what it looks like,
// who made it and what it is. An article is mostly dates, owners and influence, so each sentence is scored by
// how much you could see in it.

const set = s => new Set(s.trim().split(/\s+/));
/** What the lead sentence calls it -> the medium in scene.js. The first that turns up wins. */
const WORKS = [
  ['photo', /\bphoto(graph|graphs|graphic)?\b/i],
  ['print', /\b(woodblock|woodcut|engraving|etching|lithograph|screen ?print|prints?)\b/i],
  ['sculpture', /\b(sculptures?|sculptural|statues?|statuette|bust|bronze|marble (figure|relief)|carving)\b/i],
  ['painting', /\b(painting|paintings|painted|portrait|fresco|mural|triptych|diptych|altarpiece|panel|watercolou?r|handscroll|scroll|drawing|pastel|tapestry|mosaic|icon|miniature|art composition|artwork|work of art)\b/i],
];

const SEEN = set(`foreground background left right centre center middle behind beside beneath above below front wearing wears dressed holding holds sitting sits seated standing stands lying lies leaning leans kneeling
looking looks gazing gazes hands hand face eyes hair head arm arms sky sea clouds tree trees window table light shadow dress hat robe horse dog bird figure figures woman women man men girl boy child children
moon sun stars water river mountains house houses room wall floor chair bed boat boats ship flowers field path road street hill hills rocks shore bridge barefoot naked nude reclining turban apron coat jacket suit
veil crown sword lamp candle mirror curtain fruit bread glass bottle jug basket umbrella smile lips shoulder`);
const COLOUR = /\b(red|blue|yellow|green|orange|purple|violet|pink|brown|black|white|gr[ea]y|gold|golden|silver|crimson|scarlet|dark|bright|pale)\b/gi;
const SHOWS = /\b(depicts?|depicting|shows?|showing|portrays?|portraying|represents|features|can be seen|is seen|are seen|we see|visible)\b/i;
/** Talk about the work and not what's in it. */
const ABOUT = /\b(inscri(bed|ption|ptions)|signatures?|signed|title|titled|album|novel|museums?|galler(y|ies)|auction|sold|bought|purchased|acquired|collection|owned|owner|donated|stolen|theft|restor(ed|ation)|x-ray|infrared|varnish|pigments?|scholars?|historians?|critics?|criticism|curators?|according|argued?|argues|suggest(s|ed)?|believed?|thought|theor(y|ies)|interpret(ed|ation|ations)?|symboli[sz](es?|ed|ing|m)|symbols?|allegor(y|ical)|influenced?|inspired|inspiration|exhibit(ed|ion|ions)?|publish(ed)?|book|novel|poem|film|movie|song|album|television|parod(y|ies|ied)|cop(y|ies|ied)|version|versions|reproduc(ed|tion|tions)|commission(ed)?|letters?|wrote|writes|described|describes|called|known|famous|popular|cent(ury|uries)|measur(es|ing)|dimensions|centimet(re|er)s|inches|signed|dated|estimated?|style|technique|composition|perspective|brushwork|brushstrokes?|viewers?|studies|sketch(es)?|analysis|research(ers)?|movement|composed|tradition(al)?|subject|title[ds]?|name[ds]?|theme|meaning|reference|compared|similar|likely|probably|perhaps|may|might|possibly|however|although|originally|later|modell?ed|identified|identify|biograph(er|y)|artists?|painters?|claims?|claimed|scientific|layers?|ultramarine|ochres?|bitumen|lead white|detailed|details|expertise|equality|controversy|debate[ds]?|debate|examination|instead|either|same|moment|condition|damage|restorers?|creat(ed|es?|ing)|design(ed)?|made from|enclosure|spectators?|identity|canvas|exemplified|proportions|echoed|contrasts? with|contrast|emphasi[sz]es?|emphasi[sz]ed|allow(s|ed)|audience|real life|authors?|paintings|canvases|prints|photographs|genres?|impression|condition|experience|reconstruction|stereotypes?|signifier|social|society|universal|anxiety|other works|works|series|cracks|embodiment|features such|ratio|spiral|academy|dimensions|scandal|crew members)\b/gi;
/** Somebody talking, or something that isn't there. */
const TALK = /\b(I|me|my|you|your|you've|we|us|our|not|never|cannot|without|hardly|missing|lost)\b/gi;
/** Better left to the article. */
// copies and jokes about it, not the work itself
const OTHERS = /\b(parod(y|ies|ied)|recreat(ed|es|ion|ions)|other examples|second example|spoof\w*|films?|episodes?|cartoons?|replicas?)\b/i;
const EXPLICIT = /\b(genital\w*|buttocks?|breasts?|pubic|anus|anal|sexual\w*|erotic\w*|rape\w*|penis|vagina\w*|phall\w*|intercourse|masturbat\w*)\b/i;
const PAST = /\b(was|were|had|did|became|began|made|took|died|lived|worked|moved|gave|asked|married|visited)\b/gi;

const ABBREVIATION = /(\b(c|ca|St|Mr|Mrs|Dr|No|Nos|vs|lit|e\.g|i\.e|fig|Fig|cf|Jr|Sr|vol|pp?)|\b\p{Lu})\.$/u;

/** Text -> sentences, not stopping at "St. Matthew" or "J. M. W. Turner". */
export function sentencesOf(text) {
  const out = [];
  for (const para of String(text).split(/\n+/)) {
    let open = '';
    for (const part of para.split(/(?<=[.!?]["”’)]?)\s+(?=["“(]?\p{Lu})/u)) {
      open = open ? `${open} ${part}` : part;
      if (ABBREVIATION.test(open)) continue;
      out.push(open.trim());
      open = '';
    }
    if (open) out.push(open.trim());
  }
  return out.filter(Boolean);
}

const PARTICLE = "van|von|der|den|de|da|di|del|della|du|la|le|el|ten|ter";
const NAME = `\\p{Lu}[\\p{L}'’.-]*(?:\\s+(?:(?:${PARTICLE})\\s+)*\\p{Lu}[\\p{L}'’.-]*)*`;
const ROLE = '(?:painter|artist|sculptor|photographer|printmaker|engraver|lithographer|master|impressionist|surrealist|astronaut|draughtsman|draftsman|muralist)';
const FROM = '(?:French|Dutch|Italian|English|British|Scottish|Irish|American|Spanish|Catalan|German|Norwegian|Swedish|Danish|Finnish|Austrian|Belgian|Flemish|Swiss|Japanese|Chinese|Korean|Indian|Mexican|Russian|Ukrainian|Polish|Czech|Hungarian|Greek|Canadian|Australian|Brazilian|Colombian|Netherlandish|Venetian|Florentine)';
const MADE = /(paint(ing|ed)|portrait|sculpt(ure|ed)|statue|bronze|print|photo(graph)?|work|triptych|fresco|mural|panel|scroll|drawing|created|made|carved|taken|drawn|designed|composition)\b/i;
const NOT_MADE = /\b(praised|described|written|seen|called|known|mentioned|acquired|bought|commissioned|owned|housed|inspired|influenced|followed|surrounded|poem|play|novel|named)\b[^,]*$/i;

/** Who made it, from the first sentences: "by the Dutch painter Johannes Vermeer", "is Georges Seurat's". '' if it doesn't say. */
export function artistOf(sentences) {
  const role = new RegExp(`^(?:the |an? )?(?:[\\p{L}\\d-]+ ){0,6}?${ROLE}(?:(?:,| and) [\\p{Ll}-]+)*,? (${NAME})`, 'u');
  const plain = new RegExp(`^(?:the )?(?:${FROM}[ -])*(?:[\\p{Ll}-]+ )*(${NAME})`, 'u');
  const owner = new RegExp(`^(${NAME})['’]s? `, 'u');
  const last = name => name.replace(/['’]s?$/, '').replace(/\.$/, m => (/\b\p{Lu}\.$/u.test(name) ? m : '')).trim();
  for (const [n, s] of sentences.slice(0, 4).entries()) {
    const t = s.replace(/\([^()]*\)/g, ' ').replace(/\s+/g, ' ');
    for (const m of t.matchAll(/\b(by|is|and is) /g)) {
      const before = t.slice(0, m.index);
      const rest = t.slice(m.index + m[0].length);
      if (m[1] !== 'by') { const got = !n && owner.exec(rest); if (got) return last(got[1]); continue; }
      if (NOT_MADE.test(before)) continue;
      const got = role.exec(rest) || ((MADE.test(before) || (!n && before.length < 80)) && plain.exec(rest));
      if (got) return last(got[1]);
    }
  }
  return '';
}

/** Leave out asides, quotation marks and the words around what's shown: "The painting depicts a farmer" -> "A farmer". */
const WORK = /\b(painting|picture|image|work|scene|canvas|panel|photograph|photo|sculpture|print|statue|composition|it|artwork|portrait|fresco|mural|drawing|group)\b/i;
function plainly(s, artist) {
  let t = s.replace(/\s*\([^()]*\)/g, '').replace(/\[[^\]]*\]/g, '').replace(/["“”]/g, '').replace(/\s+—\s*|\s*—\s+|—/g, ', ').replace(/\s+/g, ' ').trim();
  const m = /^(.{0,140}?)\b(?:depicts?|depicting|shows?|showing|portrays?|portraying|represents|representing|features?|featuring)\s+(?:that\s+|the (?:scene|view|moment) (?:of|when|in which)\s+)?(?=(?:an?|the|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|several|many|some|his|her|their|\p{Lu})\b)/iu.exec(t);
  const shown = !!m && (WORK.test(m[1]) || (!!artist && m[1].trim().endsWith(artist)));
  if (shown) t = t.slice(m[0].length);
  t = t.replace(/^(In the (painting|picture|image|photograph|scene)|Here|In this (painting|picture|image|photograph|scene)|In fact|Meanwhile|Additionally|Also|Moreover|Furthermore|However|Nevertheless),?\s+/i, '');
  t = t.replace(/,? as (viewed|seen) (through|from)\b.*$/i, '.').replace(/^[…\s]+/, '');
  return { t: t[0] ? t[0].toUpperCase() + t.slice(1) : '', shown };
}

/** How much of a picture a sentence gives you. */
function score(s, at, shown) {
  const words = s.toLowerCase().match(/[\p{L}'-]+/gu) || [];
  if (words.length < 6 || words.length > 60 || /[+=*…]|\.\.\./.test(s) || /\?/.test(s) || /\b(not|n't) (show|depict|portray)/i.test(s) || EXPLICIT.test(s) || OTHERS.test(s)) return -9;
  const seen = new Set(words.filter(w => SEEN.has(w))).size;
  const colours = new Set((s.match(COLOUR) || []).map(x => x.toLowerCase())).size;
  const about = (s.match(ABOUT) || []).length;
  const years = (s.match(/\b1\d{3}s?\b|\b20\d\d\b|\bBC\b/g) || []).length;
  const numbers = (s.match(/\b\d+(\.\d+)?\b/g) || []).length;
  const past = (s.match(PAST) || []).length;
  const names = (s.slice(1).match(/(?<!^|[.!?] )\b\p{Lu}\p{L}+/gu) || []).length;
  const quote = /["“”]/.test(s) ? 1 : 0;
  const shows = shown || SHOWS.test(s) ? 1 : 0;
  const talk = (s.match(TALK) || []).length;
  return seen * 1.2 + colours + shows * 2.5 - about * 1.1 - years * 1.5 - numbers * 0.3 - past * 0.9 - names * 0.35 - quote - talk * 1.3 - Math.max(0, words.length - 35) * 0.08 + (at < 12 ? 0.8 : 0);
}

const DATED = /\b(between|is an?|is|from|print|c\.|circa|early|late|about|around|dat(ed|es|ing))\b[^.;]{0,24}$/i;
const MADE_IN = /\b(paint(ed|ing)|complet(ed|ion)|execut(ed|ion)|creat(ed|es)|made|produced|carved|sculpted|taken|designed|finished|photograph|published)\b[^;]{0,90}$/i;
const NOT_THEN = /\b(exhibit\w*|acquir\w*|since|bought|sold|museum|died|death|born|discover\w*|excavat\w*|unearthed|found|stolen|restor\w*|donat\w*|auction\w*|shown|showing|displayed|debut\w*|poem|novel|unveiled|moved|remained|entitled|featured|awarded|valued|estimated at|destroyed|replica|copy|copies)\b[^.;]{0,40}$/i;
/** When it was made, as a number (BC below zero), or null. A range gives its end, and an artist's dates are better than nothing. */
export function yearOf(sentences) {
  const spots = [];
  const lives = [];
  for (const [n, s] of sentences.slice(0, 14).entries()) {
    const t = s.replace(/\((?:born |b\. )?(?:c\. )?(1\d{3}|[5-9]\d\d)\s*[–-]\s*(?:c\. )?(\d{3,4})\)/g, (m, b, d) => { if (d - b > 18 && d - b < 105) lives.push((Number(b) + 3 * Number(d)) / 4); return ' '; });
    const put = (m, year) => {
      const before = t.slice(0, m.index);
      spots.push({ year, score: (MADE_IN.test(before) || DATED.test(before) ? 3 : 0) - (NOT_THEN.test(before) ? 5 : 0) + (/^[^.;]{0,30}\b(painting|oil|print|photograph|sculpture|fresco|statue|work)\b/i.test(t.slice(m.index + m[0].length)) ? 1.5 : 0) - n * 0.35 - spots.length * 0.01 });
    };
    for (const m of t.matchAll(/\b(\d{1,4})(?:\s*(?:–|-|to|and|or)\s*(\d{1,4}))?\s*BC/g)) put(m, -Number(m[2] || m[1]));
    for (const m of t.matchAll(/\b(1\d{3})(?:\s*(?:–|-|to|and|or)\s*(1\d{3}|\d\d)\b)?(?!\d|\s*(?:BC|cm|mm|m\b|in\)|kg))(s?)/g)) {
      const from = Number(m[1]), to = m[2] ? Number(m[2].length === 2 ? m[1].slice(0, 2) + m[2] : m[2]) : from;
      put(m, to < from || to - from > 30 ? from : m[3] ? from + 5 : to);
    }
    for (const m of t.matchAll(/\b(early|mid|late)?[- ]?(\d{1,2})(?:st|nd|rd|th)[- ]century(\s*BC)?/gi)) {
      const part = { early: 15, mid: 50, late: 85 }[(m[1] || 'mid').toLowerCase()], c = Number(m[2]);
      put(m, m[3] ? -(c * 100 - part) : (c - 1) * 100 + part);
      spots.at(-1).score -= 1.5;
    }
  }
  const best = spots.sort((a, b) => b.score - a.score)[0];
  if (best && best.score > 0) return best.year;
  return lives.length ? Math.round(lives[0]) : null;
}

const MOST = { sentences: 6, words: 120 };

/**
 * Read an article: { art, medium, artist, description }. art is false if it isn't about a picture or a statue.
 * description is up to six sentences in the article's order, trimmed to what's shown; '' if none say what it looks like.
 */
export function readArtwork({ title = '', text = '' }) {
  const all = sentencesOf(text);
  const lead = all.slice(0, 2).join(' ');
  // "is a 1665 painting": what it is comes after the verb, so a statue in a painting's name doesn't count
  const claim = lead.replace(/\([^()]*\)/g, '');
  const found = WORKS.map(([medium, re]) => ({ medium, at: claim.search(re) })).filter(x => x.at >= 0).sort((a, b) => a.at - b.at)[0];
  if (!found) return { art: false, medium: '', artist: '', year: null, description: '' };
  const artist = artistOf(all);
  const surname = artist.split(' ').pop();
  const ranked = all.map((s, at) => {
    const { t, shown } = plainly(s, surname);
    // quotations are opinions, and a sentence about the artist is seldom about the picture
    return { t, at, score: score(t, at, shown) - (/["“”]/.test(s) && !shown ? 1 : 0) - (surname && t.includes(surname) ? 2 : 0) };
  }).sort((a, b) => b.score - a.score || a.at - b.at);
  // an article that says little is better than none, so its best two are taken at a lower bar
  const good = ranked.filter((x, i) => x.score > (i < 2 ? 0.8 : 1.8));
  const picked = [];
  let words = 0;
  const said = new Set();
  for (const { t, at } of good) {
    const n = t.split(' ').length;
    const main = [...new Set((t.toLowerCase().match(/\p{L}{4,}/gu) || []))];
    // the lead and the description often say the same thing twice
    if (n < 4 || words + n > MOST.words || main.filter(w => said.has(w)).length > main.length * 0.55) continue;
    main.forEach(w => said.add(w));
    picked.push({ at, t });
    words += n;
    if (picked.length === MOST.sentences) break;
  }
  return { art: true, title, medium: found.medium, artist, year: yearOf(all), description: picked.sort((a, b) => a.at - b.at).map(x => x.t).join(' ') };
}
