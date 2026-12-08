// A timeline that loops while its figure is on screen. `steps` are { at, run } in ms; `reset` clears the figure before each pass.
// Off screen the clock stops (and `onStop` lets a figure stop its own timers). Under reduced motion nothing plays: `final` paints the
// last frame once.
import { reducedMotion } from './dom.js';

export function playLoop(root, { duration, steps, reset, final, onStart, onStop }) {
  if (reducedMotion()) { final(); return; }
  let t = 0, last = 0, next = 0, raf = 0;
  const frame = (now) => {
    raf = requestAnimationFrame(frame);
    t += Math.min(now - last, 100);
    last = now;
    while (next < steps.length && steps[next].at <= t) steps[next++].run();
    if (t >= duration) { t = 0; next = 0; reset(); }
  };
  reset();
  new IntersectionObserver(([e]) => {
    if (e.isIntersecting && !raf) { last = performance.now(); raf = requestAnimationFrame(frame); onStart?.(); }
    else if (!e.isIntersecting && raf) { cancelAnimationFrame(raf); raf = 0; onStop?.(); }
  }, { threshold: 0.35 }).observe(root);
}
