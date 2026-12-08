import { describe, expect, it } from 'vitest';
import { HOLE_SIZES, MAX_HOLES, holesFor } from './ticket-holes';

const overlap = (a: { x: number; y: number; size: number }, b: { x: number; y: number; size: number }) =>
  a.x < b.x + b.size && b.x < a.x + a.size && a.y < b.y + b.size && b.y < a.y + a.size;
const ids = ['indie-hacker', 'researcher', 'founder', 'x'];

describe('ticket holes', () => {
  it('puts the same holes in the same places every time', () => {
    for (const id of ids) expect(holesFor(id, 12)).toEqual(holesFor(id, 12));
  });
  it('only adds: the first k holes do not move when more requests arrive', () => {
    for (const id of ids) expect(holesFor(id, 20).slice(0, 7)).toEqual(holesFor(id, 7));
  });
  it('differs by ticket and by index', () => {
    expect(holesFor('a', 6)).not.toEqual(holesFor('b', 6));
    expect(new Set(holesFor('a', 10).map((h) => `${h.x},${h.y}`)).size).toBe(10);
  });
  it('gives one hole per request up to the cap', () => {
    for (const id of ids) {
      expect(holesFor(id, 0)).toEqual([]);
      expect(holesFor(id, 5)).toHaveLength(5);
      expect(holesFor(id, MAX_HOLES)).toHaveLength(MAX_HOLES);
      expect(holesFor(id, 500)).toHaveLength(MAX_HOLES);
    }
  });
  it('uses the small size set, stays in the box, off the perforation, and never overlaps', () => {
    for (const id of ids) {
      const holes = holesFor(id, MAX_HOLES);
      holes.forEach((h, i) => {
        expect(HOLE_SIZES).toContain(h.size);
        expect(h.x).toBeGreaterThanOrEqual(0);
        expect(h.x + h.size).toBeLessThanOrEqual(96);
        expect(h.y + h.size).toBeLessThanOrEqual(h.stub ? 132 : 100);
        expect(h.stub ? h.y >= 100 : h.y + h.size <= 100).toBe(true);
        for (const o of holes.slice(0, i)) expect(overlap(h, o)).toBe(false);
      });
    }
  });
  it('keeps off the number, the glyph tile and the barcode', () => {
    for (const id of ids) {
      for (const h of holesFor(id, MAX_HOLES)) {
        for (const r of [{ x: 16, y: 15, w: 64, h: 15 }, { x: 24, y: 34, w: 48, h: 48 }, { x: 10, y: 107, w: 42, h: 17 }]) {
          const hit = h.x < r.x + r.w && r.x < h.x + h.size && h.y < r.y + r.h && r.y < h.y + h.size;
          expect(hit).toBe(false);
        }
      }
    }
  });
});
