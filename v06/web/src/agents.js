// Subagents pane: a filesystem tree (├─ └─ glyphs). Every agent is always listed; none is hidden and none despawns. Settled agents
// are idle, not gone: they dim (ink and weight) and a message or change that reaches one wakes its row again. The tree fits the
// pane by density, never by hiding: when it is too tall, the oldest settled subtrees first shrink to one compact line, then
// fully settled sibling groups fold into one line of tiny pills (a click opens the group). When there is room, rows expand.
import { siClaude, siOpenai, siGooglegemini } from 'simple-icons';
import { copy, el, esc, reducedMotion } from './dom.js';
import { flashEl } from './flash.js';
import { createStatusIcon, staticIcon } from './status-icon.js';

// which model an agent runs: a monochrome mark (attribution only, not this product's brand)
const LOGO = { neon: siGooglegemini.path, claude: siClaude.path, codex: siOpenai.path };
const logo = (role, px = 12) => `<svg class="logo" width="${px}" height="${px}" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="${LOGO[role]}"/></svg>`;

const CHUNK = 12; // a settled run folds in chunks of about this many agents, so a tight tree loses lines a few at a time
const ENTER_MS = 180, MOVE_MS = 160, HOT_MS = 1200, ANIMATE_MAX = 40, LIST_PAD = 8;

export function createAgents({ body, vm, onHover, onSelect }) {
  const byId = new Map(vm.agents.map((a) => [a.id, a]));
  const wrap = document.createElement('div'); wrap.className = 'agwrap';
  const listEl = document.createElement('div'); listEl.className = 'aglist'; listEl.setAttribute('role', 'tree');
  const ruler = document.createElement('div'); ruler.classList.add('aglist', 'ruler'); ruler.setAttribute('aria-hidden', 'true');
  wrap.append(listEl, ruler); body.append(wrap);

  const expanded = new Set(); // fold keys the user opened
  const foldOf = new Map(); // agent id -> fold key, while it sits inside a folded line
  const html = new Map(), heights = new Map();
  let last = null, active = null;
  const icons = new Map(); // agent id -> its one status icon, alive while its row is on screen
  const ICON_PX = 16, FOLD_PX = 8;

  /** The frame an agent's current stretch as closed began (`i` when it is not closed). */
  function closedFrom(id, i) {
    let at = null;
    for (const [f, life] of byId.get(id)?.life ?? []) { if (f > i) break; at = life === 'closed' ? (at ?? f) : null; }
    return at ?? i;
  }

  // ---------------------------------------------------------------- markup
  const treeGlyphs = (list) => {
    const lastSib = new Array(list.length), later = new Set(), lastAt = [], out = [];
    for (let r = list.length - 1; r >= 0; r--) {
      const d = list[r].depth;
      lastSib[r] = !later.has(d);
      later.add(d);
      for (const k of [...later]) if (k > d) later.delete(k);
    }
    list.forEach((a, r) => {
      let tr = '';
      for (let k = 1; k < a.depth; k++) tr += lastAt[k] ? '   ' : '│  ';
      if (a.depth > 0) tr += lastSib[r] ? '└─ ' : '├─ ';
      lastAt[a.depth] = lastSib[r];
      out.push(tr);
    });
    return out;
  };

  function rowItem(a, tr, mode, L) {
    const b = a.budget ?? { free: 0, reserved: 0, spent: 0 };
    const f = Math.max(0, b.free), rs = Math.max(0, b.reserved), sp = Math.max(0, b.spent);
    // the root agent's tooltip carries the run's ledger
    const ledger = a.depth === 0 && L ? `${copy.tip.spent} ${L.spent} · ${copy.tip.reserved} ${L.reserved} · ${copy.tip.free} ${L.free} · ${copy.tip.fuel} ${L.fuel} · ${copy.tip.workers} ${L.workers.used}/${L.workers.max}` : '';
    const touch = [a.says, a.state, a.target, a.inbox, a.assignment].join('|');
    const sig = [mode, tr, a.says, a.state, a.op, f, rs, sp, a.inbox, a.target, ledger].join('|');
    let h = html.get(sig);
    if (h === undefined) {
      h = `<div class="ag life-${a.life} mode-${mode}" data-row="${esc(a.id)}" data-target="${esc(a.target ?? '')}" role="treeitem" title="${esc([a.id, a.assignment === '-' ? '' : a.assignment, ledger].filter(Boolean).join(' · '))}" aria-label="${esc(copy.agent.role[a.role] + ' ' + a.says + ', ' + a.state)}">
          <span class="tr">${tr}</span><span class="pill role-${a.role}">${logo(a.role)}<span>${copy.agent.role[a.role]}</span></span><span class="says">${esc(a.says)}</span>
          <span class="abadges"><span class="aop">${esc(a.op)}</span><span class="sicon" data-icon="${esc(a.id)}" style="width:${ICON_PX}px;height:${ICON_PX}px"></span>
          <span class="inb${a.inbox ? ' has' : ''}" title="${copy.tip.inbox}">${a.inbox ? '↓' + a.inbox : ''}</span></span></div>`;
      html.set(sig, h);
    }
    return { key: a.id, sig, html: h, touch, agent: a };
  }

  function foldItem(g, list, tr) {
    const members = list.slice(g.start, g.end);
    const sig = `fold|${g.key}|${tr}|${members.map((m) => m.id + m.role + m.icon).join(',')}`;
    let h = html.get(sig);
    if (h === undefined) {
      h = `<button type="button" class="agfold" data-fold="${esc(g.key)}" title="${copy.tip.unfold}" aria-expanded="false"><span class="tr">${tr}</span><span class="fcount">${members.length} ${copy.agent.settled}</span>
          <span class="fps">${members.map((m) => `<span class="fp role-${m.role}" title="${esc(copy.agent.role[m.role] + ' ' + m.says)}">${staticIcon(m.icon, FOLD_PX, m.state)}</span>`).join('')}</span></button>`;
      html.set(sig, h);
    }
    return { key: `fold:${g.key}`, sig, html: h, touch: '' };
  }

  // ---------------------------------------------------------------- layout: which rows are full, compact or folded
  function measure(items, w) {
    const miss = items.filter((it) => !heights.has(`${w}|${it.sig}`));
    if (!miss.length) return;
    ruler.innerHTML = miss.map((it) => it.html).join('');
    miss.forEach((it, k) => heights.set(`${w}|${it.sig}`, ruler.children[k].offsetHeight));
    ruler.innerHTML = '';
    if (heights.size > 20000) { heights.clear(); html.clear(); }
  }

  function layout(v, i) {
    const list = v.agents, n = list.length, L = v.frame?.ledger, w = wrap.clientWidth;
    const trs = treeGlyphs(list);
    // subtree ends and parents, from depth-first order
    const end = new Array(n).fill(n), parent = new Array(n).fill(-1), stack = [];
    for (let r = 0; r < n; r++) {
      while (stack.length && list[stack.at(-1)].depth >= list[r].depth) end[stack.pop()] = r;
      parent[r] = stack.length ? stack.at(-1) : -1;
      stack.push(r);
    }
    // a subtree is settled when every agent in it is idle; it settled when the last of them did
    const allIdle = new Array(n).fill(true), settled = new Array(n), at = new Array(n).fill(0);
    for (let r = n - 1; r >= 0; r--) {
      settled[r] = list[r].life === 'closed' && allIdle[r];
      at[r] = Math.max(at[r], closedFrom(list[r].id, i));
      const p = parent[r];
      if (p >= 0) { allIdle[p] = allIdle[p] && settled[r]; at[p] = Math.max(at[p], at[r]); }
    }
    // foldable groups. A single is one settled subtree of two or more agents; a run is two or more settled siblings under a live
    // parent (or the root). Singles fold first, so a tight tree loses only what it must; runs fold when that is not enough.
    const singles = [], runs = [], opened = [], kids = new Map();
    for (let r = 0; r < n; r++) if (parent[r] >= 0) (kids.get(parent[r]) ?? kids.set(parent[r], []).get(parent[r])).push(r);
    for (const [p, ks] of kids) {
      if (settled[p] && list[p].depth > 0) continue;
      for (let k = 0; k < ks.length;) {
        if (!settled[ks[k]]) { k++; continue; }
        let j = k;
        while (j < ks.length && settled[ks[j]]) j++;
        const run = ks.slice(k, j);
        const mk = (key, xs) => ({ key, start: xs[0], end: end[xs.at(-1)], at: Math.max(...xs.map((x) => at[x])) });
        const inner = run.filter((x) => end[x] - x >= 2).map((x) => mk(`${list[p].id}>${list[x].id}`, [x]));
        const chunks = [];
        for (let c = 0; c < run.length;) {
          let d = c, size = 0;
          while (d < run.length && (d === c || size + end[run[d]] - run[d] <= CHUNK)) size += end[run[d++]] - run[d - 1];
          chunks.push(run.slice(c, d));
          c = d;
        }
        const wholes = chunks.filter((xs) => xs.length >= 2 || end[xs[0]] - xs[0] >= 2).map((xs) => mk(`${list[p].id}>${list[xs[0]].id}+${xs.length}`, xs));
        const hit = [...wholes, ...inner].filter((g) => expanded.has(g.key));
        if (hit.length) opened.push(...hit);
        else {
          singles.push(...inner);
          runs.push(...wholes.filter((g) => !(g.end === inner[0]?.end && g.start === inner[0]?.start)));
        }
        k = j;
      }
    }
    // the rows that could render, measured once per signature and width
    const full = list.map((a, r) => rowItem(a, trs[r], 'full', L));
    const comp = list.map((a, r) => (settled[r] ? rowItem(a, trs[r], 'compact', L) : null));
    const folds = new Map([...singles, ...runs].map((g) => [g, foldItem(g, list, trs[g.start])]));
    // rows inside a group the user opened are compact from the start
    const open = new Set();
    for (const g of opened) for (let r = g.start; r < g.end; r++) open.add(r);
    measure([...full, ...comp.filter(Boolean), ...folds.values()], w);
    const H = (it) => heights.get(`${w}|${it.sig}`);

    const avail = body.clientHeight - LIST_PAD;
    const mode = new Array(n).fill('full');
    const rowH = full.map(H);
    for (const r of open) { rowH[r] = H(comp[r]); mode[r] = 'compact'; }
    let h = rowH.reduce((s, x) => s + x, 0);
    // stage 1: the oldest settled subtrees shrink to one line, until the tree fits
    const order = [...list.keys()].filter((r) => settled[r] && mode[r] === 'full').sort((a, b) => at[a] - at[b] || a - b);
    for (const r of order) {
      if (h <= avail) break;
      h -= rowH[r] - H(comp[r]);
      rowH[r] = H(comp[r]);
      mode[r] = 'compact';
    }
    // stage 2: the oldest settled subtrees fold into one line of pills, then the oldest settled sibling runs do
    const folded = new Map();
    for (const gs of [singles, runs]) {
      gs.sort((a, b) => a.at - b.at || a.start - b.start);
      for (const g of gs) {
        if (h <= avail) break;
        const fi = folds.get(g);
        let cur = 0;
        for (let r = g.start; r < g.end; r++) cur += rowH[r];
        if (H(fi) >= cur) continue;
        for (const k of [...folded.keys()]) if (k >= g.start && k < g.end) folded.delete(k);
        for (let r = g.start; r < g.end; r++) rowH[r] = 0;
        rowH[g.start] = H(fi);
        h -= cur - H(fi);
        folded.set(g.start, [g, fi]);
      }
    }
    foldOf.clear();
    const items = [];
    for (let r = 0; r < n;) {
      const f = folded.get(r);
      if (f) {
        for (let k = f[0].start; k < f[0].end; k++) foldOf.set(list[k].id, f[0].key);
        items.push(f[1]); r = f[0].end;
      } else { items.push(mode[r] === 'compact' || open.has(r) ? comp[r] : full[r]); r++; }
    }
    return items;
  }

  // ---------------------------------------------------------------- reconcile: keyed rows, slide-in on spawn, FLIP on move
  let ease = null;
  function enter(node) {
    ease ??= getComputedStyle(document.documentElement).getPropertyValue('--ease-out').trim() || 'ease-out';
    const cs = getComputedStyle(node), h = node.offsetHeight;
    const from = { height: '0px', minHeight: '0px', paddingTop: '0px', paddingBottom: '0px', opacity: 0, transform: 'translateY(-4px)' };
    const to = { height: `${h}px`, minHeight: cs.minHeight, paddingTop: cs.paddingTop, paddingBottom: cs.paddingBottom, opacity: 1, transform: 'none' };
    node.style.overflow = 'hidden';
    const a = node.animate([from, to], { duration: ENTER_MS, easing: ease });
    a.onfinish = a.oncancel = () => node.style.removeProperty('overflow');
  }

  function wake(node) {
    node._hot = true;
    node.classList.add('touch');
    clearTimeout(node._hotT);
    node._hotT = setTimeout(() => { node._hot = false; node.classList.remove('touch'); }, HOT_MS);
  }

  /** Put the agent's one icon into its row's placeholder and move it toward the agent's status. A new icon starts at that status. */
  function mount(node, it, fresh) {
    const a = it.agent;
    if (!a) return;
    let icon = icons.get(a.id);
    if (!icon) {
      icon = createStatusIcon({ status: a.icon, label: a.state, size: ICON_PX, onSettle: () => { const row = listEl.querySelector(`[data-row="${CSS.escape(a.id)}"]`); if (row) flashEl(row, 'revised'); } });
      icons.set(a.id, icon);
    }
    const slot = node.querySelector('.sicon[data-icon]');
    if (slot && slot !== icon.el) slot.replaceWith(icon.el);
    if (!fresh) icon.set(a.icon, a.state);
  }

  function reconcile(items, allow) {
    const old = new Map();
    for (const c of listEl.children) old.set(c.dataset.key, c);
    let changed = 0;
    for (const it of items) {
      const node = old.get(it.key);
      if (!node || node._touch !== it.touch) changed++;
    }
    const gone = items.length ? old.size - items.filter((it) => old.has(it.key)).length : old.size;
    const animate = allow && !reducedMotion() && listEl.children.length > 0 && changed + gone <= ANIMATE_MAX;
    const before = new Map();
    if (animate) for (const c of listEl.children) before.set(c, c.getBoundingClientRect().top);

    const want = [], entered = [], woke = [];
    for (const it of items) {
      let node = old.get(it.key);
      old.delete(it.key);
      if (!node) {
        node = el(it.html);
        node.dataset.key = it.key;
        node._sig = it.sig; node._touch = it.touch;
        mount(node, it, true);
        entered.push(node);
      } else if (node._sig === it.sig) {
        mount(node, it, false);
      } else if (node._sig !== it.sig) {
        const next = el(it.html);
        node.className = next.className;
        node.title = next.title;
        for (const a of ['data-target', 'data-fold', 'aria-label']) next.hasAttribute(a) ? node.setAttribute(a, next.getAttribute(a)) : node.removeAttribute(a);
        node.innerHTML = next.innerHTML;
        mount(node, it, false);
        if (node._hot) node.classList.add('touch');
        node._sig = it.sig;
        if (node._touch !== it.touch) { node._touch = it.touch; woke.push(node); }
      }
      want.push(node);
    }
    for (const n of old.values()) { n.remove(); const gone = icons.get(n.dataset.key); if (gone) { gone.destroy(); icons.delete(n.dataset.key); } }
    let cursor = listEl.firstElementChild;
    for (const n of want) {
      if (n === cursor) cursor = cursor.nextElementSibling;
      else listEl.insertBefore(n, cursor);
    }
    if (!animate) return;
    for (const n of entered) enter(n);
    for (const n of woke) { flashEl(n, 'revised'); wake(n); }
    const fresh = new Set(entered);
    for (const [n, top] of before) {
      if (!n.isConnected || fresh.has(n)) continue;
      const d = top - n.getBoundingClientRect().top;
      if (Math.abs(d) > 1) n.animate([{ transform: `translateY(${d}px)` }, { transform: 'none' }], { duration: MOVE_MS, easing: ease ?? 'ease-out' });
    }
  }

  // ---------------------------------------------------------------- events
  const refresh = () => last && api.update(last[0], last[1], { animate: true });
  body.addEventListener('pointerover', (e) => {
    const row = e.target.closest('.ag');
    onHover(row && row.dataset.target ? row.dataset.target : active);
  });
  body.addEventListener('pointerleave', () => onHover(active));
  body.addEventListener('click', (e) => {
    const fold = e.target.closest('.agfold');
    if (fold) { expanded.add(fold.dataset.fold); refresh(); return; }
    const row = e.target.closest('.ag');
    active = row && row.dataset.target && row.dataset.target !== active ? row.dataset.target : null;
    for (const r of body.querySelectorAll('.ag.on')) r.classList.remove('on');
    if (active) row.classList.add('on');
    onSelect(active);
  });
  // the pane's height decides how much compresses
  let lastW = 0, lastH = 0;
  new ResizeObserver(() => {
    if (body.clientWidth === lastW && body.clientHeight === lastH) return;
    lastW = body.clientWidth; lastH = body.clientHeight;
    if (last) api.update(last[0], last[1], { animate: false });
  }).observe(body);

  const api = {
    update(v, i, o = {}) {
      last = [v, i];
      reconcile(v.agents.length ? layout(v, i) : [], o.animate !== false);
      for (const r of listEl.children) r.classList.toggle('on', active !== null && r.dataset.target === active);
    },
    /** An agent was reached (a message delivered, a change naming it): flash its row, or the folded line that holds it. */
    touch(id) {
      const row = listEl.querySelector(`[data-row="${CSS.escape(id)}"]`);
      if (row) { flashEl(row, 'revised'); wake(row); icons.get(id)?.pulse(); return; }
      const key = foldOf.get(id);
      const fold = key && [...listEl.querySelectorAll('.agfold')].find((f) => f.dataset.fold === key);
      if (fold) flashEl(fold, 'revised');
    },
    clearActive() { active = null; },
  };
  return api;
}
