import { describe, expect, it } from 'vitest';
import { copy } from './copy';
import { aboutPage } from './about';

const page = aboutPage(copy, 'better-goal');
const count = (needle: string) => page.split(needle).length - 1;

describe('/about', () => {
  it('has exactly the three figures and no empty placeholder slots', () => {
    expect(count('<figure')).toBe(3);
    expect(page).not.toContain('data-viz');
    for (const k of ['bacon', 'graph', 'agents']) expect(count(`data-fig="${k}"`)).toBe(1);
  });
  it('places each figure after its paragraph', () => {
    expect(page.indexOf('data-fig="bacon"')).toBeGreaterThan(page.indexOf('eliminate explanations'));
    expect(page.indexOf('data-fig="graph"')).toBeGreaterThan(page.indexOf('The proposed solution failed.'));
    expect(page.indexOf('data-fig="agents"')).toBeGreaterThan(page.indexOf('The process applies recursively.'));
  });
  it('fires every inline accent exactly once', () => {
    expect(count('class="chip tile"')).toBe(1);
    expect(count('<i class="caret"')).toBe(2); // Popper's question and the prompt chip
    expect(count('class="px3"')).toBe(1);
    expect(count('class="stats"')).toBe(1);
    expect(count('class="pchip" href="/"')).toBe(1);
  });
  it('curates the graph slice from the real replay', () => {
    expect(page).toContain('"id":"IX"');
    expect(page).toContain('J:ev.rival.1.extraction');
  });
});
