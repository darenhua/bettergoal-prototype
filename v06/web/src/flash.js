// Row flashes (design-system 9): a bar tinted --accent-bg, --warn-bg (stale) or --err-bg (rejected) sweeps across the changed
// row from the left edge, then fades, once, in 420 ms. The bar is the row's ::after (style.css, [data-flash]). Reduced motion
// swaps the sweep for a static 1px marker.
import { reducedMotion } from './dom.js';

const TONE = { added: 'accent', revised: 'accent', accepted: 'accent', stale: 'warn', invalidated: 'warn', rejected: 'err' };
const RANK = { rejected: 3, stale: 2, invalidated: 2, accepted: 1, revised: 1, added: 1 };
export const FLASH_MS = 420;

export function flashEl(node, kind) {
  if (reducedMotion()) {
    node.classList.add('mark');
    clearTimeout(node._mark);
    node._mark = setTimeout(() => node.classList.remove('mark'), 1200);
    return;
  }
  node.dataset.flash = TONE[kind] ?? 'accent';
  const ease = getComputedStyle(document.documentElement).getPropertyValue('--ease-out').trim() || 'ease-out';
  node.animate([
    { transform: 'scaleX(0)', opacity: 1, easing: ease },
    { transform: 'scaleX(1)', opacity: 1, easing: 'linear', offset: 0.5 },
    { transform: 'scaleX(1)', opacity: 0 },
  ], { duration: FLASH_MS, pseudoElement: '::after' });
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
