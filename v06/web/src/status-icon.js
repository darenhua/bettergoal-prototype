// Subagent status icon: an inline 8x8 pixel SVG per agent (docs/v06/subagent-status-icons.md, a binding spec; maps, timings and
// colors are copied from its reference code). One instance lives as long as its row, so a status change animates from the frame
// on screen. A request goes through nextStatus: a status the table does not allow from here is reached by steps through allowed ones.
// One rAF loop per icon runs only while the icon moves (a transition, a pending step, working or idle), quantized to 16 / 80 / 250ms.
import { copy, reducedMotion } from './dom.js';

const C = { dim: 'var(--ink-4, #5E5D59)', mute: 'var(--ink-3, #87867F)', accent: 'var(--accent, #B9D9EB)', ok: 'var(--ok, #9AC29A)', err: 'var(--err, #D48A8A)' };
export const T = { step: 80, idleBlink: 1000, toIdle: 160, toWorking: 160, toDone: 360, toFailed: 320, toQueued: 120, minWorking: 480 };
const QUANTUM = { transition: 16, working: 80, idle: 250 };

const RING = (() => {
  const r = [];
  for (let x = 1; x <= 6; x++) r.push([x, 1]);
  for (let y = 2; y <= 6; y++) r.push([6, y]);
  for (let x = 5; x >= 1; x--) r.push([x, 6]);
  for (let y = 5; y >= 2; y--) r.push([1, y]);
  return r;
})();
const N = RING.length; // 20
const QUEUED = RING.filter((_, i) => i % 2 === 0);
const DOT = [[3, 3], [4, 3], [3, 4], [4, 4]];
const CHECK = [[1, 4], [2, 4], [2, 5], [3, 5], [3, 6], [4, 5], [4, 4], [5, 4], [5, 3], [6, 3], [6, 2], [7, 2]];
const CROSS = [[1, 1], [2, 2], [3, 3], [4, 4], [5, 5], [6, 6], [6, 1], [5, 2], [4, 3], [3, 4], [2, 5], [1, 6]];

const paint = (ps, c, o) => ps.map((p) => ({ p, c, o }));
const firstN = (xs, frac) => xs.slice(0, Math.ceil(Math.min(1, Math.max(0, frac)) * xs.length));

function steady(s, t) {
  switch (s) {
    case 'idle': { const dotOn = Math.floor(t / T.idleBlink) % 2 === 0; return [...paint(RING, C.dim), ...(dotOn ? paint(DOT, C.mute) : [])]; }
    case 'queued': return paint(QUEUED, C.dim);
    case 'working': {
      const h = Math.floor(t / T.step) % N;
      return [...paint(RING, C.accent, 0.18), { p: RING[(h + N - 2) % N], c: C.accent, o: 0.3 }, { p: RING[(h + N - 1) % N], c: C.accent, o: 0.6 }, { p: RING[h], c: C.accent }];
    }
    case 'done': return paint(CHECK, C.ok);
    default: return paint(CROSS, C.err);
  }
}

const TO_MS = { idle: T.toIdle, working: T.toWorking, done: T.toDone, failed: T.toFailed, queued: T.toQueued };
export const transitionMs = (to, from) => (!from || from === to ? 0 : TO_MS[to]);

function transitionFrame(from, to, e, headAt) {
  switch (to) {
    case 'idle': return paint(firstN(RING, e / T.toIdle), C.dim);
    case 'queued': {
      const half = T.toQueued / 2;
      if (e < half) return steady(from, 0).map((c) => ({ ...c, o: (c.o ?? 1) * (1 - e / half) }));
      return paint(QUEUED, C.dim, (e - half) / half);
    }
    case 'working': {
      const half = T.toWorking / 2;
      if (e < half) return paint(QUEUED, C.accent, 0.5);
      return paint(RING, C.accent, 0.5 - 0.32 * ((e - half) / half));
    }
    case 'done': {
      const fill = 200;
      if (e < fill) {
        const order = Array.from({ length: N }, (_, i) => RING[(headAt + i) % N]);
        return [...paint(RING, C.accent, 0.18), ...paint(firstN(order, e / fill), C.accent)];
      }
      return paint(firstN(CHECK, (e - fill) / (T.toDone - fill)), C.ok);
    }
    default: {
      const blink = 160;
      if (e < blink) return Math.floor(e / 40) % 2 === 0 ? paint(RING, C.err) : [];
      return paint(firstN(CROSS, (e - blink) / (T.toFailed - blink)), C.err);
    }
  }
}

export const ALLOWED = { idle: ['queued', 'working'], queued: ['working', 'idle'], working: ['done', 'failed', 'idle'], done: ['queued', 'idle'], failed: ['queued', 'idle'] };
export const nextStatus = (from, to) => (from === to || ALLOWED[from].includes(to) ? to : from);

/** The first status on the shortest allowed path from `from` to `to` (breadth-first over ALLOWED); `from` when there is none. */
function firstStep(from, to) {
  if (from === to) return from;
  const prev = new Map([[from, null]]);
  for (const q = [from]; q.length;) {
    const s = q.shift();
    for (const n of ALLOWED[s]) {
      if (prev.has(n)) continue;
      prev.set(n, s);
      if (n === to) { let k = n; while (prev.get(k) !== from) k = prev.get(k); return nextStatus(from, k); }
      q.push(n);
    }
  }
  return from;
}

const markup = (cells, size, label) =>
  `<svg class="sico" width="${size}" height="${size}" viewBox="0 0 8 8" shape-rendering="crispEdges" role="img" aria-label="${label}">${cells
    .map(({ p, c, o }) => `<rect x="${p[0]}" y="${p[1]}" width="1" height="1" fill="${c}"${o === undefined || o === 1 ? '' : ` fill-opacity="${+o.toFixed(3)}"`}/>`)
    .join('')}</svg>`;

/** The resting frame of a status as SVG markup (fold lines, where nothing moves). */
export const staticIcon = (status, size, label) => markup(steady(status, 0), size, label);

/**
 * One icon. `el` is the persistent SVG; `set(status, label)` moves it toward a status; `pulse()` wakes a done or failed icon
 * (queued, then working, then back) for an agent that propagation reached.
 */
export function createStatusIcon({ status, label, size = 16, onSettle }) {
  const wrap = document.createElement('span');
  wrap.className = 'sicon';
  const s = { shown: status, from: null, at: performance.now(), workStart: performance.now(), headAt: 0, want: status, rest: status, pulsing: false };
  let aria = label, raf = 0, lastDraw = -1e9, drawn = '', quantum = 0;

  const frame = (now) => {
    if (s.from) return transitionFrame(s.from, s.shown, now - s.at, s.headAt);
    const t = reducedMotion() ? 0 : s.shown === 'working' ? Math.max(0, now - s.workStart) : now - s.at;
    return steady(s.shown, t);
  };
  const draw = (now) => {
    const m = markup(frame(now), size, aria);
    if (m !== drawn) { drawn = m; wrap.innerHTML = m; }
    lastDraw = now;
  };

  /** Begin one allowed step toward `s.want`, unless working has not yet been on screen for its minimum. */
  function advance(now) {
    if (s.from && now - s.at >= transitionMs(s.shown, s.from)) s.from = null;
    if (s.from) return;
    const step = firstStep(s.shown, s.want);
    if (step === s.shown) return;
    if (s.shown === 'working' && (step === 'done' || step === 'failed') && now < s.at + T.minWorking && !reducedMotion()) return;
    if (s.shown === 'working') s.headAt = now < s.workStart ? 0 : Math.floor((now - s.workStart) / T.step) % N;
    const ms = reducedMotion() ? 0 : transitionMs(step, s.shown);
    s.from = ms ? s.shown : null;
    s.shown = step;
    s.at = now;
    if (step === 'working') s.workStart = now + ms;
    if (step === 'done') onSettle?.(step);
    if (!ms) advance(now);
  }

  function tick(now) {
    raf = 0;
    if (!wrap.isConnected) { loopMaybe(); return; }
    advance(now);
    const moving = s.from || firstStep(s.shown, s.want) !== s.shown;
    quantum = moving ? QUANTUM.transition : s.shown === 'working' ? QUANTUM.working : QUANTUM.idle;
    if (now - lastDraw >= quantum - 8) draw(now);
    if (moving || (!reducedMotion() && (s.shown === 'working' || s.shown === 'idle'))) raf = requestAnimationFrame(tick);
  }
  function loopMaybe() { if (!raf) raf = requestAnimationFrame(tick); }
  const request = (want) => { s.want = want; advance(performance.now()); draw(performance.now()); loopMaybe(); };

  draw(performance.now());
  loopMaybe();
  return {
    el: wrap,
    get status() { return s.want; },
    set(next, nextLabel) {
      aria = nextLabel ?? aria;
      s.rest = next;
      if (s.pulsing) return;
      request(next);
    },
    pulse() {
      if (s.pulsing || reducedMotion() || (s.shown !== 'done' && s.shown !== 'failed') || s.want !== s.shown) return;
      const back = s.shown;
      s.pulsing = true;
      s.rest = back;
      request('queued');
      setTimeout(() => {
        request('working');
        s.pulsing = false;
        s.want = s.rest; // working holds for its minimum before the way back (advance), then settles to the resting status
        loopMaybe();
      }, T.toQueued + 20);
    },
    destroy() { cancelAnimationFrame(raf); raf = 0; },
  };
}

export const iconLabel = (status) => copy.agent.icon[status];
