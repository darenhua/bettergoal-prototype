// Small DOM helpers shared by every pane. Rows are keyed and patched in place so a running flash is never replayed or lost.
export const $ = (id) => document.getElementById(id);
/** The chrome copy table (server/copy.ts), shipped in the shell as a JSON script tag. */
export const copy = JSON.parse($('copy').textContent);
export const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

const tpl = document.createElement('template');
/** One element from an HTML string. */
export function el(html) {
  tpl.innerHTML = html.trim();
  return tpl.content.firstElementChild;
}

/**
 * Reconcile `parent`'s children with `items` ({ key, sig, html }). A child whose `sig` is unchanged is left alone. One whose
 * `sig` changed is patched in place (same element, so its running animation survives). Order is fixed with the fewest moves.
 */
export function sync(parent, items) {
  const old = new Map();
  for (const c of parent.children) old.set(c.dataset.key, c);
  const want = [];
  for (const it of items) {
    let node = old.get(it.key);
    old.delete(it.key);
    if (!node) {
      node = el(it.html);
      node.dataset.key = it.key;
      node._sig = it.sig;
    } else if (node._sig !== it.sig) {
      const next = el(it.html);
      node.className = next.className;
      node.title = next.title;
      for (const a of ['data-target', 'aria-expanded', 'aria-pressed', 'style']) next.hasAttribute(a) ? node.setAttribute(a, next.getAttribute(a)) : node.removeAttribute(a);
      node.innerHTML = next.innerHTML;
      node._sig = it.sig;
    }
    want.push(node);
  }
  for (const n of old.values()) n.remove();
  let cursor = parent.firstElementChild;
  for (const n of want) {
    if (n === cursor) cursor = cursor.nextElementSibling;
    else parent.insertBefore(n, cursor);
  }
}

export const clamp = (x, lo, hi) => Math.min(hi, Math.max(lo, x));
export const fmtTime = (ms) => {
  const s = Math.max(0, Math.round(ms / 1000));
  return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
};
/** `J:ev.s0r3.1.faithful` -> `s0r3.1.faithful`; ids stay readable without the prefix. */
export const shortId = (id) => String(id).replace(/^J:ev\./, '').replace(/^J:/, '');
export const reducedMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
