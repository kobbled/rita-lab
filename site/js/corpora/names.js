// Name forge (M8.8, T12): invented names from the letter patterns of a list, kept if they can be said.
import { h, copyWithToast, route, toast } from '../lib/dom.js';
import { load, save } from '../lib/store.js';
import { nextSeed, seedBar } from '../lib/seed.js';
import { modelOf, nameLists, namesOf } from '../lib/corpora.js';
import { generate } from '../lib/markov.js';
import { pronounceability } from '../lib/pronounceable.js';
import { ipaOf } from '../lib/sound.js';
import { isFavourite, toggleFavourite } from '../lib/favourites.js';
import { sayButton, stop, voiceBar } from '../lib/speak.js';
import { select, textInput } from '../lib/toolkit.js';
import { field, numberField } from './shared.js';

const CLOSE = [[3, 'Loose'], [4, 'Balanced'], [5, 'Close to the list']];
const EASE = [[0, 'Anything'], [65, 'Sayable (65+)'], [85, 'Easy (85+)']];
const title = s => s.replace(/(^|[\s'-])\p{L}/gu, c => c.toUpperCase());

export function render() {
  const o = { flavours: ['old-english'], n: 4, ease: 65, min: 5, max: 10, count: 24, start: '', end: '', own: '', ...load('corpora.names', {}) };
  const keep = () => save('corpora.names', o);
  const set = (key, number = false) => v => { o[key] = number ? Number(v) : v; keep(); };
  const pills = h('div', { class: 'row' });
  const out = h('section', { class: 'card' }, h('p', { class: 'empty' }, 'Press Forge names.'));
  const own = h('textarea', { class: 'paste', 'aria-label': 'Your own list', placeholder: 'One name per line. Twenty or more work best.', value: o.own });
  own.addEventListener('input', () => { set('own')(own.value); });
  const ownBox = h('div', { hidden: true }, own);
  let lists = [], running = 0;

  function paintPills() {
    const all = [...lists.map(l => [l.id, l.name]), ['own', 'My own list']];
    pills.replaceChildren(...all.map(([id, name]) => {
      const on = o.flavours.includes(id);
      return h('button', { type: 'button', class: `pill${on ? ' on' : ''}`, 'aria-pressed': String(on), onclick: () => {
        o.flavours = on ? o.flavours.filter(x => x !== id) : [...o.flavours, id].slice(-3);
        if (!o.flavours.length) o.flavours = [id];
        keep();
        paintPills();
        if (!(id === 'own' && !own.value.trim())) run();
      } }, name);
    }));
    ownBox.hidden = !o.flavours.includes('own');
  }

  function row({ name, p }, seed) {
    const star = h('button', { type: 'button', class: 'icon' });
    const paint = () => { const on = isFavourite(name, seed); star.textContent = on ? '★' : '☆'; star.classList.toggle('starred', on); star.title = on ? 'Remove from favourites' : 'Add to favourites'; star.setAttribute('aria-label', `${star.title}: ${name}`); };
    star.addEventListener('click', () => { toast(toggleFavourite({ text: name, seed, generator: 'name forge' }) ? 'Added to favourites' : 'Removed from favourites'); paint(); });
    paint();
    return h('div', { class: 'name' },
      h('button', { type: 'button', class: 'linkish big', title: 'Copy', onclick: () => copyWithToast(name, `Copied “${name}”`) }, name),
      h('a', { class: 'small muted', href: route('tools', 'sound', name.toLowerCase()), title: `${p.score}/100, ${p.verdict}${p.reasons.length ? `: ${p.reasons.join('; ')}` : ''}` }, p.sound ? `/${ipaOf(p.sound)}/` : ''),
      h('span', { class: 'acts' }, sayButton(name, '🔊'), star));
  }

  async function run() {
    const mine = ++running;
    out.replaceChildren(h('p', { class: 'empty' }, 'Forging…'));
    try {
      const chosen = [];
      for (const id of o.flavours) {
        const entry = lists.find(l => l.id === id);
        const names = id === 'own' ? own.value.split(/[\n,;]+/).map(s => s.trim()).filter(s => /\p{L}/u.test(s)) : entry ? await namesOf(entry) : [];
        if (names.length) chosen.push(names);
      }
      if (!chosen.length) { out.replaceChildren(h('p', { class: 'empty' }, 'Add some names to your list first.')); return; }
      const sources = [];
      for (const names of chosen) sources.push({ model: await modelOf(names, { chars: true }), weight: 1 / chosen.length });
      if (mine !== running) return;
      const real = chosen.flat().map(s => s.toLowerCase());
      const start = [...o.start.toLowerCase().trim()], tail = o.end.toLowerCase().trim();
      const seen = new Set(), found = [];
      const seed = nextSeed();
      const t0 = performance.now();
      while (found.length < o.count && performance.now() - t0 < 5000) {
        const g = generate(sources, {
          n: o.n, min: Math.min(o.min, o.max), max: o.max, prompt: start, ending: Math.min(o.n - 1, 3), ms: 1200,
          accept: letters => {
            const w = letters.join('');
            // not a real name from the list or a piece of one, and not an English word
            if (seen.has(w) || (tail && !w.endsWith(tail)) || real.some(r => r.startsWith(w)) || RiTa.hasWord(w)) return false;
            seen.add(w);
            return pronounceability(w).score >= o.ease;
          },
        });
        if (!g) break;
        const w = g.tokens.join('');
        found.push({ name: title(w), p: pronounceability(w) });
        if (found.length % 8 === 0) { await new Promise(f => setTimeout(f)); if (mine !== running) return; }
      }
      if (!found.length) { out.replaceChildren(h('p', { class: 'empty' }, 'No name fits. Try Loose, a wider length, or a different start or ending.')); return; }
      found.sort((a, b) => a.name.localeCompare(b.name));
      out.replaceChildren(h('div', { class: 'output-head' },
        h('span', { class: 'meta' }, `${found.length} name${found.length === 1 ? '' : 's'} · seed ${seed}${found.length < o.count ? ' · that’s all that fit' : ''}`),
        h('button', { type: 'button', class: 'ghost', onclick: () => copyWithToast(found.map(f => f.name).join('\n'), 'Copied all') }, 'Copy all')),
      h('div', { class: 'names' }, found.map(f => row(f, seed))));
    } catch (e) { out.replaceChildren(h('p', { class: 'err' }, e.message)); }
  }

  nameLists().then(l => {
    lists = l;
    const ids = new Set([...l.map(x => x.id), 'own']);
    o.flavours = o.flavours.filter(x => ids.has(x));
    if (!o.flavours.length) o.flavours = [l[0]?.id || 'own'];
    paintPills();
    run();
  });

  const text = (key, label, hint) => { const t = textInput(o[key], label, hint); t.addEventListener('input', () => set(key)(t.value)); t.addEventListener('keydown', e => { if (e.key === 'Enter') run(); }); return t; };
  return {
    title: 'Name forge',
    cleanup: () => { running++; stop(); },
    el: h('div', {},
      h('h1', {}, 'Name forge'),
      h('p', { class: 'lede' }, 'New names from the letter patterns of real or made-up ones. Pick up to three flavours to mix them.'),
      h('section', { class: 'card' }, pills, ownBox,
        h('div', { class: 'fields', style: 'margin-top:12px' },
          field('Likeness', select(CLOSE, o.n, 'Likeness', set('n', true))),
          field('Easy to say', select(EASE, o.ease, 'Easy to say', set('ease', true))),
          field('Letters', h('span', { class: 'pair' }, numberField('Fewest letters', o.min, 2, 16, set('min')), '–', numberField('Most letters', o.max, 3, 20, set('max')))),
          field('How many', numberField('How many', o.count, 1, 60, set('count')))),
        h('div', { class: 'fields' }, field('Starts with', text('start', 'Starts with', 'any letters')), field('Ends with', text('end', 'Ends with', 'any letters'))),
        h('div', { class: 'row', style: 'margin-top:12px' }, h('button', { type: 'button', onclick: run }, 'Forge names'), seedBar({ onRun: run }).el)),
      voiceBar({ quiet: true }), out,
      h('p', { class: 'small muted' }, 'Click a name to copy it, or its sound to inspect it. Check a company name isn’t taken before you use it.')),
  };
}
