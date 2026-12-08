// FV06: run TLC on formal/tla. Three kinds of run, each writing its output under evidence/FV06/tlc/:
//   check    the faithful model (Disabled = {}) under each config: every invariant and action property must hold.
//   witness  one run per reachability witness (formal/tla/Witnesses.tla): TLC MUST violate W_x (exit 12) and dump a trace.
//            A witness that holds (exit 0) is VACUOUS and fails this script.
//   mutant   one guard disabled (the model's mirror of makeStep(new Set([guard]))): TLC MUST violate the named invariant.
// Traces go to evidence/FV06/traces/ with manifest.json for scripts/fv06-replay.ts.
//
//   walk     random 25-step behaviours (TLC -simulate, fixed seeds) for the replay.
//   finding  the faithful model under a config that exhibits a logged defect: TLC MUST violate the invariant (exit 12).
// Usage: npm run fv06:tlc [-- check|witness|walk|mutant|finding ...]   (default: all)
import { execFile } from "node:child_process";
import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { promisify } from "node:util";

const run = promisify(execFile);
const TLA = "formal/tla";
const OUT = "evidence/FV06/tlc";
const TRACES = "evidence/FV06/traces";
const META = process.env.FV06_META ?? join(process.env.TMPDIR ?? "/tmp", "fv06-tlc-meta");
// Runs that dump a trace use one TLC worker, so the reported shortest path (and the random walk under a seed) is reproducible.
const PAR = Number(process.env.FV06_PAR ?? 6);

type Config = { spawnable: string[]; steer: string[]; features: string[]; reviewOrch?: true };
const CONFIGS: Record<string, Config> = {
  race: { spawnable: ["a1", "a2", "b1"], steer: ["a1"], features: ["reject", "revoke", "halt"] },
  deleg: { spawnable: ["o2", "c1", "rv"], steer: ["c1"], features: ["cancel", "fail", "revoke", "halt"] },
  retry: { spawnable: ["a1", "a2", "a3"], steer: [], features: ["fail"] },
  rebase: { spawnable: ["a1", "b1", "b2"], steer: [], features: [] },
};
/** Findings: configs where the FAITHFUL model is expected to violate an invariant because the reducer does (evidence/defects.md). */
const FINDINGS: { name: string; config: Config; invariant: string; clause: string; defect: string }[] = [
  { name: "finding-review-orchestrator", config: { spawnable: ["o2", "c1"], steer: [], features: [], reviewOrch: true }, invariant: "I09_7", clause: "I09.7", defect: "D-FV06-1" },
];

/**
 * Witnesses known to be unreachable in this world, with the reason. They still run; the script fails if one becomes reachable
 * (the world changed) or if any other witness is vacuous.
 */
const EXPECTED_VACUOUS: Record<string, string> = {};
const WITNESSES: [string, string][] = [
  ["rebase", "W_RebasedIntegrated"], ["race", "W_OtherAttemptIntegrated"], ["race", "W_DependentIntegrated"], ["race", "W_RevocationCascade"], ["race", "W_Rejected"],
  ["race", "W_Observation"], ["race", "W_SteeredIntegrated"], ["race", "W_RetryLimit"], ["race", "W_HaltRootAccepted"],
  ["deleg", "W_DelegatedAccepted"], ["deleg", "W_RevokeDelegated"], ["deleg", "W_BothWaiting"], ["deleg", "W_SlotsFull"],
  ["deleg", "W_NestedRefund"], ["deleg", "W_ReserveDrained"], ["deleg", "W_CancelledReturn"], ["deleg", "W_HaltBudgetExhausted"],
];

const WALK_SEEDS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];

/** guard (contract/guards.ts) -> the TLA invariant that must break, the reducer clause expected, and the config. */
const MUTANTS: { guard: string; config: string; invariant: string; clause: string; property?: true; name?: string }[] = [
  { guard: "attempt-judged", config: "race", invariant: "I10_6", clause: "I10.6" },
  { guard: "attempt-judged", config: "rebase", invariant: "I10_6", clause: "I10.6", name: "mutant-attempt-judged-rebase" },
  { guard: "integration-base", config: "race", invariant: "I10_1_2", clause: "I10.1" },
  { guard: "settle-once", config: "race", invariant: "I09_2", clause: "I09.2" },
  { guard: "budget-escrow", config: "deleg", invariant: "I09_6", clause: "I09.6" },
  { guard: "slot-release", config: "race", invariant: "I12_1", clause: "I12.1" },
  { guard: "veto", config: "race", invariant: "I04_3", clause: "I04.3" },
  { guard: "stale-commit-recheck", config: "race", invariant: "I06_1", clause: "I06.1" },
  { guard: "child-integration", config: "deleg", invariant: "I12_2", clause: "I12.2" },
  { guard: "invalidation", config: "race", invariant: "I06_2", clause: "I06.2" },
  { guard: "retry-bound", config: "retry", invariant: "I11_2", clause: "I11.2" },
  { guard: "epoch-check", config: "race", invariant: "I06_T1", clause: "I06.T1", property: true },
  { guard: "honest-halt", config: "race", invariant: "I11_7", clause: "I11.7" },
];

const set = (xs: string[]) => `{${xs.map((x) => `"${x}"`).join(", ")}}`;
function cfg(c: Config, disabled: string[], checks: string[]): string {
  return [
    "CONSTANTS", `  Spawnable = ${set(c.spawnable)}`, `  Disabled = ${set(disabled)}`, `  SteerTargets = ${set(c.steer)}`, `  Features = ${set(c.features)}`, `  ReviewOrch = ${c.reviewOrch ? "TRUE" : "FALSE"}`,
    "SPECIFICATION Spec", "VIEW view", ...checks, "CHECK_DEADLOCK FALSE", "",
  ].join("\n");
}

type Result = { name: string; exit: number; distinct?: number; generated?: number; depth?: number; seconds?: number; violated?: string };
async function tlc(name: string, module: string, config: string, trace?: string, extra: string[] = []): Promise<Result> {
  const cfgPath = join(OUT, "cfg", `${name}.cfg`);
  writeFileSync(cfgPath, config);
  const meta = join(META, name);
  rmSync(meta, { recursive: true, force: true });
  const args = ["-cp", "/opt/tla/tla2tools.jar", "tlc2.TLC", "-workers", trace ? "1" : String(Math.max(1, Math.floor(8 / PAR))), "-config", `../../${cfgPath}`, "-metadir", meta, "-noGenerateSpecTE",
    ...(trace ? ["-dumpTrace", "json", `../../${trace}`] : []), ...extra, module];
  const t0 = Date.now();
  let stdout = "", exit = 0;
  try { ({ stdout } = await run("java", ["-XX:+UseParallelGC", ...args], { cwd: TLA, maxBuffer: 1 << 28 })); }
  catch (e) { const x = e as { stdout?: string; code?: number }; stdout = x.stdout ?? ""; exit = x.code ?? 1; }
  const seconds = Math.round((Date.now() - t0) / 1000);
  const kept = stdout.split("\n").filter((l) => !/^(Parsing file|Semantic processing|Progress\()/.test(l)).join("\n");
  writeFileSync(join(OUT, `${name}.out`), kept);
  const num = (re: RegExp) => { const m = re.exec(stdout); return m ? Number(m[1]!.replace(/,/g, "")) : undefined; };
  const violated = /(Invariant|Action property|Temporal properties) (\S+)? ?(?:is )?violated/.exec(stdout)?.[0];
  return {
    name, exit, seconds,
    ...(num(/([\d,]+) states generated, [\d,]+ distinct/) !== undefined ? { generated: num(/([\d,]+) states generated, [\d,]+ distinct/)! } : {}),
    ...(num(/states generated, ([\d,]+) distinct/) !== undefined ? { distinct: num(/states generated, ([\d,]+) distinct/)! } : {}),
    ...(num(/depth of the complete state graph search is (\d+)/) !== undefined ? { depth: num(/depth of the complete state graph search is (\d+)/)! } : {}),
    ...(violated ? { violated } : {}),
  };
}

async function pool<T>(jobs: (() => Promise<T>)[]): Promise<T[]> {
  const out: T[] = new Array(jobs.length);
  let i = 0;
  await Promise.all(Array.from({ length: PAR }, async () => { while (i < jobs.length) { const k = i++; out[k] = await jobs[k]!(); } }));
  return out;
}

async function main() {
  const want = new Set(process.argv.slice(2).length > 0 ? process.argv.slice(2) : ["check", "witness", "walk", "mutant", "finding"]);
  mkdirSync(join(OUT, "cfg"), { recursive: true });
  mkdirSync(TRACES, { recursive: true });
  let ok = true;
  const summary: Record<string, unknown> = {};
  if (want.has("check")) {
    const checks = ["INVARIANT Safety", "INVARIANT NotStuck", "PROPERTY I06_T1", "PROPERTY I09_T1", "PROPERTY I11_T2"];
    const rs = await pool(Object.entries(CONFIGS).map(([n, c]) => () => tlc(`check-${n}`, "Reducer.tla", cfg(c, [], checks))));
    for (const r of rs) {
      const pass = r.exit === 0;
      ok &&= pass;
      console.log(`${pass ? "PASS" : "FAIL"} ${r.name}: exit ${r.exit}, ${r.distinct} distinct / ${r.generated} generated, diameter ${r.depth}, ${r.seconds}s${r.violated ? `, ${r.violated}` : ""}`);
    }
    summary["check"] = rs;
  }
  const manifest: object[] = [];
  const prior = (() => { try { return JSON.parse(readFileSync(join(TRACES, "manifest.json"), "utf8")) as { kind: string }[]; } catch { return []; } })();
  if (want.has("witness")) {
    const rs = await pool(WITNESSES.map(([c, w]) => () => tlc(w, "Witnesses.tla", cfg(CONFIGS[c]!, [], [`INVARIANT ${w}`]), join(TRACES, `${w}.json`))));
    rs.forEach((r, k) => {
      const reached = r.exit === 12;
      const why = EXPECTED_VACUOUS[r.name];
      ok &&= why === undefined ? reached : r.exit === 0;
      console.log(`${reached ? "REACHED" : r.exit === 0 ? "VACUOUS" : "ERROR  "} ${r.name} (${WITNESSES[k]![0]}): exit ${r.exit}, ${r.distinct} distinct, ${r.seconds}s${why ? ` [expected unreachable: ${why}]` : ""}`);
      if (reached) manifest.push({ name: r.name, kind: "witness", config: WITNESSES[k]![0], file: `${r.name}.json`, disabled: [] });
    });
    summary["witness"] = rs;
  } else manifest.push(...prior.filter((e) => e.kind === "witness" && !(e as { name?: string }).name?.startsWith("walk-")));
  if (want.has("mutant")) {
    const rs = await pool(MUTANTS.map((m) => () => tlc(m.name ?? `mutant-${m.guard}`, "Reducer.tla", cfg(CONFIGS[m.config]!, [m.guard], [`${m.property ? "PROPERTY" : "INVARIANT"} ${m.invariant}`]),
      join(TRACES, `${m.name ?? `mutant-${m.guard}`}.json`))));
    rs.forEach((r, k) => {
      const m = MUTANTS[k]!;
      const caught = r.exit === 12 || r.exit === 13;
      ok &&= caught;
      console.log(`${caught ? "CAUGHT " : "MISSED "} ${r.name}: ${m.invariant} ${caught ? "violated" : `held (exit ${r.exit})`}, ${r.distinct} distinct, ${r.seconds}s`);
      if (caught) manifest.push({ name: r.name, kind: "mutant", config: m.config, file: `${r.name}.json`, disabled: [m.guard], invariant: m.invariant, clause: m.clause });
    });
    summary["mutant"] = rs;
  } else manifest.push(...prior.filter((e) => e.kind === "mutant"));
  if (want.has("walk")) {
    // Random walks: TLC simulation with W_Deep (breaks at depth 25) under fixed seeds, so the replay also covers long, arbitrary
    // interleavings rather than only the shortest path to each witness.
    const walks = Object.keys(CONFIGS).filter((c) => c !== "retry").flatMap((c) => WALK_SEEDS.map((seed) => [c, seed] as const));
    const rs = await pool(walks.map(([c, seed]) => () => tlc(`walk-${c}-${seed}`, "Witnesses.tla", cfg(CONFIGS[c]!, [], ["INVARIANT W_Deep"]), join(TRACES, `walk-${c}-${seed}.json`),
      ["-simulate", "num=100000", "-depth", "60", "-seed", String(seed)])));
    rs.forEach((r, k) => {
      const got = r.exit === 12;
      ok &&= got;
      console.log(`${got ? "WALKED " : "NO WALK"} ${r.name}: exit ${r.exit}, ${r.seconds}s`);
      if (got) manifest.push({ name: r.name, kind: "witness", config: walks[k]![0], file: `${r.name}.json`, disabled: [] });
    });
    summary["walk"] = rs;
  } else manifest.push(...prior.filter((e) => (e as { name?: string }).name?.startsWith("walk-")));
  if (want.has("finding")) {
    const rs = await pool(FINDINGS.map((f) => () => tlc(f.name, "Reducer.tla", cfg(f.config, [], [`INVARIANT ${f.invariant}`]), join(TRACES, `${f.name}.json`))));
    rs.forEach((r, k) => {
      const f = FINDINGS[k]!;
      const shown = r.exit === 12;
      ok &&= shown;
      console.log(`${shown ? "FOUND  " : "GONE   "} ${r.name}: faithful model ${shown ? "violates" : "satisfies"} ${f.invariant} (${f.defect}), ${r.distinct} distinct, ${r.seconds}s`);
      if (shown) manifest.push({ name: r.name, kind: "finding", config: "resorch", file: `${f.name}.json`, disabled: [], invariant: f.invariant, clause: f.clause });
    });
    summary["finding"] = rs;
  } else manifest.push(...prior.filter((e) => e.kind === "finding"));
  writeFileSync(join(TRACES, "manifest.json"), `${JSON.stringify(manifest, null, 2)}\n`);
  const old = (() => { try { return JSON.parse(readFileSync(join(OUT, "summary.json"), "utf8")) as Record<string, unknown>; } catch { return {}; } })();
  writeFileSync(join(OUT, "summary.json"), `${JSON.stringify({ ...old, ...summary }, null, 2)}\n`);
  console.log(ok ? "fv06:tlc OK" : "fv06:tlc FAILED");
  process.exit(ok ? 0 : 1);
}

void main();
