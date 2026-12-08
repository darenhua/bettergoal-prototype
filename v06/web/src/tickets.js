// /about: a string of raffle tickets at the top of the page. rope.js moves a verlet rope and a swinging card per ticket; this file
// draws them as SVG, lets the pointer pull the rope, shows a profile card on hover and an email prompt on click, and keeps each
// ticket's state (open, requested, filled) in sync with /api/tickets. Words come from copy.tickets; glyph art from #ticket-glyphs.
import { $, clamp, copy, el, esc, reducedMotion } from './dom.js';
import { glyph } from './glyphs.js';
import { createRig } from './rope.js';
import { BOX, hatchDef, holeSvg, ticketArt } from './ticket-art.js';
import { holesFor } from '../server/ticket-holes.ts';

const T = copy.tickets;
const pad2 = (n) => String(n).padStart(2, '0');
const fmt = (s, vars) => s.replace(/\{(\w+)\}/g, (_, k) => vars[k]);
const STATUS = { open: 'open', requested: 'trial', filled: 'accepted' }; // glyphs.js statuses for a ticket's state
const HEAVY = 10;         // a requested ticket hangs this much lower
const CARD_W = 248, FORM_W = 248;
const ANCHOR_Y = 18;
const NARROW = '(max-width: 759px)'; // matches the stage height in style.css
let views = 0;

/** One list of tickets for every string on the page: a take on one string reaches the others. */
const shared = { list: null, views: new Set(), loading: null };
const publish = (list) => { shared.list = list; shared.views.forEach((view) => view(list)); return list; };
async function load() {
  const res = await fetch('/api/tickets');
  if (!res.ok) throw new Error(String(res.status));
  return res.json();
}

/** The wobble the rope and the hint arrow share, so both look drawn by the same hand. */
const wobble = (u) => 0.7 * Math.sin(u * 2.9 + 0.3) + 0.45 * Math.sin(u * 7.3 + 1.1);

/** The rope as a path: a Catmull-Rom curve through its nodes, resampled and nudged by a fixed wobble so it looks drawn by hand. */
function ropePath(pts) {
  const at = (i) => pts[clamp(i, 0, pts.length - 1)];
  let d = '';
  for (let i = 0; i < pts.length - 1; i++) {
    const [p0, p1, p2, p3] = [at(i - 1), at(i), at(i + 1), at(i + 2)];
    for (let k = i ? 1 : 0; k <= 4; k++) {
      const t = k / 4, t2 = t * t, t3 = t2 * t;
      const f = (a, b, c, e) => 0.5 * (2 * b + (-a + c) * t + (2 * a - 5 * b + 4 * c - e) * t2 + (-a + 3 * b - 3 * c + e) * t3);
      const u = i + t;
      const wob = wobble(u);
      d += `${d ? 'L' : 'M'}${f(p0.x, p1.x, p2.x, p3.x).toFixed(1)} ${(f(p0.y, p1.y, p2.y, p3.y) + wob).toFixed(1)}`;
    }
  }
  return d;
}

/** A drawn arrow from (x0, y0) to (x1, y1) in the rope's 1.5px ink, with a head at the end. */
function arrowPath([x0, y0], [x1, y1]) {
  const bend = Math.sign(x1 - x0 || 1) * 14;
  const mx = (x0 + x1) / 2 + bend, my = (y0 + y1) / 2;
  let d = '';
  for (let k = 0; k <= 12; k++) {
    const t = k / 12, u = 1 - t;
    const x = u * u * x0 + 2 * u * t * mx + t * t * x1, y = u * u * y0 + 2 * u * t * my + t * t * y1;
    const nx = -(y1 - y0), ny = x1 - x0, len = Math.hypot(nx, ny) || 1;
    const w = wobble(t * 3) * Math.sin(Math.PI * t) * 1.4; // no wobble at the ends
    d += `${d ? 'L' : 'M'}${(x + (nx / len) * w).toFixed(1)} ${(y + (ny / len) * w).toFixed(1)}`;
  }
  const a = Math.atan2(y1 - my, x1 - mx);
  for (const side of [-1, 1]) d += `M${x1.toFixed(1)} ${y1.toFixed(1)}L${(x1 - 9 * Math.cos(a + side * 0.5)).toFixed(1)} ${(y1 - 9 * Math.sin(a + side * 0.5)).toFixed(1)}`;
  return d;
}

/** `stage` gets a string of tickets. With data-hint on it, the CTA's note and arrow come too. */
export function initTickets(stage) {
  const id = views++;
  const hatch = `tk-hatch-${id}`;
  const rows = JSON.parse($('ticket-glyphs').textContent);
  const still = reducedMotion();
  const card = el(`<div class="tk-card" id="tk-card-${id}" role="tooltip" hidden></div>`);
  const hinted = stage.hasAttribute('data-hint');
  const coarse = matchMedia('(hover: none)').matches;
  const note = hinted ? el(`<p class="tk-try lbl">${esc(copy.cta.note)}</p>`) : null;
  const arrow = hinted ? el('<svg class="tk-arrow" aria-hidden="true"><path d=""/></svg>') : null;
  let overStage = false, pointerX = 0;
  const form = el('<form class="tk-form" autocomplete="off" novalidate hidden></form>');
  let tickets = [];
  let scene = null;
  let active = -1, hovered = -1, raf = 0, last = 0, visible = true, closeTimer = 0;

  const state = (i) => tickets[i].state;
  const label = (t) => fmt(T.no, { n: pad2(t.n), total: pad2(tickets.length) });
  const aria = (t) => `${label(t)}, ${t.title}, ${T.state[t.state]}`;

  // ---------------------------------------------------------------- the scene
  function build() {
    const W = stage.clientWidth, H = stage.clientHeight;
    if (!W || !tickets.length) return;
    cancelAnimationFrame(raf); raf = 0;
    const count = tickets.length;
    const stagger = matchMedia(NARROW).matches ? 2 : 1;      // phones hang the tickets at two heights, so they can overlap in x
    // the widest ticket that leaves 8px between neighbours on one height, with the end tickets 10px from the edge
    const fit = Math.floor((stagger * (W - 20) / (count - 1) - 8) / (1 + stagger / (count - 1)));
    const tw = clamp(fit, 52, stagger === 2 ? 72 : 96);
    const edge = tw / 2 + 10;
    const s = tw / BOX.w, th = BOX.h * s;
    const thread = (i) => 16 + [0, 4, 1, 5, 2][i % 5] + (stagger === 2 && i % 2 ? th + 10 : 0) + (state(i) === 'requested' ? HEAVY : 0);
    const ticks = tickets.map((_, i) => ({ x: edge + (i * (W - 2 * edge)) / (count - 1), thread: thread(i), body: th * 0.62 }));
    const rig = createRig({ width: W, anchorY: ANCHOR_Y, sag: clamp(W * 0.031, 12, 42), ticks });
    const lowest = Math.max(...tickets.map((_, i) => rig.restAnchorY[i] + thread(i) + (BOX.h - BOX.hookY) * s));
    const svg = el(`<svg class="tk-svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="group" aria-label="${esc(T.aria)}">
<defs>${hatchDef(hatch)}</defs>
<path class="tk-rope" d=""/>
<g class="tk-threads">${tickets.map(() => '<path class="tk-thread" d=""/>').join('')}</g>
${tickets.map((t, i) => `<g class="tk" data-i="${i}" data-state="${t.state}" role="button" tabindex="0"${t.state === 'filled' ? ' aria-disabled="true"' : ''} aria-label="${esc(aria(t))}">${ticketArt({ n: t.n, label: label(t), rows: rows[t.id], pending: T.stamp.pending, admit: T.stamp.admit, holes: holesFor(t.id, t.holes), hatch })}</g>`).join('')}
<path class="tk-pull" d=""/>
</svg>`);
    stage.replaceChildren(svg, card, form, ...(hinted ? [note, arrow] : []));
    scene = {
      W, H, s, th, rig, svg, thread, floor: H - 12 - lowest,
      rope: svg.querySelector('.tk-rope'), pull: svg.querySelector('.tk-pull'),
      threads: [...svg.querySelectorAll('.tk-thread')], nodes: [...svg.querySelectorAll('.tk')],
    };
    if (still) { scene.pull.style.pointerEvents = 'none'; rig.wind = false; }
    wire();
    draw();
    if (active >= 0) place();
    syncHint();
    if (!still) { last = performance.now(); raf = requestAnimationFrame(frame); }
  }

  function draw() {
    const { rig, rope, pull, threads, nodes, s } = scene;
    const d = ropePath(rig.rope);
    rope.setAttribute('d', d); pull.setAttribute('d', d);
    nodes.forEach((node, i) => {
      const h = rig.hooks[i], b = rig.bodies[i], j = rig.anchor(i);
      const deg = -Math.atan2(b.x - h.x, b.y - h.y) * 180 / Math.PI;
      threads[i].setAttribute('d', `M${j.x.toFixed(1)} ${j.y.toFixed(1)}L${h.x.toFixed(1)} ${h.y.toFixed(1)}`);
      node.setAttribute('transform', `translate(${h.x.toFixed(1)} ${h.y.toFixed(1)}) rotate(${deg.toFixed(2)}) scale(${s.toFixed(3)}) translate(${-BOX.hookX} ${-BOX.hookY})`);
    });
  }

  function frame(now) {
    raf = requestAnimationFrame(frame);
    scene.rig.advance(Math.min(now - last, 64));
    last = now;
    draw();
  }
  const run = () => {
    const on = !still && scene && visible && !document.hidden;
    if (on && !raf) { last = performance.now(); raf = requestAnimationFrame(frame); }
    if (!on && raf) { cancelAnimationFrame(raf); raf = 0; }
  };

  // ---------------------------------------------------------------- pulling the rope
  function wire() {
    const { pull, rig, svg, nodes } = scene;
    const at = (e) => { const r = svg.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; };
    // Chrome ignores touch-action on SVG shapes, so a vertical pull would be taken as a page scroll and cancelled: stop it here
    pull.addEventListener('touchstart', (e) => e.preventDefault(), { passive: false });
    pull.addEventListener('pointerdown', (e) => {
      const p = at(e);
      rig.grab(p.x);
      pull.setPointerCapture(e.pointerId);
      pull.classList.add('held');
      hovered = -1; showCard();
      e.preventDefault();
    });
    pull.addEventListener('pointermove', (e) => {
      if (rig.grabbed < 0) return;
      const p = at(e);
      rig.drag(p.x, p.y, rig.restY[rig.grabbed] + scene.floor);
    });
    const letGo = () => { rig.release(); pull.classList.remove('held'); };
    for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) pull.addEventListener(type, letGo);

    nodes.forEach((node, i) => {
      node.addEventListener('pointerenter', () => { hovered = i; showCard(); });
      node.addEventListener('pointerleave', () => { if (hovered === i) { hovered = -1; showCard(); } });
      node.addEventListener('focus', () => { hovered = i; showCard(); });
      node.addEventListener('blur', () => { if (hovered === i) { hovered = -1; showCard(); } });
      node.addEventListener('click', () => choose(i));
      node.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); choose(i); } });
    });
  }

  // ---------------------------------------------------------------- the card and the email prompt
  /** Where the popups sit: centred under the ticket as it hangs at rest, so they do not shake with it. */
  const bottomOf = (i) => scene.rig.restAnchorY[i] + scene.thread(i) + (BOX.h - BOX.hookY) * scene.s;
  function spot(i, width) {
    const cx = scene.rig.anchor(i).x;
    return { left: clamp(cx - width / 2, 8, scene.W - 8 - width), top: bottomOf(i) + 8 };
  }

  /** The CTA's hint: a note under the string and an arrow to the lowest-hanging ticket nearest the pointer (the middle, on touch).
   *  It shows while the pointer is over the string and not on a ticket, and always on touch, until a ticket is chosen. */
  function syncHint() {
    if (!hinted || !scene) return;
    const show = (coarse || overStage) && hovered < 0 && active < 0;
    stage.classList.toggle('hinting', show);
    if (!show) return;
    const { rig, th, W } = scene;
    const low = Math.max(...tickets.map((_, i) => bottomOf(i)));
    const row = tickets.map((_, i) => i).filter((i) => bottomOf(i) >= low - th / 2);
    const from = coarse ? W / 2 : pointerX;
    const near = row.reduce((a, b) => (Math.abs(rig.anchor(b).x - from) < Math.abs(rig.anchor(a).x - from) ? b : a));
    const tx = rig.anchor(near).x, ty = bottomOf(near) + 6;
    const nw = note.offsetWidth, side = tx + 28 + nw > W - 8 ? -1 : 1;
    const left = clamp(side > 0 ? tx + 28 : tx - 28 - nw, 8, W - 8 - nw);
    note.style.cssText = `left:${left}px;top:${ty + 22}px`;
    arrow.setAttribute('width', W); arrow.setAttribute('height', scene.H);
    arrow.firstChild.setAttribute('d', arrowPath([clamp(tx + side * 24, left + 6, left + nw - 6), ty + 20], [tx + side * 2, ty]));
  }

  function place() {
    if (hovered < 0 && active < 0) return;
    const formShown = !form.hidden;
    const i = active >= 0 ? active : hovered;
    const fw = Math.min(FORM_W, scene.W - 16);
    const f = spot(i, fw);
    form.style.cssText = `left:${f.left}px;top:${f.top}px;width:${fw}px`;
    const cw = Math.min(CARD_W, scene.W - 16);
    const c = spot(i, cw);
    card.style.cssText = `left:${c.left}px;top:${c.top + (formShown ? form.offsetHeight + 8 : 0)}px;width:${cw}px`;
  }

  function showCard() {
    syncHint();
    const i = hovered >= 0 ? hovered : active;
    scene.nodes.forEach((n, k) => { n.toggleAttribute('data-lit', k === i); if (k === i) n.setAttribute('aria-describedby', 'tk-card'); else n.removeAttribute('aria-describedby'); });
    if (i < 0) { card.hidden = true; return; }
    const t = tickets[i];
    card.innerHTML = `<span class="tk-tab lbl">${esc(label(t))}</span>
<p class="tk-card-title">${esc(t.title)}</p>
<p class="tk-card-body">${esc(t.description)}</p>
<p class="tk-card-state"><span class="lbl"><span class="tk-mark" data-state="${t.state}">${glyph(STATUS[t.state])}</span> ${esc(T.state[t.state])}</span> <span class="br">·</span> <span class="tk-hint">${esc(T.hint[t.state])}</span></p>`;
    card.hidden = false;
    place();
  }

  function choose(i) {
    if (state(i) === 'filled') return;
    active = i;
    clearTimeout(closeTimer);
    form.innerHTML = `<label class="prompt tk-prompt"><span class="gt">${copy.glyph.prompt}</span><input class="tk-email" type="email" inputmode="email" autocomplete="email" maxlength="254" spellcheck="false" aria-label="${esc(T.email.label)}" placeholder="${esc(T.email.placeholder)}"></label>
<p class="tk-note lbl" role="status"><span class="tk-keys">${esc(T.email.hint)}</span></p>`;
    form.hidden = false;
    form.onsubmit = (e) => { e.preventDefault(); take(i); };
    form.querySelector('input').focus({ preventScroll: true });
    showCard();
  }

  function close(refocus = false) {
    if (active < 0) return;
    if (refocus) scene.nodes[active].focus({ preventScroll: true });
    active = -1;
    clearTimeout(closeTimer);
    form.hidden = true;
    showCard();
  }

  function say(kind, key) {
    const note = form.querySelector('.tk-note');
    if (!note) return;
    const mark = kind === 'ok' ? `<span class="t-ok">${glyph('accepted')}</span>` : `<span class="t-err">${copy.glyph.close}</span>`;
    note.innerHTML = `${mark} ${esc(T.note[key])}`;
  }

  async function take(i) {
    const input = form.querySelector('input');
    const email = input.value.trim();
    if (!email || !input.validity.valid) return say('err', 'invalid');
    input.disabled = true;
    let res;
    try {
      res = await fetch(`/api/tickets/${encodeURIComponent(tickets[i].id)}/take`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email }) });
    } catch { res = null; }
    if (active !== i) return;
    if (res?.ok) {
      const taken = await res.json();
      publish(shared.list.map((t, k) => (k === i ? { ...t, state: taken.state, holes: taken.holes } : t)));
      form.querySelector('.tk-prompt').hidden = true;
      say('ok', 'sent');
      closeTimer = setTimeout(() => close(), 6000);
      return;
    }
    input.disabled = false;
    input.focus({ preventScroll: true });
    const key = { 400: 'invalid', 409: 'filled', 429: 'limit' }[res?.status] ?? 'failed';
    say('err', key);
    if (res?.status === 409) refresh();
  }

  // ---------------------------------------------------------------- state
  /** Show ticket i in `next` with `holes` punches: a new punch animates in, a state change is one attribute for the CSS to animate,
   *  and the thread is longer while the ticket is requested. */
  function apply(i, next, holes) {
    const t = tickets[i];
    if (holes > t.holes) {
      const was = holesFor(t.id, t.holes).length;
      holesFor(t.id, holes).slice(was).forEach((h) => scene.nodes[i].querySelector(`.tk-holes${h.stub ? '[data-stub]' : ':not([data-stub])'}`).insertAdjacentHTML('beforeend', holeSvg(h, !still)));
    }
    t.holes = holes;
    if (t.state === next) return;
    t.state = next;
    const node = scene.nodes[i];
    node.dataset.state = next;
    node.setAttribute('aria-label', aria(t));
    if (next === 'filled') node.setAttribute('aria-disabled', 'true'); else node.removeAttribute('aria-disabled');
    scene.rig.setThread(i, scene.thread(i));
    if (still) { scene.rig.settle(); draw(); }
    if (hovered === i || active === i) showCard();
    if (next === 'filled' && active === i) close();
  }

  async function refresh() {
    try { publish(await load()); } catch { /* the page keeps what it shows */ }
  }

  function fetched(list) {
    const same = scene && list.length === tickets.length && list.every((t, i) => t.id === tickets[i].id);
    if (!same) { tickets = list.map((t) => ({ ...t })); build(); return; }
    list.forEach((t, i) => { tickets[i] = { ...tickets[i], title: t.title, description: t.description }; apply(i, t.state, t.holes); });
  }

  // ---------------------------------------------------------------- start
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') close(true); });
  document.addEventListener('pointerdown', (e) => { if (active >= 0 && !(stage.contains(e.target) && e.target.closest('.tk, .tk-form'))) close(); });
  if (hinted) {
    stage.addEventListener('pointerenter', (e) => { if (e.pointerType === 'mouse') { overStage = true; pointerX = e.clientX - stage.getBoundingClientRect().left; syncHint(); } });
    stage.addEventListener('pointermove', (e) => { if (e.pointerType === 'mouse') { pointerX = e.clientX - stage.getBoundingClientRect().left; syncHint(); } });
    stage.addEventListener('pointerleave', () => { overStage = false; syncHint(); });
  }
  document.addEventListener('visibilitychange', run);
  new IntersectionObserver(([e]) => { visible = e.isIntersecting; run(); }).observe(stage);
  let width = 0, resizing = 0;
  new ResizeObserver(() => {
    if (stage.clientWidth === width) return;
    const first = !width;
    width = stage.clientWidth;
    if (first) return;
    clearTimeout(resizing);
    resizing = setTimeout(build, 150);
  }).observe(stage);

  width = stage.clientWidth;
  shared.views.add(fetched);
  if (shared.list) fetched(shared.list);
  else (shared.loading ??= load().then(publish)).catch(() => { stage.append(el(`<p class="tk-fail lbl">${esc(T.failed)}</p>`)); });
}
