// The player steps through beats, not frames (ui-model 6). Time comes from the animation-frame clock, so a beat shorter than
// one frame (16x) is simply passed over: several beats may commit in one tick, and the UI renders once.
export function createPlayer(vm, emit) {
  const { beats, frames, chapters } = vm;
  const last = frames.length - 1;
  let beat = -1, i = -1, playing = false, speed = 1, nextAt = 0;
  let acc = null; // what accumulated since the last emit: frames to flash, and the final beat's route

  const begin = () => (acc ??= { from: null, to: null, route: null, ms: 0, animate: false, finding: null });
  const settle = (extra = {}) => { const a = acc ?? {}; acc = null; emit({ i, beat, playing, ...a, ...extra }); };

  function commit(k) {
    const b = beats[k];
    const a = begin();
    beat = k; i = b.to;
    a.from = a.from ?? b.from; a.to = b.to; a.route = b.route; a.ms = b.ms / speed; a.animate = true;
    for (let f = b.from; f <= b.to; f++) if (frames[f].finding) a.finding = frames[f];
  }
  const dwell = (k) => beats[k].ms / speed;

  const api = {
    get i() { return i; }, get beat() { return beat; }, get playing() { return playing; }, get speed() { return speed; },
    last, beats, frames,
    tick(now) {
      if (!playing) return;
      let moved = false;
      while (playing && now >= nextAt) {
        const k = beat + 1;
        if (k >= beats.length) { playing = false; break; }
        commit(k); moved = true;
        nextAt = Math.max(nextAt, now - 50) + dwell(k);
        if (acc.finding) { playing = false; break; } // pause at every finding frame
        if (k === beats.length - 1) { playing = false; }
      }
      if (moved || !playing) settle();
    },
    play() {
      if (playing) return;
      if (beat >= beats.length - 1) { beat = -1; i = -1; }
      playing = true; nextAt = performance.now() + (beat < 0 ? 450 : 80);
      settle({ cancel: true });
    },
    pause() { if (!playing) return; playing = false; settle(); },
    toggle() { playing ? api.pause() : api.play(); },
    setSpeed(s) { speed = s; settle(); },
    /** Seek without flashing: scrubber, chapter and Home/End jumps. */
    goFrame(f) {
      i = Math.max(-1, Math.min(last, f)); beat = i < 0 ? -1 : frames[i].beat;
      settle({ cancel: true });
    },
    stepBeat(d) {
      playing = false;
      const k = beat + d;
      if (k < -1 || k >= beats.length) return settle();
      if (d > 0) { commit(k); settle(); } else { beat = k; i = k < 0 ? -1 : beats[k].to; settle({ cancel: true }); }
    },
    stepFrame(d) {
      playing = false;
      const f = Math.max(-1, Math.min(last, i + d));
      if (f === i) return settle();
      i = f; beat = f < 0 ? -1 : frames[f].beat;
      if (d > 0) { const a = begin(); a.from = f; a.to = f; a.animate = false; settle(); } else settle({ cancel: true });
    },
    chapter(d) {
      const cur = Math.max(0, chapters.findIndex((c) => i >= c.from && i <= c.to));
      const target = d > 0 ? chapters[cur + 1] : i > chapters[cur].from ? chapters[cur] : chapters[cur - 1];
      if (target) api.goFrame(target.from);
    },
    refresh() { settle(); },
  };
  return api;
}
