// FV05: stateful property-based testing of the REAL reducer. `npm run fv05:props` runs the full batch across worker processes and writes
// evidence/FV05/{manifest,coverage,failures}.md, seeds.json and failures/*.jsonl. `npm run fv05:props -- --quick` is the small variant verify:quick runs:
// the same property, fewer sequences, no evidence written. Exit 1 while any generated sequence fails (a known, logged failure included).
//   --runs N      sequences in total (default 2400)        --shards K   worker processes (default 8)
//   --seed S      base seed; shard i uses S + i (default 5050)   --hostile P   hostile ops per thousand (default 220)
//   --out DIR     evidence directory (default evidence/FV05)     --quick      60 sequences, one process, nothing written

import { spawn } from "node:child_process";
import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { createHash } from "node:crypto";
import { type Cov, ALL_KINDS, COVERAGE_TAGS, MILESTONE_NAMES, NODE_STATUSES, emptyCov, merge } from "../tests/pbt/coverage.js";
import { MAX_OPS } from "../tests/pbt/gen.js";
import { HOSTILE_IDS, EXTRA_CLASSES } from "../tests/pbt/hostile.js";
import { KNOWN } from "../tests/pbt/known.js";
import { type FailureRecord, runBatch } from "../tests/pbt/run.js";
import { CLASSES } from "../sim/hostile.js";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const argv = process.argv.slice(2);
const flag = (n: string): boolean => argv.includes(`--${n}`);
const val = (n: string, d: string): string => { const i = argv.indexOf(`--${n}`); return i >= 0 ? argv[i + 1]! : d; };

type ShardOut = { seed: number; numRuns: number; hostileRate: number; cov: Cov; failures: readonly FailureRecord[]; failedSequences: number; elapsedMs: number };

// ---------------------------------------------------------------- worker
if (flag("worker")) {
  const r = runBatch({ seed: Number(val("seed", "1")), numRuns: Number(val("runs", "100")), hostileRate: Number(val("hostile", "220")) });
  writeFileSync(val("result", "/dev/stdout"), JSON.stringify({ ...r } satisfies ShardOut));
  process.exit(0);
}

// ---------------------------------------------------------------- parent
const quick = flag("quick");
const runs = quick ? 60 : Number(val("runs", "2400"));
const shards = quick ? 1 : Number(val("shards", "8"));
const base = Number(val("seed", quick ? "7001" : "5050"));
const hostile = Number(val("hostile", "220"));
const out = join(ROOT, val("out", "evidence/FV05"));
const per = Math.ceil(runs / shards);

const tmp = join(ROOT, "node_modules/.cache/fv05");
mkdirSync(tmp, { recursive: true });
const t0 = Date.now();

function runShard(i: number): Promise<ShardOut> {
  const file = join(tmp, `shard-${i}.json`);
  const n = i === shards - 1 ? runs - per * (shards - 1) : per;
  return new Promise((resolve, reject) => {
    const p = spawn(process.execPath, ["--import", "tsx", fileURLToPath(import.meta.url), "--worker", "--seed", String(base + i), "--runs", String(n), "--hostile", String(hostile), "--result", file], { cwd: ROOT, stdio: ["ignore", "inherit", "inherit"] });
    p.on("exit", (code) => { if (code !== 0) reject(new Error(`shard ${i} exited ${code}`)); else { resolve(JSON.parse(readFileSync(file, "utf8")) as ShardOut); rmSync(file); } });
  });
}

const results = quick
  ? [{ ...runBatch({ seed: base, numRuns: runs, hostileRate: hostile }) } as ShardOut]
  : await Promise.all(Array.from({ length: shards }, (_, i) => runShard(i)));
const elapsedMs = Date.now() - t0;

const cov = emptyCov();
for (const r of results) merge(cov, r.cov);
const failuresBySig = new Map<string, FailureRecord & { shards: number[] }>();
for (const [i, r] of results.entries()) for (const f of r.failures) {
  const seen = failuresBySig.get(f.failure.signature);
  if (seen) { failuresBySig.set(f.failure.signature, { ...seen, hits: seen.hits + f.hits, shards: [...seen.shards, i] }); } else failuresBySig.set(f.failure.signature, { ...f, shards: [i] });
}
const failures = [...failuresBySig.values()];
const failedSequences = results.reduce((n, r) => n + r.failedSequences, 0);
const h6 = (sig: string): string => createHash("sha256").update(sig).digest("hex").slice(0, 6);
const fid = (f: FailureRecord): string => {
  const d = KNOWN[f.failure.signature]?.defect;
  if (d === undefined) return `NEW-${h6(f.failure.signature)}`;
  return Object.values(KNOWN).filter((k) => k.defect === d).length > 1 ? `${d}-${h6(f.failure.signature)}` : d;
};

// ---------------------------------------------------------------- rendering
const pct = (a: number, b: number): string => (b === 0 ? "n/a" : `${((100 * a) / b).toFixed(1)}%`);
const table = (head: string[], rows: (string | number)[][]): string => [`| ${head.join(" | ")} |`, `|${head.map((_, i) => (i === 0 ? "---" : "---:")).join("|")}|`, ...rows.map((r) => `| ${r.join(" | ")} |`)].join("\n");
const sorted = (r: Record<string, number>): [string, number][] => Object.entries(r).sort((a, b) => b[1] - a[1]);
const seqPct = (n: number): string => `${n} (${pct(n, cov.sequences)})`;

function manifest(): string {
  const o = cov.oracle;
  const lines = [
    "# FV05 run manifest",
    "",
    `Generated by \`npm run fv05:props\` (\`scripts/fv05-props.ts\`). Counts are reproducible from the seeds; only the elapsed line depends on the machine.`,
    "",
    "## Run",
    "",
    table(["Item", "Value"], [
      ["Property", "after every event I01-I13 state predicates, transition predicates and the own-subject rule hold; the independent oracle agrees on verdict, exact reason, fuel and the five projections (pending effects included); replay of the same events, of the state's own log and of the events parsed back from canonical JSON hashes equal to the final state"],
      ["Generator", "`tests/pbt/gen.ts` (fast-check 4.11 `planArb`, interpreted against the live reducer), moves `tests/pbt/moves.ts`, hostile mutators `tests/pbt/hostile.ts`"],
      ["Sequences generated", cov.sequences + failedSequences],
      ["Sequences that passed every check", cov.sequences],
      ["Sequences that failed", failedSequences],
      ["Events processed (passing sequences)", cov.events],
      ["Max sequence length", `${cov.maxLength} events (plans are at most ${MAX_OPS} ops, plus the seed, a prelude event, up to a few multi-event hostile exchanges and two post-halt probes)`],
      ["Hostile ops per thousand", hostile],
      ["Shards", `${shards} worker process(es), ${per} sequences each`],
      ["Seeds", results.map((r) => r.seed).join(", ")],
      ["Elapsed", `${(elapsedMs / 1000).toFixed(0)} s wall clock`],
      ["Reduced budget", runs >= 2000 ? "no: at or above the 2,000-sequence target" : `YES: ${runs} sequences, below the 2,000 target`],
    ]),
    "",
    "Reproduce one sequence: `fc.check(fc.property(planArb, ...), { seed, path })` with a shard seed above and a run index (`path`), or replay the saved `failures/*.jsonl` event lists with `tests/pbt/regress.test.ts`.",
    "",
    "## Oracle agreement",
    "",
    table(["Sequences compared", "Events compared", "Agree (verdict, exact reason, fuel, projections)", "Abstained", "Class only", "Disagree", "Projection differences"], [[o.sequences, o.events, o.agree, o.abstained, o.classOnly, o.disagree, o.projection]]),
    "",
    `Mode: strict nested schema (an unpredicted \`malformed_payload\` is a disagreement). "Agree" counts events whose projections also matched after the event. Effects are compared as the pending-effect set in the control projection after every event.`,
    "",
    "## Failures",
    "",
    failures.length === 0 ? "None: every generated sequence passed every check." : table(["ID", "Signature", "Invariant", "Sequences hit", "Shrunk", "Status"], failures.map((f) => {
      const k = KNOWN[f.failure.signature];
      return [`\`${fid(f)}\``, `\`${f.failure.signature}\``, f.failure.invariant, f.hits, `${f.originalEvents} -> ${f.events.length} events (${f.shrinks} fast-check shrinks)`, k ? `${k.status} (${k.rootCause}); ${k.note}` : "NEW, not yet logged"];
    })),
    "",
    failures.length === 0 ? "" : "Per failure: seed, run index, shrunk Plan, minimal event list and state diff are in `failures.md` and `failures/`.",
  ];
  return lines.join("\n") + "\n";
}

function coverageMd(): string {
  const kinds = ALL_KINDS.map((k) => { const r = cov.byKind[k]; return r ? [`\`${k}\``, r.total, r.accepted, r.rejected, r.duplicate, pct(r.accepted, r.total)] : [`\`${k}\``, 0, 0, 0, 0, "n/a"]; });
  const hostileRows = HOSTILE_IDS.map((id) => {
    const h = cov.hostileClasses[id];
    const src = (CLASSES as readonly { id: string; source: string }[]).find((c) => c.id === id)?.source ?? (EXTRA_CLASSES as readonly { id: string; source: string }[]).find((c) => c.id === id)?.source ?? "";
    if (!h) return [`\`${id}\``, src, 0, 0, 0, 0, "-"];
    return [`\`${id}\``, src, h.total, h.accepted, h.rejected, h.duplicate, sorted(h.reasons).slice(0, 4).map(([k, v]) => `${k} ${v}`).join(", ") || "-"];
  });
  const depth = Object.entries(cov.agentDepth).sort((a, b) => Number(a[0]) - Number(b[0])).map(([d, n]) => [d, seqPct(n)]);
  const ddepth = Object.entries(cov.dagDepth).sort((a, b) => Number(a[0]) - Number(b[0])).map(([d, n]) => [d, seqPct(n)]);
  const zeroHostile = HOSTILE_IDS.filter((id) => (cov.hostileClasses[id]?.total ?? 0) === 0);
  const unreached = NODE_STATUSES.filter((s) => (cov.nodeStatusSeqs[s] ?? 0) === 0);
  const lines = [
    "# FV05 coverage histograms",
    "",
    `Over ${cov.sequences} passing sequences and ${cov.events} events (\`npm run fv05:props\`). "Sequences" columns count sequences that reached the item at least once; "events" columns count post-event states or events.`,
    "",
    "## Accepted and rejected",
    "",
    table(["Origin", "Events", "Accepted", "Rejected", "Duplicate", "Accepted share"], [
      ["all", cov.honest.total + cov.hostile.total, cov.honest.accepted + cov.hostile.accepted, cov.honest.rejected + cov.hostile.rejected, cov.honest.duplicate + cov.hostile.duplicate, pct(cov.honest.accepted + cov.hostile.accepted, cov.honest.total + cov.hostile.total)],
      ["honest moves", cov.honest.total, cov.honest.accepted, cov.honest.rejected, cov.honest.duplicate, pct(cov.honest.accepted, cov.honest.total)],
      ["hostile injections", cov.hostile.total, cov.hostile.accepted, cov.hostile.rejected, cov.hostile.duplicate, pct(cov.hostile.accepted, cov.hostile.total)],
    ]),
    "",
    "Honest moves are the biased valid prefix: most are accepted, and the rejections they do get are real preconditions (an aggregate that is not ready, a moved head, a retry bound), not malformed input. Hostile injections are mostly rejected by design, and the share the written contract accepts is the hostile classes it does not forbid.",
    "",
    "## Event kinds",
    "",
    table(["Kind", "Events", "Accepted", "Rejected", "Duplicate", "Accepted share"], kinds),
    "",
    "## Rejection reasons",
    "",
    table(["Reason", "All", "Honest moves", "Hostile injections"], sorted(cov.reasons).map(([k, v]) => [`\`${k}\``, v, cov.reasonsHonest[k] ?? 0, cov.reasonsHostile[k] ?? 0])),
    "",
    "## Node states (parent R6 statuses, over every DAG revision)",
    "",
    table(["Status", "Sequences that reached it", "Post-event states containing it"], NODE_STATUSES.map((s) => [s, seqPct(cov.nodeStatusSeqs[s] ?? 0), cov.nodeStatusEvents[s] ?? 0])),
    "",
    unreached.length === 0 ? "Every node status is reached." : `Never reached: ${unreached.join(", ")}.`,
    "",
    "## Coverage tags (sub-spec §7, defined in `tests/scenarios/coverage.ts`)",
    "",
    table(["Tag", "Sequences that reached it"], COVERAGE_TAGS.map((t) => [t, seqPct(cov.tagSeqs[t] ?? 0)])),
    "",
    "## Nesting depth",
    "",
    "Deepest actor-tree level reached in a sequence (root orchestrator = 0, an executor or child orchestrator under it = 1, an executor under a child orchestrator = 2):",
    "",
    table(["Actor depth", "Sequences"], depth),
    "",
    "Deepest delegation chain of DAGs (root DAG = 0):",
    "",
    table(["DAG depth", "Sequences"], ddepth),
    "",
    `Largest run: ${cov.maxAgents} actors, ${cov.maxDagRevisions} revisions of one DAG, ${cov.maxWorkspaceVersions} versions of one workspace, ${cov.maxAttempts} attempts, ${cov.maxJudgments} judgments.`,
    "",
    "## Milestones (sequences that reached each)",
    "",
    table(["Milestone", "Sequences"], MILESTONE_NAMES.map((m) => [m, seqPct(cov.milestones[m] ?? 0)])),
    "",
    "## Sequence length (events per sequence)",
    "",
    table(["Events", "Sequences"], Object.entries(cov.lengthBuckets).sort((a, b) => Number(a[0].split("-")[0]) - Number(b[0].split("-")[0])).map(([k, v]) => [k, v])),
    "",
    "## How sequences ended",
    "",
    table(["End", "Sequences"], sorted(cov.halts).map(([k, v]) => [k, seqPct(v)])),
    "",
    "## Honest moves generated",
    "",
    table(["Move", "Events"], sorted(cov.moves).map(([k, v]) => [`\`${k}\``, v])),
    "",
    "## Hostile classes (every class of `sim/hostile.ts`, then the classes the G1 round-2 review asked for)",
    "",
    table(["Class", "Source", "Injected events", "Accepted", "Rejected", "Duplicate", "Top rejection reasons"], hostileRows),
    "",
    zeroHostile.length === 0 ? "No hostile class has zero generated events." : `Classes with zero generated events: ${zeroHostile.map((z) => `\`${z}\``).join(", ")}.`,
    "",
    "Hostile outcomes are never asserted to be rejections: `misclassified_failure`, `contradictory`, `stale_epoch` (a return under an old epoch) and similar classes are accepted by the written contract and bite later, which is what the invariants and the oracle then check.",
  ];
  return lines.join("\n") + "\n";
}

function failuresMd(): string {
  const lines = ["# FV05 failures", "", failures.length === 0 ? "No failures: every generated sequence passed every check." : `${failures.length} distinct failure signature(s) over ${failedSequences} failing sequence(s). Each is shrunk by fast-check (seed and path below) and then delta-minimized.`, ""];
  for (const f of failures) {
    const k = KNOWN[f.failure.signature];
    const id = fid(f);
    lines.push(`## ${id}: \`${f.failure.signature}\``, "",
      table(["Field", "Value"], [
        ["Invariant", f.failure.invariant], ["Clause / outcome", f.failure.clause], ["Failing event", `#${f.failure.index} \`${f.failure.kind}\` (\`${f.failure.eventId}\`)`],
        ["Seed and path", `seed ${f.seed}, run ${f.path}, shrunk path \`${f.shrunkPath}\` (${f.shrinks} shrinks)`], ["Sequences hit", f.hits],
        ["Events", `${f.originalEvents} generated, ${f.events.length} after minimization (\`failures/${id}.jsonl\`)`],
        ["Root cause", k ? k.rootCause : "not yet classified"], ["Status", k ? `${k.status}: ${k.note}` : "NEW"],
      ]), "", "State diff / detail:", "", "```", f.failure.detail, "```", "");
  }
  return lines.join("\n") + "\n";
}

if (!quick) {
  mkdirSync(join(out, "failures"), { recursive: true });
  writeFileSync(join(out, "manifest.md"), manifest());
  writeFileSync(join(out, "coverage.md"), coverageMd());
  writeFileSync(join(out, "failures.md"), failuresMd());
  writeFileSync(join(out, "seeds.json"), JSON.stringify({ runs, shards, perShard: per, hostilePerThousand: hostile, seeds: results.map((r) => ({ seed: r.seed, numRuns: r.numRuns })), maxOps: MAX_OPS }, null, 2) + "\n");
  for (const f of failures) writeFileSync(join(out, "failures", `${fid(f)}.jsonl`), f.events.map((e) => JSON.stringify(e)).join("\n") + "\n");
  for (const f of failures) writeFileSync(join(out, "failures", `${fid(f)}.plan.json`), JSON.stringify({ seed: f.seed, path: f.path, shrunkPath: f.shrunkPath, plan: f.plan, failure: { ...f.failure } }, null, 2) + "\n");
}

const o = cov.oracle;
console.log(`FV05 ${quick ? "quick" : "full"}: ${cov.sequences + failedSequences} sequences (${cov.sequences} passed), ${cov.events} events, max length ${cov.maxLength}, ${(elapsedMs / 1000).toFixed(0)} s`);
console.log(`oracle: ${o.agree}/${o.events} events agree, ${o.abstained} abstained, ${o.classOnly} class-only, ${o.disagree} disagree, ${o.projection} projection differences`);
console.log(`accepted share: honest ${pct(cov.honest.accepted, cov.honest.total)}, hostile ${pct(cov.hostile.accepted, cov.hostile.total)}; hostile classes with no event: ${HOSTILE_IDS.filter((id) => (cov.hostileClasses[id]?.total ?? 0) === 0).length}`);
if (!quick) console.log(`evidence written to ${relative(process.cwd(), out) || "."}`);
for (const f of failures) {
  const k = KNOWN[f.failure.signature];
  console.log(`FAILURE ${fid(f)} ${f.failure.signature}: ${f.failure.detail.slice(0, 300)}${k ? `  [known ${k.defect}, ${k.status}]` : "  [NEW]"}`);
}
void dirname;
process.exit(failures.length === 0 && failedSequences === 0 ? 0 : 1);
