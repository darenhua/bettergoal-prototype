// The three figures of /about, as server-rendered HTML plus the JSON the client loops replay (src/about.js). All figure words live
// here. The graph and agents figures replay a curated slice of the real run: node and agent ids, kinds, statuses, focus and sentences
// come from the replay; only the screen positions, the beat timing and the rival branch's grey-out (staged) are authored.
import { agentRowsAt, frameRecords, staticVm } from './replay-source';
import type { Copy } from './copy';

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
const json = (v: unknown) => JSON.stringify(v).replace(/</g, '\\u003c');

export const words = {
  label: ['fig 1', 'fig 2', 'fig 3'],
  bacon: {
    aria: 'Bacon\'s table: four observations against heat and light',
    cols: ['heat', 'light'], present: 'present', absent: 'absent', hypotheses: 'hypotheses',
    rows: [['sunlight', 1, 1], ['boiling water', 1, 0], ['moonlight', 0, 1], ['friction', 1, 0]] as [string, number, number][],
    hyp: ['heat = light', 'heat = motion'],
    caption: 'Each observation keeps or kills a hypothesis. Boiling water has heat without light, so “heat = light” is struck. “heat = motion” is not contradicted.',
  },
  graph: {
    aria: 'A slice of the frontier graph replayed: a branch is tested, the experiment passes, the branch is dropped',
    notes: { goal: 'goal', passed: 'experiment ✓', dropped: 'branch dropped', moves: 'search moves on' },
    caption: 'A slice of the real run, replayed. Each node is a Problem, Idea, artifact or judgment, and color is status. The rival module’s checks pass, yet its idea is dropped: the branch it tested goes grey and stops growing, and the search moves on. This is the core’s U27 case, a positive experiment with a negative hypothesis. Node ids are real; the timing is staged.',
    legend: ['open', 'trial', 'accepted', 'discarded'] as const,
  },
  agents: {
    aria: 'The subagent tree replayed: a lead delegates, a sub-lead delegates, a reviewer judges, the plan changes',
    notes: { lead: 'lead delegates', sub: 'sub-lead does the same', review: 'independent review', plan: 'finding changes the plan' },
    caption: 'The same process recurses at every level. A lead delegates, a sub-lead does the same, an independent reviewer judges, and its finding changes the plan. The pill is the model, the icon its status, the label its last operation. Rows are real agents of the run.',
  },
};

// ---------------------------------------------------------------- shared
const figure = (kind: string, n: number, body: string, caption: string, aria: string) =>
  `<figure class="fig" data-fig="${kind}" role="group" aria-label="${esc(aria)}">${body}<figcaption><span class="num">${words.label[n]}</span> ${esc(caption)}</figcaption></figure>`;

// ---------------------------------------------------------------- fig 1: Bacon's table
function bacon(): string {
  const b = words.bacon;
  const mark = (on: number) => `<td class="mk ${on ? 'ok' : 'err'}"><span aria-label="${on ? b.present : b.absent}">${on ? '✓' : '×'}</span></td>`;
  const rows = b.rows.map(([name, heat, light], i) => `<tr style="--i:${i}"><th scope="row">${esc(name)}</th>${mark(heat)}${mark(light)}</tr>`).join('');
  const struck = b.rows.findIndex(([, heat, light]) => heat && !light); // the first row with heat but no light kills "heat = light"
  const hyp = b.hyp.map((h, k) => `<li${k === 0 ? ` class="struck" style="--i:${struck}"` : ' class="kept"'}><span class="t">${esc(h)}</span></li>`).join('');
  const body = `<table class="bacon"><thead><tr><th></th>${b.cols.map((c) => `<th>${esc(c)}</th>`).join('')}</tr></thead><tbody>${rows}</tbody></table>`
    + `<div class="lbl hyp-h">${esc(b.hypotheses)}</div><ul class="hyp">${hyp}</ul>`;
  return figure('bacon', 0, body, b.caption, b.aria);
}

// ---------------------------------------------------------------- fig 2: the frontier graph, 2D
const W = 620, H = 320;
const SIZE = { problem: 6, slice: 4.5, idea: 3.5, artifact: 3.5, node: 3, judgment: 2.5, attempt: 2 } as const; // src/frontier.js
const radius = (kind: keyof typeof SIZE) => +(Math.cbrt(SIZE[kind]) * 1.1 * 4.4).toFixed(1);
// id, x, y. IX is parentless in the replay; the figure hangs it under its problem PX so the rival branch reads as a branch.
const POS: [string, number, number, string?][] = [
  ['P0', 44, 160], ['I0', 112, 160], ['S0', 170, 258], ['D0', 232, 288],
  ['PA', 176, 70], ['IA', 252, 52], ['SA', 332, 22], ['DA', 340, 62],
  ['PS', 330, 120], ['IS', 410, 112], ['SS', 490, 96],
  ['PX', 190, 182], ['IX', 270, 204, 'PX'], ['SX', 350, 226], ['DX', 360, 270],
  ['J:ev.rival.1.interface', 258, 146], ['J:ev.rival.1.extraction', 304, 166],
];
// replay frame, start in ms, the annotation shown there. The loop is about 16s.
const BEATS: [number, number, string?][] = [[0, 0, 'goal'], [10, 1500], [17, 2500], [92, 3800], [97, 5200], [98, 6300], [101, 7600], [102, 8000, 'passed'], [103, 9800, 'dropped'], [104, 11200], [107, 12200, 'moves'], [114, 13600]];
const GRAPH_MS = 16500;
// Staged: in the replay IX is discarded at birth and its artifacts stay trial. The figure shows them live, then grey at frame 103.
const STAGED = ['IX', 'SX', 'DX'];
const NOTE_AT: Record<string, [string, number, number]> = { goal: ['P0', 0, -22], passed: ['J:ev.rival.1.extraction', 14, 4], dropped: ['SX', 14, 4], moves: ['SS', 0, 20] };

function graphData() {
  const info = new Map(staticVm.tree.map((t) => [t.id, t]));
  const nodes = POS.map(([id, x, y, parent]) => {
    const t = info.get(id)!;
    const status = STAGED.includes(id) ? [[t.born, 'trial'], [103, 'discarded']] : t.status;
    return { id, kind: t.kind, parent: parent ?? t.parent, x, y, r: radius(t.kind as keyof typeof SIZE), born: t.born, status };
  });
  const ids = new Set(nodes.map((n) => n.id));
  const beats = BEATS.map(([f, ms, note]) => {
    const focus = frameRecords(f, f + 1)[0]?.focus ?? null;
    return { f, ms, note: note ?? null, focus: focus && ids.has(focus) ? focus : null };
  });
  return { nodes: nodes.map((n) => ({ ...n, parent: n.parent && ids.has(n.parent) ? n.parent : null })), beats, ms: GRAPH_MS };
}
const statusAt = (s: (readonly [number, string])[] | (number | string)[][], f: number) => (s as [number, string][]).filter(([at]) => at <= f).at(-1)?.[1] ?? 'open';

function graph(copy: Copy): string {
  const g = words.graph, data = graphData(), last = data.beats.at(-1)!;
  const by = new Map(data.nodes.map((n) => [n.id, n]));
  const links = data.nodes.filter((n) => n.parent).map((n) => { const p = by.get(n.parent!)!; return `<line class="lk st-${statusAt(n.status, last.f)} on" data-to="${esc(n.id)}" x1="${p.x}" y1="${p.y}" x2="${n.x}" y2="${n.y}"/>`; }).join('');
  const dots = data.nodes.map((n) => `<g class="gn on" data-id="${esc(n.id)}" style="transform:translate(${n.x}px,${n.y}px)"><circle class="nd st-${statusAt(n.status, last.f)}" r="${n.r}"><title>${esc(`${(copy.kind as Record<string, string>)[n.kind]} ${n.id}`)}</title></circle></g>`).join('');
  const fo = by.get(last.focus ?? '') ?? data.nodes[0]!;
  const halo = `<g class="halo" style="transform:translate(${fo.x}px,${fo.y}px) scale(${fo.r})"><circle class="h1" r="2.7"/><circle class="h2" r="1.65"/></g>`;
  const note = (k: keyof typeof g.notes) => {
    const [id, dx, dy] = NOTE_AT[k]!, n = by.get(id)!;
    return `<span class="fnote on" data-note="${k}" style="left:${((n.x + dx) / W * 100).toFixed(2)}%;top:${((n.y + dy) / H * 100).toFixed(2)}%">${esc(g.notes[k]).replace('✓', '<b class="ok">✓</b>')}</span>`;
  };
  const legend = g.legend.map((s) => `<li><i class="sw st-${s}"></i>${esc((copy.status as Record<string, string>)[s]!)}</li>`).join('');
  const body = `<div class="gwrap"><svg viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" shape-rendering="geometricPrecision" aria-hidden="true">${links}${halo}${dots}</svg>${(Object.keys(g.notes) as (keyof typeof g.notes)[]).map(note).join('')}</div>`
    + `<ul class="glegend lbl">${legend}</ul><script type="application/json">${json(data)}</script>`;
  return figure('graph', 1, body, g.caption, g.aria);
}

// ---------------------------------------------------------------- fig 3: the subagent tree
const AGENTS = ['N0', 'N:A', 'C:sessInt', 'X:ev.daReplan.1.faithful'] as const;
const TREE = ['', '└─ ', '   ├─ ', '   └─ '];
const AGENT_BEATS: [number, number][] = [[248, 0], [249, 1400], [250, 2800], [251, 4000], [253, 5400], [254, 6400], [255, 7600], [256, 9000], [257, 10200], [259, 11600]];
const AGENT_MS = 14500;

function agentsData() {
  return {
    ms: AGENT_MS,
    beats: AGENT_BEATS.map(([f, ms]) => ({ f, ms, rows: agentRowsAt(f, AGENTS).map(({ id, role, life, op, says, icon, state }) => ({ id, role, life, op, says, icon, state })) })),
    tr: Object.fromEntries(AGENTS.map((id, k) => [id, TREE[k]])),
    notes: ([['lead', 248, 'N0'], ['sub', 251, 'N:A'], ['review', 254, AGENTS[3]], ['plan', 256, 'C:sessInt']] as const).map(([k, f, row]) => ({ f, row, text: words.agents.notes[k] })),
  };
}
function agents(): string {
  const a = words.agents;
  return figure('agents', 2, `<div class="agfig"></div><script type="application/json">${json(agentsData())}</script>`, a.caption, a.aria);
}

const built = new WeakMap<Copy, { bacon: string; graph: string; agents: string }>();
/** Built once per copy table, then served from memory. */
export function figures(copy: Copy) {
  if (!built.has(copy)) built.set(copy, { bacon: bacon(), graph: graph(copy), agents: agents() });
  return built.get(copy)!;
}
