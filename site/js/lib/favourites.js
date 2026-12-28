// Favourites: starred outputs, kept in localStorage until the server library (M5.8).
import { load, save } from './store.js';
import { today } from './dom.js';

const KEY = 'favourites';
const list = () => load(KEY, []);
const key = (text, seed) => `${seed}\u0000${text}`;

export const allFavourites = () => list().sort((a, b) => b.ts - a.ts);

export function isFavourite(text, seed) {
  const k = key(text, seed);
  return list().some(f => key(f.text, f.seed) === k);
}

/** Toggle; returns true if it is now a favourite. */
export function toggleFavourite({ text, seed, generator, fixed }) {
  const items = list();
  const k = key(text, seed);
  const i = items.findIndex(f => key(f.text, f.seed) === k);
  if (i >= 0) { items.splice(i, 1); save(KEY, items); return false; }
  items.push({ id: `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`, text, seed, generator, ...(fixed ? { fixed } : {}), date: today(), ts: Date.now() });
  save(KEY, items);
  return true;
}

export function removeFavourite(id) { save(KEY, list().filter(f => f.id !== id)); }
export function clearFavourites() { save(KEY, []); }
