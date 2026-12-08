// Loads the view-model: the static part once, then the per-frame records and beats in pages.
const getJSON = async (url) => {
  const r = await fetch(url);
  if (!r.ok) throw new Error(`${url} -> HTTP ${r.status}`);
  return r.json();
};
const PAGE = 500;

export async function loadViewModel(onProgress = () => {}) {
  const vm = await getJSON('/api/vm');
  const pages = (path, total, key) =>
    Promise.all(Array.from({ length: Math.ceil(total / PAGE) }, (_, k) => getJSON(`${path}?from=${k * PAGE}&to=${Math.min(total, (k + 1) * PAGE)}`).then((p) => { onProgress(path); return p[key]; }))).then((a) => a.flat());
  [vm.frames, vm.beats] = await Promise.all([pages('/api/vm/frames', vm.frameCount, 'frames'), pages('/api/vm/beats', vm.beatCount, 'beats')]);
  return vm;
}

const choices = new Map();
/** Neon's options at one frame, fetched on demand and cached. */
export async function loadChoice(i) {
  if (!choices.has(i)) choices.set(i, getJSON(`/api/vm/choice/${i}`));
  return choices.get(i);
}
