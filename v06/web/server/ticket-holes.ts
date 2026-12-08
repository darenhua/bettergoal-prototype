// Where each request's punch hole lands on a ticket, in the ticket's 96 x 132 box. Pure and seeded by ticket id plus hole index, so
// a ticket always shows the same holes and the next request only adds one: hole k depends on holes 0..k-1 and never moves them.
// src/ticket-art.js draws these; the server test pins them. Holes stay off the thread hole, the number, the glyph tile and the
// barcode, never cross the perforation, and never touch each other.
export const MAX_HOLES = 16;                          // the most 6 to 10px punches the free zones always hold
export const HOLE_SIZES = [6, 8, 10] as const;
export type Hole = { x: number; y: number; size: number; stub: boolean };

type Rect = { x: number; y: number; w: number; h: number };
const BODY: Rect = { x: 4, y: 10, w: 88, h: 87 };     // above the perforation (y 100)
const STUB: Rect = { x: 4, y: 105, w: 88, h: 23 };    // below it
const KEEP_OUT: Rect[] = [
  { x: 41, y: 0, w: 14, h: 12 },                       // the thread hole
  { x: 16, y: 15, w: 64, h: 15 },                      // "No. 03/10"
  { x: 22, y: 32, w: 52, h: 52 },                      // the glyph tile
  { x: 23, y: 84, w: 50, h: 14 },                      // the PENDING stamp
  { x: 8, y: 105, w: 48, h: 22 },                      // the barcode
];
const GAP = 2;
const TRIES = 400;

const hit = (a: Rect, b: Rect, gap: number) => a.x < b.x + b.w + gap && b.x < a.x + a.w + gap && a.y < b.y + b.h + gap && b.y < a.y + a.h + gap;
const inside = (a: Rect, r: Rect) => a.x >= r.x && a.y >= r.y && a.x + a.w <= r.x + r.w && a.y + a.h <= r.y + r.h;

function hash(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
}

/** mulberry32 */
function random(seed: number): () => number {
  let s = seed;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), s | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** The first `count` holes of ticket `id`, at most MAX_HOLES. A hole that finds no free spot in TRIES draws is left out. */
export function holesFor(id: string, count: number): Hole[] {
  const holes: Hole[] = [];
  for (let k = 0; k < Math.min(count, MAX_HOLES); k++) {
    const r = random(hash(`${id}:${k}`));
    for (let t = 0; t < TRIES; t++) {
      const size = HOLE_SIZES[Math.floor(r() * HOLE_SIZES.length)]!;
      const x = BODY.x + Math.floor(r() * (BODY.w - size + 1));
      const y = Math.floor(r() * 118) + 10;
      const box = { x, y, w: size, h: size };
      const stub = y >= STUB.y - 1;
      if (!inside(box, stub ? STUB : BODY)) continue;
      if (KEEP_OUT.some((k) => hit(box, k, 1))) continue;
      if (holes.some((h) => hit(box, { x: h.x, y: h.y, w: h.size, h: h.size }, GAP))) continue;
      holes.push({ x, y, size, stub });
      break;
    }
  }
  return holes;
}
