# RiTa Lab

Offline writing tools for poetry, song lyrics and fiction, built on [RiTa](https://rednoise.org/rita/) 4.1.0. It's a static site with no build step: plain HTML, CSS and ES modules, and RiTa runs in the browser. It's served from a Raspberry Pi homelab ("wikipi") at `http://rita.lab` and `http://wikipi.local/rita/`.

Word data that RiTa doesn't bundle (WordNet senses, Wiktionary definitions) comes from the companion **wordtools** API, which Caddy proxies at `/words/api/` on the same origin.

## Layout

```
site/
  index.html            shell: header, sidebar, <main id="view">
  css/lab.css           light/dark tokens and shared components
  js/app.js             hash router (#/tools/word/light, #/workbench, #/library ...)
  js/tools/             search, sound and scansion tools (M6, M7), one module per page: #/tools/<tool>/<args>
  js/lib/               dom helpers, localStorage, seed bar, output panel,
                        favourites, Markdown export, wordtools client
  js/views/             one module per page; render(args) -> { el, title, cleanup?, mounted? }
  js/lib/riscript.js    run grammars/scripts (seeded, multi-pass), analysis, JSON <-> script
  js/lib/transforms.js  lab transforms registered with RiTa.addTransform
  js/lib/sound.js       sound index over RiTa's lexicon, near-rhyme scoring, palettes
  js/lib/mosaic.js      two-word rhyme search
  js/lib/phrases.js     alliteration/assonance phrases from a tag pattern
  js/lib/scan.js        scansion: syllable stress, feet, meter of a line and of a verse
  js/lib/fit.js         lyric fitter: targets, measuring a line, swap suggestions
  js/lib/pronounceable.js  how easy an invented word is to say (0-100)
  js/lib/speak.js       "say it" (offline voices only) and tapped rhythm
  js/lib/lookup.js      asks wordtools' CMUdict about words RiTa would only guess
  js/lib/ladder.js      one-letter neighbours, anagrams, word ladders
  js/lib/morph.js       verb and noun forms
  js/lib/toolkit.js     shared widgets: word lists, filters, click mode, draft pad
  js/lib/pools.js       word pools -> RiScript context
  js/lib/library.js     grammar library (localStorage + wordtools /api/library)
  js/lib/cheatsheet.js  tested RiScript examples
  pools/                starter word lists
  vendor/rita-4.1.0/    rita.min.js (+ .map) and RiTa's GPL-3.0 LICENSE
deploy/Caddyfile.snippet   how Caddy serves it
deploy.sh               make wikipi pull the pushed commit (see below)
```

## Search tools (M6)

| Page | Does |
|---|---|
| `#/tools/rhymes/light` | Perfect, slant (scored 0–100) and eye rhymes, with part-of-speech, syllable and stress filters. Merges RiTa's lexicon with CMUdict |
| `#/tools/meaning/night/fear` | Words that rhyme with one word and are near another in WordNet. Needs wordtools |
| `#/tools/mosaic/orange` | Two-word rhymes for a word or phrase of 2+ syllables |
| `#/tools/meter/01/night` | Words with a stress pattern (`01`, `x/`, `da DUM`), optionally rhyming |
| `#/tools/alliteration/silver` | Seeded phrases from a pattern (`the jj nn vbz`): same first letter, same stressed sound, or same stressed vowel |
| `#/tools/palette/soft` | Words rich in soft, harsh, dark, bright or chosen sounds (`palette/sh-l-m`) |
| `#/tools/ladder/cold/warm` | One-letter changes, anagrams, near spellings, shortest ladder between two words |
| `#/tools/inflect/sing%20wolf` | Verb and noun forms, copied singly, as `[a \| b]` choices, or as grammar rules |

A click on a word copies it, looks it up, or adds it to a **draft pad** that follows you between tools (kept in `localStorage`).

Slant scores come from phoneme features (vowel height and backness; consonant manner, place and voicing). `js/lib/sound.js` and wordtools' `app/near.py` hold the same model, so keep their numbers in step. The lab uses wordtools' larger CMUdict list when it's online and its own index otherwise.

## Sound and scansion (M7)

| Page | What it does |
| --- | --- |
| `#/tools/sound/glimmerous` | How a word sounds: syllables, stress, IPA, ARPAbet, where that came from, and how easy it is to say. Several words give a ranked table |
| `#/tools/scansion` | Marks strong and weak syllables, splits lines into feet, names each line's meter |
| `#/tools/fitter` | Checks lines against a target (`8 6 8 6`, or grids like `x X x X \| x X x`) and suggests same-meaning swaps |

A word's sound comes from the first of these that has it: your own respelling (kept in the browser under `ritalab.sayas`), a fixed list of contractions, RiTa's lexicon, CMUdict via wordtools, the word's base form plus its ending, RiTa's letter-to-sound guess. RiTa's own sounds for forms like "roses" are often wrong, so `soundOf` in `js/lib/sound.js` works them out instead. Use it rather than `RiTa.analyze`.

Scansion tries each meter on every line as a chain of feet, with a small cost for each substitution, and picks the meter that suits the whole verse. The costs are in `METERS`, `ON` and `OFF` in `js/lib/scan.js`.

## Workbench (M5)

`#/workbench` is a RiScript editor:

- **Two modes:** Grammar (a JSON object of rules, expanded from `start`) and Script (plain RiScript with `$name=[…]` lines). Switching converts between them.
- **Runs** ×1–250 with unique and sort options. **Trace** shows how the first result was built; the **Rules** tab flags undefined names and rules that `start` never reaches.
- **Lab transforms** (`js/lib/transforms.js`): `.rhyme() .slant() .allit() .eye() .asson() .mosaic()`, sound palettes (`.soft() .harsh() .dark() .bright()`), meter (`.iamb() .trochee() .dactyl() .anapest() .amphibrach() .spondee() .mono()`), syllables (`.syl1()`–`.syl4()`, `.word()`), WordNet (`.syn() .ant() .broader() .narrower()`, via wordtools `/api/related`) and verb forms (`.past() .third() .ing() .pp() .plural() .a()`). They act on the last word of their input. WordNet misses are fetched between passes and the run repeats with the same seed, so results stay reproducible.
- **Word pools** (`site/pools/*.txt`, listed in `pools/index.json`): `bird: @birds` or `color: red, amber` in the Pools tab gives `$bird`, `$color`.
- **Library:** saved grammars go to this browser and to wikipi (wordtools `/api/library`, files in `/srv/apps/wordtools/library`, included in the nightly backup), so every device sees them. Newest `updated` wins. Import/export as JSON.
- **Cheat sheet:** examples tested against RiTa 4.1.0, including what doesn't work in this version (comparison gates like `$lt`, transform arguments, gating a dynamic `$variable`).

## Conventions

- **Seeded runs.** Call `nextSeed()` once at the start of a generation run; it seeds RiTa and returns the seed. The seed bar lets you pin, type or re-roll a seed. Results show the seed they came from.
- **Outputs** go through `outputPanel()`, which gives copy, ★ favourite and copy-as-Markdown (vault frontmatter: `Created`, `source`, `generator`, `seed`).
- **Clipboard** falls back to `execCommand('copy')`, because the site is plain HTTP and `navigator.clipboard` needs HTTPS.
- **Storage** is `localStorage` under the `ritalab.` prefix. It's per browser and per address, so `rita.lab` and `wikipi.local/rita/` keep separate data.

## Develop and deploy

The GitHub repo is the source of truth. wikipi isn't signed in to GitHub, so changes go one way:

1. Edit and commit on the desktop (`~/Documents/git/rita-lab`), then `git push`.
2. Run `./deploy.sh`. It refuses if you have uncommitted or unpushed work, then SSHes to the Pi and runs `git pull --ff-only` in its clone at `/srv/sites/rita-lab`. The repo is public, so the Pi pulls over HTTPS without credentials.
3. Reload the page. Caddy sends `Cache-Control: no-cache` for everything except `vendor/`, so changes show up straight away.

```bash
DRY_RUN=1 ./deploy.sh   # show what the Pi would pull
./deploy.sh             # make the Pi pull
```

Don't edit files on the Pi. Its clone only fast-forwards, so local edits there would block the next pull.

Caddy serves `/srv/sites/rita-lab/site` only (see `deploy/Caddyfile.snippet`), so `.git`, `README.md` and the scripts aren't reachable over HTTP.

For local testing without the Pi, any static server works (`python3 -m http.server -d site`), but the wordtools panels will show as offline.

## Roadmap

See the "RiTa Lab Plan" note in the vault (`Personal/Computer/homelab/`). M4 (shell), M5 (RiScript workbench), M6 (search tools) and M7 (sound and scansion) are done; M8 is the n-gram / Markov studio.

## Licences

RiTa is GPL-3.0 (`site/vendor/rita-4.1.0/LICENSE`). No licence has been chosen for the RiTa Lab code yet. Because it ships RiTa, a public repository would be distributing GPL code, so GPL-3.0 is the simplest choice.
