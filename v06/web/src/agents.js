// Subagents pane: a filesystem tree (├─ └─ glyphs). Each agent is a "file": a role chip, its id, and compact badges for
// lifecycle, worker slot, budget and inbox. Closed agents dim, then collapse once they settle; a toggle shows them again.
import { siClaude, siOpenai, siGooglegemini } from 'simple-icons';
import { copy, esc, sync } from './dom.js';

// which model an agent runs: a 12px monochrome mark (attribution only, not this product's brand)
const LOGO = { neon: siGooglegemini.path, claude: siClaude.path, codex: siOpenai.path };
const logo = (role) => `<svg class="logo" width="12" height="12" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="${LOGO[role]}"/></svg>`;

const SETTLE_FRAMES = 8; // a closed agent stays visible, dimmed, this many frames before it collapses

export function createAgents({ body, vm, onHover, onSelect }) {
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

  function rows(list, L) {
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
      const f = Math.max(0, b.free), rs = Math.max(0, b.reserved), sp = Math.max(0, b.spent);
      const life = a.life;
      // the root agent's tooltip carries the run's ledger
      const ledger = a.depth === 0 && L ? `${copy.tip.spent} ${L.spent} · ${copy.tip.reserved} ${L.reserved} · ${copy.tip.free} ${L.free} · ${copy.tip.fuel} ${L.fuel} · ${copy.tip.workers} ${L.workers.used}/${L.workers.max}` : '';
      const sig = [tr, a.says, a.state, a.slot, f, rs, sp, a.inbox, a.target, ledger].join('|');
      return {
        key: a.id, sig,
        html: `<div class="ag life-${life}" data-row="${esc(a.id)}" data-target="${esc(a.target ?? '')}" role="treeitem" title="${esc([a.id, a.assignment === '-' ? '' : a.assignment, ledger].filter(Boolean).join(' · '))}" aria-label="${esc(copy.agent.role[a.role] + ' ' + a.says)}">
          <span class="tr">${tr}</span><span class="pill role-${a.role}">${logo(a.role)}<span>${copy.agent.role[a.role]}</span></span><span class="says">${esc(a.says)}</span>
          <span class="abadges"><span class="astate st-${life}">${esc(a.state)}</span><i class="pip${a.slot ? ' on' : ''}" title="${a.slot ? copy.tip.slot : copy.tip.noSlot}"></i>
          <span class="inb${a.inbox ? ' has' : ''}" title="${copy.tip.inbox}">${a.inbox ? '↓' + a.inbox : ''}</span></span></div>`,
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
      const all = v.agents, hidden = all.length - list.length;
      if (!all.length) { body.innerHTML = ''; return { hidden: 0 }; }
      let list_ = body.querySelector('.aglist');
      if (!list_) { list_ = document.createElement('div'); list_.className = 'aglist'; list_.setAttribute('role', 'tree'); body.append(list_); }
      sync(list_, rows(list, v.frame?.ledger));
      let more = body.querySelector('.agmore');
      if (hidden > 0 && !showClosed) {
        if (!more) { more = document.createElement('div'); more.className = 'agmore'; body.append(more); }
        more.textContent = `… +${hidden}`;
      } else more?.remove();
      for (const r of list_.children) r.classList.toggle('on', active !== null && r.dataset.target === active);
      return { hidden };
    },
    clearActive() { active = null; },
  };
}
