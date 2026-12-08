// Frontier pane: vasturiano's 3d-force-graph on the warm paper background. Nodes enter incrementally as frames advance (the
// graph is never rebuilt), carry no text, are colored by status and sized a little by kind. The focus gets a flat Columbia-blue
// halo, the camera follows it, and the route to a newly focused node shows directional particles (the "bounce").
import ForceGraph3D from '3d-force-graph';
import { SphereGeometry, MeshLambertMaterial, Mesh, Sprite, SpriteMaterial, CanvasTexture, AmbientLight, DirectionalLight } from 'three';
import { clamp, copy, esc, reducedMotion } from './dom.js';

// status -> design token
const FILL = { open: '--ink-4', seed: '--ink-4', trial: '--ink-2', accepted: '--ok', stale: '--warn', rejected: '--err', blocked: '--err', discarded: '--line' };
// subtle size difference by kind (volume units)
const SIZE = { problem: 6, slice: 4.5, idea: 3.5, artifact: 3.5, node: 3, judgment: 2.5, attempt: 2 };
const REL = 1.1;
const PIXEL_RATIO_CAP = 1.5;
const HALO = '#B9D9EB';
const FOLLOW = 0.06; // fraction of the gap the camera closes per frame

const disc = (draw) => {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  draw(c.getContext('2d'));
  return new CanvasTexture(c);
};
const sprite = (map, opacity, order) => {
  const s = new Sprite(new SpriteMaterial({ map, transparent: true, opacity, depthWrite: false }));
  s.renderOrder = order; s.visible = false;
  return s;
};

export function createFrontier({ wrap, tip, vm, onSelect }) {
  const info = new Map(vm.tree.map((t) => [t.id, t]));
  const nodeOf = new Map(); // id -> persistent graph node object
  const linkOf = new Map(); // child id -> persistent link object
  let nodes = [], links = [];
  let T = {};
  let focusId = null, selected = null, highlight = null, liveCount = 0;
  let particleTimer = 0;
  let W = 0, H = 0;

  const readTokens = () => {
    const cs = getComputedStyle(document.documentElement);
    T = Object.fromEntries(['--bg', '--ink', '--ink-3', '--ink-4', '--line', '--accent', '--ok', '--err', '--warn', '--ink-2'].map((k) => [k, cs.getPropertyValue(k).trim()]));
  };
  readTokens();

  const geo = new SphereGeometry(1, 14, 10);
  const mats = new Map();
  const matFor = (color) => {
    let m = mats.get(color);
    if (!m) { m = new MeshLambertMaterial({ color, flatShading: false }); mats.set(color, m); }
    return m;
  };
  const colorOf = (n) => T[FILL[n.status]] ?? T['--ink-4'];
  const radius = (n) => Math.cbrt(SIZE[n.kind] ?? 3) * REL;

  const host = document.createElement('div'); // the library empties its container, so it gets its own
  host.className = 'scene-host';
  wrap.prepend(host);
  const graph = ForceGraph3D({ rendererConfig: { antialias: true, alpha: false, powerPreference: 'high-performance' } })(host)
    .backgroundColor(T['--bg'])
    .showNavInfo(false)
    .nodeId('id')
    .nodeResolution(10)
    .nodeThreeObject((n) => { const m = new Mesh(geo, matFor(colorOf(n))); const r = radius(n); m.scale.set(r, r, r); return m; })
    .nodeLabel((n) => `<b>${esc(copy.status[n.status] ?? n.status)}</b> ${esc(copy.kind[n.kind] ?? n.kind)}${n.role ? ' ' + esc(n.role) : ''} <i>${esc(n.id)}</i>`)
    .linkColor(() => T['--ink-3'])
    .linkOpacity(0.28)
    .linkWidth(0)
    .linkDirectionalParticles((l) => (l.bounce ? 3 : 0))
    .linkDirectionalParticleWidth(1.6)
    .linkDirectionalParticleSpeed(0.018)
    .linkDirectionalParticleColor(() => T['--accent'])
    .d3AlphaDecay(0.04)
    .d3VelocityDecay(0.5)
    .warmupTicks(0)
    .cooldownTicks(120)
    .cooldownTime(2500)
    .enableNodeDrag(false)
    .onNodeClick((n) => onSelect(n.id, n.id === focusId))
    .onBackgroundClick(() => onSelect(null, false))
    .onNodeHover((n) => { wrap.style.cursor = n ? 'pointer' : 'grab'; });
  graph.renderer().setPixelRatio(Math.min(window.devicePixelRatio || 1, PIXEL_RATIO_CAP));
  graph.d3Force('charge').strength(-12);
  graph.d3Force('link').distance(9);
  graph.cameraPosition({ x: 0, y: 0, z: 110 });
  const scene = graph.scene();
  const sun = new DirectionalLight(0xffffff, 1.2);
  sun.position.set(1, 1.5, 2);
  scene.add(new AmbientLight(0xffffff, 2.2), sun);

  // halo, selection and highlight: flat sprites that sit on a node
  const haloTex = disc((c) => { c.fillStyle = '#fff'; c.beginPath(); c.arc(32, 32, 31, 0, Math.PI * 2); c.fill(); });
  const ringTex = disc((c) => { c.strokeStyle = '#fff'; c.lineWidth = 3; c.beginPath(); c.arc(32, 32, 29, 0, Math.PI * 2); c.stroke(); });
  const haloOuter = sprite(haloTex, 0.22, 1), haloInner = sprite(haloTex, 0.5, 2);
  haloOuter.material.color.set(HALO); haloInner.material.color.set(HALO);
  const selRing = sprite(ringTex, 0.9, 3), hiRing = sprite(ringTex, 0.9, 3);
  scene.add(haloOuter, haloInner, selRing, hiRing);
  const place = (s, id, scale, color) => {
    const n = id ? nodeOf.get(id) : null;
    if (!n || n.x === undefined || !nodes.includes(n)) { s.visible = false; return; }
    s.visible = true; s.position.set(n.x, n.y, n.z);
    const k = radius(n) * scale; s.scale.set(k, k, 1);
    if (color) s.material.color.set(color);
  };

  // camera follow: always on. The orbit target eases toward the focus node and the camera moves by the same step.
  const controls = graph.controls();
  let pulse = 0;
  function frame() {
    requestAnimationFrame(frame);
    const f = focusId ? nodeOf.get(focusId) : null;
    if (f && f.x !== undefined && W) {
      const t = controls.target, cam = graph.camera();
      const dx = (f.x - t.x) * FOLLOW, dy = (f.y - t.y) * FOLLOW, dz = (f.z - t.z) * FOLLOW;
      t.x += dx; t.y += dy; t.z += dz;
      cam.position.x += dx; cam.position.y += dy; cam.position.z += dz;
    }
    pulse = reducedMotion() ? 0 : Math.sin(performance.now() / 700) * 0.06;
    place(haloOuter, focusId, 5.4 + pulse * 2);
    place(haloInner, focusId, 3.3 + pulse);
    place(selRing, selected, 3, T['--ink']);
    place(hiRing, highlight, 3.6, T['--accent']);
  }
  frame();

  function resize() {
    const r = wrap.getBoundingClientRect();
    W = Math.floor(r.width); H = Math.floor(r.height);
    if (W > 0 && H > 0) graph.width(W).height(H);
  }
  new ResizeObserver(resize).observe(wrap);
  resize();

  const seedNear = (n, parent) => {
    const j = () => (Math.random() - 0.5) * 6;
    const p = parent && nodeOf.get(parent);
    if (p && p.x !== undefined) { n.x = p.x + j(); n.y = p.y + j(); n.z = p.z + j(); }
  };

  /** Apply a resolved view (`viewAt`). Only nodes that appear or disappear touch the graph data; status changes recolor in place. */
  function update(v, opts = {}) {
    const live = new Set(v.tree.map((t) => t.id));
    liveCount = live.size;
    let added = false, removed = false, recolor = false;
    for (const t of v.tree) {
      let n = nodeOf.get(t.id);
      if (!n) {
        n = { id: t.id, kind: t.kind, role: t.role, status: t.status, parent: t.parent };
        nodeOf.set(t.id, n);
      }
      if (n.status !== t.status) { n.status = t.status; recolor = true; const o = n.__threeObj; if (o) o.material = matFor(colorOf(n)); }
    }
    for (const n of nodes) if (!live.has(n.id)) removed = true;
    const fresh = v.tree.filter((t) => !nodes.includes(nodeOf.get(t.id)));
    if (fresh.length || removed) {
      // parents first, so a child is seeded at its parent's position
      const have = new Set(removed ? [] : nodes.map((n) => n.id));
      const next = removed ? [] : nodes.slice();
      for (const t of v.tree) {
        const n = nodeOf.get(t.id);
        if (have.has(t.id)) continue;
        seedNear(n, t.parent);
        have.add(t.id); next.push(n); added = true;
      }
      nodes = next;
      links = [];
      for (const n of nodes) {
        if (!n.parent || !live.has(n.parent)) continue;
        let l = linkOf.get(n.id);
        if (!l) { l = { source: n.parent, target: n.id, bounce: false }; linkOf.set(n.id, l); }
        links.push(l);
      }
      graph.graphData({ nodes, links });
    }
    focusId = v.frame?.focus && nodeOf.has(v.frame.focus) ? v.frame.focus : null;
    if (!v.frame) { clearTimeout(particleTimer); for (const l of links) l.bounce = false; }
    if (opts.route && opts.ms >= 40 && !reducedMotion()) startBounce(opts.route, opts.ms);
    else if (opts.cancel) endBounce();
    if (recolor && !added) graph.nodeColor(graph.nodeColor());
    void removed;
  }

  // ---- bounce: particles run along the links of the route to the new focus, then are removed
  function endBounce() {
    clearTimeout(particleTimer);
    let any = false;
    for (const l of links) if (l.bounce) { l.bounce = false; any = true; }
    if (any) graph.linkDirectionalParticles(graph.linkDirectionalParticles());
  }
  function startBounce(route, ms) {
    endBounce();
    const pairs = new Set();
    for (let k = 1; k < route.length; k++) pairs.add(`${route[k - 1]}>${route[k]}`).add(`${route[k]}>${route[k - 1]}`);
    let any = false;
    for (const l of links) {
      const s = l.source.id ?? l.source, t = l.target.id ?? l.target;
      if (pairs.has(`${s}>${t}`)) { l.bounce = true; any = true; }
    }
    if (!any) return;
    graph.linkDirectionalParticles(graph.linkDirectionalParticles());
    particleTimer = setTimeout(endBounce, clamp(ms * 1.2, 500, 2500));
  }

  function fit() { resize(); graph.cameraPosition({ x: 0, y: 0, z: 110 }, { x: 0, y: 0, z: 0 }, 0); }

  return {
    update, fit,
    redraw() {
      readTokens();
      graph.backgroundColor(T['--bg']);
      mats.clear();
      for (const n of nodes) { const o = n.__threeObj; if (o) o.material = matFor(colorOf(n)); }
      graph.linkColor(graph.linkColor());
    },
    setHighlight: (id) => { highlight = id; },
    setSelected: (id) => { selected = id; },
    /** Screen position of a node inside the wrapper, for anchoring the choice card. */
    screenPos(id) {
      const n = nodeOf.get(id);
      if (!n || n.x === undefined) return null;
      const p = graph.graph2ScreenCoords(n.x, n.y, n.z);
      return { x: p.x, y: p.y };
    },
    stats: () => ({ nodes: info.size, live: liveCount, W, H }),
  };
}
