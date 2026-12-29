// Markdown export with vault-style frontmatter, for pasting into Obsidian.
import { today } from './dom.js';

const yaml = v => (Array.isArray(v) ? `[${v.map(yaml).join(', ')}]` : /^[\w .\-/]+$/.test(String(v)) ? String(v) : JSON.stringify(String(v)));

/**
 * items: [{text, seed?, generator?, fixed?}] (fixed: spacing matters, so it goes in a code block), meta: {generator, seed, params?}
 * One item -> frontmatter + text. Several -> frontmatter + texts separated by "* * *".
 */
export function toMarkdown(items, meta = {}) {
  const fm = ['---', `Created: ${today()}`, 'source: rita.lab'];
  if (meta.generator) fm.push(`generator: ${yaml(meta.generator)}`);
  if (meta.seed != null) fm.push(`seed: ${meta.seed}`);
  for (const [k, v] of Object.entries(meta.params || {})) fm.push(`${k}: ${yaml(v)}`);
  fm.push('---', '');
  const body = items.map(it => {
    const own = it.seed != null && it.seed !== meta.seed ? `\n\n<small>${it.generator || ''} · seed ${it.seed}</small>` : '';
    return (it.fixed ? `\`\`\`\n${it.text.trimEnd()}\n\`\`\`` : it.text.trim()) + own;
  }).join('\n\n* * *\n\n');
  return fm.join('\n') + '\n' + body + '\n';
}
