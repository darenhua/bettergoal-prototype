// Left pane: the prototype lineage and each Idea's live controls. One group per Problem (root first, child lineages nested
// and collapsed); an Idea is a sibling branch with its chain of prototypes (trial / accepted / discarded, and the judgments
// that moved each one), then the Idea's controls: Spec anchors, plan DAG nodes, Results Sheet sections, trust.
import { copy, esc, shortId, sync } from './dom.js';
import { glyph, nodeName, tone } from './glyphs.js';

const word = (s) => copy.status[s] ?? s;
const sg = (s) => `<span class="sg t-${tone(s)}">${glyph(s)}</span>`;

const SHOW_PROTOS = 4; // newest versions shown per branch; older ones fold into "+n earlier"
const CTRL = ['spec', 'dag', 'results', 'trust'];
const chip = (row, status, label, title = '', extra = '') =>
  `<button type="button" class="ch st-${status}${extra}" data-row="${esc(row)}" title="${esc(title || `${label} · ${word(status)}`)}">${sg(status)}${esc(label)}</button>`;

export function createMat({ body, vm, onOpen }) {
  const lin = new Map(vm.lineages.map((l) => [l.id, l]));
  const kids = new Map();
  for (const l of vm.lineages) { const k = l.parent ?? ''; if (!kids.has(k)) kids.set(k, []); kids.get(k).push(l); }
  const lineageOfIdea = new Map(vm.lineages.flatMap((l) => l.ideas.map((i) => [i, l.id])));
  const wbStatic = new Map(vm.workbench.map((w) => [w.idea, w]));
  const treeById = new Map(vm.tree.map((t) => [t.id, t]));
  // which Idea owns each flashable row id (revisions, sections, anchors, plan nodes): static, built once
  const ownerOf = new Map();
  for (const w of vm.workbench) {
    for (const a of w.artifacts) for (const r of a.revisions) ownerOf.set(r.id, w.idea);
    for (const s of w.sections) ownerOf.set(s.id, w.idea);
    for (const a of w.anchors) ownerOf.set(a.id, w.idea);
  }
  for (const p of Object.values(vm.plans)) for (const n of p.nodes) if (!ownerOf.has(n.id)) ownerOf.set(n.id, p.idea);

  const expanded = new Set(vm.lineages.filter((l) => !l.parent).slice(0, 1).map((l) => l.id)); // the root lineage opens first
  const showAll = new Set();
  const groups = new Map(); // lineage id -> { el, head, bodyEl, branches, kidsEl, branchEls }
  let last = null;

  const lineageOfNode = (id) => {
    for (let c = id; c; c = treeById.get(c)?.parent ?? null) {
      if (lineageOfIdea.has(c)) return lineageOfIdea.get(c);
      if (lin.has(c)) return c;
    }
    return null;
  };

  function makeGroup(l) {
    const el = document.createElement('div');
    el.className = 'lin'; el.dataset.lin = l.id; el.style.setProperty('--nest', l.nest);
    el.innerHTML = `<button type="button" class="lin-h" data-row="lin:${esc(l.id)}" data-lin="${esc(l.id)}"></button><div class="lin-b"><div class="branches"></div><div class="kids"></div></div>`;
    const g = { el, head: el.firstElementChild, bodyEl: el.querySelector('.lin-b'), branches: el.querySelector('.branches'), kidsEl: el.querySelector('.kids'), branchEls: new Map(), sig: '' };
    groups.set(l.id, g);
    return g;
  }

  function branchEl(g, idea) {
    let b = g.branchEls.get(idea);
    if (!b) {
      b = document.createElement('div');
      b.className = 'branch'; b.dataset.idea = idea;
      b.innerHTML = '<div class="branch-h"></div><div class="protos"></div><div class="ctrl"></div>';
      g.branchEls.set(idea, b);
    }
    return b;
  }

  /** Put `els` under `parent` in order, moving only what is out of place. */
  function place(parent, els) {
    const set = new Set(els);
    for (const c of [...parent.children]) if (!set.has(c)) c.remove();
    let cur = parent.firstElementChild;
    for (const e of els) { if (e === cur) cur = cur.nextElementSibling; else parent.insertBefore(e, cur); }
  }

  function protoRows(l, idea, v, i) {
    const all = l.prototypes.map((id) => vm.prototypes[id]).filter((p) => p.idea === idea && p.born <= i);
    const status = new Map(v.prototypes.map((p) => [p.id, p.status]));
    const folded = showAll.has(idea) ? 0 : Math.max(0, all.length - SHOW_PROTOS);
    const shown = all.slice(folded);
    const rows = shown.map((p, k) => {
      const st = status.get(p.id) ?? 'trial', mv = [...p.movedBy].reverse().find((m) => m.frame <= i);
      const js = mv?.judgments ?? [];
      const by = js.length ? `<span class="by" title="${esc(js.join(', '))}">${js.slice(0, 2).map((j) => `<span class="chip">${esc(shortId(j))}</span>`).join(' ')}${js.length > 2 ? ` <span class="dim">+${js.length - 2}</span>` : ''}</span>` : '<span class="by"></span>';
      return {
        key: p.id, sig: `${k === shown.length - 1}|${st}|${mv?.frame}|${js.join()}`,
        html: `<button type="button" class="proto st-${st}" data-row="${esc(p.id)}" data-proto="${esc(p.id)}" title="${esc(p.id)} · ${word(st)}${st === 'superseded' ? ` (${copy.tip.replaced})` : ''}">
          <span class="tr">${k === shown.length - 1 ? '└─' : '├─'}</span><span class="pv">v${p.version}</span><span class="pid">${esc(p.id)}</span><span class="pst">${sg(st)}</span>${by}<span class="pf">f${mv?.frame ?? p.born}</span></button>`,
      };
    });
    if (folded) rows.unshift({ key: '+more', sig: String(folded), html: `<button type="button" class="more" title="${copy.tip.more}" data-more="${esc(idea)}"><span class="tr">├─</span>… +${folded}</button>` });
    else if (showAll.has(idea) && all.length > SHOW_PROTOS) rows.unshift({ key: '+less', sig: 'x', html: `<button type="button" class="more" data-more="${esc(idea)}"><span class="tr">├─</span>▴</button>` });
    return rows;
  }

  function controlRows(idea, w, v, statusOf) {
    const rows = [];
    const plan = w.plan ? vm.plans[w.plan] : null;
    for (const role of CTRL) for (const a of w.artifacts.filter((x) => x.role === role)) {
      const revs = a.revisions.slice(-3).map((r) => {
        const st = r.stale ? 'stale' : r.head.includes('accepted') ? 'accepted' : r.head.includes('trial') ? 'trial' : 'open';
        return chip(r.id, st, `@${r.rev}`, `${r.id} · ${word(r.stale ? 'stale' : r.head[0] ?? 'superseded')}`);
      });
      let extra = [];
      if (role === 'dag' && plan) extra = plan.nodes.map((n) => { const st = statusOf.get(n.id) ?? 'open'; return chip(n.id, st, nodeName(n.id) + (n.delegate ? ' ▸' : ''), `${n.objective} · ${word(st)}`); });
      if (role === 'results') extra = w.sections.map((s) => chip(s.id, s.status, nodeName(s.target), `${s.target} · ${word(s.status)}`));
      if (role === 'spec') extra = w.anchors.filter((x) => x.artifact === a.id).map((x) => chip(x.id, x.last === 'rejected' ? 'rejected' : x.last === 'stale' ? 'stale' : x.last === 'accepted' ? 'accepted' : 'open', x.id.replace(/^.*#/, ''), `${x.id} · ${word(x.last)}`));
      rows.push({ key: a.id, sig: a.id, html: `<div class="cr" data-idea="${esc(idea)}" data-art="${esc(a.id)}"><button type="button" class="crl" data-open="${esc(idea)}" title="${copy.tip.open} · ${esc(idea)}">${copy.role[role]}</button><span class="chips"></span></div>`, chips: [...revs, ...extra] });
    }
    return rows;
  }

  function updateGroup(l, v, i, statusOf, depthVisible) {
    const g = groups.get(l.id) ?? makeGroup(l);
    const open = expanded.has(l.id);
    const protos = l.prototypes.map((id) => vm.prototypes[id]).filter((p) => p.born <= i);
    const lastP = protos.length ? protos[protos.length - 1] : null, lastSt = lastP ? v.prototypes.find((p) => p.id === lastP.id)?.status : null;
    const focusHere = v.frame?.focus ? lineageOfNode(v.frame.focus) === l.id : false;
    const nKids = (kids.get(l.id) ?? []).filter((k) => k.ideas.some((x) => v.workbench.some((w) => w.idea === x))).length;
    const summary = lastP ? `${sg(lastSt)}<span class="dim">v${protos.filter((p) => p.idea === lastP.idea).length}</span>` : '';
    const sig = [open, focusHere, summary, nKids, l.ideas.length].join('|');
    if (g.sig !== sig) {
      g.sig = sig;
      g.head.className = `lin-h${focusHere ? ' here' : ''}`;
      g.head.setAttribute('aria-expanded', String(open));
      g.head.innerHTML = `<span class="tw">${open ? '▾' : '▸'}</span><span class="lid">${esc(l.id)}</span><span class="ltxt">${esc(vm.labels[l.id] ?? vm.labels[l.idea] ?? '')}</span>
        ${nKids ? `<span class="lk dim">▸${nKids}</span>` : ''}<span class="lmeta">${summary}</span>${focusHere ? `<span class="here-m" title="${copy.tip.here}">●</span>` : ''}`;
    }
    g.bodyEl.hidden = !open;
    if (!open) return g;
    const els = [];
    for (const idea of l.ideas) {
      const w = v.workbench.find((x) => x.idea === idea);
      if (!w) continue;
      const b = branchEl(g, idea);
      const lt = treeById.get(idea)?.lifetime ?? '';
      const bsig = `${l.ideas.length}`;
      if (b._sig !== bsig) { b._sig = bsig; b.firstElementChild.innerHTML = `<span class="tr">${l.ideas.length > 1 ? '◇' : '·'}</span><b class="bid" title="${esc(lt)}">${esc(idea)}</b><span class="btxt">${esc(vm.labels[idea] ?? '')}</span>`; }
      sync(b.querySelector('.protos'), protoRows(l, idea, v, i));
      const cr = controlRows(idea, w, v, statusOf);
      sync(b.querySelector('.ctrl'), cr);
      for (const r of cr) {
        const host = b.querySelector(`.cr[data-art="${CSS.escape(r.key)}"] .chips`);
        if (host) sync(host, r.chips.map((c) => ({ key: c.match(/data-row="([^"]*)"/)[1], sig: c, html: c })));
      }
      els.push(b);
    }
    place(g.branches, els);
    return g;
  }

  /** Walk the lineage tree: visible groups attach under their parent group's `kids`, only while that parent is open. */
  function walk(parentId, parentEl, v, i, statusOf) {
    const here = [];
    for (const l of kids.get(parentId ?? '') ?? []) {
      if (!l.ideas.some((x) => v.workbench.some((w) => w.idea === x))) continue;
      const g = updateGroup(l, v, i, statusOf);
      here.push(g.el);
      if (expanded.has(l.id)) walk(l.id, g.kidsEl, v, i, statusOf);
      else place(g.kidsEl, []);
    }
    place(parentEl, here);
  }

  body.addEventListener('click', (e) => {
    const h = e.target.closest('.lin-h'), p = e.target.closest('.proto'), c = e.target.closest('[data-open]'), m = e.target.closest('.more'), ch = e.target.closest('.ch');
    if (h) { const id = h.dataset.lin; expanded.has(id) ? expanded.delete(id) : expanded.add(id); if (last) update(...last); }
    else if (m) { const id = m.dataset.more; showAll.has(id) ? showAll.delete(id) : showAll.add(id); if (last) update(...last); }
    else if (p) onOpen({ kind: 'proto', id: p.dataset.proto });
    else if (c) onOpen({ kind: 'idea', id: c.dataset.open });
    else if (ch) { const idea = ch.closest('.cr')?.dataset.idea; if (idea) onOpen({ kind: 'idea', id: idea }); }
  });

  function update(v, i, statusOf) {
    last = [v, i, statusOf];
    const root = body;
    if (!v.workbench.length) {
      root.innerHTML = '';
      groups.clear();
      return;
    }
    let top = root.querySelector(':scope > .lins');
    if (!top) { top = document.createElement('div'); top.className = 'lins'; root.append(top); }
    walk(null, top, v, i, statusOf);
  }

  /** The header (or row) to flash when a changed row sits inside a collapsed group. */
  function fallback(id) {
    const idea = ownerOf.get(id);
    let lid = idea ? lineageOfIdea.get(idea) : null;
    if (!lid && lin.has(id)) lid = id;
    while (lid) {
      const g = groups.get(lid);
      if (g && g.head.offsetParent !== null) return g.head;
      lid = lin.get(lid)?.parent ?? null;
    }
    return null;
  }

  return {
    update, fallback,
    expand(id) { expanded.add(id); if (last) update(...last); },
    expandAll() { for (const l of vm.lineages) expanded.add(l.id); if (last) update(...last); },
  };
}
