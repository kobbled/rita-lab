// Where you were on each page. Another tool starts at its top; Back and reload return to the place you left.
// Pages are drawn after the address changes, so the browser can't do this by itself.
//
// Each step in the history carries a key in history.state: pass `history.state` on when replacing an address.

const STORE = 'ritalab.places'; // for this tab only, so that a reload keeps them
const places = new Map();
try { for (const [k, y] of JSON.parse(sessionStorage.getItem(STORE)) || []) places.set(k, y); } catch { /* start afresh */ }

let key = null, tool = null, back = false, settling = 0;
history.scrollRestoration = 'manual';
window.addEventListener('pagehide', () => {
  places.set(key, window.scrollY);
  try { sessionStorage.setItem(STORE, JSON.stringify([...places].slice(-50))); } catch { /* private mode */ }
});
// your own scrolling wins over a place that's still being found
for (const e of ['wheel', 'touchstart', 'pointerdown', 'keydown']) window.addEventListener(e, () => { settling++; }, { passive: true, capture: true });

/** The address changed: remember where the old page was. Call before anything is drawn. */
export function leave() {
  settling++;
  if (key) places.set(key, window.scrollY);
  const known = history.state?.place;
  back = places.has(known);
  key = known || `${Date.now()}.${Math.random()}`;
  if (!known) history.replaceState({ place: key }, '');
}

/** The new page is in: go to its place. */
export function arrive(id) {
  const other = tool !== null && tool !== id;
  tool = id;
  if (back) settle(places.get(key));
  else if (other) window.scrollTo(0, 0);
}

/** Lists fill in after the page does, so keep trying for a moment until it's long enough. */
function settle(y) {
  const mine = ++settling, until = performance.now() + 3000;
  const step = () => {
    if (mine !== settling) return;
    window.scrollTo(0, y);
    if (Math.abs(window.scrollY - y) > 2 && performance.now() < until) setTimeout(step, 50);
  };
  step();
}
