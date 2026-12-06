// Seed control: every generation run seeds RiTa first, so a result can be reproduced.
//   const seed = nextSeed();   // call once at the start of a run
// Pinned: the same seed is reused on every run. Unpinned: a fresh seed each run.
import { h } from './dom.js';
import { load, save } from './store.js';

const randomSeed = () => 1 + Math.floor(Math.random() * 999999);

let state = load('seed', null) || { value: randomSeed(), pinned: false };
const bars = new Set(); // mounted seed bars to refresh

function persist() {
  save('seed', state);
  for (const b of bars) b.refresh();
}

/** Seed RiTa for a new run and return the seed used. */
export function nextSeed() {
  if (!state.pinned) state.value = randomSeed();
  RiTa.randomSeed(state.value);
  persist();
  return state.value;
}

export const currentSeed = () => state.value;
export const isPinned = () => state.pinned;

export function setSeed(n, pinned = true) {
  const v = Math.abs(Math.trunc(Number(n)));
  if (!Number.isFinite(v) || v === 0) return false;
  state = { value: v, pinned };
  persist();
  return true;
}

/**
 * Seed bar: shows the last seed, lets you type one (which pins it), pin/unpin, or roll a new one.
 * onRun is called after a change that should regenerate (typed seed, dice).
 */
export function seedBar({ onRun } = {}) {
  const input = h('input', {
    type: 'text', inputmode: 'numeric', 'aria-label': 'Seed', title: 'Type a seed and press Enter to reproduce a result',
  });
  const pin = h('input', { type: 'checkbox' });
  const el = h('div', { class: 'seedbar' },
    h('span', { class: 'muted' }, 'Seed'),
    input,
    h('label', { title: 'Reuse this seed on every run' }, pin, 'Pin'),
    h('button', {
      class: 'ghost', type: 'button', title: 'New random seed, then run',
      onclick: () => { setSeed(randomSeed(), state.pinned); onRun?.(); },
    }, '🎲 New seed'),
  );
  input.addEventListener('keydown', e => {
    if (e.key !== 'Enter') return;
    e.preventDefault();
    if (setSeed(input.value, true)) onRun?.();
    else input.value = state.value;
  });
  input.addEventListener('blur', () => { input.value = state.value; });
  pin.addEventListener('change', () => { state.pinned = pin.checked; persist(); });

  const bar = {
    el,
    refresh() { if (document.activeElement !== input) input.value = state.value; pin.checked = state.pinned; },
  };
  bar.refresh();
  bars.add(bar);
  return bar;
}

/** Forget bars from a view that was unmounted. */
export function releaseSeedBars() { bars.clear(); }
