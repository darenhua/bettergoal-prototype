// `npm run fixture`: a small real fixture (12 frames, 2 chapters) cut from the reducer's own replay, so the viewer can be built early.
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { buildWorld } from "../world/build.js";
import { runReplay } from "./run.js";
import { validateReplay, type Replay } from "./schema.js";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const full = runReplay(buildWorld());
const pick: Record<string, number[]> = { ch1: [0, 2, 4, 5, 6, 9, 10, 13], ch2: [0, 1, 11, 23] };
const frames: Replay["frames"] = [];
const chapters: Replay["chapters"] = [];
for (const c of full.chapters.filter((x) => pick[x.id])) {
  const from = frames.length;
  for (const off of pick[c.id]!) { const f = full.frames[c.from + off]; if (f) frames.push({ ...f, i: frames.length }); }
  chapters.push({ id: c.id, title: c.title, useCases: c.useCases, from, to: frames.length - 1 });
}
const fixture: Replay = { meta: { ...full.meta, scenario: `fixture cut from the full scenario: ${full.meta.scenario}`, frames: frames.length }, chapters, frames };
const errs = validateReplay(fixture);
if (errs.length) { console.error(errs.join("\n")); process.exit(1); }
mkdirSync(join(root, "replay"), { recursive: true });
writeFileSync(join(root, "replay", "fixture.json"), JSON.stringify(fixture, null, 1));
console.log(`fixture: ${frames.length} frames, ${chapters.length} chapters`);
