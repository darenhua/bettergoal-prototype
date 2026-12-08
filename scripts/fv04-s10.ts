// S10 Replay and scale. Three claims, each measured:
//   1. Replay determinism: the same event log folds to the same canonical state hash, however it is folded.
//   2. Restart: the log alone rebuilds the state (prefix hash equality), and the shell resumes the effect tokens that state still holds.
//   3. Scale: a 1,000+ logical-frame run on the real reducer with bounded runnable slots (tests/scenarios/stress.ts).
// This is synthetic logical scale, not model throughput, and the restart is a log fold (A8): no claim about crash durability.

import type { Event, State } from "../contract/index.js";
import { canonical } from "../core/canonical.js";
import { fold, parseEvents, serializeEvents, stateHash, step, makeStep, initialState } from "../core/step.js";
import { runDriver } from "../sim/driver.js";
import { stepViolations } from "../tests/core-harness.js";
import { compareWithOracle } from "../tests/oracle/compare.js";
import { runScenario } from "../tests/scenarios/dsl.js";
import { loadScenarios } from "../tests/scenarios/index.js";

const h16 = (s: State): string => stateHash(s).slice(0, 16);

export type S10 = {
  ok: boolean;
  replay: { name: string; events: number; hash: string; ok: boolean }[];
  cuts: { name: string; cuts: number; ok: boolean }[];
  driver: { seed: number; crashAt: number; hashOk: boolean; tokens: number; tokensLeft: string[]; resumedEvents: number; halt: string; stalled: boolean; violations: number; oracle: string; ok: boolean }[];
  stress: { frames: number; orchestrators: number; executors: number; maxDepth: number; peakRunnable: number; slots: number; peakWaiting: number; peakQueued: number; events: number; rejected: number; endReason: string; elapsedMs: number; msPerEvent: number; violations: number; oracle: string; cadence: string; hashOk: boolean; cutsOk: boolean; senders: Record<string, number>; dags: number; fuelUsed: number; spent: number; ok: boolean; error?: string; raw?: unknown };
  traceFiles: Record<string, string>;
};

function replayAndCuts(name: string, events: readonly Event[], final: State, allCuts: boolean | number[], into: S10): void {
  const a = fold(events), b = fold(events), c = fold(parseEvents(serializeEvents(events)) ?? [], makeStep(new Set()));
  const ok = stateHash(a) === stateHash(b) && stateHash(a) === stateHash(final) && stateHash(a) === stateHash(c) && canonical(a) === canonical(final);
  into.replay.push({ name, events: events.length, hash: h16(a), ok });
  // restart cuts: fold the prefix, check it equals the state the uninterrupted run held, then continue from the folded state
  const cuts = allCuts === true ? events.map((_, i) => i + 1).slice(0, -1) : allCuts === false ? [] : allCuts;
  if (cuts.length === 0) return;
  let s = initialState();
  const held = new Map<number, string>();
  events.forEach((e, i) => { s = step(s, e).state; if (cuts.includes(i + 1)) held.set(i + 1, stateHash(s)); });
  let cutOk = true;
  for (const k of cuts) {
    const p = fold(events.slice(0, k));
    if (stateHash(p) !== held.get(k)) cutOk = false;
    if (stateHash(fold(events.slice(k), step, p)) !== stateHash(final)) cutOk = false;
  }
  into.cuts.push({ name, cuts: cuts.length, ok: cutOk });
}

export async function runS10(opts: { full: boolean }): Promise<S10> {
  const rep: S10 = { ok: true, replay: [], cuts: [], driver: [], stress: { frames: 0, orchestrators: 0, executors: 0, maxDepth: 0, peakRunnable: 0, slots: 0, peakWaiting: 0, peakQueued: 0, events: 0, rejected: 0, endReason: "not run", elapsedMs: 0, msPerEvent: 0, violations: 0, oracle: "not run", cadence: "", hashOk: false, cutsOk: false, senders: {}, dags: 0, fuelUsed: 0, spent: 0, ok: false }, traceFiles: {} };

  // 1 and 2a: every scenario trace replays to one hash; every cut point of every trace restarts to the same final hash
  const { defs } = await loadScenarios();
  for (const def of defs) {
    const res = runScenario(def, { check: "none" });
    replayAndCuts(`${def.id}${def.variant ?? ""}`, res.events, res.final, true, rep);
  }

  // 2b: a driver run is "killed" after N events; the log alone rebuilds the state and the shell resumes its pending tokens
  const plan: [number, number][] = [];
  for (const seed of [3, 5, 7, 9, 11, 13]) {
    const natural = runDriver(step, { seed, maxEvents: 1200 }).events.length;
    for (const f of [0.3, 0.55, 0.8]) plan.push([seed, Math.max(2, Math.floor(natural * f))]);
  }
  for (const [seed, crashAt] of plan) {
    const first = runDriver(step, { seed, maxEvents: crashAt, crash: true });
    const folded = fold(first.events);
    const hashOk = stateHash(folded) === stateHash(first.final);
    // the shell answers every token kind except `requestReview` (an orchestrator's own turn answers that with `raiseQuestion`) and `halted` (never leaves)
    const resumable = (x: { kind: string }): boolean => x.kind !== "requestReview" && x.kind !== "halted";
    const tokens = folded.pendingEffects.filter(resumable);
    const resumed = runDriver(step, { seed: seed + 9001, initial: folded, namespace: "r", maxEvents: 1200 });
    const all = [...first.events, ...resumed.events];
    let s = initialState(), violations = 0;
    for (const e of all) { const r = step(s, e); violations += stepViolations(s, e, r).length; s = r.state; }
    const cmp = compareWithOracle(step, all, { nestedSchema: "strict" });
    const left = resumed.final.pendingEffects.filter((x) => tokens.some((t) => t.id === x.id)).map((x) => `${x.kind}:${x.id}`);
    const ok = hashOk && violations === 0 && cmp.ok && resumed.final.halt !== undefined && left.length === 0;
    rep.driver.push({ seed, crashAt, hashOk, tokens: tokens.length, tokensLeft: left, resumedEvents: resumed.events.length, halt: resumed.final.halt ?? "none", stalled: resumed.stalled, violations, oracle: cmp.ok ? `agree ${cmp.counts.agree}/${cmp.events}` : `DIVERGES ${JSON.stringify(cmp.first)}`, ok });
  }

  // 3: the scale run
  try {
    const mod = await import("../tests/scenarios/stress.js");
    const r = mod.runStress(mod.stressOptions(opts.full ? 1000 : 120));
    const q = r.report;
    const a = fold(r.events);
    const hashOk = stateHash(a) === stateHash(r.final);
    // restart cuts at a few depths into the log
    const n = r.events.length;
    const picks = [Math.floor(n * 0.1), Math.floor(n * 0.5), Math.floor(n * 0.9)];
    let cutsOk = true;
    let held = initialState();
    const want = new Map<number, string>();
    r.events.forEach((e, i) => { held = step(held, e).state; if (picks.includes(i + 1)) want.set(i + 1, stateHash(held)); });
    for (const k of picks) {
      const p = fold(r.events.slice(0, k));
      if (stateHash(p) !== want.get(k) || stateHash(fold(r.events.slice(k), step, p)) !== stateHash(r.final)) cutsOk = false;
    }
    const orc = q.oracle;
    const violations = q.clauses.violations.length;
    const oracleText = orc.run ? `${orc.ok ? "agrees" : "DIVERGES"} on ${orc.eventsCompared} events (${orc.compared})${orc.counts ? `; ${JSON.stringify(orc.counts)}` : ""}` : "not run";
    // the slot bound limits work only if every agent event comes from a running actor (contract §8.1 rule 7 requires it since v3.4, D095; this measures it from the log)
    const senders: Record<string, number> = {};
    let walk = initialState();
    for (const e of r.events) { if (e.actor.kind === "agent") { const k = walk.agents[e.actor.agent]?.status ?? "unknown"; senders[k] = (senders[k] ?? 0) + 1; } walk = step(walk, e).state; }
    rep.stress = {
      frames: q.frames, orchestrators: q.orchestrators, executors: q.executors, maxDepth: q.maxDelegationDepth, peakRunnable: q.peakRunnable, slots: q.slotCapacity, peakWaiting: q.peakWaiting, peakQueued: q.peakQueued,
      events: q.events, rejected: q.rejected, endReason: String(q.endReason), elapsedMs: q.elapsedMs, msPerEvent: q.msPerEvent, violations,
      oracle: oracleText, cadence: `${q.clauses.cadence}: ${q.clauses.stateChecks} state-clause checks and ${q.clauses.transitionChecks} transition-clause checks over ${q.events} events, final state checked in full: ${q.clauses.finalStateChecked}`,
      hashOk, cutsOk, senders, dags: q.dagsCreated, fuelUsed: q.fuelUsed, spent: q.computeSpent, raw: q,
      ok: hashOk && cutsOk && violations === 0 && q.peakRunnable <= q.slotCapacity && (opts.full ? q.frames >= 1000 : q.frames >= 100) && q.rejected === 0 && orc.ok === true && q.findings.length === 0 && Object.keys(senders).every((k) => k === "running"),
    };
    rep.traceFiles["S10-stress-summary.json"] = JSON.stringify({ report: q, finalStateSha256: stateHash(r.final), replayHashOk: hashOk, restartCutsOk: cutsOk, cuts: picks }, null, 1);
  } catch (e) {
    rep.stress.error = e instanceof Error ? e.message : String(e);
    rep.stress.ok = false;
  }
  rep.ok = rep.replay.every((x) => x.ok) && rep.cuts.every((x) => x.ok) && rep.driver.every((x) => x.ok) && rep.stress.ok;
  return rep;
}

export function renderS10(r: S10, full: boolean): string {
  const L: string[] = ["# S10: replay determinism, restart and scale (generated by `npm run fv04:scenarios`)", "", `Mode: ${full ? "full" : "quick (reduced stress, ~120 frames: run without --quick for the 1,000+ frame record)"}. This is synthetic logical scale, not model throughput. Restart is a fold of the event log (A8), with no claim about crash durability.`, ""];
  L.push("## 1. Replay determinism", "", "Each scenario trace is folded from the unseeded state three ways: directly, after a round trip through the canonical newline-delimited replay file (`serializeEvents` then `parseEvents`), and with a freshly built reducer (`makeStep`). All three must give one canonical state and one SHA-256 hash, equal to the hash of the state the scenario run itself held.", "", "| Trace | Events | State hash (first 16 hex) | Equal |", "|---|---|---|---|");
  for (const x of r.replay) L.push(`| ${x.name} | ${x.events} | \`${x.hash}\` | ${x.ok ? "yes" : "**NO**"} |`);
  L.push("", "## 2. Restart: fold the log, resume the pending effect tokens", "", "### 2a. Every cut point of every scenario trace", "", "For each prefix of the log: the folded state's hash must equal the hash of the state the run held at that point, and continuing from the folded state must reach the uninterrupted run's final hash.", "", "| Trace | Cut points | All equal |", "|---|---|---|");
  for (const x of r.cuts) L.push(`| ${x.name} | ${x.cuts} | ${x.ok ? "yes" : "**NO**"} |`);
  L.push("", "### 2b. A driver run killed mid-flight", "", "The mock driver (`sim/driver.ts`) runs a seeded world and is stopped after `crashAt` events without its honest ending. A new driver gets ONLY the folded log: it does not resend the seed, it re-registers every effect token still in `pendingEffects`, and it mints IDs in a new namespace. Checks: the prefix hash equals the held state; every resumable pending token (all kinds but `requestReview`, which this shell never answers, and `halted`) is gone at the end, answered or drained; the whole log (both incarnations) has no clause violation and the oracle agrees on every event; the run ends in a halt.", "", "| Seed | Crash at | Prefix hash equal | Tokens pending at the crash | Tokens left at the end | Events after restart | End | Violations | Oracle | OK |", "|---|---|---|---|---|---|---|---|---|---|");
  for (const x of r.driver) L.push(`| ${x.seed} | ${x.crashAt} | ${x.hashOk ? "yes" : "**NO**"} | ${x.tokens} | ${x.tokensLeft.length ? x.tokensLeft.join(", ") : "0"} | ${x.resumedEvents} | ${x.halt}${x.stalled ? " (stalled: the root's last-resort cancel)" : ""} | ${x.violations} | ${x.oracle} | ${x.ok ? "yes" : "**NO**"} |`);
  const s = r.stress;
  L.push("", "## 3. Scale: bounded runnable slots over many logical frames", "");
  if (s.error) { L.push(`**The stress run failed to start: ${s.error}**`, ""); return L.join("\n"); }
  L.push("| Measure | Value |", "|---|---|",
    `| Logical frames (agents spawned, root included) | ${s.frames} (${s.orchestrators} orchestrators, ${s.executors} executors) |`,
    `| Maximum delegation depth | ${s.maxDepth} |`,
    `| Peak runnable (actors holding a worker slot) versus slots | ${s.peakRunnable} versus ${s.slots} |`,
    `| Peak waiting and peak queued actors | ${s.peakWaiting} waiting, ${s.peakQueued} queued |`,
    `| Logical DAGs created | ${s.dags} |`,
    `| Events processed (refused by the reducer) | ${s.events} (${s.rejected}) |`,
    `| Fuel used, compute spent | ${s.fuelUsed}, ${s.spent} |`,
    `| End reason | \`${s.endReason}\` |`,
    `| Elapsed | ${(s.elapsedMs / 1000).toFixed(1)} s, ${s.msPerEvent.toFixed(2)} ms per event |`,
    `| Clause checks | ${s.cadence} |`,
    `| Clause violations found | ${s.violations} |`,
    `| Independent oracle | ${s.oracle} |`,
    `| Sender status in the pre-state of every agent-authored event | ${Object.entries(s.senders).map(([k, n]) => `${k} ${n}`).join(", ")} (only \`running\` actors work, so the slot bound is a bound on work and not only on \`dispatch\`; contract §8.1 rule 7 requires a running sender since v3.4, D095, and transition clause I03.T2 checks it) |`,
    `| Replay: fold of the log equals the run's final state hash | ${s.hashOk ? "yes" : "**NO**"} |`,
    `| Restart at 10%, 50% and 90% of the log reaches the same final hash | ${s.cutsOk ? "yes" : "**NO**"} |`, "");
  const q = s.raw as { cost?: { fromEvent: number; toEvent: number; agents: number; stepMsPerEvent: number; checks: number; stateMsPerCheck: number; transitionMsPerCheck: number }[]; slotDeferrals?: number; dagRevisions?: number; finalPendingEffects?: string[]; findings?: string[] } | undefined;
  if (q?.cost && q.cost.length > 0) {
    L.push("Measured cost of the reducer and of the clause checks against the size of the state (about eight windows of the run):", "", "| Events | Agents in state | Reducer ms per event | Clause checks in window | State clauses ms per check | Transition clauses ms per check |", "|---|---|---|---|---|---|");
    for (const w of q.cost) L.push(`| ${w.fromEvent}-${w.toEvent} | ${w.agents} | ${w.stepMsPerEvent.toFixed(2)} | ${w.checks} | ${w.stateMsPerCheck.toFixed(1)} | ${w.transitionMsPerCheck.toFixed(1)} |`);
    L.push("", `Scheduler passes in which a ready actor stayed undispatched because every slot was held: ${q.slotDeferrals ?? "n/a"}. DAG revisions: ${q.dagRevisions ?? "n/a"}. Pending effects at the end: ${(q.finalPendingEffects ?? []).join(", ") || "none"}. Findings the run surfaced: ${(q.findings ?? []).length === 0 ? "none" : (q.findings ?? []).join("; ")}.`, "");
  }
  L.push("**Scaling findings** (measured while building the world, by profiling the full run; reproduce with `runStress(stressOptions(1000))`): (1) the legality check of the final `halt` is quadratic in the number of frames: `haltFrontier` visits every node of every current DAG and each node's aggregate scans every attempt (`authorsOf`), so `step(halt)` took 4.0, 23.6 and 465 ms at 120, 363 and 1,092 frames, and the contract's own `invariantViolations` and `transitionViolations` on that state 510 and 737 ms; (2) every reducer write copies a whole map (`put = {...m, [k]: v}`), so the reducer's cost per event rose from 0.24 to 1.17 ms between 613 and 5,581 events; (3) the transition clause I08.T1 canonicalizes every prior version, record, ledger and log entry on each check, about 172 ms per check at the end of the run, so checking every event is not feasible at this size. None is a correctness defect. All three are cost findings for the real integration: an incremental frontier and persistent maps are needed before 10x this scale.", "");
  L.push("A run whose clause checks are sampled is reported as sampled above, never as \"after every event\". The final state is always checked in full. Summary JSON: `evidence/FV04/traces/S10-stress-summary.json` (the full 1,000-frame event log is regenerated by the script, not stored).", "");
  return L.join("\n");
}
