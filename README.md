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
  js/poems/             the Poems page (M10): #/poems/<mode>/<form>
  js/gen/erase.js       erasure poems: which words of a passage to keep
  js/gen/scene.js       ekphrastic poems: reads a description of a picture
  js/gen/artwork.js     ekphrastic poems: finds the description and the year in an artwork's Wikipedia article
  js/gen/period.js      ekphrastic poems: a passage from a book of the picture's own time
  js/gen/song.js        songs for the Lyrics page: #/poems/lyric/<shape>
  js/gen/engine-poem.js poem engine: fills a mode's lines to fit a form
  js/stories/           the Stories pages (M11): whole stories, one kind of card, voice lines
  js/gen/engine-story.js  story engine: linked cards from shared facts, with locks and genres
  js/gen/passage.js     a sentence in an author's style, for the horror kit
  js/gen/voice.js       a character's lines: Markov, bent by a way of speaking
  js/ttrpg/             the game table (M12): dice tables, their editor, NPC cards, session sheets, rumors, clues, prompts, recaps
  js/gen/engine-table.js  dice tables: reading, rolling, checking, Markdown
  js/gen/npc.js         NPC cards, line by line
  js/gen/kit.js         session sheets: a page of prep from a kit's tables
  js/gen/clues.js       mysteries with three clues for every answer
  js/gen/recap.js       last session, from your notes
  js/lib/tables.js      sets of dice tables: ready-made and your own
  js/pools/             word pools: browse, one list, builder (M9)
  js/corpora/           texts, Gutenberg search, Markov generator, next word, concordance, name forge (M8)
  js/lib/               dom helpers, localStorage, seed bar, output panel,
                        favourites, Markdown export, wordtools client
  js/views/             one module per page; render(args) -> { el, title, cleanup?, mounted? }
  js/lib/riscript.js    run grammars/scripts (seeded, multi-pass), analysis, JSON <-> script
  js/lib/transforms.js  lab transforms registered with RiTa.addTransform
  js/lib/poets.js       which words real poets rhymed, from corpora/rhymes.txt
  js/lib/sound.js       sound index over RiTa's lexicon, near-rhyme scoring, palettes
  js/lib/moresounds.js  sounds for pool words RiTa's lexicon lacks (from CMUdict)
  js/lib/mosaic.js      two-word rhyme search
  js/lib/phrases.js     alliteration/assonance phrases from a tag pattern
  js/lib/render.js      visual poems: staircase, scatter and covered pages, SVG and PNG
  js/lib/shapes.js      visual poems: silhouettes filled with words, spirals, rings, waves and rain
  js/lib/scan.js        scansion: syllable stress, feet, meter of a line and of a verse
  js/lib/doctor.js      Draft doctor: rhyme schemes, repeats, parts of speech, readability
  js/lib/fit.js         lyric fitter: targets, measuring a line, swap suggestions
  js/lib/pronounceable.js  how easy an invented word is to say (0-100)
  js/lib/speak.js       "say it" (offline voices only) and tapped rhythm
  js/lib/lookup.js      asks wordtools' CMUdict about words RiTa would only guess
  js/lib/markov.js      n-gram models (suffix array), generation, next-word odds, text statistics
  js/lib/corpora.js     the list of texts and the model cache
  js/lib/db.js          small IndexedDB store (falls back to memory)
  js/lib/ladder.js      one-letter neighbours, anagrams, word ladders
  js/lib/morph.js       verb and noun forms
  js/lib/toolkit.js     shared widgets: word lists, filters, click mode, draft pad
  js/lib/pools.js       word pools: lists, your changes to them, and pools text -> RiScript context
  js/lib/poolsources.js @wordnet: and @search: words for pools
  js/lib/docs.js        documents kept in localStorage and wordtools /api/library (grammars, pools, dice tables)
  js/lib/library.js     grammar library, on top of docs.js
  js/lib/shelf.js       the Library page's list: everything saved, search and tags
  js/golden/           golden tests: cases.js (what's run), worker.js (the page), setup.js and compare.js (both)
  js/lib/place.js      where you were on each page, for Back and reload
  js/help.js           what each tool does, with an example (shown by js/views/help.js)
  golden/expected.json what every case should write
  js/lib/cheatsheet.js  tested RiScript examples
  generators/           poem forms (forms.json) and modes (poem/<mode>.json), as data
  pools/                127 themed word lists + index.json
  corpora/              public-domain texts + index.json; names/ has the name forge's lists
  corpora/poets/        poems by others saved in the vault, one text per writer. Git-ignored
  corpora/authors/      models of whole authors, made by authors.mjs. Git-ignored: 56 MB
  corpora/own/          your own writing, made by own-corpora.py. Git-ignored: this repo is public
  vendor/rita-4.1.0/    rita.min.js (+ .map) and RiTa's GPL-3.0 LICENSE
deploy/Caddyfile.snippet   how Caddy serves it
authors.mjs             ready-made models of whole authors into corpora/authors/ (--push)
own-corpora.py          turn vault writing into corpora/own/ and poets/ (--list, --push)
deploy.sh               make wikipi pull the pushed commit (see below)
```

## Search tools (M6)

| Page | Does |
|---|---|
| `#/tools/rhymes/light` | Perfect, slant (scored 0–100) and eye rhymes, the ones poets used first, with part-of-speech, syllable and stress filters. Merges RiTa's lexicon with CMUdict |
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
| `#/tools/doctor` | Draft doctor: checks your draft's rhyme, meter, repeated words, parts of speech and readability (M13) |

A word's sound comes from the first of these that has it: your own respelling (kept in the browser under `ritalab.sayas`), a fixed list of contractions, RiTa's lexicon, CMUdict via wordtools, the shipped list in `moresounds.js`, the word's base form plus its ending, RiTa's letter-to-sound guess. RiTa's own sounds for forms like "roses" are often wrong, so `soundOf` in `js/lib/sound.js` works them out instead. Use it rather than `RiTa.analyze`.

Scansion tries each meter on every line as a chain of feet, with a small cost for each substitution, and picks the meter that suits the whole verse. The costs are in `METERS`, `ON` and `OFF` in `js/lib/scan.js`.

**Rhymes that poets used (M14.7).** `site/corpora/rhymes.txt` holds how often nine poets, from Shakespeare to Dickinson, rhymed one word with another: about 31,000 rhymes in 14,000 pairs. Rhymes puts those first, with the count (`light 80×` for night), then slant rhymes by closeness, then words the poets rhymed with something else. `node rhymes.mjs` makes the file from `.corpus/`, using the Draft doctor's rhyme finder. It skips stanzas where less than 60% of the lines rhyme, because in blank verse a rhyme is mostly chance, and counts a poem that's in two books once. Only out-of-copyright poets are in it, because the file is in this public repo.

**Draft doctor.** Works on the shared draft and never changes it. *Worth a look* lists what stands out, and pressing one marks the place. For verse it finds the rhyme scheme (named patterns are in `SHAPES` in `js/lib/doctor.js`), and flags pairs that should rhyme going by the rest, lines off the beat, and lines with too many or too few beats, including ballad stanzas that go 4 and 3. Near and eye rhymes count when they fill a gap in the pattern. For prose it flags sentences over 40 words, and runs of sentences that start alike. For both: words used too often, repeats a few words apart, phrases that come back, filler, and *-ly* adverbs. A refrain is counted once. Reading ease is the Flesch score. Rhyme and meter stop at 200 lines. *Read it as* overrides the guess between verse and prose.

## Corpora and Markov (M8)

| Page | What it does |
| --- | --- |
| `#/corpora/texts` | Add a text by pasting, from a `.txt`/`.md` file, from Wikipedia/Wiktionary, or from the 60,000 Project Gutenberg books on the Pi (M14.2). Shows word count and type/token ratio |
| `#/corpora/generate/dickinson` | New lines in the style of a text: memory (n), strangeness, copy limit, length, start words, rhyme or pattern to end on, and a second text to blend in |
| `#/corpora/next/dickinson` | An editor that suggests the text's likely next words. Tab adds one; "Finish the line" writes the rest |
| `#/corpora/concordance/dickinson/sea` | Word counts, every use of a word in context (`rain*` works), and the words it keeps company with |
| `#/corpora/names` | Invented names from up to three name lists, filtered by how easy they are to say and by RiTa's lexicon |

Added texts and built models live in IndexedDB, per browser and per address. Models are cached by a hash of the text; one model serves every n.

`js/lib/markov.js` is the lab's own sampler rather than `RiTa.markov`, whose temperature works on raw counts (an 80/20 choice becomes 99.75/0.25), whose prompt has to start a sentence, and which can't blend two models. It uses RiTa's random numbers, so seeds work as usual.

**Your own writing.** `./own-corpora.py --list` shows what would go in; `./own-corpora.py` writes `site/corpora/own/`; `--push` also copies it to the Pi, where anyone on the home network can read it. It skips `Covers/` folders, songs whose `author:` isn't in `RITA_ME`, and notes with `corpus: false`, and won't write unless git ignores the folder.

**Other poets.** Save poems as notes in the vault's `Topics/Poetry` with an `author:`, and the same script makes one text per poet in `site/corpora/poets/`. They're usually under copyright, so they're git-ignored too. `--push` copies them to the Pi along with your own writing, but not the `books/` folder. Poems or lyrics you have as plain text can be added as `site/corpora/poets/books/<Name>.txt`; the script joins them with that writer's notes. Only public-domain texts belong in `site/corpora/` itself.

**Whole authors (M14.4).** `node authors.mjs` fetches the book collections from the Pi (wordtools' `python -m app.corpus` makes them) and builds one model for each author or group: 17 of them, from 0.2 to 8.4 MB. `--push` copies them to the Pi. The list is `MODELS` at the top of the script. They're under "Whole authors" on the Texts, Generate, Next word and Concordance pages. The browser only downloads the model and never has to build it. Run the script again after changing the collections, or after raising `VERSION` in `js/lib/markov.js`; the lab refuses models from another version.

**Authors in the modes (M14.5).** Romantic, Mystic and Surrealist poems can use the authors' own phrases: "Phrases from" (called "Cut up" in Surrealist), with the ones that suit the mode at the top. Surrealist can mix two: `#/poems/surreal/free/author-bible/author-verne`. The phrases are real ones, two to seven words long, because lines made up by the models scanned worse and read worse. Romantic and Mystic set them among the mode's own words: `cut` in `generators/poem/<mode>.json`, where `own` keeps the mode's word lists and `suits` lists the authors to put first. They come from `corpora/authors/<id>.txt`, 3,000 lines taken evenly from everything, so nobody downloads a whole model for a haiku. The Cosmic horror kit has two new sentences in Lovecraft's style on each sheet (`js/gen/passage.js`; a kit line with `{ "author": "lovecraft" }`). Voice lines lists the authors too, and starts from Austen in the historical genre and Wells in science fiction. Without the author files, all of these work as before.

**Words left out.** Some of these books use racist words. `js/lib/leaveout.js` lists the ones kept out of the phrases, the horror kit and voice lines. Generate, Next word and Concordance show the books as they are.

**A new name list** is a text file in `site/corpora/names/` with one name per line, plus a line in its `index.json`. Around 60 names or more work well.

## Word pools (M9)

| Page | What it does |
| --- | --- |
| `#/pools/theme/nature` | Every list in a theme: counts per part of speech, random samples |
| `#/pools/list/nature-flora` | One list. Click a word to remove it, add words, see the ones worth a second look (unusual part of speech, guessed pronunciation) |
| `#/pools/build` | Make a list from WordNet meanings, RiTa searches, typed words and other lists; filter, prune, save |

There are 12 themes: nature, mystic, romantic, surreal, literary, contemporary, historical (nine eras), scifi, fantasy, cyberpunk, cosmic and deepspace (sci-fi horror).

In a grammar's Pools tab, a line is `name: item, item`, where an item is:

| Item | Means |
| --- | --- |
| `heron` | the word itself |
| `@nature-flora` | a list, ready-made or yours |
| `@nature:nn` | every list in a theme with that part of speech (`nn vb jj ph`) |
| `@wordnet:bird.n.01` | common words under one WordNet sense. Add `&rare`, `&phrases`, `&main` (main meanings only) or `&depth=1`. Needs wordtools |
| `@search:pos=jj&stress=10` | words from RiTa's lexicon by `pos stress syl like sound palette` |

**Where changes go.** Lists you make, and your changes to ready-made ones, are documents of kind `pool` in wordtools' `/api/library` and in the browser. The files in `site/pools/` stay as shipped. A change applies to every grammar that uses the list, so an old seed can then give a different result.

**Adding a ready-made list.** Put `<theme>-<name>.txt` in `site/pools/` (one entry per line, `#` for comments; the builder's *Download .txt* writes this format) and add a line to `index.json`. Use base forms for verbs and singulars for nouns. `noun` says whether entries take "a": `count`, `mass` or `mixed`.

## Poems (M10)

`#/poems/nature/haiku` writes poems in a mode and a form. Modes: **nature** (pick a season), **mystic** (invocation, vision, revelation; pick a path of light or shadow), **romantic** (storms, ruins, gardens, love letters; pick a subject: beloved, absence, sublime or ruins) and **surrealist** (impossible comparisons; pick a dream: house, sea, feast or machine). Forms: haiku, tanka, cinquain, couplet, quatrain (ABAB, AABB, ABBA), ballad stanza, limerick, ode stanza (romantic only so far), sonnet, villanelle, pantoum, ghazal and free verse. Each poem has its own seed, which gives the same poem again as long as the word lists and rules haven't changed.

RiScript decides what a line says; `js/gen/engine-poem.js` decides which words go in it:

1. A mode's **plan** for the form names the rules to use in order, e.g. `["scene", "turn", "close2"]`.
2. Each rule expands to one or more lines split by ` / `, with slots left in: `the <bird> <bird_v:s> over the <water>,`
3. The slots are filled so the line has exactly the right syllables, its stresses suit the meter, and its last word rhymes. Rhymes come from the mode's own words.
4. If a wording can't fit, another is tried, then a fresh stanza. Slant rhymes are used if you allow them or if nothing else fits; the poem is then marked.

| Slot | Gives |
| --- | --- |
| `<bird>` | a word from the mode's pool `bird` |
| `<bird:a>` `<bird:pl>` | a heron, herons |
| `<bird_v:s>` `:ed` `:ing` `:pp` | sings, sang, singing, sung |
| `<beast=who>` | remembers the word: later `<beast=who>` slots repeat it |

**Adding a mode.** Write `site/generators/poem/<id>.json` and add it to `index.json` there. It holds `pools` (written like a grammar's Pools tab, or `{"by": "season", "all": …, "of": {…}}` to depend on a variable), `vars` (pickers such as season), `plans` (for each form's `plan`, one or more lists of rules whose lines add up to the form's) and `rules`. A mode only offers the forms it has plans for. `soften` swaps closing rules for others in every stanza but the last.

A wording that can never fit a form's syllables or meter is skipped silently, so check that each one turns up. Words outside RiTa's lexicon need a line in `js/lib/moresounds.js`, or their stress is a guess.

**Cut-ups.** `#/poems/surreal/haiku/blake` writes from scraps of a text (any on the Texts page) instead of the word lists. `js/gen/cutup.js` snips the text into whole phrases and sorts them by the part they can play:

| Pool | Example |
| --- | --- |
| `what` `whats` | an infant crown, the steps of the sun |
| `where` `when` | upon clouds, when the meadows laugh |
| `says` | the mire was deep |
| `does` | is healthy, hid from him (follows one thing) |
| `did` | hid from him (follows one thing or many) |
| `doing` | walking round the fold |

A mode's `cut` section has its own `plans`, `rules` and `soften` that use those pools; the engine then fits syllables, beats and rhymes as usual. Two scraps from one line never meet in a stanza, and a whole line of the text is never a scrap. Words whose sound would be a guess are left out, so a seed gives the same poem with or without wordtools. Texts under about 2,000 words are too short for sonnets.

**Your words.** Up to five words of yours go into every poem, in whatever form the line needs (forgive → forgives, forgiven). The page guesses what each one is (thing, person or animal, name, verb, adjective, adverb), and you can change it. A capital means a name. `js/gen/yourwords.js` finds the slots a word can take: "a" needs something you can count, a name takes the place of "the gate", and an adverb follows a verb. The engine spreads the words over the poem and tries again until they fit; any that don't are listed under the poem. With no words, seeds give the same poems as before.

A mode's `kinds` says what its pools hold, so your words know where to go: `noun`, `being`, `place`, `adj` (before a noun), `pred` (after "is"), `mod` (other words that can stand before a noun), `alone` (verbs like sleep) and `acts` (verbs like carry). Your words never go in pools that aren't listed.

**Lyrics (M10.10).** `#/poems/lyric/full` writes songs. The page is `js/poems/song.js`, the song engine `js/gen/song.js`, and the words and lines are in `generators/poem/lyric.json`.

- **Shapes:** verse/chorus/bridge, verse and chorus, chorus first, with a pre-chorus, or three verses. The chorus and pre-chorus are written once and come back word for word.
- **Hook:** yours or a written one. It starts the chorus, ends it, or both, and gives the song its title. If your hook has too few rhymes to end the chorus, it starts it instead, and the note says so.
- **Suggest hooks:** say what the hook is about, and a sound to rhyme with if you like, and tap one of the lines. The words come from Rhymes that mean (`js/lib/meaning.js`, so this needs wordtools); `js/gen/hooks.js` puts them at the end of the mode's hook lines and of `idea_noun`, `idea_verb` and `idea_adj`, which suit any noun, verb or adjective.
- **Lines:** verse, chorus and bridge each take a target as in the Lyric fitter: syllables (`8 6 8 6`, 4 to 11 a line, up to 8 lines) or a stress grid (`x X x X | x X x`). Plain counts get a steady beat that ends strong. Lines of 6 to 8 syllables have the most to choose from.
- **Moods:** heartbreak, love, road, city, home. Each has its own words and its own rules, named `verse1_road` and so on. `verse1` is one line and `verse2` two that belong together; the same goes for `chorus`, `pre` and `bridge`.
- **Rhyme words** come in three pools: `end` (after "the"), `cend` (after "a", "my", "one more") and `mend` (no article: rain, gold, tears).

**Visual poems (M10.8a, b).** `#/poems/visual/stairs`, `/scatter`, `/fill` and `/line` set a poem out as a picture: one written in any mode and form, or your own text (up to 300 words). The page is `js/poems/visual.js`; staircase, scatter and the drawing are in `js/lib/render.js`, shapes in `js/lib/shapes.js`.

- **Pieces:** words, phrases or whole lines move together. Phrases never end on a word like "the" or "of".
- **Staircase:** going down, climbing, or there and back. A line of the poem is one flight.
- **Scatter:** drifting keeps the reading order, blown apart doesn't. Pieces never overlap, even tilted. "Scatter again" goes to the next arrangement; the same seed and arrangement always give the same picture.
- **Filled shape:** tree, pine, moon, heart, leaf, raindrop, fish, boat, cat or bottle. `shapeUp()` tries a range of type sizes and shares the words out among the rows so each is as nearly full as it can be; words may be squeezed to 90% or stretched to 118%. To add a silhouette, put a closed outline 480 wide in `OUTLINES` (M, L, C and Z only) and its name in `SHAPES`.
- **Along a line:** a spiral read from the outside in, rings, waves (a line of the poem each) or rain (each line falls down the page).
- **Repeating:** a poem of under about 65 words is repeated in full, fainter, until a silhouette, spiral or ring is full (about 100 words). It can be turned off.
- **Saving:** PNG or SVG, dark on light paper. Copying gives plain text spaced out to match, in a code block for Markdown so Obsidian keeps the gaps.
- Letter widths are estimated and each piece is fitted to its estimate, so every device shows the same layout.

**Erasure poems (M10.8c).** `#/poems/erasure/blake` covers most of a passage and leaves a poem. The passage comes from any text on the Texts page, or one you paste (up to 300 words). The page is `js/poems/erasure.js`, the word choosing `js/gen/erase.js`, and the drawing `pageSvg()` in `js/lib/render.js`.

**From a Gutenberg book (M14.8a).** Text → *Search 60,000 books…* finds one on wikipi, or *Surprise me* picks from the 2,000 most read in English and American literature. The address is `#/poems/erasure/pg-2701` (the book's number), and the last six stay in the list. The book is read from wikipi each time, not saved in the browser, so this needs wikipi. A passage starts where a paragraph does; with something in *About*, it's one of the 30 pages that say most about it. The search is shared with the Texts page (`js/corpora/books.js`). Words in `js/lib/leaveout.js` are never kept.

- **How it chooses:** the passage is split into one stretch per line of the poem. In each, it finds the best path through the words, in order, that makes a small sentence or phrase ("the" + noun + verb, and so on), with verbs that agree. `FAMILIES` lists the shapes. "Single words" skips the grammar.
- **About** finds a passage with words near yours in meaning and leans towards keeping them. Near words need wordtools; without it, only the ones you typed count. **Sounds** leans towards a sound palette.
- **Choose words** shows the whole passage: tap a word to keep or cover it (arrow keys and space work too).
- **Covers:** blacked out, faded or rubbed out. Saved pictures don't contain the covered words, except when faded.
- "Erase again" keeps the passage and goes to the next version. The same text, settings, seed and version always give the same poem.

**Ekphrastic poems (M10.9a).** `#/poems/ekphrastic/free` writes about a picture you describe (up to 300 words). The page is `js/poems/ekphrastic.js`, the lines `generators/poem/ekphrastic.json`, and the reading `js/gen/scene.js`.

- `readScene(text)` sorts the description into the figure and its pronoun, things, places, what the figure is doing, and what else is going on. It's a small parser over RiTa's part-of-speech tags, so it misreads some sentences: the page shows what it found, and tapping an item leaves it out.
- `sceneMode(mode, scene, { medium, artist })` puts those words into the mode's pools. `{they}`, `{is}`, `{s}`, `{frame}` and so on in a rule are written in to agree with the figure and the medium; rules that need something the picture hasn't got are dropped. `{paint}` marks a line only for paintings.
- A mode's `arc` gives each form a list of stages (what the eye sees, the figure, outside the frame, the artist). A poem of several stanzas goes through them in order. `apart` keeps a word from turning up twice in a line, and `again` lets the picture's own words return in the next stanza.

**Ekphrastic poems from Wikipedia (M10.9b).** "Start from" lists 51 famous artworks by movement (`generators/poem/gallery.json`, titles only), and "Look it up" takes any other. To add one to the list, use its exact article title. The title is kept in the address: `#/poems/ekphrastic/haiku/American%20Gothic`.

- The article comes from Kiwix through wordtools (`/words/api/corpus/wiki`). `js/gen/artwork.js` picks up to six sentences (120 words) that say what the picture shows, skipping history, opinions, copies and explicit passages, and finds the artist and the kind of work.
- The sentences go in the description box to edit, with a Wikipedia credit (CC BY-SA 4.0) that is also in the Markdown you copy or save.
- Some articles say little about how the work looks; the page then asks you to add your own words.

**Something to read beside it (M14.8b).** Under the poems is a passage from a book of the picture's own time. "Made in" holds the year (`1665`, `c. 1500`, `130 BC`), read from the article by `yearOf()` in `js/gen/artwork.js`; leave it empty for no passage.

- The books are in `generators/poem/period.json`: 87 of them, from Homer to 1929, each with the year it was written or came out. `from` is its first words, so an editor's introduction is never quoted, and `until` is where the notes begin. To add one, use its Gutenberg number.
- `js/gen/period.js` looks through the three books nearest in time (they come from wikipi) and starts with the passage that shares most things and colours with the picture. Passages with notes, numbers, sexual violence or the words in `js/lib/leaveout.js` are skipped.
- Gutenberg has little after 1929, so a later picture gets the nearest there is, and the page says how many years apart they are.

**Refrain forms.** The villanelle, pantoum and ghazal are written in one go, because their lines depend on each other.

- **Villanelle:** `refrains` marks the lines that repeat (`1` and `2`). The engine writes each once and copies it.
- **Pantoum** (3–6 stanzas): lines 2 and 4 come back as 1 and 3 of the next stanza, and the last stanza ends on the first line. Plans: `pantoum` for the first stanza, `pantoum_next` for the new lines of each one after. The last stanza is all repeats.
- **Ghazal** (3–7 couplets): the rhyme comes just before the refrain words, picked from the mode's `radifs`. Those are two syllables with the beat on the second ("again", "in vain"). Plans: `ghazal`, `ghazal_next`, `ghazal_end`.

A villanelle needs seven words on one rhyme, so each mode has an `end` pool of words picked for their rhymes, and `echo` rules that end in it. If a line can't be finished, the engine steps back a few lines and picks again. Cut-ups can write these forms too, but a short text may not have enough rhymes.

**Adding a form.** Add it to `site/generators/forms.json`; its `note` explains the fields.

## Stories (M11)

`#/stories/three-act` writes a story as a set of linked cards, to write from: premise, protagonist, antagonist, setting, then the beats and an ending. Lock (🔓) the cards you like and *Re-roll the rest*, or re-roll (🎲) one card. The structures are three acts, a beat sheet, kishōtenketsu, a light hero's journey, and a mystery whose clues point to its culprit. Scenes, lines of dialogue and plot twists can be added. `#/stories/card/scene` and the other pills write several of one kind of card. It works without wordtools.

The page is `js/stories/write.js` and the engine `js/gen/engine-story.js`. The words are in `generators/story/`:

- `everyday.json`: the world. A rule starting `#` is a **fact**: picked once per story and shared, so names, wants and places agree. Other rules are picked wherever they're used. A list can depend on a fact (`"by": "aim"`), and a choice can carry fields that go with it (a goal's stake, and how it's won or lost). Facts can use each other in any order, but not in a circle.
- `cards.json`: the card types. `owns` lists the facts picked with a card, so re-rolling it changes them and other cards are written again to match. `lines` are RiScript.
- `structures.json`: which cards, in what order, with titles and notes of their own.

**Genres.** The *Genre* menu changes the world: everyday, literary (a memory with a hole in it, an epiphany, small stakes, open endings), contemporary (work, city and online life, who's watching, phone notifications), historical (nine eras) and science fiction (five kinds, a "what if" chain, and ship, station and planet cards to add). `#/stories/mystery/historical` opens one; everyday is left out of the address. Locked cards belong to their genre, so changing it unlocks them.

A genre is one file in `generators/story/`, listed in `index.json` and laid over `everyday.json`:

- `rules`: replace the rule or fact of the same name. `"+name"` adds choices to it instead.
- `cards`: new card types, or changes to one (`also` adds lines, `owns` adds facts). `add` puts a card into every structure, `after` the first card named that it has. `extras` can be added by hand; a card with `once` only once.
- `choose`: facts to pick from a menu, like the era. `pools`: rules made from word lists, with your changes to those lists.

**Eras.** `./era-pools.py rome` lists the foods, workers, things, places and events that the offline Wikipedia's articles about an era mention, using WordNet to tell which is which. The lists in `site/pools/<era>-*.txt` were chosen by hand from that; a few entries were added from general knowledge, and `./era-pools.py --check` names them. The plots are shared between eras, with some kept for older or newer ones. Treat the details as a place to start reading, not as a source.

**Voice lines.** `#/stories/voice` makes new lines in the style of any text on the Corpora pages, then bends them by a way of speaking (`generators/story/voices.json`: every *Voice* in the genres has at least three patterns). *Hear … talk* on a character's card opens it with their voice. The lines aren't about the story: they give you a rhythm to write into.

**Locks.** A locked card holds every fact it was written from, so the cards that change still agree with it. Some cards come entirely from others (a mystery's clues from its culprit); re-rolling one says which card to re-roll instead. The main character's name and pronoun are yours to change even in locked cards. Once cards are locked or re-rolled one by one, the seed alone no longer brings the story back, and the Markdown says so.

## Game table (M12)

**Dice tables.** `#/ttrpg/tables` rolls on random tables that lead to other tables, and shows every die. Seven sets for play are ready-made (a fantasy road, a fantasy adventure, slow horror, cosmic horror, cyberpunk, deep space horror, any game), and an eighth holds the lines of the NPC cards. *Write your own* starts a new set or copies a ready-made one, and checks it as you type. The engine is `js/gen/engine-table.js`, and a set is a text file in `site/generators/ttrpg/tables/`, listed in `index.json`:

```
gate: Threat 0-6, start 0

# Encounters (d12 + threat)
1-3: {a @fantasy-people}, going the same way
4-9 (threat 3+): {d4+1} {Beasts}, hungry {threat +1}

# Beasts
- wolves (x3)
- wild pigs
```

- **Dice:** `d4` to `d100`, `2d6`, `d6 * 10`, `d66`, and a gate's name added on. Without dice or numbers, a die is chosen that gives every row its fair share; what's left over is rolled again.
- **`{ }`:** another table (`{Beasts}`, `{a Beast}`, `{2 Beast}` for two different ones, `{=Beast}` for the one already rolled), dice, a gate's number, or a word pool (`{@fantasy-things}`). `[rain | hail]` picks one.
- **Gates** are numbers kept during play, such as party level, threat or sanity. They open and close rows and move the dice. A single roll changes them by itself; a handful to choose from doesn't. The *Chance* column follows them.
- A table can lead to itself ("roll twice"), but a row can't land on itself, and one result never takes more than 400 rolls.

**Markdown.** *Copy as Markdown* gives the table and every table and word list it leads to, with `[[#heading]]` links, to roll with real dice. The headings are found in the note you paste into. The same Markdown can be pasted back into *Write your own*, and so can most `| d6 | … |` tables.

Your own sets are saved like grammars, in this browser and on wikipi. That needs a wordtools that knows the kind `table`; an older one refuses, and the set stays in the browser.

**NPCs.** `#/ttrpg/npc` writes somebody to meet, for fantasy, cyberpunk, cosmic horror, deep space or modern games: name, who they are, look, voice, want, secret, and how they stand with the party. Lock or re-roll any line; locked lines survive a change of setting. A group of 3–10 never shares a line. Names are forged from the name forge's lists, voices link to Voice lines (`clashes` in `index.json` keeps apart sounds and ways of speaking that contradict each other), and the rest comes from `tables/people.txt` (half from anywhere, half from the setting). The settings are under `npcs` in `index.json`. The engine is `js/gen/npc.js`.

**Session sheets.** `#/ttrpg/kit/cyberpunk` fills a page of prep in one click: the job, the company, the place, the gang, a fixer, somebody in the way, the system and its guard programs, implants for sale, street slang, and three things that go wrong. Names are shared, so the company in the job is the company on its card. Lock (🔓) the parts you like and *Re-roll the rest*; a name that a locked part uses stays everywhere. Heat makes the trouble worse. *Copy as Markdown* gives the whole page.

`#/ttrpg/kit/deepspace` does the same for one dead ship: the contract, the ship, its distress call, three rooms, what's left of the crew, a survivor, the company's person, what's in there, the hold, and what breaks. Dread makes the ship and the people worse. Each kit keeps its own sheet when you switch.

`#/ttrpg/kit/fantasy` is an evening's adventure: a town and its trouble, the job and its catch, the inn and who's in it tonight, two people, a dungeon in five rooms (a guard, a test, a trick, the worst of it, the prize), a monster, something magic, the other side, and what happens if nobody helps. The monster is a re-skin: whose numbers to use, and what to change. Danger makes it worse for the town.

`#/ttrpg/kit/horror` is a case to look into: how it starts and what doesn't fit, a newspaper and a letter, three places to look, a witness, somebody who'd rather you stopped, the book and what it costs to read, a cult, what's underneath, wrong details for a quiet moment, and three moments that cost sanity. Doom makes them cost more. The books, authors and names are all invented.

**Rumors & hooks.** `#/ttrpg/hooks/<kit>` writes four rumors with the truth behind each, three hooks (ways in for the party), and three complications: for when it's slow, when they're winning, and when they're stuck. With *Use the names on my session sheet* they talk about the same town, company or ship as your sheet. Lock, re-roll and copy as on the sheet; a locked part keeps its names. They come from the tables `Rumor`, `Rumor truth`, `Hook`, `If it’s slow`, `If they’re winning` and `If they’re stuck`, which every kit's set needs (with `Scene opens`, `Scene closes` and `First words`, for the prompts), and the heading is `"talk"` in the kit's JSON.

**Three clues.** `#/ttrpg/clues` writes a mystery: what happened, who did it, why, where the missing thing is, and two people who only look guilty. Every answer has three clues of different kinds (to find, somebody says, to notice, to read) and one to spare (🔁 swaps it in, *Another clue* adds it). Write over anything: it locks as you type. Tick clues as the party finds them; they're ticked in the Markdown as well. *Write my own* starts with empty questions, counts the clues still to write, and has ideas for each (💡). The setting only picks the names.

The mysteries are in `generators/ttrpg/clues.txt`: each answer under `# who`, `# why` or `# where` has four lines, one per kind. `{it}` is what's missing in the crime. An answer or crime marked `| victim` needs somebody who was hurt or taken. The engine is `js/gen/clues.js`.

**Roleplay prompts.** `#/ttrpg/prompts/<kit>` has lines to say at the table: three to open a scene and two to leave it on, somebody's first words, how they answer when they're asked for something (hostile, wary, doesn't care, friendly, devoted), and questions for the players to ask each other. Names, locks and copying work as they do on Rumors & hooks. `Scene opens`, `Scene closes` and `First words` are in every kit's set; the rest are in *Any game*.

**Session recap.** `#/ttrpg/recap` turns your notes, one to a line, into something to read out: told by you, as a trailer, in a letter home, in a log, or by somebody at the bar. It changes who the party is to suit (*Met the priest* becomes *You met…*, *We met…* or *They met…*), leaves what's in quotes alone, and keeps lines that end with a question mark for the end. It adds remarks, never events. The tellers are in `generators/ttrpg/recap.txt`, and the engine is `js/gen/recap.js`.

**Adding a kit.** Write its tables as `tables/<id>.txt`, then `kits/<id>.json`, and list both in `index.json`. The kit names its dice tables, an NPC setting, a heading (`"The {=Ship}"`), and its sections:

```json
{ "id": "place", "title": "The place", "facts": ["Place name"],
  "lines": [["Name", "{=Place name}"], ["Light", "{Neon}"], ["The catch", "{Place catch}"]] }
```

`facts` are tables rolled once for the whole sheet: `{=Place name}` gives the same place in every section and in any row they lead to. A section can be an NPC (`"npc": true`, with `lines` for anything more), and `"rising": true` puts its lines in table order. The engine is `js/gen/kit.js` and needs no changes for a new kit.

## Workbench (M5)

`#/workbench` is a RiScript editor:

- **Two modes:** Grammar (a JSON object of rules, expanded from `start`) and Script (plain RiScript with `$name=[…]` lines). Switching converts between them.
- **Runs** ×1–250 with unique and sort options. **Trace** shows how the first result was built; the **Rules** tab flags undefined names and rules that `start` never reaches.
- **Lab transforms** (`js/lib/transforms.js`): `.rhyme() .slant() .allit() .eye() .asson() .mosaic()`, sound palettes (`.soft() .harsh() .dark() .bright()`), meter (`.iamb() .trochee() .dactyl() .anapest() .amphibrach() .spondee() .mono()`), syllables (`.syl1()`–`.syl4()`, `.word()`), WordNet (`.syn() .ant() .broader() .narrower()`, via wordtools `/api/related`) and verb forms (`.past() .third() .ing() .pp() .plural() .a()`). They act on the last word of their input. WordNet misses are fetched between passes and the run repeats with the same seed, so results stay reproducible.
- **Word pools:** `bird: @birds` or `color: red, amber` in the Pools tab gives `$bird`, `$color`. See "Word pools" above.
- **Library:** saved grammars go to this browser and to wikipi (wordtools `/api/library`, files in `/srv/apps/wordtools/library`, included in the nightly backup), so every device sees them. Newest `updated` wins. Import/export as JSON.
- **Library page (M13.2):** `#/library` lists starred results, grammars, word lists and dice tables together. Search needs every word you type (also inside the text), `"in quotes"` finds a phrase, and `#tag` looks only at tags. Anything can have tags, which go into the frontmatter when a result is copied or downloaded as Markdown. Starred results stay in the browser until you press *Put on wikipi*, which stores them in `/api/library` as kind `output`. Tags are looked after by `docs.js`: `put()` keeps the ones a document has, and only `tag()` changes them.
- **Phones (M13.4):** below 760 px the menu is behind a button, everything you tap is at least 44 px (apart from links inside a sentence), and text boxes use 16 px text (smaller, and an iPhone zooms in when you tap one). These rules are at the end of `css/lab.css` and also cover touch screens of any size.
- **Your place on a page:** `js/lib/place.js` starts each tool at its top, and Back or reload returns to where you were. When a view changes its own address, write `history.replaceState(history.state, '', …)`: with `null`, Back forgets the place.
- **Help (M13.6):** `#/help` lists every tool with a paragraph and an example, and the Help button on each page opens the same thing there. The words are in `js/help.js`, keyed by the tool's address: a new tool needs an entry, or its page has no button. Generator examples are read from `golden/expected.json`, so they're always what the lab really writes.
- **Golden tests (M13.5):** 263 cases with fixed seeds cover every generator: each poem mode and form, song shape, genre, kit, table set, voice and name list, and the cheat sheet's examples. Run `node golden.mjs` before you publish, or open `#/tests` (linked at the bottom of the home page). A change you meant is kept with `node golden.mjs --update`; commit `site/golden/expected.json` with it, so git shows what changed. `node golden.mjs story voice` runs only the cases whose names start with those words.
  - A new form, genre, kit, voice or table set gets a case by itself, and is listed as new until you update.
  - The tests leave out your own lists, tables and pronunciations, private texts and wordtools. Their clock counts looks, not seconds, so slow devices get the same results.
  - Anything worked out once and kept while a poem is being written has to go through `aside()` in `engine-poem.js`. Otherwise it moves RiTa's random numbers on, and the same seed gives another poem depending on what came before.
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

See the "RiTa Lab Plan" note in the vault (`Personal/Computer/homelab/`). M4 (shell), M5 (RiScript workbench), M6 (search tools), M7 (sound and scansion), M8 (corpora and Markov), M9 (word pools) and M10 (poem generators) are done. M10 has the engine, the basic forms, and the nature, mystic, romantic and surrealist modes, refrain forms, cut-ups, your own words, lyric mode, visual layouts and shapes, erasure, and ekphrastic poems from a description or a Wikipedia article. M11 (stories) has the engine, card types, structures, five genres and voice lines. M12 (game table) has the table engine, NPC cards, the fantasy, cyberpunk, deep space horror and cosmic horror kits, rumors and hooks, mysteries with three clues, roleplay prompts and session recaps. That's all of M12. M13 has the Draft doctor, the Library browser, the golden tests, the help and the phone layout so far. M14 has Gutenberg search on the Texts page models of whole authors, and those authors in the poem modes, the horror kit and voice lines, rhymes ranked by what poets used, erasure poems from Gutenberg books, and period passages beside artwork poems.

## Licences

RiTa is GPL-3.0 (`site/vendor/rita-4.1.0/LICENSE`). No licence has been chosen for the RiTa Lab code yet. Because it ships RiTa, a public repository would be distributing GPL code, so GPL-3.0 is the simplest choice.
