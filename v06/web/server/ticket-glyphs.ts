// One 1-bit pixel glyph per profile id, 12 rows of 12 columns (# filled, . empty), drawn on the ticket's Columbia-blue tile.
// A profile id with no glyph here gets a generated one, so adding a profile to ticket-profiles.ts never leaves a blank tile.
export const GLYPH_SIZE = 12;

export const glyphs: Readonly<Record<string, readonly string[]>> = {
  // a crescent moon: the night it runs
  'solo-founder': [
    '....####....',
    '..####......',
    '.####.......',
    '.###........',
    '####........',
    '####....#...',
    '####...###..',
    '####....#...',
    '.####.......',
    '.#####....#.',
    '..#########.',
    '....####....',
  ],
  // a page of output, too much to read
  'staff-engineer': [
    '..########..',
    '..#......##.',
    '..#.####.#.#',
    '..#......###',
    '..#.#####..#',
    '..#........#',
    '..#.####...#',
    '..#........#',
    '..#.#####..#',
    '..#........#',
    '..##########',
    '............',
  ],
  // a flask: an experiment, not just a build
  researcher: [
    '...######...',
    '....#..#....',
    '....#..#....',
    '....#..#....',
    '...#....#...',
    '..#..##..#..',
    '.#..####..#.',
    '.#.######.#.',
    '#..########.',
    '#.########.#',
    '#..........#',
    '############',
  ],
  // a pencil: the spec, rewritten again
  'product-manager': [
    '........##..',
    '.......####.',
    '......####..',
    '.....####...',
    '....####....',
    '...####.....',
    '..####......',
    '.####.......',
    '.###........',
    '####........',
    '###.........',
    '............',
  ],
  // a terminal prompt: agents running without you
  'indie-hacker': [
    '############',
    '#..........#',
    '#.#........#',
    '#..#.......#',
    '#...#......#',
    '#..#.......#',
    '#.#..###...#',
    '#..........#',
    '#..........#',
    '#..........#',
    '############',
    '............',
  ],
  // a bug: the defect you are hunting for
  'formal-methods': [
    '...#....#...',
    '....#..#....',
    '.....##.....',
    '...######...',
    '.###.##.###.',
    '#..######..#',
    '...######...',
    '.###.##.###.',
    '#..######..#',
    '...######...',
    '....#..#....',
    '...#....#...',
  ],
  // a tree: a lead, sub-leads, workers
  orchestration: [
    '............',
    '....####....',
    '....####....',
    '.....##.....',
    '.##########.',
    '.#...##...#.',
    '.#...##...#.',
    '###.####.###',
    '###.####.###',
    '###.####.###',
    '............',
    '............',
  ],
  // two prototypes, one in front of the other
  designer: [
    '########....',
    '#......#....',
    '#......#....',
    '#......#....',
    '#...########',
    '#...#......#',
    '#...#......#',
    '#####......#',
    '....#......#',
    '....#......#',
    '....#......#',
    '....########',
  ],
  // a sunrise: the morning review
  'engineering-lead': [
    '............',
    '.....##.....',
    '.#...##...#.',
    '..#..##..#..',
    '....####....',
    '...######...',
    '..########..',
    '############',
    '............',
    '.##########.',
    '............',
    '..########..',
  ],
  // a mortarboard: learning how it is done
  student: [
    '............',
    '.....##.....',
    '...######...',
    '.##########.',
    '############',
    '.##########.',
    '...#.##.#...',
    '...#.##.#..#',
    '...#....#..#',
    '....####...#',
    '..........##',
    '............',
  ],
};

const hash = (s: string) => [...s].reduce((h, c) => Math.imul(h ^ c.charCodeAt(0), 16777619) >>> 0, 2166136261);

/** The profile's drawn glyph, or a mirrored 6x12 pattern grown from its id. Always GLYPH_SIZE rows of GLYPH_SIZE columns. */
export function glyphFor(id: string): readonly string[] {
  const drawn = glyphs[id];
  if (drawn) return drawn;
  let bits = hash(id);
  return Array.from({ length: GLYPH_SIZE }, () => {
    let half = '';
    for (let x = 0; x < GLYPH_SIZE / 2; x++) {
      bits = Math.imul(bits ^ (bits >>> 15), 2246822519) >>> 0;
      half += bits & 0x100 ? '#' : '.';
    }
    return half + [...half].reverse().join('');
  });
}
