import { describe, expect, it } from 'vitest';
import { GLYPH_SIZE, glyphFor, glyphs } from './ticket-glyphs';
import { profiles } from './ticket-profiles';

const valid = (rows: readonly string[]) => rows.length === GLYPH_SIZE && rows.every((r) => new RegExp(`^[#.]{${GLYPH_SIZE}}$`).test(r));

describe('ticket profiles', () => {
  it('have unique, URL-safe ids and a title and description each', () => {
    expect(new Set(profiles.map((p) => p.id)).size).toBe(profiles.length);
    for (const p of profiles) {
      expect(p.id).toMatch(/^[a-z0-9-]+$/);
      expect(p.title.trim()).not.toBe('');
      expect(p.description.trim()).not.toBe('');
    }
  });
});

describe('ticket glyphs', () => {
  it('draws every profile a full 12 x 12 glyph', () => {
    for (const p of profiles) expect(glyphs[p.id], p.id).toBeDefined();
    for (const rows of Object.values(glyphs)) expect(valid(rows)).toBe(true);
  });
  it('grows a valid, repeatable one for an id with no drawing, so a new profile never has a blank tile', () => {
    const made = glyphFor('a-profile-added-later');
    expect(valid(made)).toBe(true);
    expect(made).toEqual(glyphFor('a-profile-added-later'));
    expect(made).not.toEqual(glyphFor('another-new-profile'));
    expect(made.join('')).toContain('#');
  });
});
