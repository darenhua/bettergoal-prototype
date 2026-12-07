// Early differential, informational only (FV04 and FV05 own the real one): the oracle against whatever
// `core/step.ts` is right now, over the honest scripts, the S01 witness, the hostile catalogue and driver runs.
// Run with `npx tsx scripts/fv03-differential.ts [driverSeeds]`. Writes evidence/FV03/early-differential.md.

import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import type { Event, Step } from "../contract/index.js";
import { generateAll, traceOf } from "../sim/hostile.js";
import { runDriver } from "../sim/driver.js";
import { makeRng } from "../sim/prng.js";
import { s01Witness } from "../tests/fixtures/s01-witness.js";
import { type CompareResult, compareWithOracle } from "../tests/oracle/compare.js";

const root = fileURLToPath(new URL("..", import.meta.url));
const driverSeeds = Number(process.argv[2] ?? 300);
const core = await import("../core/step.js").then((m) => m.step as Step, () => undefined);
if (core === undefined) { console.log("core/step.ts does not load; nothing to compare"); process.exit(0); }

const counts: Record<string, number> = {};
let traces = 0, events = 0, diverging = 0;
const groups = new Map<string, { n: number; example: string }>();
const abstained = new Map<string, number>();
const run = (tag: string, evs: readonly Event[]): void => {
  const r: CompareResult = compareWithOracle(core, evs);
  traces++; events += r.events;
  for (const [k, v] of Object.entries(r.counts)) counts[k] = (counts[k] ?? 0) + v;
  for (const x of r.reports) if (x.outcome === "abstained") { const k = `${x.kind}: oracle ${x.predicted}, reducer ${x.observed}`; abstained.set(k, (abstained.get(k) ?? 0) + 1); }
  if (!r.ok) {
    diverging++;
    const f = r.first!;
    const key = `${f.outcome} on ${f.kind}: ${f.detail ?? ""}`.replace(/\[.*$/, "");
    const g = groups.get(key) ?? { n: 0, example: `${tag} at event ${f.index} (${f.id}): ${f.detail}` };
    g.n++;
    groups.set(key, g);
  }
};

for (let seed = 1; seed <= 20; seed++) {
  const { scripts, instances } = generateAll(seed, makeRng(seed));
  for (const s of scripts) run(`script ${s.name} seed ${seed}`, s.events);
  for (const i of instances) run(`seed ${seed} ${i.class} (${i.note})`, traceOf(scripts.find((s) => s.name === i.script)!, i));
}
run("S01 witness", s01Witness as unknown as Event[]);
for (let seed = 1; seed <= driverSeeds; seed++) run(`driver seed ${seed}`, runDriver(core, { seed, hostility: seed % 2 ? 0.4 : 0, hangRate: seed % 3 === 0 ? 0.2 : 0, verifierRejectRate: seed % 4 === 0 ? 0.5 : 0.1 }).events);

const md = [
  "# FV03 early differential: the oracle against `core/step.ts` as it stood at the time of the run",
  "",
  "Informational. FV02 was still changing `core/` when this ran, and the oracle's interpretations of ambiguous contract text are logged in `evidence/defects.md` (rows `D-FV03-nn`). FV04 and FV05 run the real differential; this shows the harness works against a real reducer and where the two first disagree.",
  "",
  `Run: \`npx tsx scripts/fv03-differential.ts ${driverSeeds}\`. ${traces} traces (20 seeds of hostile instances and honest scripts, the S01 witness, ${driverSeeds} driver runs, half of them hostile), ${events} events.`,
  "",
  `Outcomes per event: ${Object.entries(counts).map(([k, v]) => `${k} ${v}`).join(", ")}. Traces that diverged: ${diverging}.`,
  "",
  "## Divergences (grouped by first divergence per trace)",
  "",
  ...(groups.size === 0 ? ["none"] : [...groups].map(([k, g]) => `- ${g.n} trace(s): ${k}. Example: ${g.example}`)),
  "",
  "## Abstentions (the oracle states no verdict the reducer could contradict)",
  "",
  "An abstention is either a reducer `malformed_payload` on an event with nested records (the schema parser is not written, contract §18) or a rejection by a check the oracle brackets as unmodelled.",
  "",
  ...(abstained.size === 0 ? ["none"] : [...abstained].sort((a, b) => b[1] - a[1]).slice(0, 15).map(([k, n]) => `- ${n} x ${k}`)),
  "",
].join("\n");
writeFileSync(join(root, "evidence/FV03/early-differential.md"), md);
console.log(md.split("\n").slice(0, 14).join("\n"));
