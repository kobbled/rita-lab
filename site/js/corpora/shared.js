// Pieces shared by the corpus pages: the text picker and number fields.
import { h } from '../lib/dom.js';
import { GROUPS, currentId, listCorpora } from '../lib/corpora.js';

/** Fill a <select> with every text, grouped. none adds an empty first choice with that label; authors lists whole authors too;
    first is a list of ids to put at the top, under “Suits this mode”. Returns the entries. */
export async function fillPicker(select, wanted, { none = '', authors = false, first = [] } = {}) {
  const all = await listCorpora({ authors });
  select.replaceChildren(...[none ? h('option', { value: '' }, none) : null,
    ...[['', 'Suits this mode'], ...Object.entries(GROUPS)].map(([g, label]) => {
      const mine = g ? all.filter(c => c.group === g && !first.includes(c.id)) : first.map(id => all.find(c => c.id === id)).filter(Boolean);
      return mine.length ? h('optgroup', { label }, mine.map(c => h('option', { value: c.id }, c.name))) : null;
    })].filter(Boolean));
  const id = all.some(c => c.id === wanted) ? wanted : none ? '' : all[0]?.id ?? '';
  select.value = id;
  return all;
}

/** Which text a page should open: the one in the address, the last one used, or the first. */
export const wantedId = arg => arg || currentId();

export function numberField(label, value, min, max, onchange) {
  const el = h('input', { type: 'number', min, max, step: 1, 'aria-label': label, class: 'num', inputmode: 'numeric' });
  el.value = value;
  el.addEventListener('change', () => {
    el.value = Math.min(max, Math.max(min, Math.round(Number(el.value)) || min));
    onchange(Number(el.value));
  });
  return el;
}

export const field = (label, ...controls) => h('label', { class: 'field' }, h('span', { class: 'small muted' }, label), ...controls);
export const count = n => n.toLocaleString('en-CA');
export const busy = text => h('p', { class: 'empty' }, text);
