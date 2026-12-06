# RiTa Lab

Offline writing tools for poetry, song lyrics and fiction, built on [RiTa](https://rednoise.org/rita/) 4.1.0. It's a static site with no build step: plain HTML, CSS and ES modules, and RiTa runs in the browser. It's served from a Raspberry Pi homelab ("wikipi") at `http://rita.lab` and `http://wikipi.local/rita/`.

Word data that RiTa doesn't bundle (WordNet senses, Wiktionary definitions) comes from the companion **wordtools** API, which Caddy proxies at `/words/api/` on the same origin.

## Layout

```
site/
  index.html            shell: header, sidebar, <main id="view">
  css/lab.css           light/dark tokens and shared components
  js/app.js             hash router (#/tools/word/light, #/workbench, #/library ...)
  js/lib/               dom helpers, localStorage, seed bar, output panel,
                        favourites, Markdown export, wordtools client
  js/views/             one module per page; render(args) -> { el, title, cleanup?, mounted? }
  js/lib/riscript.js    run grammars/scripts (seeded, multi-pass), analysis, JSON <-> script
  js/lib/transforms.js  lab transforms registered with RiTa.addTransform
  js/lib/pools.js       word pools -> RiScript context
  js/lib/library.js     grammar library (localStorage + wordtools /api/library)
  js/lib/cheatsheet.js  tested RiScript examples
  pools/                starter word lists
  vendor/rita-4.1.0/    rita.min.js (+ .map) and RiTa's GPL-3.0 LICENSE
deploy/Caddyfile.snippet   how Caddy serves it
deploy.sh               make wikipi pull the pushed commit (see below)
```

## Workbench (M5)

`#/workbench` is a RiScript editor:

- **Two modes:** Grammar (a JSON object of rules, expanded from `start`) and Script (plain RiScript with `$name=[…]` lines). Switching converts between them.
- **Runs** ×1–250 with unique and sort options. **Trace** shows how the first result was built; the **Rules** tab flags undefined names and rules that `start` never reaches.
- **Lab transforms** (`js/lib/transforms.js`): `.rhyme() .slant() .allit()`, meter (`.iamb() .trochee() .dactyl() .anapest() .amphibrach() .spondee() .mono()`), syllables (`.syl1()`–`.syl4()`, `.word()`), WordNet (`.syn() .ant() .broader() .narrower()`, via wordtools `/api/related`) and verb forms (`.past() .third() .ing() .pp() .plural() .a()`). They act on the last word of their input. WordNet misses are fetched between passes and the run repeats with the same seed, so results stay reproducible.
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

See the "RiTa Lab Plan" note in the vault (`Personal/Computer/homelab/`). M4 (shell) and M5 (RiScript workbench) are done; M6 is the writer's search tools.

## Licences

RiTa is GPL-3.0 (`site/vendor/rita-4.1.0/LICENSE`). No licence has been chosen for the RiTa Lab code yet. Because it ships RiTa, a public repository would be distributing GPL code, so GPL-3.0 is the simplest choice.
