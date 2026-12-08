// Frontier pane: a radial, textless tree on canvas. The layout is computed once over the final tree, so nodes never jump.
// Encoding (ui-model 4): fill = status, shape = kind, size = weight, 1px ink ring = essential, dashed ring = trial lifetime.
// The focus gets a faint Columbia-blue halo and a --accent ring; the frontier gets a fainter halo; a beat animates the
// route from the previous focus to the new one (the "bounce").
import { hierarchy, tree as d3tree } from 'd3';
import { clamp, reducedMotion } from './dom.js';
import { addShape } from './shapes.js';

const TAU = Math.PI * 2;
const R = 1000; // world radius of the outermost ring
const STATUS = ['open', 'seed', 'trial', 'accepted', 'stale', 'rejected', 'blocked', 'discarded'];
const CODE = Object.fromEntries(STATUS.map((s, i) => [s, i]));
// status -> design token (ui-model 4)
const FILL = { open: '--ink-4', seed: '--ink-4', trial: '--ink-2', accepted: '--ok', stale: '--warn', rejected: '--err', blocked: '--err', discarded: '--line' };
const BASE_R = { 3: 6, 2: 4.5, 1: 3 };
const FLASH_MS = 400;

/** A tidy radial layout over the final tree. Several roots hang off an invisible centre. */
function layout(nodes) {
  const ROOT = '\0root', kids = new Map();
  for (const n of nodes) { const k = n.parent ?? ROOT; if (!kids.has(k)) kids.set(k, []); kids.get(k).push(n.id); }
  const root = hierarchy({ id: ROOT }, (d) => (kids.get(d.id) ?? []).map((id) => ({ id })));
  d3tree().size([TAU, 1]).separation((a, b) => (a.parent === b.parent ? 1 : 2) / Math.max(a.depth, 1))(root);
  const pos = new Map();
  for (const d of root.descendants()) if (d.data.id !== ROOT) pos.set(d.data.id, [d.y * R * Math.cos(d.x - Math.PI / 2), d.y * R * Math.sin(d.x - Math.PI / 2)]);
  return pos;
}

export function createFrontier({ canvas, wrap, tip, vm, onSelect }) {
  const nodes = vm.tree, n = nodes.length;
  const idx = new Map(nodes.map((t, i) => [t.id, i]));
  const pos = layout(nodes);
  const X = new Float64Array(n), Y = new Float64Array(n), PARENT = new Int32Array(n);
  const KIND = nodes.map((t) => t.kind), WEIGHT = nodes.map((t) => t.weight), TRIAL = nodes.map((t) => t.lifetime === 'trial');
  nodes.forEach((t, i) => { [X[i], Y[i]] = pos.get(t.id) ?? [0, 0]; PARENT[i] = t.parent === null ? -1 : (idx.get(t.parent) ?? -1); });
  const LIVE = new Uint8Array(n), ST = new Uint8Array(n), ESS = new Uint8Array(n);

  const ctx = canvas.getContext('2d');
  let T = {}; // design tokens, re-read when the scheme changes
  const view = { k: 1, tx: 0, ty: 0, kFit: 1, adjusted: false };
  let W = 0, H = 0, dpr = 1;
  let follow = true, highlight = null, selected = null;
  let focusIdx = -1, frontier = [], liveCount = 0;
  let bounce = null; // { pts, len, total, t0, dur, fade }
  let flashes = []; // { i, kind, t0 }
  let pan = null; // { tx, ty } smooth follow target
  let raf = 0, hover = -1;

  const readTokens = () => {
    const cs = getComputedStyle(document.documentElement);
    T = Object.fromEntries(['--ink', '--ink-2', '--ink-3', '--ink-4', '--line', '--line-soft', '--accent', '--tile', '--ok', '--err', '--warn'].map((k) => [k, cs.getPropertyValue(k).trim()]));
  };

  function bounds() {
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
    for (let i = 0; i < n; i++) { x0 = Math.min(x0, X[i]); x1 = Math.max(x1, X[i]); y0 = Math.min(y0, Y[i]); y1 = Math.max(y1, Y[i]); }
    return n ? [x0, x1, y0, y1] : [-1, 1, -1, 1];
  }
  function fit() {
    const [x0, x1, y0, y1] = bounds();
    const pad = 28;
    view.kFit = Math.min((W - pad * 2) / Math.max(x1 - x0, 1), (H - pad * 2) / Math.max(y1 - y0, 1));
    view.k = view.kFit;
    view.tx = W / 2 - ((x0 + x1) / 2) * view.k;
    view.ty = H / 2 - ((y0 + y1) / 2) * view.k;
    view.adjusted = false; pan = null;
    draw();
  }
  function resize() {
    const r = wrap.getBoundingClientRect();
    W = Math.max(1, Math.floor(r.width)); H = Math.max(1, Math.floor(r.height));
    dpr = window.devicePixelRatio || 1;
    canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr);
    canvas.style.width = `${W}px`; canvas.style.height = `${H}px`;
    if (view.adjusted) draw(); else fit();
  }

  const sizeScale = () => clamp(Math.sqrt(view.k / view.kFit), 1, 3) * clamp(Math.sqrt(400 / Math.max(liveCount, 1)), 0.6, 1.25);
  const rOf = (i, s) => BASE_R[WEIGHT[i]] * s;
  const sx = (i) => X[i] * view.k + view.tx, sy = (i) => Y[i] * view.k + view.ty;

  function pick(px, py) {
    const s = sizeScale();
    let best = -1, bd = Infinity;
    for (let i = 0; i < n; i++) {
      if (!LIVE[i]) continue;
      const dx = sx(i) - px, dy = sy(i) - py, d = dx * dx + dy * dy, lim = rOf(i, s) + 4;
      if (d <= lim * lim && d < bd) { bd = d; best = i; }
    }
    return best;
  }

  // ---- bounce: a marker travels the route from the previous focus (first 30% of the beat), then the trail fades
  function startBounce(route, ms) {
    bounce = null;
    const ids = route.map((id) => idx.get(id)).filter((i) => i !== undefined && LIVE[i]);
    if (ids.length < 2 || ms < 40 || reducedMotion()) return;
    const pts = ids.map((i) => [X[i], Y[i]]);
    const len = [0];
    for (let k = 1; k < pts.length; k++) len.push(len[k - 1] + Math.hypot(pts[k][0] - pts[k - 1][0], pts[k][1] - pts[k - 1][1]));
    bounce = { pts, len, total: len[len.length - 1] || 1, t0: performance.now(), dur: ms * 0.3, fade: Math.max(ms, 450) };
    request();
  }
  function bounceAt(now) {
    if (!bounce) return null;
    const e = now - bounce.t0;
    if (e > bounce.fade) { bounce = null; return null; }
    const p = clamp(e / bounce.dur, 0, 1), d = p * bounce.total;
    let k = 1;
    while (k < bounce.len.length - 1 && bounce.len[k] < d) k++;
    const a = bounce.pts[k - 1], b = bounce.pts[k], seg = bounce.len[k] - bounce.len[k - 1] || 1;
    const t = clamp((d - bounce.len[k - 1]) / seg, 0, 1);
    return { x: a[0] + (b[0] - a[0]) * t, y: a[1] + (b[1] - a[1]) * t, k, t, p, alpha: e < bounce.dur ? 1 : 1 - (e - bounce.dur) / (bounce.fade - bounce.dur) };
  }

  // ---- drawing
  function draw() {
    raf = 0;
    if (!W) return;
    const now = performance.now();
    const s = sizeScale();
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, W, H);
    ctx.lineJoin = 'round';

    // edges: one path, hairline
    ctx.beginPath();
    for (let i = 0; i < n; i++) {
      const p = PARENT[i];
      if (!LIVE[i] || p < 0 || !LIVE[p]) continue;
      ctx.moveTo(sx(p), sy(p)); ctx.lineTo(sx(i), sy(i));
    }
    ctx.strokeStyle = T['--line']; ctx.lineWidth = 1; ctx.stroke();

    // faint halos: the frontier (ready targets), then the focus
    ctx.fillStyle = T['--tile'];
    ctx.globalAlpha = 0.5;
    ctx.beginPath();
    for (const i of frontier) if (LIVE[i] && i !== focusIdx) { ctx.moveTo(sx(i) + rOf(i, s) + 3, sy(i)); ctx.arc(sx(i), sy(i), rOf(i, s) + 3, 0, TAU); }
    ctx.fill();
    ctx.globalAlpha = 1;

    // bounce trail, under the nodes
    const bp = bounceAt(now);
    if (bp) {
      ctx.beginPath();
      ctx.moveTo(bounce.pts[0][0] * view.k + view.tx, bounce.pts[0][1] * view.k + view.ty);
      for (let k = 1; k < bp.k; k++) ctx.lineTo(bounce.pts[k][0] * view.k + view.tx, bounce.pts[k][1] * view.k + view.ty);
      ctx.lineTo(bp.x * view.k + view.tx, bp.y * view.k + view.ty);
      ctx.strokeStyle = T['--accent']; ctx.lineWidth = 1.5; ctx.globalAlpha = 0.65 * bp.alpha; ctx.stroke(); ctx.globalAlpha = 1;
    }

    // node fills, batched into one path per status
    const paths = STATUS.map(() => null), ring = new Path2D(), dash = new Path2D();
    for (let i = 0; i < n; i++) {
      if (!LIVE[i]) continue;
      const st = ST[i], x = sx(i), y = sy(i), r = rOf(i, s);
      if (x < -12 || y < -12 || x > W + 12 || y > H + 12) continue;
      (paths[st] ??= new Path2D());
      addShape(paths[st], KIND[i], x, y, r);
      if (ESS[i]) addShape(ring, KIND[i], x, y, r + 1.5);
      else if (TRIAL[i] && KIND[i] !== 'attempt') addShape(dash, KIND[i], x, y, r + 1.5);
    }
    STATUS.forEach((name, c) => {
      if (!paths[c]) return;
      ctx.fillStyle = T[FILL[name]]; ctx.fill(paths[c]);
      if (name === 'discarded') { ctx.strokeStyle = T['--ink-4']; ctx.lineWidth = 1; ctx.stroke(paths[c]); }
    });
    ctx.lineWidth = 1; ctx.strokeStyle = T['--ink']; ctx.stroke(ring);
    ctx.strokeStyle = T['--ink-3']; ctx.setLineDash([2, 2]); ctx.stroke(dash); ctx.setLineDash([]);

    // judged / rejected flashes: one tint that fades in 400 ms (a static ring under reduced motion)
    flashes = flashes.filter((f) => reducedMotion() || now - f.t0 < FLASH_MS);
    for (const f of flashes) {
      const p = reducedMotion() ? 0 : (now - f.t0) / FLASH_MS;
      ctx.globalAlpha = reducedMotion() ? 1 : 0.35 * (1 - p);
      ctx.fillStyle = f.kind === 'rejected' ? T['--err'] : f.kind === 'stale' ? T['--warn'] : T['--accent'];
      ctx.beginPath(); ctx.arc(sx(f.i), sy(f.i), rOf(f.i, s) * (reducedMotion() ? 1.8 : 2 + p), 0, TAU);
      reducedMotion() ? (ctx.strokeStyle = ctx.fillStyle, ctx.lineWidth = 1, ctx.stroke()) : ctx.fill();
      ctx.globalAlpha = 1;
    }

    // focus: faint Columbia-blue halo + --accent ring, at the travelling marker while a bounce plays
    let fx = focusIdx >= 0 ? sx(focusIdx) : null, fy = focusIdx >= 0 ? sy(focusIdx) : null;
    if (bp && bp.p < 1) { fx = bp.x * view.k + view.tx; fy = bp.y * view.k + view.ty; }
    if (fx !== null) {
      const fr = (focusIdx >= 0 ? rOf(focusIdx, s) : 4) + 3;
      ctx.globalAlpha = 0.7; ctx.fillStyle = T['--tile']; ctx.beginPath(); ctx.arc(fx, fy, fr + 4, 0, TAU); ctx.fill(); ctx.globalAlpha = 1;
      ctx.strokeStyle = T['--accent']; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.arc(fx, fy, fr, 0, TAU); ctx.stroke();
    }
    const ringAt = (i, color, dashed) => {
      if (i === null || i < 0 || !LIVE[i]) return;
      ctx.strokeStyle = color; ctx.lineWidth = 1; ctx.setLineDash(dashed ? [2, 2] : []);
      ctx.beginPath(); ctx.arc(sx(i), sy(i), rOf(i, s) + 5, 0, TAU); ctx.stroke(); ctx.setLineDash([]);
    };
    ringAt(selected, T['--ink'], false);
    ringAt(highlight, T['--accent'], true);

    // smooth follow
    let more = !!bp || flashes.length > 0 && !reducedMotion();
    if (pan) {
      view.tx += (pan.tx - view.tx) * 0.2; view.ty += (pan.ty - view.ty) * 0.2;
      if (Math.abs(pan.tx - view.tx) + Math.abs(pan.ty - view.ty) < 0.5) { view.tx = pan.tx; view.ty = pan.ty; pan = null; }
      more = true;
    }
    if (more) request();
  }
  const request = () => { if (!raf) raf = requestAnimationFrame(draw); };

  // ---- state in
  /** Apply a resolved view (`viewAt`). `opts.route/ms` start the bounce; `opts.flash` lists { id, kind } tree flashes. */
  function update(v, opts = {}) {
    LIVE.fill(0);
    for (const t of v.tree) {
      const i = idx.get(t.id);
      if (i === undefined) continue;
      LIVE[i] = 1; ST[i] = CODE[t.status] ?? 0; ESS[i] = t.essential ? 1 : 0;
    }
    liveCount = v.tree.length;
    focusIdx = v.frame?.focus ? (idx.get(v.frame.focus) ?? -1) : -1;
    frontier = (v.frame?.frontier ?? []).map((id) => idx.get(id)).filter((i) => i !== undefined);
    if (!v.frame) { bounce = null; flashes = []; }
    const now = performance.now();
    if (reducedMotion()) flashes = [];
    for (const f of opts.flash ?? []) { const i = idx.get(f.id); if (i !== undefined && LIVE[i]) flashes.push({ i, kind: f.kind, t0: now }); }
    if (opts.route) startBounce(opts.route, opts.ms ?? 0); else if (opts.cancel) bounce = null;
    if (follow && focusIdx >= 0 && view.adjusted) {
      const x = sx(focusIdx), y = sy(focusIdx), mx = W * 0.15, my = H * 0.15;
      if (x < mx || x > W - mx || y < my || y > H - my) pan = { tx: view.tx + (W / 2 - x), ty: view.ty + (H / 2 - y) };
    }
    request();
  }

  // ---- interaction
  let drag = null;
  canvas.addEventListener('pointerdown', (e) => {
    canvas.setPointerCapture(e.pointerId);
    drag = { x: e.clientX, y: e.clientY, tx: view.tx, ty: view.ty, moved: false };
  });
  canvas.addEventListener('pointermove', (e) => {
    const r = canvas.getBoundingClientRect(), px = e.clientX - r.left, py = e.clientY - r.top;
    if (drag) {
      const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
      if (drag.moved || Math.hypot(dx, dy) > 4) { drag.moved = true; view.tx = drag.tx + dx; view.ty = drag.ty + dy; view.adjusted = true; pan = null; tip.hidden = true; request(); }
      return;
    }
    const i = pick(px, py);
    if (i === hover) { if (i >= 0) place(px, py); return; }
    hover = i;
    canvas.style.cursor = i >= 0 ? 'pointer' : 'grab';
    if (i < 0) { tip.hidden = true; return; }
    const t = nodes[i];
    tip.innerHTML = `<b>${STATUS[ST[i]]}</b><span>${t.kind}${t.role ? ' ' + t.role : ''}${t.lifetime ? ' · ' + t.lifetime : ''}</span><span class="tid">${t.id}</span>`;
    tip.hidden = false; place(px, py);
  });
  const place = (px, py) => {
    const w = tip.offsetWidth, h = tip.offsetHeight;
    tip.style.left = `${clamp(px + 12, 4, W - w - 4)}px`;
    tip.style.top = `${clamp(py + 12, 4, H - h - 4)}px`;
  };
  canvas.addEventListener('pointerleave', () => { hover = -1; tip.hidden = true; });
  canvas.addEventListener('pointerup', (e) => {
    const was = drag; drag = null;
    if (was?.moved) return;
    const r = canvas.getBoundingClientRect(), i = pick(e.clientX - r.left, e.clientY - r.top);
    onSelect(i >= 0 ? nodes[i].id : null, i >= 0 ? i === focusIdx : false);
  });
  canvas.addEventListener('wheel', (e) => {
    e.preventDefault();
    const r = canvas.getBoundingClientRect(), px = e.clientX - r.left, py = e.clientY - r.top;
    const k = clamp(view.k * Math.pow(1.0018, -e.deltaY), view.kFit * 0.8, view.kFit * 80), f = k / view.k;
    view.tx = px - (px - view.tx) * f; view.ty = py - (py - view.ty) * f; view.k = k; view.adjusted = true; pan = null;
    request();
  }, { passive: false });

  new ResizeObserver(resize).observe(wrap);
  readTokens(); resize();

  return {
    update, fit,
    redraw: () => { readTokens(); request(); },
    setFollow: (on) => { follow = on; if (on && focusIdx >= 0 && view.adjusted) pan = { tx: view.tx + (W / 2 - sx(focusIdx)), ty: view.ty + (H / 2 - sy(focusIdx)) }; request(); },
    setHighlight: (id) => { highlight = id === null ? null : (idx.get(id) ?? null); request(); },
    setSelected: (id) => { selected = id === null ? null : (idx.get(id) ?? null); request(); },
    /** Screen position of a node inside the canvas wrapper, for anchoring the choice card. */
    screenPos: (id) => { const i = idx.get(id); return i === undefined ? null : { x: sx(i), y: sy(i) }; },
    stats: () => ({ nodes: n, live: liveCount, W, H, k: view.k }),
    /** Draw once now and return the milliseconds it took (for the performance measurement). */
    timeDraw: () => { const t = performance.now(); draw(); return performance.now() - t; },
  };
}
