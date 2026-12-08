# Subagent status icons (user-supplied handoff, 2026-12-08)

This spec is binding. Translate it to the dashboard's plain-JS/HTML client (`v06/web/src/`). React is not used there. Do not change the timings, pixel maps or colors.

## States

Every icon uses the same 8x8 grid, drawn at 16px around a shared 20-cell ring.

| State | Resting frame | Steady motion |
|---|---|---|
| idle | Solid ring in `--ink-4` with a 2x2 center dot in `--ink-3` | The dot blinks 1s on, 1s off, in hard steps |
| queued | Dashed ring: every other ring cell in `--ink-4` | None |
| working | Ring track in `--accent` at 18% opacity | A 3-cell trail runs clockwise, one cell per 80ms. The head is at 100%, then 60%, then 30% |
| done | 12-cell check in `--ok` | None |
| failed | 12-cell cross in `--err` | None |

## Transitions

| Into | From | Duration | Animation |
|---|---|---|---|
| idle | any | 160ms | The ring draws clockwise in `--ink-4`, then the dot starts blinking |
| queued | idle, done, failed | 120ms | The old glyph fades out over 60ms, then the dashed ring fades in over 60ms |
| working | queued, idle | 160ms | The dashes turn `--accent` at 50% for 80ms, the gaps fill and fade to the 18% track over 80ms, then the trail starts at the top-left cell |
| done | working | 360ms | The ring fills solid `--accent` clockwise from the trail head over 200ms, then the check draws in over 160ms. The row flashes `--accent-bg` |
| failed | working | 320ms | The ring blinks `--err` twice (40ms on, 40ms off), then the cross draws in over 160ms |

Rules:
- Allowed transitions: idle → queued or working; queued → working or idle; working → done, failed or idle; done or failed → queued or idle. Ignore anything else (`nextStatus`).
- Working stays on screen for at least 480ms.
- Run one rAF loop per icon, and only while it moves. Quantize it to 16ms during transitions, 80ms while working and 250ms while idle.
- Under reduced motion, show the resting frames only (working shows a frozen trail at the top-left).
- The SVG gets `role="img"` and an `aria-label` with the status.

## Reference code (React; translate it)

```tsx
export type AgentStatus = "idle" | "queued" | "working" | "done" | "failed";
const C = { dim: "var(--ink-4, #5E5D59)", mute: "var(--ink-3, #87867F)", accent: "var(--accent, #B9D9EB)", ok: "var(--ok, #9AC29A)", err: "var(--err, #D48A8A)" } as const;
export const T = { step: 80, idleBlink: 1000, toIdle: 160, toWorking: 160, toDone: 360, toFailed: 320, toQueued: 120, minWorking: 480 } as const;
export const STATUS_LABEL = { idle: "Idle", queued: "Queued", working: "Working", done: "Done", failed: "Failed" };
type P = readonly [number, number]; type Cell = { p: P; c: string; o?: number };
const RING: P[] = (() => { const r: P[] = []; for (let x = 1; x <= 6; x++) r.push([x, 1]); for (let y = 2; y <= 6; y++) r.push([6, y]); for (let x = 5; x >= 1; x--) r.push([x, 6]); for (let y = 5; y >= 2; y--) r.push([1, y]); return r; })();
const N = RING.length; // 20
const QUEUED: P[] = RING.filter((_, i) => i % 2 === 0);
const DOT: P[] = [[3, 3], [4, 3], [3, 4], [4, 4]];
const CHECK: P[] = [[1, 4], [2, 4], [2, 5], [3, 5], [3, 6], [4, 5], [4, 4], [5, 4], [5, 3], [6, 3], [6, 2], [7, 2]];
const CROSS: P[] = [[1, 1], [2, 2], [3, 3], [4, 4], [5, 5], [6, 6], [6, 1], [5, 2], [4, 3], [3, 4], [2, 5], [1, 6]];
const paint = (ps, c, o?) => ps.map((p) => ({ p, c, o }));
const firstN = (xs, frac) => xs.slice(0, Math.ceil(Math.min(1, Math.max(0, frac)) * xs.length));
function steady(s, t) {
  switch (s) {
    case "idle": { const dotOn = Math.floor(t / T.idleBlink) % 2 === 0; return [...paint(RING, C.dim), ...(dotOn ? paint(DOT, C.mute) : [])]; }
    case "queued": return paint(QUEUED, C.dim);
    case "working": { const h = Math.floor(t / T.step) % N; return [...paint(RING, C.accent, 0.18), { p: RING[(h + N - 2) % N], c: C.accent, o: 0.3 }, { p: RING[(h + N - 1) % N], c: C.accent, o: 0.6 }, { p: RING[h], c: C.accent }]; }
    case "done": return paint(CHECK, C.ok);
    case "failed": return paint(CROSS, C.err);
  }
}
export function transitionMs(to, from) { if (!from || from === to) return 0; return { idle: T.toIdle, working: T.toWorking, done: T.toDone, failed: T.toFailed, queued: T.toQueued }[to]; }
function transitionFrame(from, to, e, headAt) {
  switch (to) {
    case "idle": return paint(firstN(RING, e / T.toIdle), C.dim);
    case "queued": { const half = T.toQueued / 2; if (e < half) return steady(from, 0).map((c) => ({ ...c, o: (c.o ?? 1) * (1 - e / half) })); return paint(QUEUED, C.dim, (e - half) / half); }
    case "working": { const half = T.toWorking / 2; if (e < half) return paint(QUEUED, C.accent, 0.5); return paint(RING, C.accent, 0.5 - 0.32 * ((e - half) / half)); }
    case "done": { const fill = 200; if (e < fill) { const order = Array.from({ length: N }, (_, i) => RING[(headAt + i) % N]); return [...paint(RING, C.accent, 0.18), ...paint(firstN(order, e / fill), C.accent)]; } return paint(firstN(CHECK, (e - fill) / (T.toDone - fill)), C.ok); }
    case "failed": { const blink = 160; if (e < blink) return Math.floor(e / 40) % 2 === 0 ? paint(RING, C.err) : []; return paint(firstN(CROSS, (e - blink) / (T.toFailed - blink)), C.err); }
  }
}
// Icon component: state {shown, from, at, workStart, headAt}. On a status change, wait for minWorking when leaving working for done/failed,
// record headAt (the trail head) when leaving working, set from/shown/at, and set workStart = now + transitionMs('working', from) when entering working.
// rAF loop runs only while in a transition or in working/idle; quantum 16ms in a transition, 80ms working, 250ms idle; stop after the final frame of a static state.
// Frame = in a transition ? transitionFrame(from, shown, e, headAt) : steady(shown, reduced ? 0 : shown==='working' ? now-workStart : now-at).
// Render <svg width=size height=size viewBox="0 0 8 8" shape-rendering="crispEdges" role="img" aria-label=...>, with one <rect x y width=1 height=1 fill fill-opacity> per cell.
export const ALLOWED = { idle: ["queued", "working"], queued: ["working", "idle"], working: ["done", "failed", "idle"], done: ["queued", "idle"], failed: ["queued", "idle"] };
export function nextStatus(from, to) { return from === to || ALLOWED[from].includes(to) ? to : from; }
```

The row CSS (28px rows; grid `16px minmax(0,1fr) 80px`; mono 13px; right column 12px tabular) is reference only. The dashboard keeps its own row layout and adds the icon and operation label into it.
