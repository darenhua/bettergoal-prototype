import { describe, expect, it } from 'vitest';
import { copy } from './copy';
import { aboutPage } from './about';
import { GLYPH_SIZE } from './ticket-glyphs';
import { profiles } from './ticket-profiles';

const page = aboutPage(copy, 'better-goal');
const count = (needle: string) => page.split(needle).length - 1;

describe('/about', () => {
  it('has exactly the three figures and no empty placeholder slots', () => {
    expect(count('<figure')).toBe(3);
    expect(page).not.toContain('data-viz');
    for (const k of ['bacon', 'graph', 'agents']) expect(count(`data-fig="${k}"`)).toBe(1);
  });
  it('places each figure after its paragraph', () => {
    expect(page.indexOf('data-fig="bacon"')).toBeGreaterThan(page.indexOf('cross explanations off'));
    expect(page.indexOf('data-fig="graph"')).toBeGreaterThan(page.indexOf('The proposed solution failed.'));
    expect(page.indexOf('data-fig="agents"')).toBeGreaterThan(page.indexOf('The process applies recursively.'));
  });
  it('fires every inline accent exactly once', () => {
    expect(count('class="chip tile"')).toBe(1);
    expect(count('<i class="caret"')).toBe(2); // Popper's question and the prompt chip
    expect(count('class="stats"')).toBe(1);
    expect(count('class="pchip" href="/"')).toBe(1);
  });
  it('curates the graph slice from the real replay', () => {
    expect(page).toContain('"id":"IX"');
    expect(page).toContain('J:ev.rival.1.extraction');
  });
  it('starts with the About title and the ticket stage, ahead of the essay', () => {
    const title = page.indexOf('class="tk-title">About</p>');
    expect(title).toBeGreaterThan(0);
    expect(page.indexOf('data-tickets')).toBeGreaterThan(title);
    expect(page.indexOf('class="article"')).toBeGreaterThan(page.indexOf('data-tickets'));
    expect(count('data-tickets')).toBe(2); // the top string and the call to action's
  });
  it('ships a glyph for every ticket profile', () => {
    const glyphs = JSON.parse(/<script type="application\/json" id="ticket-glyphs">(.*?)<\/script>/.exec(page)![1]!) as Record<string, string[]>;
    expect(Object.keys(glyphs)).toEqual(profiles.map((p) => p.id));
    for (const rows of Object.values(glyphs)) {
      expect(rows).toHaveLength(GLYPH_SIZE);
      for (const row of rows) expect(row).toMatch(new RegExp(`^[#.]{${GLYPH_SIZE}}$`));
    }
  });
  it('ends with a call to action: the copy and a second ticket string with the hint, replacing the old closing sentence', () => {
    expect(count('data-tickets')).toBe(2);
    expect(count('data-tickets data-hint')).toBe(1);
    expect(page.indexOf('<section class="cta"')).toBeGreaterThan(page.indexOf('</main>'));
    expect(page).toContain(copy.cta.title);
    expect(page).toContain(copy.cta.body);
    expect(page).toContain(copy.cta.note);
    expect(page).not.toContain('smarter about what to do next');
  });
  it('lists one rail entry per essay section and keeps the cut ones out', () => {
    expect(count('<li><a href="#')).toBe(5);
    expect(page).not.toContain('Work backward from the results');
    expect(page).not.toContain('What decades of software engineering');
  });
});
