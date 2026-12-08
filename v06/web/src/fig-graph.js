// Figure 2: a 2D projection of the frontier graph (src/frontier.js): flat discs colored by status, sized by kind, a Columbia-blue
// halo on the focus. The data is a slice of the real run; each beat applies one replay frame (new nodes grow out of their parent,
// statuses recolor, the halo hops to the focus) and may show an annotation.
import { playLoop } from './loop.js';

const EASE = 'cubic-bezier(.19, 1, .22, 1)';
const GROW_MS = 360, STAGGER_MS = 120;
const statusAt = (n, f) => n.status.filter(([at]) => at <= f).at(-1)?.[1] ?? 'open';

export function initGraph(fig, data) {
  const svg = fig.querySelector('svg'), halo = svg.querySelector('.halo');
  const node = new Map(data.nodes.map((n) => [n.id, { ...n, g: svg.querySelector(`.gn[data-id="${CSS.escape(n.id)}"]`), shown: false }]));
  const notes = new Map([...fig.querySelectorAll('.fnote')].map((e) => [e.dataset.note, e]));
  const pos = (n) => `translate(${n.x}px, ${n.y}px)`;
  const paint = (n, f) => {
    n.g.firstElementChild.setAttribute('class', `nd st-${statusAt(n, f)}`);
    svg.querySelector(`.lk[data-to="${CSS.escape(n.id)}"]`)?.setAttribute('class', `lk st-${statusAt(n, f)}${n.shown ? ' on' : ''}`);
  };
  const reveal = (n, f, delay) => {
    n.shown = true;
    const from = node.get(n.parent) ?? n;
    n.g.animate([{ transform: `${pos(from)} scale(0.2)`, opacity: 0 }, { transform: `${pos(n)} scale(1)`, opacity: 1 }], { duration: GROW_MS, delay, easing: EASE, fill: 'backwards' });
    n.g.classList.add('on');
    paint(n, f);
  };
  const hop = (id) => {
    const n = node.get(id);
    if (n) halo.style.transform = `${pos(n)} scale(${n.r})`;
  };
  const clear = () => {
    for (const n of node.values()) { n.shown = false; n.g.classList.remove('on'); svg.querySelector(`.lk[data-to="${CSS.escape(n.id)}"]`)?.setAttribute('class', 'lk'); }
    for (const e of notes.values()) e.classList.remove('on');
    halo.classList.remove('on');
  };
  const apply = ({ f, focus, note }) => {
    let k = 0;
    for (const n of node.values()) {
      if (n.born > f) continue;
      if (!n.shown) reveal(n, f, k++ * STAGGER_MS); else paint(n, f);
    }
    if (focus) { if (!halo.classList.contains('on')) { halo.classList.add('on'); halo.style.transition = 'none'; hop(focus); halo.getBoundingClientRect(); halo.style.transition = ''; } else hop(focus); }
    if (note) notes.get(note)?.classList.add('on');
  };
  playLoop(fig, {
    duration: data.ms,
    steps: data.beats.map((b) => ({ at: b.ms, run: () => apply(b) })),
    reset: clear,
    final: () => { for (const b of data.beats) apply(b); },
  });
}
