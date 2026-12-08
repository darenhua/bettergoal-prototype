// One raffle ticket as SVG, drawn procedurally in a 96 x 132 box with its thread hole at (48, 7). The parts of every state are all
// here (the PENDING stamp, the torn edge, the ADMIT ONE stamp); style.css shows and animates them from the ticket's data-state,
// so a state change is one attribute. The punch holes, one per request, are drawn from ticket-holes.ts and added as they come. Everything is rects and straight paths on the pixel grid.
import { esc } from './dom.js';

export const BOX = { w: 96, h: 132, hookX: 48, hookY: 7 };
const PERF = 100;       // the perforation, y
const TILE = { x: 24, y: 34, size: 48, cell: 3 };

const rect = (x, y, w, h) => `<rect x="${x}" y="${y}" width="${w}" height="${h}"/>`;
// A punch is a pixel disc: row widths top to bottom, centred. 6 is the thread hole's size; a request's punch is 6, 8 or 10.
const ROWS = {
  6: [2, 4, 6, 6, 4, 2],
  8: [4, 6, 8, 8, 8, 8, 6, 4],
  10: [4, 6, 8, 10, 10, 10, 10, 8, 6, 4],
};
const cells = (n) => ROWS[n].flatMap((w, y) => Array.from({ length: w }, (_, i) => [(n - w) / 2 + i, y]));
const px = (list) => list.map(([x, y]) => `M${x} ${y}h1v1h-1Z`).join('');
const rows = (n) => ROWS[n].map((w, y) => `M${(n - w) / 2} ${y}h${w}v1h-${w}Z`).join('');

/** A disc in the page background, so it reads as see-through on the paper; a 1px rim of translucent ink on its lower-right edge;
 *  and a paper fleck or two on its upper-left edge. The flecks depend on the position only, so a hole always draws the same. */
function holeParts(n, x, y) {
  const inside = new Set(cells(n).map(([cx, cy]) => `${cx},${cy}`));
  const edge = cells(n).filter(([cx, cy]) => ![[1, 0], [0, 1], [-1, 0], [0, -1]].every(([dx, dy]) => inside.has(`${cx + dx},${cy + dy}`)));
  const lowerRight = ([cx, cy]) => !inside.has(`${cx + 1},${cy}`) || !inside.has(`${cx},${cy + 1}`);
  const rim = edge.filter(([cx, cy]) => cx + cy >= n - 1 && lowerRight([cx, cy]));
  const upperLeft = edge.filter(([cx, cy]) => cx + cy < n - 1 && !rim.some(([rx, ry]) => rx === cx && ry === cy));
  const r = seeded(x * 131 + y);
  const flecks = [upperLeft[Math.floor(r() * upperLeft.length)], ...(r() < 0.6 ? [upperLeft[Math.floor(r() * upperLeft.length)]] : [])];
  return `<path class="tk-cut" d="${rows(n)}"/><path class="tk-rim" d="${px(rim)}"/><path class="tk-fleck" d="${px(flecks)}"/>`;
}
const hole = (n, x, y) => `<g class="tk-hole" transform="translate(${x} ${y})">${holeParts(n, x, y)}</g>`;

/** One request's punch. `fresh` marks the one that just landed, which style.css animates in (160ms). The wrapper takes the animation. */
export const holeSvg = (h, fresh = false) => `<g class="tk-punch${fresh ? ' tk-new' : ''}">${hole(h.size, h.x, h.y)}</g>`;

/** A small seeded random, so a ticket always draws the same bars and the same torn edge. */
function seeded(seed) {
  let s = (Math.imul(seed + 1, 2654435761) >>> 0) || 1;
  return () => { s = Math.imul(s ^ (s >>> 15), 2246822519) >>> 0; return s / 4294967296; };
}

/** The ticket's outline with a stepped bite out of each side at the perforation. */
const WHOLE = `M0 0H${BOX.w}V${PERF - 2}H${BOX.w - 4}V${PERF + 2}H${BOX.w}V${BOX.h}H0V${PERF + 2}H4V${PERF - 2}H0Z`;
const STUB_FILL = `M4 ${PERF}H${BOX.w - 4}V${PERF + 2}H${BOX.w}V${BOX.h}H0V${PERF + 2}H4Z`;
const STUB_EDGE = `M4 ${PERF}V${PERF + 2}H0V${BOX.h}H${BOX.w}V${PERF + 2}H${BOX.w - 4}V${PERF}`;

/** The torn ticket: columns of 4px that end 3px above, on, or 3px below the perforation, in runs of one or two. */
function torn(seed) {
  const r = seeded(seed * 31 + 7);
  const cols = [];
  while (cols.length < BOX.w / 4) {
    const y = PERF + (Math.floor(r() * 3) - 1) * 3;
    cols.push(y);
    if (r() < 0.4 && cols.length < BOX.w / 4) cols.push(y);
  }
  let d = `M0 0H${BOX.w}V${cols.at(-1)}`;
  for (let i = cols.length - 1; i >= 0; i--) d += `H${i * 4}${i > 0 && cols[i - 1] !== cols[i] ? `V${cols[i - 1]}` : ''}`;
  return `${d}Z`;
}

/** Barcode bars on the stub, left of the punch. */
function bars(seed) {
  const r = seeded(seed * 17 + 3);
  const out = [];
  for (let x = 10; x < 52; ) {
    const w = 2 + Math.floor(r() * 2);
    if (r() < 0.9) out.push(rect(x, PERF + 7, w, 17));
    x += w + 2 + Math.floor(r() * 2);
  }
  return out.join('');
}

/** The glyph's `#` runs as rects on the tile, one per horizontal run. */
const glyphRects = (rows) => rows.flatMap((row, y) => [...row.matchAll(/#+/g)].map((m) => rect(TILE.x + 6 + m.index * TILE.cell, TILE.y + 6 + y * TILE.cell, m[0].length * TILE.cell, TILE.cell))).join('');

/** A 4px diagonal hatch as a pattern of 1px squares, for the ticket whose profile is taken. Put it once in the scene's <defs>. */
export const hatchDef = (id) => `<pattern id="${id}" width="4" height="4" patternUnits="userSpaceOnUse"><g class="tk-hatch-px">${[0, 1, 2, 3].map((i) => rect(i, i, 1, 1)).join('')}</g></pattern>`;

/** `n` is the ticket's number, `label` its printed "No. 03/10", `rows` its glyph; `pending` and `admit` are the stamp words; `holes` are
 *  the punches so far and `hatch` the id of this scene's hatch pattern. */
export function ticketArt({ n, label, rows, pending, admit, holes, hatch }) {
  const at = (stub) => holes.filter((h) => h.stub === stub).map((h) => holeSvg(h)).join('');
  return `<rect class="tk-ring" x="-3" y="-3" width="${BOX.w + 6}" height="${BOX.h + 6}"/>
<g class="tk-whole"><path class="tk-paper" d="${WHOLE}"/><path class="tk-perf" d="M6 ${PERF}H${BOX.w - 6}"/></g>
<path class="tk-paper tk-torn" d="${torn(n)}"/>
<g class="tk-stub"><path class="tk-paper-fill" d="${STUB_FILL}"/><path class="tk-edge" d="${STUB_EDGE}"/><g class="tk-bars">${bars(n)}</g><g class="tk-holes" data-stub>${at(true)}</g></g>
<g class="tk-face">${hole(6, 45, 4)}<g class="tk-holes">${at(false)}</g><text class="tk-no" x="${BOX.hookX}" y="26" text-anchor="middle">${esc(label)}</text><rect class="tk-tile" x="${TILE.x}" y="${TILE.y}" width="${TILE.size}" height="${TILE.size}"/><g class="tk-glyph">${glyphRects(rows)}</g></g>
<rect class="tk-hatch" x="1" y="1" width="${BOX.w - 2}" height="${PERF - 5}" fill="url(#${hatch})"/>
<g class="tk-pend" transform="translate(${BOX.hookX} 91) rotate(-3)"><rect class="tk-pend-box" x="-23" y="-6" width="46" height="11"/><text class="tk-pend-text" y="2.2" text-anchor="middle">${esc(pending)}</text></g>
<g transform="translate(${BOX.hookX} 56)"><g class="tk-stamp"><rect class="tk-stamp-box" x="-33" y="-10" width="66" height="20"/><text class="tk-stamp-text" y="3.5" text-anchor="middle">${esc(admit)}</text></g></g>
<rect class="tk-grab" width="${BOX.w}" height="${BOX.h}"/>`;
}
