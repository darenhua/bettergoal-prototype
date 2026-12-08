// Server-rendered shell: the start screen, and the main page's header, panes, transport and chapter scrubber.
// Client code (src/main.js) only fills the panes from /api/vm and the paged frame records.
import type { staticVm } from './replay-source';
import type { Copy } from './copy';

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
const keyBtn = (key: string, id: string, title: string, label = '', extra = '') =>
  `<button type="button" class="nav-item" id="${id}" ${extra} title="${esc(title)}" aria-label="${esc(title)}"><span class="br">[</span><span class="key">${key}</span><span class="br">]</span>${label ? `<span class="lbl">${label}</span>` : ''}</button>`;

export function shell(vm: Static, copy: Copy): string {
  const { product, start, chapters, frameCount } = vm;
  const { aria, tip, glyph, keys } = copy;
  const segs = chapters
    .map((c) => `<button type="button" class="seg" data-from="${c.from}" data-to="${c.to}" style="flex-grow:${c.to - c.from + 1}" title="${esc(c.id + ' · ' + c.title)}"><span class="segid">${esc(c.id)}</span></button>`)
    .join('');
  const speeds = copy.speeds.map((x) => `<button type="button" class="sp${x === 1 ? ' on' : ''}" data-speed="${x}">${x}x</button>`).join('');
  const json = JSON.stringify(copy).replace(/</g, '\\u003c');
  return `<!doctype html>
<html lang="en" data-scheme="light">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="description" content="${esc(product.tagline)}">
<title>${esc(product.name)}</title>
<link rel="icon" href="${favicon}">
<script type="application/json" id="copy">${json}</script>
<script type="module" src="/src/main.js"></script>
</head>
<body data-view="start">
<section id="start" class="start" aria-label="${aria.start}">
  <div class="start-inner">
    ${mascot(96)}
    <h1 class="wordmark"><span class="hash">#</span>${esc(product.name)}</h1>
    <form id="promptForm" class="promptrow" autocomplete="off">
      <div class="prompt" id="prompt" tabindex="0" role="textbox" aria-readonly="true" aria-label="${aria.prompt}"><span class="gt">${glyph.prompt}</span><span class="cmd">${esc(start.prompt)}</span><i class="caret"></i></div>
      <button type="submit" class="send" id="send" aria-label="${aria.send}" disabled><span class="ret"><svg class="ico ico-ret" width="9" height="7" viewBox="0 0 9 7" fill="currentColor" shape-rendering="crispEdges" aria-hidden="true"><rect x="7" y="0" width="1" height="5"/><rect x="2" y="4" width="6" height="1"/><rect x="1" y="3" width="1" height="3"/><rect x="0" y="4" width="1" height="1"/></svg></span></button>
    </form>
  </div>
</section>

<div id="app" class="app" hidden>
  <header class="nav" id="top">
    <div class="brand">${mascot(24)}<span class="wordmark-sm"><span class="hash">#</span>${esc(product.name)}</span></div>
    <div class="transport" role="group" aria-label="${aria.transport}">
      <span class="spin" id="spin" aria-hidden="true"></span>
      ${keyBtn(keys.space, 'bPlay', tip.play, glyph.play)}
      <span class="grp">${keyBtn('←', 'bPrev', tip.prev)}${keyBtn('→', 'bNext', tip.next)}</span>
      <span class="grp">${keyBtn('[', 'bChPrev', tip.chPrev)}${keyBtn(']', 'bChNext', tip.chNext)}</span>
      <span class="grp speeds" id="speeds" role="group" aria-label="${aria.speed}">${speeds}</span>
      ${keyBtn('C', 'bClosed', tip.closed, glyph.closed, 'aria-pressed="false"')}
      ${keyBtn('T', 'bTheme', tip.theme, glyph.theme)}
    </div>
    <div class="scrub" id="scrub" role="slider" tabindex="0" aria-label="${aria.scrub}" aria-valuemin="0" aria-valuemax="${frameCount - 1}" aria-valuenow="0">
      <div class="segs">${segs}</div><div class="fill" id="scrubFill"></div><div class="head" id="scrubHead"></div><div class="marks" id="scrubMarks"></div>
    </div>
    <span class="pos" id="pos"></span>
  </header>
  <main class="shell" id="shell">
    <section class="pane mat" id="paneMat" aria-label="${aria.mat}">
      <div class="pane-body" id="matBody"></div>
      <div class="concepts" id="concepts" hidden></div>
    </section>
    <div class="col">
      <section class="pane frontier" id="paneFrontier" aria-label="${aria.frontier}">
        <div class="canvas-wrap" id="canvasWrap"><canvas id="frontierCanvas" aria-label="${aria.canvas}"></canvas>
          <div class="tip" id="tip" hidden></div><div class="choice" id="choice" hidden></div>
          <div class="legend" id="legend"></div></div>
        <div class="caption" id="frontierCaption"></div>
      </section>
      <section class="pane agents" id="paneAgents" aria-label="${aria.agents}">
        <div class="pane-body" id="agentBody"></div>
      </section>
    </div>
  </main>
  <div class="toast" id="toast" hidden></div>
</div>
<div class="loaderr" id="loadErr" hidden></div>
</body>
</html>`;
}
