// Server-rendered shell: the start screen, and the main page's header, panes, transport and chapter scrubber.
// Client code (src/main.js) only fills the panes from /api/vm and the paged frame records.
import type { staticVm } from './replay-source';

type Static = typeof staticVm;

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);

// An original 16x16 pixel character: a square-headed robot with a goal-beacon antenna. 1 = filled.
const MASCOT = [
  '.......##.......',
  '......####......',
  '.......##.......',
  '.......##.......',
  '..############..',
  '.##############.',
  '.##############.',
  '.###..####..###.',
  '.###..####..###.',
  '.##############.',
  '.####......####.',
  '.##############.',
  '..############..',
  '..##........##..',
  '..##........##..',
  '.###........###.',
];

/** Inline SVG made only of <rect>s, one per horizontal run (design-system 4). */
function mascot(px: number, fill = 'var(--tile)'): string {
  const rects = MASCOT.flatMap((row, y) => [...row.matchAll(/#+/g)].map((m) => `<rect x="${m.index}" y="${y}" width="${m[0].length}" height="1"/>`));
  return `<svg class="mascot" width="${px}" height="${px}" viewBox="0 0 16 16" fill="${fill}" shape-rendering="crispEdges" aria-hidden="true">${rects.join('')}</svg>`;
}
const favicon = `data:image/svg+xml,${encodeURIComponent(mascot(16, '#B9D9EB').replace('class="mascot" ', 'xmlns="http://www.w3.org/2000/svg" '))}`;

/** One bracketed key that is a button of its own: [←] */
const keyBtn = (key: string, id: string, title: string) =>
  `<button type="button" class="nav-item" id="${id}" title="${title}"><span class="br">[</span><span class="key">${key}</span><span class="br">]</span></button>`;

const hint = (key: string, label: string, id: string, extra = '') =>
  `<button type="button" class="nav-item" id="${id}" ${extra}><span class="br">[</span><span class="key">${key}</span><span class="br">]</span><span class="lbl">${label}</span></button>`;

export function shell(vm: Static): string {
  const { start, chapters, frameCount } = vm;
  const total = chapters.reduce((n, c) => n + (c.to - c.from + 1), 0) || 1;
  const segs = chapters
    .map((c) => `<button type="button" class="seg" data-from="${c.from}" data-to="${c.to}" style="flex-grow:${c.to - c.from + 1}" title="${esc(c.id + ' · ' + c.title)}"><span class="segid">${esc(c.id)}</span></button>`)
    .join('');
  const klights = ['K1', 'K2', 'K3', 'K4', 'K5', 'K6', 'K7', 'K8'].map((k) => `<span class="k" data-k="${k}"><i>●</i>${k}</span>`).join('');
  return `<!doctype html>
<html lang="en" data-scheme="light">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>better-goal</title>
<link rel="icon" href="${favicon}">
<script type="module" src="/src/main.js"></script>
</head>
<body data-view="start">
<section id="start" class="start" aria-label="Start">
  <div class="start-inner">
    ${mascot(96)}
    <h1 class="wordmark"><span class="hash">#</span>better-goal</h1>
    <p class="tagline">Give the system a goal, and watch it work.</p>
    <form id="promptForm" class="promptrow" autocomplete="off">
      <div class="prompt" id="prompt" tabindex="0" role="textbox" aria-readonly="true" aria-label="Command"><span class="gt">&gt;</span><span class="cmd">${esc(start.command)}</span><i class="caret"></i></div>
      <button type="submit" class="send" id="send" disabled>SEND<span class="ret"><svg class="ico ico-ret" width="9" height="7" viewBox="0 0 9 7" fill="currentColor" shape-rendering="crispEdges" aria-hidden="true"><rect x="7" y="0" width="1" height="5"/><rect x="2" y="4" width="6" height="1"/><rect x="1" y="3" width="1" height="3"/><rect x="0" y="4" width="1" height="1"/></svg></span></button>
    </form>
    <div class="status-line" id="startStatus"><span>${esc(start.scenario)}</span><span class="sep">·</span><span>${chapters.length} chapters</span><span class="sep">·</span><span>${frameCount} frames</span><span class="sep">·</span><span id="loadState">loading</span></div>
    <p class="goal"><span class="gl">GOAL</span>${esc(start.goal)}</p>
  </div>
</section>

<div id="app" class="app" hidden>
  <header class="nav" id="top">
    <div class="brand">${mascot(24)}<span class="wordmark-sm"><span class="hash">#</span>better-goal</span></div>
    <div class="ledger" id="ledger" aria-label="Budget ledger"></div>
    <div class="klights" id="kLights" aria-label="Invariants K1 to K8">${klights}</div>
  </header>
  <div class="evbar" id="evbar" aria-live="off"></div>
  <main class="shell" id="shell">
    <section class="pane mat" id="paneMat" aria-label="Compounding materializations">
      <h2 class="tab"><span>Compounding materializations</span><span class="tabmeta" id="matMeta"></span></h2>
      <div class="pane-body" id="matBody"></div>
      <div class="concepts" id="concepts" hidden></div>
    </section>
    <div class="col">
      <section class="pane frontier" id="paneFrontier" aria-label="Frontier">
        <h2 class="tab"><span>Frontier</span><span class="tabmeta" id="frontierMeta"></span>
          <span class="tabctl">${hint('F', 'FOLLOW', 'bFollow')}${hint('R', 'FIT', 'bFit')}</span></h2>
        <div class="canvas-wrap" id="canvasWrap"><canvas id="frontierCanvas" aria-label="Frontier tree: color is status, shape is kind, size is weight"></canvas>
          <div class="tip" id="tip" hidden></div><div class="choice" id="choice" hidden></div></div>
        <div class="caption" id="frontierCaption"></div>
        <div class="legend" id="legend"><span class="shapes" id="legendShapes"></span>
          <span class="lsep"></span><span><i class="sw s-accepted"></i>accepted</span><span><i class="sw s-trial"></i>trial</span><span><i class="sw s-open"></i>open</span><span><i class="sw s-stale"></i>stale</span><span><i class="sw s-rejected"></i>rejected</span><span><i class="sw s-discarded"></i>discarded</span></div>
      </section>
      <section class="pane agents" id="paneAgents" aria-label="Subagents">
        <h2 class="tab"><span>Subagents</span><span class="tabmeta" id="agentsMeta"></span>
          <span class="tabctl">${hint('C', 'CLOSED', 'bClosed', 'aria-pressed="false"')}</span></h2>
        <div class="pane-body" id="agentBody"></div>
      </section>
    </div>
  </main>
  <footer class="foot" id="foot">
    <div class="transport">
      <span class="spin" id="spin" aria-hidden="true"></span><span class="spin-lbl" id="spinLbl"></span>
      ${hint('SPACE', 'PLAY', 'bPlay')}
      <span class="grp">${keyBtn('←', 'bPrev', 'Previous beat')}${keyBtn('→', 'bNext', 'Next beat')}<span class="glbl">STEP</span></span>
      <span class="grp">${keyBtn('[', 'bChPrev', 'Previous chapter')}${keyBtn(']', 'bChNext', 'Next chapter')}<span class="glbl">CHAPTER</span></span>
      <span class="grp speeds" id="speeds" role="group" aria-label="Speed">
        <button type="button" class="sp" data-speed="0.5">0.5x</button><button type="button" class="sp on" data-speed="1">1x</button><button type="button" class="sp" data-speed="2">2x</button><button type="button" class="sp" data-speed="4">4x</button><button type="button" class="sp" data-speed="16">16x</button>
      </span>
      ${hint('T', 'THEME', 'bTheme')}
      <span class="pos" id="pos"></span>
    </div>
    <div class="scrub" id="scrub" role="slider" tabindex="0" aria-label="Chapter scrubber" aria-valuemin="0" aria-valuemax="${frameCount - 1}" aria-valuenow="0">
      <div class="segs">${segs}</div><div class="fill" id="scrubFill"></div><div class="head" id="scrubHead"></div><div class="marks" id="scrubMarks"></div>
    </div>
    <div class="chtitle" id="chTitle" data-total="${total}"></div>
  </footer>
  <div class="toast" id="toast" hidden></div>
</div>
<div class="loaderr" id="loadErr" hidden></div>
</body>
</html>`;
}
