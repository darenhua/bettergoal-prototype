// better-goal dashboard. The server owns the view-model (/api/vm and paged frame records); this file resolves one frame
// at a time with the shared `viewAt`, fans it out to the three panes and the chrome, and runs the beat player.
import './style.css';
import { viewAt } from '../server/view-model.ts';
import { $, copy } from './dom.js';
import { loadViewModel } from './data.js';
import { createPlayer } from './player.js';
import { createFrontier } from './frontier.js';
import { createMat } from './mat.js';
import { createAgents } from './agents.js';
import { createConcepts } from './concepts.js';
import { createChrome } from './chrome.js';
import { watchCursor } from './eyes.js';
import { createChoice } from './choice.js';
import { flashEl, flashRows } from './flash.js';
import { shapeSvg } from './shapes.js';

const params = new URLSearchParams(location.search);
if (params.get('scheme') === 'dark' || params.get('scheme') === 'light') document.documentElement.dataset.scheme = params.get('scheme');

let resolveReady;
const ready = new Promise((r) => (resolveReady = r));
window.viewer = { ready };

async function boot() {
  let vm;
  try {
    vm = await loadViewModel();
  } catch (err) {
    const e = $('loadErr');
    e.hidden = false;
    e.textContent = `${copy.tip.failed}: ${err.message}`;
    return;
  }
  if (!vm.frames.length) { const e = $('loadErr'); e.hidden = false; e.textContent = copy.tip.noFrames; return; }

  // ---------------------------------------------------------------- state
  const ui = { sel: null, scheme: document.documentElement.dataset.scheme, started: false };
  const perf = { renders: 0, total: 0, viewAt: 0, panes: 0, draw: 0, max: 0, samples: [] };
  let v = null, statusOf = new Map();

  // the legend is icons only: each kind's shape and each status color, its word appearing on hover
  const legendItem = (icon, word) => `<span class="lg-i" data-label="${word}" title="${word}">${icon}</span>`;
  $('legend').innerHTML = Object.entries(copy.kind).map(([k, w]) => legendItem(shapeSvg(k, 'var(--ink-2)'), w)).join('')
    + ['accepted', 'trial', 'open', 'stale', 'rejected', 'discarded'].map((s) => legendItem(`<i class="sw s-${s}"></i>`, copy.status[s])).join('');

  // ---------------------------------------------------------------- panes
  const frontier = createFrontier({ wrap: $('canvasWrap'), tip: $('tip'), vm, onSelect: selectNode });
  const choice = createChoice({ card: $('choice'), wrap: $('canvasWrap'), vm, nodeAt: (id) => frontier.screenPos(id), onTarget: (id) => frontier.setHighlight(id) });
  const mat = createMat({ body: $('matBody'), vm, onOpen: openConcepts });
  const agents = createAgents({ body: $('agentBody'), vm, onHover: (t) => frontier.setHighlight(t), onSelect: (t) => frontier.setHighlight(t) });
  const concepts = createConcepts({ root: $('concepts'), vm, onClose: closeConcepts });
  const chrome = createChrome({ vm, onSeek: (f) => player.goFrame(f) });
  const player = createPlayer(vm, onChange);

  function openConcepts(ref) {
    concepts.open(ref, v, statusOf);
    $('paneMat').classList.add('with-concepts');
    setMat(true);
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
    const label = id ? vm.labels[id] : '';
    $('frontierCaption').innerHTML = !f ? '' : `<b>${id ?? ''}</b>${label ? ` <span class="cl">${label.replace(/[<&]/g, '')}</span>` : ''}`;
    $('frontierCaption').title = node ? `${copy.kind[node.kind] ?? node.kind}${node.role ? ' ' + node.role : ''} · ${copy.status[statusOf.get(id)] ?? ''}${node.lifetime ? ' · ' + node.lifetime : ''}` : '';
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
    matCount(v);
    const live = v.tree.length;
    caption();
    if (choice.isOpen && choice.frame !== p.i) choice.close();

    const t2 = performance.now();
    if (frames.length) {
      const changes = frames.flatMap((fr) => fr.changes);
      flashRows(changes, mat.fallback);
      // an idle agent is never gone: a delivered message or a change that names it wakes its row
      for (const fr of frames) {
        for (const m of fr.messages) agents.touch(m.to);
        for (const c of fr.changes) agents.touch(c.id);
      }
    }
    const t3 = performance.now();
    perf.renders++; perf.total += t3 - t0; perf.viewAt += t1 - t0; perf.panes += t2 - t1; perf.max = Math.max(perf.max, t3 - t0);
    if (perf.samples.length < 400) perf.samples.push([p.i, live, +(t1 - t0).toFixed(2), +(t2 - t1).toFixed(2), +(t3 - t0).toFixed(2)]);
  }

  // the materializations tab counts artifact revisions so far and flashes each time it grows
  let lastCount = 0;
  function matCount(v) {
    const n = v.workbench.reduce((acc, w) => acc + w.artifacts.reduce((m, a) => m + a.revisions.length, 0), 0);
    $('matCount').textContent = String(n);
    if (n > lastCount) flashEl($('bMat'), 'revised');
    lastCount = n;
  }
  function setMat(on) {
    document.body.classList.toggle('mat-open', on);
    $('bMat').classList.toggle('active', on);
    $('bMat').setAttribute('aria-pressed', String(on));
  }
  const matOpen = () => document.body.classList.contains('mat-open');

  function onChange(p) {
    if (!ui.started) return;
    render(p, { from: p.from, to: p.to, route: p.route, ms: p.ms, animate: p.animate, cancel: p.cancel });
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
    else if (k === 't' || k === 'T') act(toggleScheme);
    else if (k === 'Backspace' && concepts.isOpen) act(() => concepts.collapseOne());
    else if (k === 'Escape') {
      if (choice.isOpen) choice.close();
      else if (concepts.isOpen) closeConcepts();
      else if (matOpen()) setMat(false);
      else { ui.sel = null; frontier.setSelected(null); caption(); }
    }
  });
  // a focused button would also click on Space keyup; the keydown above already acted
  document.addEventListener('keyup', (e) => { if (e.key === ' ' && ui.started) e.preventDefault(); });

  function toggleScheme() {
    ui.scheme = ui.scheme === 'light' ? 'dark' : 'light';
    document.documentElement.dataset.scheme = ui.scheme;
    frontier.redraw();
  }

  const click = (id, fn) => $(id).addEventListener('click', (e) => { fn(e); e.currentTarget.blur(); });
  click('bPlay', () => player.toggle());
  click('bMat', () => setMat(!matOpen()));
  click('bMatClose', () => setMat(false));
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
  $('prompt').focus();
  watchCursor();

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
