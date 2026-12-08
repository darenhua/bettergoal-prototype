// The start screen's eyeballs: each iris-and-pupil group moves a whole pixel toward the cursor. Skipped for reduced motion.
export function watchCursor() {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const eyes = [...document.querySelectorAll('.eye')];
  addEventListener('pointermove', (e) => {
    for (const eye of eyes) {
      const r = eye.getBoundingClientRect();
      const dx = e.clientX - (r.left + r.width / 2), dy = e.clientY - (r.top + r.height / 2);
      const d = Math.hypot(dx, dy) || 1;
      const k = Math.min(1, d / 60);
      eye.style.setProperty('--dx', Math.round((dx / d) * k));
      eye.style.setProperty('--dy', Math.round((dy / d) * k));
    }
  });
}
