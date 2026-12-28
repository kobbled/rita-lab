// Small DOM helpers shared by every view.

/** h('div', {class: 'x', onclick: fn}, 'text', child) -> element. Children may be nested arrays. */
export function h(tag, attrs, ...children) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v == null || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2), v);
    else if (k === 'value') el.value = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  for (const c of children.flat(Infinity)) {
    if (c == null || c === false) continue;
    el.append(c instanceof Node ? c : String(c));
  }
  return el;
}

/** Copy text. navigator.clipboard needs HTTPS, and rita.lab is plain HTTP, so fall back to execCommand. */
export async function copyText(text) {
  if (navigator.clipboard && window.isSecureContext) {
    try { await navigator.clipboard.writeText(text); return true; } catch { /* fall through */ }
  }
  const ta = h('textarea', { readonly: true, style: 'position:fixed;left:-9999px;top:0;opacity:0' });
  ta.value = text;
  document.body.append(ta);
  ta.select();
  let ok = false;
  try { ok = document.execCommand('copy'); } catch { ok = false; }
  ta.remove();
  return ok;
}

let toastTimer;
export function toast(msg) {
  const el = document.getElementById('toast');
  el.textContent = msg;
  el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('show'), 1800);
}

export async function copyWithToast(text, what = 'Copied') {
  toast(await copyText(text) ? what : 'Copy failed. Select the text and copy it by hand');
}

/** Save text, or a blob, as a file (works over plain HTTP). */
export function download(filename, text, type = 'text/markdown') {
  const url = URL.createObjectURL(text instanceof Blob ? text : new Blob([text], { type: `${type};charset=utf-8` }));
  const a = h('a', { href: url, download: filename });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** Local date as YYYY-MM-DD. */
export const today = () => new Date().toLocaleDateString('en-CA');

/** Link to another lab route, e.g. wordLink('night') -> #/tools/word/night */
export const route = (...parts) => '#/' + parts.map(encodeURIComponent).join('/');
