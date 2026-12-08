// A plan DAG as a small diagram: layers by longest path, `after` edges as orthogonal lines. A delegating node expands inline
// into its child's DAG, recursively (DAG in DAG). Rebuilt only when its signature changes; the caller flashes rows after.
import { esc } from './dom.js';
import { glyph, tone, nodeName } from './glyphs.js';

function layers(nodes) {
  const ids = new Set(nodes.map((n) => n.id)), depth = new Map();
  const of = (n, seen = new Set()) => {
    if (depth.has(n.id)) return depth.get(n.id);
    if (seen.has(n.id)) return 0;
    seen.add(n.id);
    const d = Math.max(-1, ...n.after.filter((a) => ids.has(a)).map((a) => of(nodes.find((x) => x.id === a), seen))) + 1;
    depth.set(n.id, d);
    return d;
  };
  const out = [];
  for (const n of nodes) (out[of(n)] ??= []).push(n);
  return out.filter(Boolean);
}

/** Everything that decides how the diagram looks: the plan chain, each node's status, and which delegations are open. */
export function planSignature(vm, planId, status, open, seen = []) {
  const p = vm.plans[planId];
  if (!p || seen.includes(planId)) return '';
  return `${planId}(${p.nodes.map((n) => `${n.id}:${status(n.id)}${n.delegate && open.has(`${seen.join('>')}>${planId}/${n.id}`) ? '{' + planSignature(vm, n.delegate.plan, status, open, [...seen, planId]) + '}' : ''}`).join(',')})`;
}

function planHtml(vm, planId, ctx, chain) {
  const p = vm.plans[planId];
  if (!p) return '<p class="empty">no plan document</p>';
  const key = (nodeId) => `${chain.join('>')}>${planId}/${nodeId}`;
  const rows = layers(p.nodes).map((layer) => {
    const btns = layer.map((n) => {
      const st = ctx.status(n.id) ?? 'open', del = n.delegate, k = key(n.id), isOpen = del && ctx.open.has(k);
      const tog = del ? `<span class="tg">${del.plan ? (isOpen ? '▾' : '▸') : '·'}</span>` : '';
      return `<button type="button" class="pn st-${st}${isOpen ? ' open' : ''}${ctx.picked === n.id ? ' picked' : ''}" data-row="${esc(n.id)}" data-node="${esc(n.id)}" data-key="${esc(k)}" ${del ? `data-del="${del.plan ? 1 : 0}" aria-expanded="${!!isOpen}"` : ''}
        title="${esc(n.objective)} — ${st}${del ? ' · delegates to ' + del.idea : ''}"><span class="sg t-${tone(st)}">${glyph(st)}</span><span class="nm">${esc(nodeName(n.id))}</span>${tog}</button>`;
    }).join('');
    const subs = layer.filter((n) => n.delegate?.plan && ctx.open.has(key(n.id)) && !chain.includes(n.delegate.plan) && n.delegate.plan !== planId).map((n) => {
      const cp = vm.plans[n.delegate.plan];
      return `<div class="sub"><div class="sub-h"><span class="br">└─</span> ${esc(n.id)} delegates to <b>${esc(n.delegate.idea)}</b> · ${esc(n.delegate.plan)}${cp ? ` · ${cp.nodes.length} nodes` : ''}</div>${planHtml(vm, n.delegate.plan, ctx, [...chain, planId])}</div>`;
    }).join('');
    return `<div class="layer">${btns}</div>${subs}`;
  }).join('');
  return `<div class="plan" data-plan="${esc(planId)}"><div class="plan-h">${esc(planId)} · ${esc(p.idea)} · ${p.nodes.length} node${p.nodes.length === 1 ? '' : 's'}</div>
    <div class="plan-g"><svg class="edges" aria-hidden="true"></svg>${rows || '<p class="empty">no plan nodes yet</p>'}</div></div>`;
}

/** Orthogonal edges from each prerequisite (bottom centre) to the node that comes after it (top centre), per plan block. */
function drawEdges(root, vm) {
  for (const planEl of root.querySelectorAll('.plan')) {
    const g = planEl.querySelector(':scope > .plan-g'), svg = g.querySelector(':scope > svg.edges');
    const base = g.getBoundingClientRect();
    const own = new Map([...g.querySelectorAll(':scope > .layer > .pn')].map((b) => [b.dataset.node, b]));
    svg.setAttribute('width', base.width); svg.setAttribute('height', base.height);
    let d = '';
    for (const n of vm.plans[planEl.dataset.plan].nodes) {
      const to = own.get(n.id);
      for (const a of n.after) {
        const from = own.get(a);
        if (!from || !to) continue;
        const f = from.getBoundingClientRect(), t = to.getBoundingClientRect();
        const x1 = f.left + f.width / 2 - base.left, y1 = f.bottom - base.top, x2 = t.left + t.width / 2 - base.left, y2 = t.top - base.top, ym = (y1 + y2) / 2;
        d += `M${x1} ${y1}V${ym}H${x2}V${y2 - 3}m-3 -3l3 3l3 -3`;
      }
    }
    svg.innerHTML = `<path d="${d}" fill="none" stroke="var(--ink-4)" stroke-width="1" shape-rendering="crispEdges"/>`;
  }
}

/** Build the diagram into `root`. */
export function renderPlan(root, vm, planId, ctx) {
  root.innerHTML = planHtml(vm, planId, ctx, []);
  drawEdges(root, vm);
}
