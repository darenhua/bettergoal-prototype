// Subagents pane: a filesystem tree (├─ └─ glyphs). Each agent is a "file": a role chip, its id, and compact badges for
// lifecycle, worker slot, budget and inbox. Closed agents dim, then collapse once they settle; a toggle shows them again.
import { esc, sync } from './dom.js';

const SETTLE_FRAMES = 8; // a closed agent stays visible, dimmed, this many frames before it collapses
const LIFE = { running: 'running', queued: 'queued', waiting: 'waiting', closed: 'closed' };

export function createAgents({ body, meta, vm, onHover, onSelect }) {
  const closedAt = new Map(); // agent id -> first frame of its last stretch as closed
  for (const a of vm.agents) {
    let at = null;
    for (const [f, life] of a.life) at = life === 'closed' ? (at ?? f) : null;
    if (at !== null) closedAt.set(a.id, at);
  }
  let showClosed = false, last = null, active = null;

  function visible(v, i) {
    const list = v.agents;
    const settled = (a) => a.life === 'closed' && i - (closedAt.get(a.id) ?? i) >= SETTLE_FRAMES;
    const keep = new Map(); // id -> keep: not settled-closed, or has a kept descendant
    for (let k = list.length - 1; k >= 0; k--) {
      const a = list[k];
      const mine = showClosed || !settled(a) || keep.get(a.id) === true;
      keep.set(a.id, mine);
      if (mine && a.parent) keep.set(a.parent, true);
    }
    return list.filter((a) => keep.get(a.id));
  }

  function rows(list) {
    const lastSib = new Array(list.length), later = new Set();
    for (let r = list.length - 1; r >= 0; r--) {
      const d = list[r].depth;
      lastSib[r] = !later.has(d);
      later.add(d);
      for (const k of [...later]) if (k > d) later.delete(k);
    }
    const lastAt = [];
    return list.map((a, r) => {
      let tr = '';
      for (let k = 1; k < a.depth; k++) tr += lastAt[k] ? '   ' : '│  ';
      if (a.depth > 0) tr += lastSib[r] ? '└─ ' : '├─ ';
      lastAt[a.depth] = lastSib[r];
      const b = a.budget ?? { free: 0, reserved: 0, spent: 0 };
      const f = Math.max(0, b.free), rs = Math.max(0, b.reserved), sp = Math.max(0, b.spent), tot = f + rs + sp || 1;
      const seg = (cls, x) => `<i class="${cls}" style="width:${((x / tot) * 100).toFixed(1)}%"></i>`;
      const life = LIFE[a.life] ?? a.life;
      const sig = [tr, a.role, a.life, a.slot, f, rs, sp, a.inbox, a.assignment, a.target].join('|');
      return {
        key: a.id, sig,
        html: `<div class="ag life-${life}" data-row="${esc(a.id)}" data-target="${esc(a.target ?? '')}" role="treeitem" aria-label="${esc(a.id)} ${life}">
          <span class="tr">${tr}</span><span class="chip role-${a.role}">${a.role}</span><span class="aid">${esc(a.id)}</span>
          <span class="aasg" title="${esc(a.assignment)}">${esc(a.assignment === '-' ? '' : a.assignment)}</span>
          <span class="abadges"><span class="life">${life}</span><i class="pip${a.slot ? ' on' : ''}" title="${a.slot ? 'holds a worker slot' : 'no worker slot'}"></i>
          <span class="bud" title="budget: free ${b.free} · reserved ${b.reserved} · spent ${b.spent}">${seg('b-spent', sp)}${seg('b-rsv', rs)}${seg('b-free', f)}</span>
          <span class="inb${a.inbox ? ' has' : ''}" title="inbox">${a.inbox ? 'in ' + a.inbox : 'in –'}</span></span></div>`,
      };
    });
  }

  body.addEventListener('pointerover', (e) => {
    const row = e.target.closest('.ag');
    onHover(row && row.dataset.target ? row.dataset.target : active);
  });
  body.addEventListener('pointerleave', () => onHover(active));
  body.addEventListener('click', (e) => {
    const row = e.target.closest('.ag');
    active = row && row.dataset.target && row.dataset.target !== active ? row.dataset.target : null;
    for (const r of body.querySelectorAll('.ag.on')) r.classList.remove('on');
    if (active) row.classList.add('on');
    onSelect(active);
  });

  return {
    setShowClosed(on) { showClosed = on; if (last) this.update(...last); },
    get showClosed() { return showClosed; },
    update(v, i) {
      last = [v, i];
      const list = visible(v, i);
      const all = v.agents;
      const closed = all.filter((a) => a.life === 'closed').length, hidden = all.length - list.length;
      meta.textContent = all.length ? `${all.length} agents · ${all.filter((a) => a.life === 'running').length} running · ${closed} closed` : '';
      if (!all.length) { body.innerHTML = '<p class="empty">no agents yet</p>'; return { hidden: 0 }; }
      body.querySelector('.empty')?.remove();
      let list_ = body.querySelector('.aglist');
      if (!list_) { list_ = document.createElement('div'); list_.className = 'aglist'; list_.setAttribute('role', 'tree'); body.append(list_); }
      sync(list_, rows(list));
      let more = body.querySelector('.agmore');
      if (hidden > 0 && !showClosed) {
        if (!more) { more = document.createElement('div'); more.className = 'agmore'; body.append(more); }
        more.textContent = `… +${hidden} closed`;
      } else more?.remove();
      for (const r of list_.children) r.classList.toggle('on', active !== null && r.dataset.target === active);
      return { hidden };
    },
    clearActive() { active = null; },
  };
}
