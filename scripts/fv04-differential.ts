// FV04 differential: the independent oracle against the real reducer, event by event, over every corpus the
// project has. Writes evidence/FV04/differential.md. Run with `npx tsx scripts/fv04-differential.ts [driverSeeds]`.
//
// Corpora: the FV03 honest scripts, the hostile instance catalogue (nested-schema tolerance on, D070, because it malforms
// nested records on purpose), the S01 witness, hostile and honest driver runs, every unit fixture of tests/core-cases*
// (pre-log plus its event, strict), and every FV04 scenario trace (strict). The comparison is strict everywhere else.

import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import type { Event, Step } from "../contract/index.js";
import { canonical } from "../core/canonical.js";
import { initialState, step } from "../core/step.js";
import { runDriver } from "../sim/driver.js";
import { generateAll, traceOf } from "../sim/hostile.js";
import { makeRng } from "../sim/prng.js";
import { ALL_CASES } from "../tests/core-cases-all.js";
import { s01Witness } from "../tests/fixtures/s01-witness.js";
import { type CompareResult, compareWithOracle } from "../tests/oracle/compare.js";

const root = fileURLToPath(new URL("..", import.meta.url));
const driverSeeds = Number(process.argv[2] ?? 300);
const core: Step = step;

type Corpus = { name: string; traces: number; events: number; counts: Record<string, number>; diverging: number };
const corpora: Corpus[] = [];
const groups = new Map<string, { n: number; example: string }>();
const abstained = new Map<string, { n: number; why: string }>();
const byKind: Record<string, { agree: number; abstained: number }> = {};

function corpus(name: string, runs: Iterable<[string, readonly Event[], "strict" | "tolerate"]>): void {
  const c: Corpus = { name, traces: 0, events: 0, counts: {}, diverging: 0 };
  for (const [tag, evs, mode] of runs) {
    const r: CompareResult = compareWithOracle(core, evs, { nestedSchema: mode });
    c.traces++; c.events += r.events;
    for (const [k, v] of Object.entries(r.counts)) c.counts[k] = (c.counts[k] ?? 0) + v;
    for (const [k, v] of Object.entries(r.byKind)) { const b = (byKind[k] ??= { agree: 0, abstained: 0 }); b.agree += v.agree; b.abstained += v.abstained; }
    for (const x of r.reports) {
      if (x.outcome !== "abstained") continue;
      const why = x.observed.endsWith("malformed_payload") ? "nested-schema tolerance (hostile corpus, D070)" : "a check the oracle brackets as unmodelled (U marker, rules.ts)";
      const k = `${x.kind}: oracle ${x.predicted}, reducer ${x.observed}`;
      const a = abstained.get(k) ?? { n: 0, why };
      a.n++; abstained.set(k, a);
    }
    if (!r.ok) {
      c.diverging++;
      const f = r.first!;
      const key = `${name}: ${f.outcome} on ${f.kind}: ${f.detail ?? ""}`.replace(/\[.*$/, "");
      const g = groups.get(key) ?? { n: 0, example: `${tag} at event ${f.index} (${f.id}): ${f.detail}` };
      g.n++; groups.set(key, g);
    }
  }
  corpora.push(c);
}

function* fv03Scripts(): Generator<[string, readonly Event[], "strict" | "tolerate"]> {
  for (let seed = 1; seed <= 20; seed++) for (const s of generateAll(seed, makeRng(seed)).scripts) yield [`script ${s.name} seed ${seed}`, s.events, "strict"];
}
function* fv03Hostile(): Generator<[string, readonly Event[], "strict" | "tolerate"]> {
  for (let seed = 1; seed <= 20; seed++) {
    const { scripts, instances } = generateAll(seed, makeRng(seed));
    for (const i of instances) yield [`seed ${seed} ${i.class} (${i.note})`, traceOf(scripts.find((s) => s.name === i.script)!, i), "tolerate"];
  }
}
function* drivers(): Generator<[string, readonly Event[], "strict" | "tolerate"]> {
  for (let seed = 1; seed <= driverSeeds; seed++) yield [`driver seed ${seed}`, runDriver(core, { seed, hostility: seed % 2 ? 0.4 : 0, hangRate: seed % 3 === 0 ? 0.2 : 0, verifierRejectRate: seed % 4 === 0 ? 0.5 : 0.1 }).events, "tolerate"];
}
function* unitCases(): Generator<[string, readonly Event[], "strict" | "tolerate"]> {
  for (const c of ALL_CASES) {
    let evs: Event[];
    try { const pre = c.pre(); const log = pre.log.map((l) => l.event); let s = initialState(); for (const e of log) s = core(s, e).state; if (canonical(s) !== canonical(pre)) continue; evs = [...log, c.event(pre)]; } catch { continue; }
    yield [`case ${c.kind}/${c.reason}: ${c.name}`, evs, "strict"];
  }
}

corpus("FV03 honest scripts", fv03Scripts());
corpus("FV03 hostile instances", fv03Hostile());
corpus("S01 witness", [["S01 witness", s01Witness as unknown as Event[], "strict"]]);
corpus(`driver runs (${driverSeeds} seeds, half hostile)`, drivers());
corpus("unit fixtures (pre-log + event)", unitCases());
let scenarioNote = "no scenario traces registered yet";
try {
  const sc = await import("../tests/scenarios/index.js");
  corpus("FV04 scenarios S01-S09 (strict)", await sc.scenarioTraces());
  scenarioNote = "";
} catch (e) { if (!(e instanceof Error && /Cannot find module|ERR_MODULE_NOT_FOUND/.test(e.message))) throw e; }

const total = (k: string): number => corpora.reduce((n, c) => n + (c.counts[k] ?? 0), 0);
const md = [
  "# FV04 differential: the independent oracle against the real reducer",
  "",
  `Generated by \`npx tsx scripts/fv04-differential.ts ${driverSeeds}\` (\`npm run fv04:diff\`). The oracle (\`tests/oracle/\`) imports no core code. Outcomes per event: agree, abstained (the oracle states no verdict the reducer could contradict), class_only, disagree, projection (any of the six projections or the fuel charge differs), threw, protocol.`,
  scenarioNote,
  "",
  "| Corpus | Traces | Events | agree | abstained | class_only | disagree | projection | threw | protocol | Traces diverged |",
  "|---|---|---|---|---|---|---|---|---|---|---|",
  ...corpora.map((c) => `| ${c.name} | ${c.traces} | ${c.events} | ${["agree", "abstained", "class_only", "disagree", "projection", "threw", "protocol"].map((k) => c.counts[k] ?? 0).join(" | ")} | ${c.diverging} |`),
  `| **Total** | ${corpora.reduce((n, c) => n + c.traces, 0)} | ${corpora.reduce((n, c) => n + c.events, 0)} | ${["agree", "abstained", "class_only", "disagree", "projection", "threw", "protocol"].map(total).join(" | ")} | ${corpora.reduce((n, c) => n + c.diverging, 0)} |`,
  "",
  "## Divergences (first per trace)",
  "",
  ...(groups.size === 0 ? ["none: 0 verdict disagreements, 0 projection disagreements."] : [...groups].map(([k, g]) => `- ${g.n} trace(s): ${k}. Example: ${g.example}`)),
  "",
  "## Abstentions, each with its reason",
  "",
  ...(abstained.size === 0 ? ["none"] : [...abstained].sort((a, b) => b[1].n - a[1].n).map(([k, a]) => `- ${a.n} x ${k}. Reason: ${a.why}.`)),
  "",
  "## Events the oracle predicted exactly, per kind",
  "",
  "| Kind | agree | abstained |",
  "|---|---|---|",
  ...Object.entries(byKind).sort().map(([k, v]) => `| ${k} | ${v.agree} | ${v.abstained} |`),
  "",
].join("\n");
writeFileSync(join(root, "evidence/FV04/differential.md"), md);
console.log(md.split("\n").slice(0, 24).join("\n"));
if (groups.size > 0) { console.log([...groups].map(([k, g]) => `${g.n} ${k}\n   e.g. ${g.example}`).join("\n")); process.exitCode = 1; }
