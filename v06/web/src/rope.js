// The physics behind the /about ticket string: a verlet chain pinned at both ends, with gravity, damping and a stretch that lets it
// be pulled and spring back, plus a hook and a swinging body per ticket. No DOM in here; tickets.js draws what this moves.
// Units are px and fixed 1/60 s steps; `advance(ms)` runs as many steps as the elapsed time asks for.
const STEP_MS = 1000 / 60;
const GRAVITY = 0.3;        // px per step squared
const ROPE_DAMP = 0.97;     // share of velocity kept each step
const SWING_DAMP = 0.992;   // tickets keep their swing longer than the rope keeps its shake
const STIFFNESS = 1;        // share of a segment's error fixed per pass
const PASSES = 16;
const WIND = 0.012;         // sideways push on tickets, px per step squared, so open tickets sway on their own

const dot = (x, y, w) => ({ x, y, px: x, py: y, w });

/** Pull a and b toward length `len`; w is the inverse mass, so a pinned point (0) never moves. */
function link(a, b, len, k, onlyIfLonger = false) {
  const dx = b.x - a.x, dy = b.y - a.y;
  const d = Math.hypot(dx, dy) || 1e-6;
  if (onlyIfLonger && d <= len) return;
  const s = ((d - len) / d) * k / ((a.w + b.w) || 1);
  a.x += dx * s * a.w; a.y += dy * s * a.w;
  b.x -= dx * s * b.w; b.y -= dy * s * b.w;
}

/**
 * width and anchorY place the string's ends (it runs a little past both edges), sag is its rest sag at mid-span in px, and each of
 * `ticks` is { x, thread, body }: where its thread meets the string, the thread's length, and the length of the swinging card.
 */
export function createRig({ width, anchorY, sag, ticks, overhang = 8 }) {
  const span = width + overhang * 2;
  const segs = Math.min(48, Math.max(14, Math.round(span / 36)));
  const left = -overhang;
  const rope = Array.from({ length: segs + 1 }, (_, i) => dot(left + (span * i) / segs, anchorY, i === 0 || i === segs ? 0 : 1));
  const rig = { rope, segs, time: 0, grabbed: -1, target: { x: 0, y: 0 }, owed: 0, wind: true };

  rig.hooks = ticks.map((t) => dot(t.x, anchorY + t.thread, 1));
  rig.bodies = ticks.map((t) => dot(t.x, anchorY + t.thread + t.body, 0.7));
  // where each thread meets the rope: a point a fraction `at` of the way along segment `seg`, so tickets keep their spacing
  const along = ticks.map((t) => Math.min(segs - 1e-6, Math.max(0, (t.x - left) / span * segs)));
  rig.joint = along.map((a) => ({ seg: Math.floor(a), at: a - Math.floor(a), x: 0, y: 0, w: 0 }));
  rig.anchor = (i) => {
    const j = rig.joint[i], a = rope[j.seg], b = rope[j.seg + 1];
    j.x = a.x + (b.x - a.x) * j.at; j.y = a.y + (b.y - a.y) * j.at;
    return j;
  };
  rig.thread = ticks.map((t) => ({ now: t.thread, want: t.thread }));
  rig.bodyLen = ticks.map((t) => t.body);
  rig.phase = ticks.map((_, i) => i * 2.3 + 0.7);

  /** One fixed step. `wind` false is for settling. */
  rig.tick = (wind = rig.wind) => {
    rig.time += STEP_MS;
    const g = rig.grabbed;
    if (g >= 0) { const p = rope[g]; p.px = p.x; p.py = p.y; p.x = rig.target.x; p.y = rig.target.y; }
    for (const p of rope) {
      if (!p.w || p === rope[g]) continue;
      const vx = (p.x - p.px) * ROPE_DAMP, vy = (p.y - p.py) * ROPE_DAMP;
      p.px = p.x; p.py = p.y; p.x += vx; p.y += vy + GRAVITY;
    }
    rig.hooks.forEach((h, i) => {
      rig.thread[i].now += (rig.thread[i].want - rig.thread[i].now) * 0.1;
      const b = rig.bodies[i];
      const gust = wind ? Math.sin(rig.time / 1000 * 1.1 + rig.phase[i]) * WIND : 0;
      for (const p of [h, b]) {
        const vx = (p.x - p.px) * SWING_DAMP, vy = (p.y - p.py) * SWING_DAMP;
        p.px = p.x; p.py = p.y; p.x += vx + gust; p.y += vy + GRAVITY;
      }
    });
    for (let pass = 0; pass < PASSES; pass++) {
      for (let i = 0; i < segs; i++) { const j = pass % 2 ? segs - 1 - i : i; link(rope[j], rope[j + 1], rig.segLen, STIFFNESS); }
    }
    if (g >= 0) { const p = rope[g]; p.x = rig.target.x; p.y = rig.target.y; }
    rig.hooks.forEach((h, i) => {
      const anchor = rig.anchor(i);
      for (let pass = 0; pass < 4; pass++) {
        link(anchor, h, rig.thread[i].now, 1, true);
        link(h, rig.bodies[i], rig.bodyLen[i], 1);
      }
    });
  };

  /** Run the steps the elapsed time owes (at most 4, so a background tab does not replay minutes). */
  rig.advance = (ms) => {
    rig.owed = Math.min(rig.owed + ms, STEP_MS * 4);
    while (rig.owed >= STEP_MS) { rig.tick(); rig.owed -= STEP_MS; }
  };

  /** Take hold of the interior rope node nearest x. */
  rig.grab = (x) => {
    let best = 1;
    for (let i = 2; i < segs; i++) if (Math.abs(rope[i].x - x) < Math.abs(rope[best].x - x)) best = i;
    rig.grabbed = best; rig.target.x = rope[best].x; rig.target.y = rope[best].y;
  };
  rig.drag = (x, y, floor, ceil = 8) => { rig.target.x = x; rig.target.y = Math.min(floor, Math.max(ceil, y)); };
  rig.release = () => { rig.grabbed = -1; };
  rig.setThread = (i, len) => { rig.thread[i].want = len; };
  /** Run the rig to rest, for the page that does not animate. */
  rig.settle = (steps = 240) => { for (let i = 0; i < steps; i++) rig.tick(false); };

  // The rest length that settles at the asked sag: longer rope sags more, so bisect on it.
  const rest = (len) => { rig.segLen = len / segs; for (let i = 0; i < 300; i++) rig.tick(false); return Math.max(...rope.map((p) => p.y)) - anchorY; };
  const fresh = (len) => { rope.forEach((p, i) => { p.x = p.px = left + (span * i) / segs; p.y = p.py = anchorY + Math.sin((Math.PI * i) / segs) * sag; }); return rest(len); };
  let lo = span * 0.8, hi = span * 1.05;
  for (let i = 0; i < 9; i++) { const mid = (lo + hi) / 2; if (fresh(mid) > sag) hi = mid; else lo = mid; }
  fresh((lo + hi) / 2);
  rig.restY = rope.map((p) => p.y);
  rig.restAnchorY = ticks.map((_, i) => rig.anchor(i).y);
  ticks.forEach((t, i) => { const r = rig.anchor(i); rig.hooks[i].x = rig.hooks[i].px = r.x; rig.hooks[i].y = rig.hooks[i].py = r.y + t.thread; rig.bodies[i].x = rig.bodies[i].px = r.x; rig.bodies[i].y = rig.bodies[i].py = r.y + t.thread + t.body; });
  for (let i = 0; i < 300; i++) rig.tick(false);
  return rig;
}
