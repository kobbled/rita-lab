// localStorage with a namespace and JSON. Per browser and per address:
// http://rita.lab and http://wikipi.local/rita/ keep separate data.
const NS = 'ritalab.';

export function load(key, fallback) {
  try {
    const v = localStorage.getItem(NS + key);
    return v == null ? fallback : JSON.parse(v);
  } catch {
    return fallback;
  }
}

export function save(key, value) {
  try {
    localStorage.setItem(NS + key, JSON.stringify(value));
    return true;
  } catch {
    return false; // private mode or storage full
  }
}
