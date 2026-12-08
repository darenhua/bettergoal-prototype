// better-goal dashboard. The server owns the view-model (/api/vm and paged frame records); this file resolves one frame
// at a time with the shared `viewAt`, fans it out to the three panes and the chrome, and runs the beat player.
import './style.css';
import { viewAt } from '../server/view-model.ts';
import { $ } from './dom.js';
import { loadViewModel } from './data.js';
import { createPlayer } from './player.js';
import { createFrontier } from './frontier.js';
import { createMat } from './mat.js';
import { createAgents } from './agents.js';
import { createConcepts } from './concepts.js';
import { createChrome } from './chrome.js';
import { createChoice } from './choice.js';
import { flashEl, flashRows } from './flash.js';
import { shapeSvg } from './shapes.js';

const params = new URLSearchParams(location.search);
if (params.get('scheme') === 'dark' || params.get('scheme') === 'light') document.documentElement.dataset.scheme = params.get('scheme');

const startStatus = $('loadState');
let resolveReady;
const ready = new Promise((r) => (resolveReady = r));
window.viewer = { ready };

async function boot() {
  let vm;
  try {
    vm = await loadViewModel();
  } catch (err) {
    startStatus.textContent = 'failed to load';
    const e = $('loadErr');
    e.hidden = false;
    e.textContent = `Could not load the view-model: ${err.message}`;
    return;
  }
  if (!vm.frames.length) { startStatus.textContent = 'no frames'; return; }

  // ---------------------------------------------------------------- state
  const ui = { sel: null, follow: true, scheme: document.documentElement.dataset.scheme, started: false };
  const perf = { renders: 0, total: 0, viewAt: 0, panes: 0, draw: 0, max: 0, samples: [] };
  let v = null, statusOf = new Map();

  // the legend pairs each kind's shape with its word, drawn from the same geometry as the canvas
  const KINDS = [['problem', 'problem'], ['idea', 'idea'], ['artifact', 'artifact'], ['node', 'plan node'], ['slice', 'slice'], ['judgment', 'judgment'], ['attempt', 'attempt']];
  $('legendShapes').innerHTML = KINDS.map(([k, w]) => `<span>${shapeSvg(k, 'var(--ink-2)')}${w}</span>`).join('');

  // ---------------------------------------------------------------- panes
  const frontier = createFrontier({ canvas: $('frontierCanvas'), wrap: $('canvasWrap'), tip: $('tip'), vm, onSelect: selectNode });
  const choice = createChoice({ card: $('choice'), wrap: $('canvasWrap'), vm, nodeAt: (id) => frontier.screenPos(id), onTarget: (id) => frontier.setHighlight(id) });
  const mat = createMat({ body: $('matBody'), meta: $('matMeta'), vm, onOpen: openConcepts });
  const agents = createAgents({ body: $('agentBody'), meta: $('agentsMeta'), vm, onHover: (t) => frontier.setHighlight(t), onSelect: (t) => frontier.setHighlight(t) });
  const concepts = createConcepts({ root: $('concepts'), vm, onClose: closeConcepts });
  const chrome = createChrome({ vm, onSeek: (f) => player.goFrame(f) });
  const player = createPlayer(vm, onChange);

  function openConcepts(ref) {
    concepts.open(ref, v, statusOf);
    $('paneMat').classList.add('with-concepts');
  }
  function closeConcepts() { concepts.close(); $('paneMat').classList.remove('with-concepts'); }

  function selectNode(id, isFocus) {
    ui.sel = id;
    frontier.setSelected(id);
    if (id && isFocus) { player.pause(); openChoice(); } else choice.close();
    caption();
  }
  function openChoice() {
    const f = v?.frame;
    if (!f) return;
    ui.sel = f.focus; frontier.setSelected(f.focus);
    choice.open(f.i, f.focus).then(caption);
  }

  function caption() {
    const f = v?.frame, id = ui.sel ?? f?.focus;
    const node = id ? vm.tree.find((t) => t.id === id) : null;
    const st = id ? statusOf.get(id) : null;
    const label = id ? vm.labels[id] : '';
    $('frontierCaption').innerHTML = !f
      ? '<span class="dim">The tree grows as the search discovers it.</span>'
      : `<span class="lbl">${ui.sel && ui.sel !== f.focus ? 'SELECTED' : 'FOCUS'}</span> <b>${id ?? '–'}</b> <span class="dim">${node ? `${node.kind}${node.role ? ' ' + node.role : ''} · ${st}${node.lifetime ? ' · ' + node.lifetime : ''}` : ''}</span>${label ? ` <span class="cl">${label.replace(/[<&]/g, '')}</span>` : ''}${id === f.focus && !choice.isOpen ? ' <span class="dim">· click the focus node to see its options</span>' : ''}`;
  }

  // ---------------------------------------------------------------- render one frame
  function render(p, opts = {}) {
    const t0 = performance.now();
    v = viewAt(vm, p.i);
    const t1 = performance.now();
    statusOf = new Map(v.tree.map((t) => [t.id, t.status]));
    const f = v.frame;

    const frames = opts.from === null || opts.from === undefined ? [] : vm.frames.slice(opts.from, opts.to + 1);
    // tree flashes: judgments that landed, a rejected request at its focus, and plan nodes the core's change set names
    const treeFlash = frames.flatMap((fr) => [
      ...fr.judged.map((j) => ({ id: j.id, kind: j.status === 'rejected' ? 'rejected' : 'accepted' })),
      ...(!fr.event.ok && fr.focus ? [{ id: fr.focus, kind: 'rejected' }] : []),
      ...fr.changes.map((c) => ({ id: c.id, kind: c.kind === 'invalidated' ? 'stale' : c.kind })),
    ]);
    frontier.update(v, { route: opts.animate ? opts.route : null, ms: opts.ms, cancel: opts.cancel, flash: treeFlash });
    mat.update(v, p.i, statusOf);
    agents.update(v, p.i);
    if (concepts.isOpen) concepts.update(v, statusOf);
    chrome.update(v, p);
    const live = v.tree.length;
    $('frontierMeta').textContent = f ? `${live} nodes · ${f.frontier.length} ready` : '';
    $('bClosed').querySelector('.lbl').textContent = `CLOSED${agents.showClosed ? ' ON' : ''}`;
    caption();
    if (choice.isOpen && choice.frame !== p.i) choice.close();

    const t2 = performance.now();
    if (frames.length) {
      const changes = frames.flatMap((fr) => fr.changes);
      flashRows(changes, mat.fallback);
      for (const fr of frames) for (const m of fr.messages) { const inb = document.querySelector(`.ag[data-row="${CSS.escape(m.to)}"] .inb`); if (inb) flashEl(inb, 'revised'); }
    }
    const t3 = performance.now();
    perf.renders++; perf.total += t3 - t0; perf.viewAt += t1 - t0; perf.panes += t2 - t1; perf.max = Math.max(perf.max, t3 - t0);
    if (perf.samples.length < 400) perf.samples.push([p.i, live, +(t1 - t0).toFixed(2), +(t2 - t1).toFixed(2), +(t3 - t0).toFixed(2)]);
  }

  function onChange(p) {
    if (!ui.started) return;
    render(p, { from: p.from, to: p.to, route: p.route, ms: p.ms, animate: p.animate, cancel: p.cancel });
    chrome.toast(p.finding ?? null);
  }

  // ---------------------------------------------------------------- keyboard
  const typing = (e) => e.target.matches?.('input, textarea, select, [contenteditable]');
  document.addEventListener('keydown', (e) => {
    if (typing(e) || e.metaKey || e.ctrlKey || e.altKey) return;
    if (!ui.started) {
      if (e.key === 'Enter') { e.preventDefault(); send(); }
      return;
    }
    const k = e.key;
    if (choice.isOpen && (k === 'ArrowUp' || k === 'ArrowDown')) { e.preventDefault(); choice.move(k === 'ArrowDown' ? 1 : -1); return; }
    if (choice.isOpen && k === 'Enter') {
      e.preventDefault();
      const t = choice.confirm();
      if (t) { ui.sel = t; frontier.setSelected(t); caption(); }
      return;
    }
    const act = (fn) => { e.preventDefault(); fn(); };
    if (k === ' ' || k === 'p' || k === 'P') act(() => player.toggle());
    else if (k === 'ArrowRight') act(() => (e.shiftKey ? player.stepFrame(1) : player.stepBeat(1)));
    else if (k === 'ArrowLeft') act(() => (e.shiftKey ? player.stepFrame(-1) : player.stepBeat(-1)));
    else if (k === ']') act(() => player.chapter(1));
    else if (k === '[') act(() => player.chapter(-1));
    else if (k === 'Home') act(() => player.goFrame(0));
    else if (k === 'End') act(() => player.goFrame(player.last));
    else if (k === 'f' || k === 'F') act(toggleFollow);
    else if (k === 'r' || k === 'R') act(() => frontier.fit());
    else if (k === 'c' || k === 'C') act(toggleClosed);
    else if (k === 't' || k === 'T') act(toggleScheme);
    else if (k === 'Backspace' && concepts.isOpen) act(() => concepts.collapseOne());
    else if (k === 'Escape') {
      if (choice.isOpen) choice.close();
      else if (concepts.isOpen) closeConcepts();
      else if (!$('toast').hidden) $('toast').hidden = true;
      else { ui.sel = null; frontier.setSelected(null); caption(); }
    }
  });
  // a focused button would also click on Space keyup; the keydown above already acted
  document.addEventListener('keyup', (e) => { if (e.key === ' ' && ui.started) e.preventDefault(); });

  function toggleFollow() { ui.follow = !ui.follow; frontier.setFollow(ui.follow); $('bFollow').classList.toggle('active', ui.follow); }
  function toggleClosed() { agents.setShowClosed(!agents.showClosed); $('bClosed').classList.toggle('active', agents.showClosed); $('bClosed').setAttribute('aria-pressed', String(agents.showClosed)); }
  function toggleScheme() {
    ui.scheme = ui.scheme === 'light' ? 'dark' : 'light';
    document.documentElement.dataset.scheme = ui.scheme;
    frontier.redraw();
    $('bTheme').querySelector('.lbl').textContent = ui.scheme === 'light' ? 'DARK' : 'LIGHT';
  }

  const click = (id, fn) => $(id).addEventListener('click', (e) => { fn(e); e.currentTarget.blur(); });
  click('bPlay', () => player.toggle());
  click('bPrev', () => player.stepBeat(-1));
  click('bNext', () => player.stepBeat(1));
  click('bChPrev', () => player.chapter(-1));
  click('bChNext', () => player.chapter(1));
  click('bFollow', toggleFollow);
  click('bFit', () => frontier.fit());
  click('bClosed', toggleClosed);
  click('bTheme', toggleScheme);
  $('bFollow').classList.add('active');
  $('bTheme').querySelector('.lbl').textContent = ui.scheme === 'light' ? 'DARK' : 'LIGHT';
  for (const b of document.querySelectorAll('#speeds .sp')) b.addEventListener('click', () => { player.setSpeed(Number(b.dataset.speed)); b.blur(); });
  for (const s of document.querySelectorAll('#scrub .seg')) s.addEventListener('keydown', (e) => e.stopPropagation());

  // ---------------------------------------------------------------- start screen -> main page
  function send() {
    if (ui.started) return;
    ui.started = true;
    document.body.dataset.view = 'main';
    $('start').hidden = true;
    $('app').hidden = false;
    player.refresh(); // frame -1: a blank page, then the player starts
    requestAnimationFrame(() => { frontier.fit(); player.play(); });
  }
  $('promptForm').addEventListener('submit', (e) => { e.preventDefault(); send(); });
  $('send').disabled = false; // the button stays disabled until the view-model has loaded
  startStatus.textContent = 'ready';
  startStatus.classList.add('ok');
  $('prompt').focus();

  // the clock: one animation frame drives the player
  const loop = (now) => { player.tick(now); requestAnimationFrame(loop); };
  requestAnimationFrame(loop);

  // ---------------------------------------------------------------- test and measurement hooks
  Object.defineProperties(window.viewer, Object.getOwnPropertyDescriptors({
    vm, player, frames: vm.frames.length, beats: vm.beats.length, perf, frontier, concepts, mat, agents, choice,
    get frame() { return player.i; },
    get playing() { return player.playing; },
    get started() { return ui.started; },
    get view() { return v; },
    goTo: (i) => player.goFrame(i),
    send, openChoice, openConcepts, closeConcepts, toggleScheme,
    selectNode,
  }));
  resolveReady(window.viewer);
}

boot();
