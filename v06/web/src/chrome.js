// Header transport and chapter scrubber, and the finding toast.
import { $, copy, esc, fmtTime } from './dom.js';
import { SPIN_FRAMES, spinner } from './icons.js';

export function createChrome({ vm, onSeek }) {
  const N = vm.frames.length;
  const pos = $('pos'), toast = $('toast');

  // ---- scrubber: chapter segments sized by frame count, a head, and ticks for rejects and findings
  const scrub = $('scrub'), head = $('scrubHead'), fill = $('scrubFill');
  const marks = $('scrubMarks');
  marks.innerHTML = vm.frames.filter((f) => !f.event.ok || f.finding).map((f) =>
    `<i class="${f.finding ? 'f' : 'r'}" style="left:${((f.i / N) * 100).toFixed(3)}%" title="${copy.tip.frameN} ${f.i}: ${f.finding ? copy.tip.finding + ' ' + f.finding.id : copy.tip.rejected}"></i>`).join('');
  const seekAt = (e) => { const r = scrub.getBoundingClientRect(); onSeek(Math.min(N - 1, Math.max(0, Math.floor(((e.clientX - r.left) / r.width) * N)))); };
  let dragging = false;
  scrub.addEventListener('pointerdown', (e) => { dragging = true; scrub.setPointerCapture(e.pointerId); seekAt(e); });
  scrub.addEventListener('pointermove', (e) => { if (dragging) seekAt(e); });
  scrub.addEventListener('pointerup', () => { dragging = false; });
  const elapsed = vm.beats.reduce((acc, b) => { acc.push((acc.length ? acc[acc.length - 1] : 0) + b.ms); return acc; }, []);

  function update(v, p) {
    const i = p.i;
    // transport
    $('bPlay').querySelector('.lbl').textContent = p.playing ? copy.glyph.pause : i >= N - 1 ? copy.glyph.replay : copy.glyph.play;
    $('bPlay').classList.toggle('active', p.playing);
    for (const b of document.querySelectorAll('#speeds .sp')) b.classList.toggle('on', Number(b.dataset.speed) === p.speed);
    const ch = vm.chapters.find((c) => i >= c.from && i <= c.to);
    const t = p.beat >= 0 ? elapsed[p.beat] : 0;
    pos.textContent = `${Math.max(0, i + 1)}/${N}`;
    pos.title = `${fmtTime(t)}/${fmtTime(vm.timing.totalMs)}`;
    fill.style.width = `${(Math.max(0, i + 1) / N) * 100}%`;
    head.style.left = `${(Math.max(0, i + 1) / N) * 100}%`;
    scrub.setAttribute('aria-valuenow', String(Math.max(0, i)));
    scrub.title = ch ? `${ch.id} · ${ch.title}` : '';
    for (const s of scrub.querySelectorAll('.seg')) s.classList.toggle('on', !!ch && s.dataset.from === String(ch.from));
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
      toast.innerHTML = `<div class="t-h"><b>${esc(f.finding.id)}</b><button type="button" class="nav-item" id="tClose"><span class="br">[</span><span class="key">${copy.keys.esc}</span><span class="br">]</span></button></div><p>${esc(f.finding.text)}</p>`;
      toast.hidden = false;
      $('tClose').addEventListener('click', () => { toast.hidden = true; });
    },
  };
}
