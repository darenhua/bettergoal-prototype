// The choice prompt (design-system 7): Neon's options at the focus node. The option taken is marked ❯; disabled options show
// the guard ids that disabled them. Read-only: arrows move a cursor that highlights the option's target in the frontier.
import { clamp, copy, esc } from './dom.js';
import { loadChoice } from './data.js';
import { chevron, ret } from './icons.js';

const keyHint = (k) => `<span class="br">[</span>${k}<span class="br">]</span>`;

export function createChoice({ card, wrap, vm, nodeAt, onTarget }) {
  let data = null, cur = 0, frame = null, focus = null;

  function render() {
    if (!data) {
      card.innerHTML = `<div class="c-tab"><span class="dim">f${frame} · ${esc(focus)}</span></div>
        <p class="why"><b>${esc(vm.frames[frame].event.kind)}</b></p>
        <p class="hint">${keyHint(copy.keys.esc)}</p>`;
      return;
    }
    const o = data.options;
    const rows = o.map((t, k) => {
      const taken = k === data.taken, dis = !t.enabled;
      return `<li class="opt${taken ? ' taken' : ''}${dis ? ' dis' : ''}${k === cur ? ' cur' : ''}" data-i="${k}">
        <span class="mk">${taken ? chevron() : ''}</span><span class="num">${k + 1}</span><span class="kind">${esc(t.kind)}</span><span class="tg">${esc(t.target)}</span>${t.anchor ? `<span class="an">${esc(t.anchor)}</span>` : ''}
        ${dis ? `<span class="gd"><span class="t-err">×</span> ${t.guards.map(esc).join(' · ')}</span>` : '<span class="gd ok"><span class="t-ok">✓</span></span>'}</li>`;
    }).join('');
    card.innerHTML = `<div class="c-tab"><span>${esc(data.actor)}</span> <span class="dim">${esc(data.at ?? focus)} · f${frame}</span>${data.taken === null ? `<span class="dim" title="${copy.tip.dropped}">?</span>` : ''}</div>
      <ol class="opts">${rows || '<li class="opt dis"><span class="mk"></span>–</li>'}</ol>
      ${data.rationale.length ? `<p class="why">${data.rationale.map((r) => `<span class="chip">${esc(r)}</span>`).join(' ')}</p>` : ''}
      <p class="hint">${keyHint('↑↓')} ${keyHint(ret())} ${keyHint(copy.keys.esc)}</p>`;
  }
  function point() { onTarget(data?.options[cur]?.target ?? null); }
  function position() {
    const p = nodeAt(focus), r = wrap.getBoundingClientRect(), w = card.offsetWidth, h = card.offsetHeight;
    const x = p ? p.x + 16 : r.width - w - 8, y = p ? p.y - 8 : 8;
    card.style.left = `${clamp(x > r.width - w - 8 ? p.x - w - 16 : x, 8, Math.max(8, r.width - w - 8))}px`;
    card.style.top = `${clamp(y, 8, Math.max(8, r.height - h - 8))}px`;
  }

  return {
    get isOpen() { return !card.hidden; },
    get frame() { return frame; },
    async open(i, focusId) {
      frame = i; focus = focusId;
      data = i >= 0 ? await loadChoice(i) : null;
      cur = data && data.taken !== null ? data.taken : 0;
      card.hidden = false; render(); position(); point();
    },
    close() { if (card.hidden) return; card.hidden = true; data = null; onTarget(null); },
    move(d) { if (!data || !data.options.length) return; cur = clamp(cur + d, 0, data.options.length - 1); render(); position(); point(); },
    confirm() { const t = data?.options[cur]?.target; return t ?? null; },
    at: (i) => { cur = i; render(); point(); },
  };
}
