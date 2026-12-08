// `npm run replay`: build the worlds, write the serialized inputs (v06/world/replay.json, v06/world/replay-scale.json), fold them
// through the reducer, check K1-K8 and the expected verdicts on every frame, and write the snapshots:
//   replay/replay.json + replay.js         the expanded per-frame Replay of the hand-written chapters (any size, no cap)
//   replay/replay.compact.json             the once-emitted compact form of the same run, written only when proven equivalent
//   replay/replay-scale.json (+ .js)       the compact form of the generated long run (world/scale.ts)
// Environment: REPLAY_SCALE=0 skips the long run; REPLAY_SCALE_CHECK_EVERY=n checks K1-K8 every n frames there (default 1 = every frame).
import { execSync } from "node:child_process";
import { mkdirSync, statSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { project } from "../core/project.js";
import { canon } from "../core/util.js";
import { buildWorld } from "../world/build.js";
import { buildScaleWorld } from "../world/scale.js";
import { encodeReplay, expandReplay } from "./compact.js";
import { runReplayChecked, runReplayCompactChecked } from "./run.js";
import { validateCompact, validateReplay } from "./schema.js";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
let commit = "uncommitted";
try { commit = execSync("git rev-parse --short HEAD", { cwd: root, stdio: ["ignore", "pipe", "ignore"] }).toString().trim(); } catch { /* not a git checkout */ }
const mb = (n: number): string => (n / 1048576).toFixed(2);
const size = (f: string): string => `${mb(statSync(join(root, f)).size)} MB`;
const fail: string[] = [];

mkdirSync(join(root, "world"), { recursive: true });
mkdirSync(join(root, "replay"), { recursive: true });

// ---- the hand-written chapters (ch1-ch10): expanded Replay, any size
const world = buildWorld();
writeFileSync(join(root, "world", "replay.json"), JSON.stringify(world, null, 1));
const small = runReplayChecked(world, { commit });
const body = JSON.stringify(small.replay);
writeFileSync(join(root, "replay", "replay.json"), body);
writeFileSync(join(root, "replay", "replay.js"), `window.REPLAY = ${body};\n`);
fail.push(...small.problems, ...validateReplay(small.replay));
console.log(`main: chapters ${small.replay.chapters.map((c) => `${c.id}=${c.to - c.from + 1}`).join(" ")}; frames ${small.replay.frames.length}; replay.json ${size("replay/replay.json")}, replay.js ${size("replay/replay.js")}`);

// ---- the compact form of the same run, written only if it is proven equivalent
const proofs: string[] = [];
const enc = encodeReplay(small.replay);
if (canon(expandReplay(enc).frames) !== canon(small.replay.frames)) proofs.push("expandReplay(encodeReplay(replay)) differs from replay");
small.replay.frames.forEach((f, i) => {
  const v = project(small.states[i]!);
  for (const k of ["materializations", "graph", "actors", "dags", "specs", "trust", "problems"] as const) if (canon(f[k]) !== canon(v[k])) proofs.push(`frame ${i}: ${k} differs from project(state_${i})`);
});
const tablesOnly = runReplayCompactChecked(world, { commit }).compact;
for (const k of ["tree", "workbench", "agents", "plans", "prototypes", "specs", "trust", "problems", "frames"] as const) if (canon(tablesOnly[k]) !== canon(enc[k])) proofs.push(`compact tables (${k}) differ between the streaming run and the encoding of the expanded Replay`);
const cshape = validateCompact(tablesOnly);
if (proofs.length === 0 && cshape.length === 0) {
  writeFileSync(join(root, "replay", "replay.compact.json"), JSON.stringify(tablesOnly));
  console.log(`main: compact form proven equivalent (encode/expand round trip, frames equal project(state_i), streaming run equals encoding); replay.compact.json ${size("replay/replay.compact.json")}`);
} else console.log(`main: compact form NOT written (${[...proofs, ...cshape].slice(0, 3).join("; ")})`);

// ---- the generated long run
if (process.env["REPLAY_SCALE"] !== "0") {
  const t0 = Date.now();
  const sw = buildScaleWorld();
  writeFileSync(join(root, "world", "replay-scale.json"), JSON.stringify(sw));
  const every = Number(process.env["REPLAY_SCALE_CHECK_EVERY"] ?? 1);
  const big = runReplayCompactChecked(sw, { commit, checkEvery: every });
  const text = JSON.stringify(big.compact);
  writeFileSync(join(root, "replay", "replay-scale.json"), text);
  if (text.length < 40 * 1048576) writeFileSync(join(root, "replay", "replay-scale.js"), `window.REPLAY = ${text};\n`);
  const kids = new Map(big.compact.tree.map((t) => [t.id, t.parent]));
  let depth = 0;
  for (const t of big.compact.tree) { let d = 0; for (let c = kids.get(t.id); c; c = kids.get(c)) d++; depth = Math.max(depth, d); }
  console.log(`scale: frames ${big.compact.frames.length}, tree nodes ${big.compact.tree.length}, actors ${big.compact.agents.length}, depth ${depth}, max frontier ${Math.max(...big.compact.frames.map((f) => f.frontier.length))}, K1-K8 checked on ${big.checked} frames; replay-scale.json ${size("replay/replay-scale.json")}; ${((Date.now() - t0) / 1000).toFixed(0)} s`);
  fail.push(...big.problems.map((p) => `scale: ${p}`), ...validateCompact(big.compact).map((p) => `scale: ${p}`));
}

if (fail.length) {
  console.error(`REPLAY FAILED with ${fail.length} problem(s):\n` + fail.slice(0, 40).join("\n"));
  process.exit(1);
}
console.log("replay ok: every frame passes K1-K8, every verdict matches the script, schema valid");
