// Glyphs the design system names but common Linux fonts lack (⏎ ⎿ ❯ and the braille spinner), drawn as 1-bit pixel SVG made of
// <rect>s (design-system 4). They look the same on every platform.
const svg = (w, h, rects, cls) =>
  `<svg class="${cls}" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" fill="currentColor" shape-rendering="crispEdges" aria-hidden="true">${rects.map(([x, y, rw, rh]) => `<rect x="${x}" y="${y}" width="${rw}" height="${rh}"/>`).join('')}</svg>`;

/** ⏎ */
export const ret = () => svg(9, 7, [[7, 0, 1, 5], [2, 4, 6, 1], [1, 3, 1, 3], [0, 4, 1, 1]], 'ico ico-ret');
/** ❯, the selected-option marker */
export const chevron = () => svg(6, 9, Array.from({ length: 9 }, (_, y) => [y <= 4 ? y : 8 - y, y, 2, 1]), 'ico ico-chev');
/** Braille spinner frames ⠋⠙⠹⠸⠼⠴⠦⠧⠇⠏ as a 2x4 dot matrix. */
const MASKS = [0x0b, 0x19, 0x39, 0x38, 0x3c, 0x34, 0x26, 0x27, 0x07, 0x0f];
const DOT = [[0, 0], [0, 1], [0, 2], [1, 0], [1, 1], [1, 2], [0, 3], [1, 3]]; // bit -> [col, row]
export const spinner = (frame) => {
  const m = MASKS[frame % MASKS.length];
  return svg(8, 12, DOT.flatMap(([c, r], b) => (m & (1 << b) ? [[c * 4 + 1, r * 3, 2, 2]] : [])), 'ico ico-spin');
};
export const SPIN_FRAMES = MASKS.length;
