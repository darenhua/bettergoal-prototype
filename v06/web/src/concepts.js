// Core concepts of a materialization: the plan DAG (DAG in DAG), Spec anchors, Results Sheet sections and trust.
// A prototype shows what it was made of when it was born; an Idea's live controls show the same panel as of now.
import { $, esc, shortId } from './dom.js';
import { planSignature, renderPlan } from './dag.js';
import { glyph, nodeName, stWord, tone } from './glyphs.js';

const CTRL_ROLES = ['spec', 'dag', 'results', 'trust'];
const empty = (t) => `<p class="empty">${esc(t)}</p>`;
const head = (t, meta = '') => `<h3 class="sh"><span>${t}</span>${meta ? `<span class="shm">${meta}</span>` : ''}</h3>`;

export function createConcepts({ root, vm, onClose }) {
  let ref = null, open = new Set(), stack = [], picked = null, sigs = {}, last = null;
  root.innerHTML = `<div class="c-head"><span class="c-title"></span><button type="button" class="nav-item" id="cClose"><span class="br">[</span><span class="key">ESC</span><span class="br">]</span><span class="lbl">CLOSE</span></button></div>
    <div class="c-body"><section data-s="sum"></section><section data-s="plan"></section><section data-s="spec"></section><section data-s="sheet"></section><section data-s="trust"></section><section data-s="ctl"></section><section data-s="moved"></section></div>`;
  const sec = (n) => root.querySelector(`[data-s="${n}"]`);
  const set = (n, sig, html, after) => { if (sigs[n] === sig) return; sigs[n] = sig; sec(n).innerHTML = html; after?.(); };
  $('cClose').addEventListener('click', () => onClose());

  root.querySelector('.c-body').addEventListener('click', (e) => {
    const b = e.target.closest('.pn');
    if (!b) return;
    if (b.dataset.del === '1') { toggle(b.dataset.key); return; }
    picked = b.dataset.node === picked ? null : b.dataset.node;
    sigs.plan = null; if (last) render(...last);
  });
  function toggle(k) {
    if (open.has(k)) { open.delete(k); stack = stack.filter((x) => x !== k && !x.startsWith(k + '>') && !x.startsWith(k + '/')); } else { open.add(k); stack.push(k); }
    sigs.plan = null; if (last) render(...last);
  }

  /** The panel's content for `ref` at the resolved view `v`. */
  function model(v) {
    if (ref.kind === 'proto') {
      const p = vm.prototypes[ref.id], wb = v.workbench.find((w) => w.idea === p.idea);
      const st = v.prototypes.find((x) => x.id === p.id)?.status;
      return { title: `${p.id} · v${p.version} · ${st ?? 'not born'}`, proto: p, idea: p.idea, wb, plan: p.concepts.plan, sections: p.concepts.sections, anchors: p.concepts.spec, trust: p.concepts.trust, controls: p.concepts.controls, when: `pinned at frame ${p.born}` };
    }
    const wb = v.workbench.find((w) => w.idea === ref.id);
    const controls = {};
    for (const a of wb?.artifacts ?? []) if (CTRL_ROLES.includes(a.role)) {
      const r = a.revisions.find((x) => x.head.includes('trial')) ?? a.revisions.find((x) => x.head.includes('accepted')) ?? a.revisions[a.revisions.length - 1];
      if (r) controls[a.role] = { id: a.id, rev: r.rev };
    }
    return { title: `${ref.id} · live controls`, proto: null, idea: ref.id, wb, plan: wb?.plan ?? null, sections: wb?.sections ?? [], anchors: null, trust: { rev: controls.trust?.rev ?? null, qualifications: [] }, controls, when: 'as of this frame' };
  }

  function render(v, statusOf) {
    last = [v, statusOf];
    if (!ref) return;
    const m = model(v);
    root.querySelector('.c-title').innerHTML = `<span class="lbl">CONCEPTS</span> <span class="ttl">${esc(m.title)}</span> <span class="dim">${esc(m.when)}</span>`;

    set('sum', `${m.idea}|${vm.labels[m.idea] ?? ''}`, `<p class="c-sum"><b>${esc(m.idea)}</b> ${esc(vm.labels[m.idea] ?? '')}</p>`);

    // plan: rebuilt only when the plan chain, node statuses or open delegations change
    const status = (id) => statusOf.get(id);
    const psig = m.plan ? `${planSignature(vm, m.plan, status, open)}|${picked}` : 'none';
    set('plan', psig, head('Plan DAG', m.plan ? esc(m.plan) : '') + (m.plan ? '<div class="dagbox"></div><p class="dagcap"></p>' : empty('No plan yet at this version: the DAG has no nodes.')), () => {
      if (!m.plan) return;
      renderPlan(sec('plan').querySelector('.dagbox'), vm, m.plan, { status, open, picked });
      const nodes = Object.values(vm.plans).flatMap((p) => p.nodes);
      const n = picked && nodes.find((x) => x.id === picked);
      sec('plan').querySelector('.dagcap').innerHTML = n ? `<span class="dim">${esc(n.id)}</span> ${esc(n.objective)}` : '<span class="dim">click a plan node for its objective · a node marked ▸ delegates: click or press Enter to open its DAG · Backspace closes one level</span>';
    });

    const anchors = m.anchors ?? (m.wb?.anchors ?? []).map((a) => ({ id: a.id, text: a.text ?? '', criteria: [], last: a.last }));
    const live = new Map((m.wb?.anchors ?? []).map((a) => [a.id, a.last]));
    set('spec', JSON.stringify(anchors) + JSON.stringify([...live]), head('Spec anchors', String(anchors.length)) + (anchors.length
      ? `<ul class="rows">${anchors.map((a) => `<li class="row" data-row="${esc(a.id)}"><span class="mono">${esc(a.id)}</span><span class="dim">${esc(live.get(a.id) ?? a.last ?? '')}</span><span class="txt">${esc(a.text ?? '')}${(a.criteria ?? []).length ? ` <span class="dim">· ${a.criteria.length} criteria</span>` : ''}</span></li>`).join('')}</ul>`
      : empty('No Spec anchors recorded yet. The core does not export anchor text.')));

    const secs = m.sections ?? [];
    set('sheet', JSON.stringify(secs), head('Results Sheet', `${secs.filter((s) => s.status === 'accepted').length}/${secs.length} accepted`) + (secs.length
      ? `<ul class="rows">${secs.map((s) => `<li class="row" data-row="sec:${esc(s.target)}"><span class="mono">${esc(nodeName(s.target))}</span><span class="st">${stWord(s.status)}</span><span class="dim">${esc(s.contract ?? '')}</span></li>`).join('')}</ul>`
      : empty('No sections yet.')));

    const q = m.trust?.qualifications ?? [];
    set('trust', JSON.stringify(m.trust), head('Trust', m.trust?.rev ? `rev ${m.trust.rev}` : '') + (q.length
      ? `<ul class="rows">${q.map((x) => `<li class="row"><span class="mono">${esc(x.id)}</span><span class="st">${x.active ? stWord('accepted', 'active') : stWord('stale', 'revoked')}</span><span class="dim">${esc(x.scope)}</span></li>`).join('')}</ul>`
      : empty(m.trust?.rev ? 'No qualifications recorded. The core exports the trust revision only.' : 'No trust revision yet.')));

    set('ctl', JSON.stringify(m.controls), head('Controls', m.proto ? 'pinned at birth' : 'current') + `<div class="refs">${CTRL_ROLES.map((r) => m.controls?.[r] ? `<span class="chip">${r} ${esc(m.controls[r].id)}@${m.controls[r].rev}</span>` : `<span class="chip dim">${r} –</span>`).join('')}</div>`);

    const mv = m.proto?.movedBy ?? [];
    set('moved', m.proto ? JSON.stringify([mv, m.proto.kept, m.proto.discarded]) : 'none', m.proto
      ? head('Moved by', `fate ${m.proto.fate}`) + (mv.length
        ? `<ul class="rows">${mv.map((x) => `<li class="row"><span class="mono">f${x.frame}</span><span class="st">${stWord(x.to === 'superseded' ? 'discarded' : x.to, x.to)}</span><span class="dim">${esc(x.event)}${x.actor ? ' · ' + esc(x.actor) : ''}</span><span class="by">${x.judgments.length ? x.judgments.map((j) => `<span class="chip">${esc(shortId(j))}</span>`).join(' ') : '<span class="dim">no judgment</span>'}</span></li>`).join('')}</ul>`
        : empty('Still the status it was born with.'))
        + (m.proto.kept.length || m.proto.discarded.length ? `<p class="kd"><span class="dim">kept</span> ${esc(m.proto.kept.join(', ') || '–')} <span class="dim">· discarded</span> ${esc(m.proto.discarded.join(', ') || '–')}</p>` : '')
      : '');
  }

  return {
    get isOpen() { return ref !== null; },
    get ref() { return ref; },
    open(r, v, statusOf) { ref = r; open = new Set(); stack = []; picked = null; sigs = {}; root.hidden = false; render(v, statusOf); root.scrollTop = 0; },
    close() { ref = null; root.hidden = true; },
    update: (v, statusOf) => render(v, statusOf),
    /** Backspace: collapse the deepest open delegation. Returns false when nothing was open. */
    collapseOne() { const k = stack.pop(); if (k === undefined) return false; open.delete(k); sigs.plan = null; if (last) render(...last); return true; },
    /** For tests and the flash fallback: open the first delegating node, then its child's, and so on. */
    drillAll() {
      for (let guard = 0; guard < 8; guard++) {
        const b = [...root.querySelectorAll('.pn[data-del="1"][aria-expanded="false"]')][0];
        if (!b) break;
        toggle(b.dataset.key);
      }
    },
  };
}
