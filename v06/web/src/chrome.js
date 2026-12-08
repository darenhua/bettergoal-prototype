// Header (ledger and K1-K8 lights), the event line, the transport and chapter scrubber, and the finding toast.
import { $, esc, fmtTime } from './dom.js';
import { stWord } from './glyphs.js';
import { SPIN_FRAMES, spinner } from './icons.js';

export function createChrome({ vm, onSeek }) {
  const N = vm.frames.length;
  const ledger = $('ledger'), ev = $('evbar'), pos = $('pos'), toast = $('toast');
  let sigs = {};
  const once = (k, sig, fn) => { if (sigs[k] !== sig) { sigs[k] = sig; fn(); } };

  // ---- scrubber: chapter segments sized by frame count, a head, and ticks for rejects and findings
  const scrub = $('scrub'), head = $('scrubHead'), fill = $('scrubFill');
  const marks = $('scrubMarks');
  marks.innerHTML = vm.frames.filter((f) => !f.event.ok || f.finding).map((f) =>
    `<i class="${f.finding ? 'f' : 'r'}" style="left:${((f.i / N) * 100).toFixed(3)}%" title="frame ${f.i}: ${f.finding ? 'finding ' + f.finding.id : 'rejected'}"></i>`).join('');
  const seekAt = (e) => { const r = scrub.getBoundingClientRect(); onSeek(Math.min(N - 1, Math.max(0, Math.floor(((e.clientX - r.left) / r.width) * N)))); };
  let dragging = false;
  scrub.addEventListener('pointerdown', (e) => { dragging = true; scrub.setPointerCapture(e.pointerId); seekAt(e); });
  scrub.addEventListener('pointermove', (e) => { if (dragging) seekAt(e); });
  scrub.addEventListener('pointerup', () => { dragging = false; });
  const elapsed = vm.beats.reduce((acc, b) => { acc.push((acc.length ? acc[acc.length - 1] : 0) + b.ms); return acc; }, []);

  function update(v, p) {
    const f = v.frame, i = p.i;
    // ledger
    const L = f?.ledger;
    once('ledger', JSON.stringify(L ?? null), () => {
      if (!L) { ledger.innerHTML = '<span class="lg-empty">ledger starts at the seed</span>'; return; }
      const tot = L.grant || 1, pct = (x) => `${((Math.max(0, x) / tot) * 100).toFixed(1)}%`;
      ledger.innerHTML = `<span class="lg"><span class="lk">BUDGET</span><span class="bar" title="spent ${L.spent} · reserved ${L.reserved} · free ${L.free}"><i class="b-spent" style="width:${pct(L.spent)}"></i><i class="b-rsv" style="width:${pct(L.reserved)}"></i><i class="b-free" style="width:${pct(L.free)}"></i></span>
        <span class="lv">${L.spent} <span class="dim">spent</span> · ${L.reserved} <span class="dim">rsv</span> · ${L.free} <span class="dim">free</span> <span class="dim">of ${L.grant}</span></span></span>
        <span class="lg"><span class="lk">FUEL</span><span class="lv">${L.fuel}</span></span>
        ${L.steps ? `<span class="lg"><span class="lk">STEPS</span><span class="lv">${L.steps.spent}<span class="dim">/${L.steps.grant}</span></span></span>` : ''}
        <span class="lg"><span class="lk">WORKERS</span><span class="pips" title="${L.workers.used} of ${L.workers.max} worker slots in use">${Array.from({ length: L.workers.max }, (_, k) => `<i class="${k < L.workers.used ? 'on' : ''}"></i>`).join('')}</span><span class="lv">${L.workers.used}<span class="dim">/${L.workers.max}</span></span></span>`;
    });
    // K1..K8
    once('k', f ? f.failedGroups.join() : '-', () => {
      for (const k of document.querySelectorAll('#kLights .k')) {
        const bad = f?.failedGroups.includes(k.dataset.k);
        k.className = `k${!f ? '' : bad ? ' bad' : ' ok'}`;
        k.firstElementChild.textContent = !f ? '–' : bad ? '×' : '●';
        k.title = !f ? `${k.dataset.k}: not evaluated yet` : `${k.dataset.k} ${bad ? 'violated' : 'holds'}`;
      }
    });
    // event line, agent-view style
    once('ev', `${i}|${p.playing}`, () => {
      if (!f) { ev.innerHTML = `<div class="u"><span class="gt">&gt;</span> ${esc(vm.start.command)} <span class="dim">${esc(vm.start.goal)}</span></div>`; return; }
      const e = f.event;
      const ch = vm.chapters.find((c) => i >= c.from && i <= c.to);
      const first = ch && i === ch.from;
      const bullet = `<span class="bu ${e.ok ? 'ok' : 'err'}">●</span>`;
      const res = !e.ok
        ? `<span class="t-err">rejected</span> ${e.guards.map((g) => `<span class="chip">${esc(g)}</span>`).join(' ')} <span class="dim">${esc(e.reason ?? '')}</span>`
        : `${stWord('accepted', 'accepted')} <span class="dim">focus ${esc(f.focus ?? '–')} · ${f.changes.length} row${f.changes.length === 1 ? '' : 's'} changed${f.judged.length ? ' · ' + f.judged.length + ' judgment' + (f.judged.length === 1 ? '' : 's') : ''}</span>`;
      ev.innerHTML = `${first ? `<div class="chap"><span class="lbl">${esc(ch.id)}</span> ${esc(ch.title)}</div>` : ''}<div class="l1">${bullet}<span class="ek">${esc(e.kind)}${e.actor ? `(${esc(e.actor)})` : ''}</span><span class="es">${esc(e.summary)}</span></div><div class="l2"><i class="res"></i>${res}</div>`;
    });
    // transport
    $('bPlay').querySelector('.lbl').textContent = p.playing ? 'PAUSE' : i >= N - 1 ? 'REPLAY' : 'PLAY';
    $('bPlay').classList.toggle('active', p.playing);
    for (const b of document.querySelectorAll('#speeds .sp')) b.classList.toggle('on', Number(b.dataset.speed) === p.speed);
    const ch = vm.chapters.find((c) => i >= c.from && i <= c.to);
    const t = p.beat >= 0 ? elapsed[p.beat] / 1 : 0;
    pos.textContent = `F ${Math.max(0, i + 1)}/${N} · B ${Math.max(0, p.beat + 1)}/${vm.beats.length} · ${fmtTime(t)}/${fmtTime(vm.timing.totalMs)}`;
    fill.style.width = `${(Math.max(0, i + 1) / N) * 100}%`;
    head.style.left = `${(Math.max(0, i + 1) / N) * 100}%`;
    scrub.setAttribute('aria-valuenow', String(Math.max(0, i)));
    for (const s of scrub.querySelectorAll('.seg')) s.classList.toggle('on', !!ch && s.dataset.from === String(ch.from));
    $('chTitle').innerHTML = ch ? `<span class="lbl">${esc(ch.id)}</span> ${esc(ch.title)} <span class="dim">${esc(ch.useCases.join(' '))}</span>` : '<span class="dim">press SPACE to play</span>';
    // spinner: braille at 80 ms in --accent while playing; a static dot under reduced motion
    $('spinLbl').textContent = p.playing ? 'Working…' : i >= N - 1 ? 'Done' : i < 0 ? 'Ready' : 'Paused';
    $('spin').classList.toggle('on', p.playing);
  }

  // the spinner: braille frames every 80 ms in --accent while playing; a static dot at rest and under reduced motion
  let sk = 0;
  const spin = $('spin');
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const rest = '<i class="dot"></i>';
  spin.innerHTML = rest;
  setInterval(() => {
    const on = spin.classList.contains('on') && !reduced.matches;
    const html = on ? spinner(sk++ % SPIN_FRAMES) : rest;
    if (spin._h !== html) { spin._h = html; spin.innerHTML = html; }
  }, 80);

  return {
    update,
    toast(f) {
      if (!f) { toast.hidden = true; return; }
      toast.innerHTML = `<div class="t-h"><span class="lbl">FINDING</span> <b>${esc(f.finding.id)}</b><button type="button" class="nav-item" id="tClose"><span class="br">[</span><span class="key">ESC</span><span class="br">]</span></button></div><p>${esc(f.finding.text)}</p><p class="dim">paused at frame ${f.i}</p>`;
      toast.hidden = false;
      $('tClose').addEventListener('click', () => { toast.hidden = true; });
    },
  };
}
