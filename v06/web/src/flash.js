// Row flashes (design-system 9): a changed row tints with --accent-bg, --warn-bg (stale) or --err-bg (rejected) and fades
// to transparent in 400 ms, once. Reduced motion swaps the flash for a static 1px marker.
import { reducedMotion } from './dom.js';

const TOKEN = { added: '--accent-bg', revised: '--accent-bg', accepted: '--accent-bg', stale: '--warn-bg', invalidated: '--warn-bg', rejected: '--err-bg' };
const RANK = { rejected: 3, stale: 2, invalidated: 2, accepted: 1, revised: 1, added: 1 };
export const FLASH_MS = 400;

export function flashEl(node, kind) {
  if (reducedMotion()) {
    node.classList.add('mark');
    clearTimeout(node._mark);
    node._mark = setTimeout(() => node.classList.remove('mark'), 1200);
    return;
  }
  node.animate([{ backgroundColor: `var(${TOKEN[kind] ?? '--accent-bg'})` }, { backgroundColor: 'transparent' }], { duration: FLASH_MS, easing: 'cubic-bezier(.19,1,.22,1)' });
}

/** The strongest kind per row id, so a row changed twice in one beat flashes once. */
export function merge(changes) {
  const out = new Map();
  for (const c of changes) if (!out.has(c.id) || RANK[c.kind] > RANK[out.get(c.id)]) out.set(c.id, c.kind);
  return out;
}

const rowsFor = (id) => document.querySelectorAll(`[data-row="${CSS.escape(id)}"]`);

/** Flash each changed row. `fallback(id)` names a visible ancestor to flash when the row itself is hidden (a collapsed group). */
export function flashRows(changes, fallback) {
  let n = 0;
  for (const [id, kind] of merge(changes)) {
    let nodes = [...rowsFor(id)].filter((e) => e.offsetParent !== null);
    if (!nodes.length && fallback) nodes = [fallback(id)].filter(Boolean);
    for (const node of nodes) { flashEl(node, kind); n++; }
  }
  return n;
}
