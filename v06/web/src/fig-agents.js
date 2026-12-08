// Figure 3: the subagent pane (src/agents.js) as a small replay. Rows reuse the pane's classes, logos and pixel status icons; the
// data is four real agents of the run at a few real frames. Each beat sets the rows' life, operation and icon, and shows notes.
import { copy, esc } from './dom.js';
import { createStatusIcon, iconLabel } from './status-icon.js';
import { logo } from './logos.js';
import { playLoop } from './loop.js';

const ICON_PX = 16;

export function initAgents(fig, data) {
  const host = fig.querySelector('.agfig');
  const rows = new Map(); // agent id -> { box, row, op, says, icon, note }
  const noteOf = (id) => data.notes.filter((n) => n.row === id);

  function spawn(a) {
    const box = document.createElement('div');
    box.className = 'agrow';
    box.innerHTML = `<div class="ag life-${a.life}"><span class="tr">${esc(data.tr[a.id])}</span><span class="pill role-${a.role}">${logo(a.role)}<span>${copy.agent.role[a.role]}</span></span><span class="says">${esc(a.says)}</span><span class="abadges"><span class="aop"></span></span></div><span class="fnote"></span>`;
    const icon = createStatusIcon({ status: a.icon, label: iconLabel(a.icon), size: ICON_PX });
    box.querySelector('.abadges').append(icon.el);
    host.append(box);
    const r = { box, row: box.firstElementChild, op: box.querySelector('.aop'), icon, note: box.querySelector('.fnote') };
    rows.set(a.id, r);
    return r;
  }
  function apply({ f, rows: list }) {
    for (const a of list) {
      const r = rows.get(a.id) ?? spawn(a);
      r.row.className = `ag life-${a.life}`;
      r.op.textContent = a.op;
      r.icon.set(a.icon, iconLabel(a.icon));
    }
    for (const [id, r] of rows) {
      const n = noteOf(id).filter((x) => x.f <= f).at(-1);
      if (n) { r.note.textContent = n.text; r.note.classList.add('on'); }
    }
  }
  const stop = () => { for (const r of rows.values()) r.icon.destroy(); };
  const clear = () => { stop(); rows.clear(); host.replaceChildren(); };
  playLoop(fig, {
    duration: data.ms,
    steps: data.beats.map((b) => ({ at: b.ms, run: () => apply(b) })),
    reset: clear,
    final: () => { for (const b of data.beats) apply(b); stop(); },
    onStart: () => { for (const r of rows.values()) r.icon.set(r.icon.status); },
    onStop: stop,
  });
}
