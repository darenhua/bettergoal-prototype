// Status words are always paired with a glyph (design-system: status color is never the only signal).
const G = {
  accepted: ['✓', 'ok'], trial: ['◐', 'ink'], open: ['○', ''], seed: ['○', ''], stale: ['!', 'warn'], rejected: ['×', 'err'], blocked: ['×', 'err'],
  discarded: ['–', ''], superseded: ['–', ''], planned: ['○', ''], collecting: ['◐', ''], ready: ['○', ''], awaiting_human: ['◔', ''],
  running: ['◐', 'ink'], done: ['✓', 'ok'], selected: ['○', ''], alternative: ['–', ''],
};
export const glyph = (status) => (G[status] ?? ['○', ''])[0];
export const tone = (status) => (G[status] ?? ['○', ''])[1];
/** The part of a plan-node id after `#`: `D0#auth` -> `auth`. */
export const nodeName = (id) => String(id).replace(/^.*#/, '');
