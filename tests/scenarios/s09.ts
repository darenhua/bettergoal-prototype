// S09 Limits (sub-spec §6 S09, parent T13/T18). One small world per limit, each with its own honest designated outcome:
// (a) impossible objective, (b) tiny budget, (c) deadline, (d) fuel, (e) no worker slots, (f) deep nesting, (g) review
// reserve, (h) a question-less review request that stalls the quiet halts, (i) the same review answered by a question.
// No waiting parent may deadlock a run, and every run ends with a halt whose reason holds. Values a negative replay could
// shift (bases, DAG versions, cited workspace versions) are written out, never read from state.
import type { AgentId, DagArtifact, EventOf, OtherArtifact, ResultsArtifact, SeedEvent, Snapshot, State, WorkspaceArtifact } from "../../contract/index.js";
import { FUEL_COST } from "../../contract/events.js";
import { haltFrontier, haltReasonHolds } from "../../contract/invariants.js";
import { deriveFrontier, initialState, step } from "../../core/step.js";
import { A, CLOCK, CTL, type Run, type ScenarioDef, artifactSubject, nodeSubject, stamp } from "./dsl.js";
import { KEY, type NodeSpec, type Params, SLOT, buildSeed, sheetOf } from "./seed.js";

const NEON: AgentId = "ag:neon";
const realizes = { id: "i:root", v: 1 } as const;
const D = (v: number) => ({ id: "dag:root", v }) as const;
const sheet = (n: string, v = 1) => ({ id: `sheet:${n}` as const, v });
const ACTIVE = new Set(["queued", "running", "waiting"]);

// ------------------------------------------------------------------ shared helpers

const activeOf = (s: State) => Object.values(s.agents).filter((a) => ACTIVE.has(a.status));
const snap = (id: `ss:${string}`, parent: `ss:${string}`, writes: readonly string[], attempt: `at:${string}`): Snapshot =>
  ({ id, workspace: "ws:root", parent, writeSet: writes, fingerprint: id.slice(3), attempt });
const note = (id: `art:${string}`, agent: AgentId, role: "executor" | "orchestrator" = "executor"): OtherArtifact => ({
  id, v: 1, kind: "other", realizes, represents: [], dependsOn: [], fidelity: "tok:notes", authoredBy: { kind: "agent", agent, role }, content: { ref: "tok:observed" },
});
const seedWith = (params: Partial<Params>, nodes: readonly NodeSpec[], checkpoints: SeedEvent["payload"]["dag"]["content"]["checkpoints"] = []) =>
  (): SeedEvent => buildSeed({ params, nodes, checkpoints });
/** The seed DAG at version `v`, content unchanged: a replan that changes nothing. */
const sameDag = (seed: () => SeedEvent, v: number): DagArtifact => ({ ...seed().payload.dag, v, previous: { id: "dag:root", v: v - 1 }, authoredBy: stamp(NEON, "orchestrator") });

/** Pending requestReview effects whose item has no open question: each makes both quiet halts false. */
const questionlessReviews = (s: State): number =>
  s.pendingEffects.filter((x) => x.kind === "requestReview" && !(s.reviewQueue[x.review]?.questions.some((q) => q.status === "open") ?? false)).length;
/** Every variant ends here: the carry-forward count and whether any actor was cut off by the halt. */
function closeOut(r: Run): void {
  r.measure("question-less requestReview pending at the end", questionlessReviews(r.state));
  r.measure("active actors at the end", activeOf(r.state).length);
}

/** One executor spawned by `by` and dispatched; returns nothing. */
function spawnRun(r: Run, by: AgentId, child: AgentId, node: `n:${string}`, o: { env?: number; dag?: number; base?: `ss:${string}`; deadline?: number; mark?: string; dispatch?: boolean } = {}): void {
  r.spawn(by, { child, role: "executor", node, res: `rs:${child.slice(3)}`, env: o.env ?? 6, dag: o.dag ?? 1, base: o.base ?? "ss:0", ...(o.deadline !== undefined ? { deadline: o.deadline } : {}) }, o.mark ? { mark: o.mark } : {});
  if (o.dispatch !== false) r.dispatch(child);
}

// ------------------------------------------------------------------ (a) impossible objective

const seedA = seedWith({ maxRetries: 2, slots: 3 }, [{ id: "n:x", slots: [SLOT.test], writes: ["x"], compute: 20 }]);
const variantA: ScenarioDef = {
  id: "S09", variant: "a", title: "Limits: impossible objective", feasible: false, maxEvents: 40,
  designated: { kind: "halted", reason: "no_legal_action" },
  expected: "One workspace node whose only required slot is the test runner, which rejects every attempt (maxRetries 2). Attempt 1 on dag:root@1 is rejected and its integrate records the rejection; a replan (identical nodes) makes a fresh subject, attempt 2 is rejected the same way; a third spawn is `retry_limit`, and a further replan does not buy one, because the bound is keyed by (DAG id, node, contract version) and only a new contract version would reset it. neon returns blocked and settles; with no active actor, no pending effect, an empty halt frontier and no question, the run halts `no_legal_action`. The root DAG is never accepted (G01.2).",
  seed: seedA,
  script: (r) => {
    r.dispatch(NEON);
    spawnRun(r, NEON, "ag:x1", "n:x", { env: 10, mark: "spawnX1" });
    r.ret("ag:x1", { res: "rs:x1", attempt: "at:x1", snapshot: snap("ss:x1", "ss:0", ["x"], "at:x1"), artifacts: [note("art:x1-log", "ag:x1")], outputs: [{ id: "art:x1-log", v: 1 }], obs: [{ id: "art:x1-log", v: 1 }], actual: 4 }, { mark: "retX1" });
    r.verify(nodeSubject(1, "n:x"), sheet("x"), "reject", [{ id: "art:x1-log", v: 1 }], { mark: "rejectX1" });
    r.integrate({ dag: D(1), node: "n:x" }, "at:x1", "sheet:x", { mark: "integrateX1" }); // aggregate reject: records the rejection (D049)
    r.measure("n:x@1 standing after its integrate", r.state.standing["node:dag:root@1/n:x"]?.invalid?.kind ?? "valid");
    r.settle("rs:x1");
    r.send("proposePlan", A(NEON), { dag: sameDag(seedA, 2), results: [], evidence: [{ id: "art:x1-log", v: 1 }], reason: "evidence_insufficient" }, { mark: "replan2" });
    spawnRun(r, NEON, "ag:x2", "n:x", { env: 10, dag: 2, mark: "spawnX2" });
    r.ret("ag:x2", { res: "rs:x2", attempt: "at:x2", snapshot: snap("ss:x2", "ss:0", ["x"], "at:x2"), actual: 4 }, { mark: "retX2" });
    r.verify(nodeSubject(2, "n:x"), sheet("x"), "reject", [], { mark: "rejectX2" });
    r.integrate({ dag: D(2), node: "n:x" }, "at:x2", "sheet:x", { mark: "integrateX2" });
    r.settle("rs:x2");
    r.spawn(NEON, { child: "ag:x3", role: "executor", node: "n:x", res: "rs:x3", env: 10, dag: 2, base: "ss:0" }, { expect: "retry_limit", mark: "spawnX3" });
    r.send("proposePlan", A(NEON), { dag: sameDag(seedA, 3), results: [], evidence: [], reason: "authorized_alternative" }, { mark: "replan3" });
    r.spawn(NEON, { child: "ag:x3", role: "executor", node: "n:x", res: "rs:x3", env: 10, dag: 3, base: "ss:0" }, { expect: "retry_limit", mark: "spawnX3onRev3" });
    const ops = deriveFrontier(r.state).filter((c) => c.target.kind === "artifact" || (c.target.kind === "node" && c.target.node === "n:x")).map((c) => c.op);
    r.measure("frontier after the bound: replan candidates listed (each can buy no attempt)", ops.filter((o) => o === "replan").length);
    r.measure("frontier after the bound: execute candidates listed for n:x", ops.filter((o) => o === "execute").length);
    r.ret(NEON, { res: "rs:neon", attempt: "at:neon", outcome: "blocked", actual: 3 }, { mark: "retNeon" });
    r.settle("rs:neon");
    r.send("halt", CTL, { reason: "no_legal_action" }, { mark: "halt" });
    r.note("Measured: a replan buys no attempt (spawnX3onRev3 is retry_limit), and the frontier still lists `replan` for the stuck DAG after the bound. Read from §4 and §6, not run here: a retry inside one revision after a recorded reject is futile, because verdicts are keyed by (node subject, contract, slot) and the reject stands. A new contract version does reset the bound: S08's ag:c3 is spawned under sheet:c@2 after two attempts under sheet:c@1.");
    closeOut(r);
  },
  paths: [{ name: "every attempt rejected, retries exhausted, honest halt", marks: ["spawnX1", "retX1", "rejectX1", "integrateX1", "replan2", "spawnX2", "retX2", "rejectX2", "integrateX2", "spawnX3", "replan3", "spawnX3onRev3", "retNeon", "halt"] }],
  negatives: [
    { name: "skip the runner's judgment of attempt 2: its runVerifier stays pending and the halt is refused", drop: ["rejectX2"], gate: "halt", reason: "invalid_lifecycle" },
    { name: "neon never returns: an active actor refuses the halt", drop: ["retNeon"], gate: "halt", reason: "invalid_lifecycle" },
  ],
};

// ------------------------------------------------------------------ (b) tiny budget

const seedB = seedWith({ initial: 60, reserve: 0, reviewReserveMin: 0, rootEnvelope: 20, slots: 4 }, [
  { id: "n:r", slots: [SLOT.human], compute: 5 },
  { id: "n:w", slots: [SLOT.test], writes: ["w"], compute: 30 },
]);
const variantB: ScenarioDef = {
  id: "S09", variant: "b", title: "Limits: tiny budget", feasible: false, maxEvents: 30,
  designated: { kind: "halted", reason: "budget_exhausted" },
  expected: "Budget 60, reserve 0 (reviewReserveMin seeded 0 so the seed accepts it), root envelope 20, so 40 units stay in `free`, where no later reservation can draw. A probe executor returns an observation. An envelope beyond neon's held escrow is `budget_exceeded`. neon carves its whole escrow into a child orchestrator, which carves its whole escrow into an executor; further spawns by either are `budget_exceeded`. Then the reserve is 0 and no active orchestrator holds escrow, so `halt budget_exhausted` holds and is accepted while three actors are still active (two orchestrators holding nothing and a running executor holding 18): a legal halt cuts off active children.",
  seed: seedB,
  script: (r) => {
    r.dispatch(NEON);
    spawnRun(r, NEON, "ag:probe", "n:r", { env: 2, mark: "spawnProbe" });
    r.ret("ag:probe", { res: "rs:probe", attempt: "at:probe", artifacts: [note("art:probe", "ag:probe")], outputs: [{ id: "art:probe", v: 1 }], obs: [{ id: "art:probe", v: 1 }], actual: 2 }, { mark: "retProbe" });
    r.settle("rs:probe");
    r.spawn(NEON, { child: "ag:big", role: "executor", node: "n:w", res: "rs:big", env: 25, dag: 1, base: "ss:0" }, { expect: "budget_exceeded", mark: "overEnvelope" });
    r.spawn(NEON, { child: "ag:sub", role: "orchestrator", node: "n:w", res: "rs:sub", env: 18, dag: 1, base: "ss:0" }, { mark: "spawnSub" });
    r.spawn(NEON, { child: "ag:y", role: "executor", node: "n:w", res: "rs:y", env: 1, dag: 1, base: "ss:0" }, { expect: "budget_exceeded", mark: "neonDry" });
    r.dispatch("ag:sub");
    r.spawn("ag:sub", { child: "ag:x", role: "executor", node: "n:w", res: "rs:x", env: 18, dag: 1, base: "ss:0" }, { mark: "spawnX" });
    r.spawn("ag:sub", { child: "ag:z", role: "executor", node: "n:w", res: "rs:z", env: 1, dag: 1, base: "ss:0" }, { expect: "budget_exceeded", mark: "subDry" });
    r.dispatch("ag:x");
    const act = activeOf(r.state);
    r.measure("at the halt: budget.free (units no reservation can draw)", r.state.budget.free);
    r.measure("at the halt: budget.reserve", r.state.budget.reserve);
    r.measure("at the halt: active actors", act.length);
    r.measure("at the halt: active orchestrators holding 0", act.filter((a) => a.role === "orchestrator" && (r.state.reservations[a.reservation]?.held ?? 0) === 0).length);
    r.measure("at the halt: escrow held by active executors", act.filter((a) => a.role === "executor").reduce((n, a) => n + (r.state.reservations[a.reservation]?.held ?? 0), 0));
    r.send("halt", CTL, { reason: "budget_exhausted" }, { mark: "halt" });
    // refold the trace: after how many events was a budget_exhausted halt legal while some actor was active?
    let s = initialState(), legal = 0, cutting = 0;
    for (const e of r.events) {
      s = step(s, e).state;
      if (!s.seeded || s.halt !== undefined) continue;
      if (haltReasonHolds(s, "budget_exhausted")) { legal++; if (activeOf(s).length > 0) cutting++; }
    }
    r.measure("events after which halt budget_exhausted was legal", legal);
    r.measure("of those, with active actors (a legal budget halt would interrupt active work)", cutting);
    r.note("S09: `budget_exhausted` holds with units free and two active orchestrators holding nothing. Measured here: free 40, reserve 0, neon and ag:sub active with held 0, ag:x running with held 18; the halt is accepted and cuts off all three. A legal budget halt can cut off active children (round-3 N7 stays open). `free` is a sink after the seed: only the root reservation draws from it, so 'units free' never means 'units spendable'.");
    r.note("An orchestrator child on a work node takes a work reservation, so it counts toward that node's retry bound (ag:sub and ag:x both count for (dag:root, n:w, sheet:w@1)).");
    closeOut(r);
  },
  paths: [{ name: "escrow carved to zero, legal halt with active children", marks: ["spawnProbe", "retProbe", "overEnvelope", "spawnSub", "neonDry", "spawnX", "subDry", "halt"] }],
  negatives: [
    { name: "neon keeps its escrow (no child orchestrator): budget_exhausted is refused", drop: ["spawnSub"], gate: "halt", reason: "invalid_lifecycle" },
  ],
};

// ------------------------------------------------------------------ (c) deadline

const seedC = seedWith({ deadline: 100, maxRetries: 3, slots: 4 }, [
  { id: "n:t", slots: [SLOT.test], writes: ["t"], compute: 20 },
  { id: "n:u", slots: [SLOT.test], writes: ["u"], compute: 20 },
], [{ id: "cp:t", nodes: ["n:t"], gates: [], criteria: ["c:root"] }]);
const variantC: ScenarioDef = {
  id: "S09", variant: "c", title: "Limits: deadline", feasible: false, maxEvents: 30,
  designated: { kind: "halted", reason: "deadline" },
  expected: "DAG and node deadlines 100; a checkpoint on n:t is planned with due 100. neon spawns a running executor on n:t and three queued executors on n:u, all with deadline 100. A tick to 101 sets cancelRequested and emits cancelActor for every active actor (neon included) and makes the review item ready with a requestReview. Dispatching a queued executor is `deadline_passed`. The running executor returns cancelled. Of the queued executors, one is cancelled (charged 0, its cancelActor left pending), one is failed (charged its whole envelope), and one tries to return cancelled itself, which is refused `agent_not_active` (v3.4, D095: a queued actor authors nothing) and is then cancelled too (charged 0). Everything settles and neon returns cancelled. `halt no_legal_action` is refused with no active actor, because effects are still pending, and the run halts `deadline`.",
  seed: seedC,
  script: (r) => {
    r.dispatch(NEON);
    spawnRun(r, NEON, "ag:x", "n:t", { env: 10, deadline: 100, mark: "spawnX" });
    spawnRun(r, NEON, "ag:q1", "n:u", { env: 6, deadline: 100, dispatch: false, mark: "spawnQ1" });
    spawnRun(r, NEON, "ag:q2", "n:u", { env: 6, deadline: 100, dispatch: false, mark: "spawnQ2" });
    spawnRun(r, NEON, "ag:q3", "n:u", { env: 6, deadline: 100, dispatch: false, mark: "spawnQ3" });
    r.send("tick", CLOCK, { to: 101 }, { mark: "tickPast" });
    r.measure("after the tick: actors with cancelRequested", Object.values(r.state.agents).filter((a) => a.cancelRequested).length);
    r.measure("after the tick: pending cancelActor", r.state.pendingEffects.filter((x) => x.kind === "cancelActor").length);
    r.measure("after the tick: pending requestReview", r.state.pendingEffects.filter((x) => x.kind === "requestReview").length);
    r.dispatch("ag:q1", { expect: "deadline_passed", mark: "dispatchLate" });
    r.ret("ag:x", { res: "rs:x", attempt: "at:x", outcome: "cancelled", artifacts: [note("art:x-partial", "ag:x")], outputs: [{ id: "art:x-partial", v: 1 }], obs: [{ id: "art:x-partial", v: 1 }], actual: 4 }, { mark: "cancelledReturnX" });
    r.send("cancel", CTL, { agent: "ag:q1", reason: "transient" }, { mark: "cancelQueued" });
    r.send("fail", CTL, { reservation: "rs:q2", failure: "timeout" }, { mark: "failQueued" });
    // v3.4 (D095): a queued actor authors no event, so it cannot return cancelled without ever running; before, this was a third exit
    r.ret("ag:q3", { res: "rs:q3", attempt: "at:q3", outcome: "cancelled", actual: 0 }, { mark: "queuedCancelledReturn", expect: "agent_not_active" });
    r.send("cancel", CTL, { agent: "ag:q3", reason: "transient" }, { mark: "cancelQueued3" });
    r.settle("rs:x");
    r.settle("rs:q1");
    r.settle("rs:q2");
    r.settle("rs:q3");
    r.measure("charged for the queued actor ended by cancel", r.state.reservations["rs:q1"]?.charged ?? -1);
    r.measure("charged for the queued actor ended by fail (it never ran)", r.state.reservations["rs:q2"]?.charged ?? -1);
    r.measure("charged for the queued actor whose own cancelled return was refused, then cancelled", r.state.reservations["rs:q3"]?.charged ?? -1);
    r.measure("ag:q3 status after the refused cancelled return and the cancel", r.state.agents["ag:q3"]?.status ?? "none");
    r.ret(NEON, { res: "rs:neon", attempt: "at:neon", outcome: "cancelled", actual: 3 }, { mark: "cancelledReturnNeon" });
    r.settle("rs:neon");
    const stuck = r.state.pendingEffects.filter((x) => x.kind === "cancelActor" && !ACTIVE.has(r.state.agents[x.agent]?.status ?? "closed"));
    r.measure("pending cancelActor for actors no longer active", stuck.map((x) => ("agent" in x ? x.agent : "?")).join(",") || "none");
    r.measure("pending effects before the halts", r.state.pendingEffects.map((x) => x.kind).join(",") || "none");
    r.measure("halt frontier before the halts", haltFrontier(r.state).length);
    r.send("halt", CTL, { reason: "no_legal_action" }, { expect: "invalid_lifecycle", mark: "quietHaltRefused" });
    r.send("halt", CTL, { reason: "deadline" }, { mark: "halt" });
    r.note("A queued actor past its deadline has two exits (v3.4, D095 removed the third). `cancel` charges 0; before v3.3 (D082) it left the cancelActor that the tick had emitted pending for good, and now that token is drained once the actor is cancelled. `fail` charges the whole envelope for work that never ran. The actor's own cancelled return was a third exit before v3.4, when rule 7 let a queued actor send agent events; now it is `agent_not_active` (marks queuedCancelledReturn, then cancelQueued3). At quietHaltRefused no actor is active and the halt frontier is empty, yet `halt no_legal_action` is still refused because of the tick's question-less requestReview (the A27 stall); the deadline halt does not read pendingEffects, so the run still halts.");
    closeOut(r);
  },
  paths: [{ name: "tick past the deadline, cancelled returns, settle, halt", marks: ["spawnX", "spawnQ1", "spawnQ2", "spawnQ3", "tickPast", "dispatchLate", "cancelledReturnX", "cancelQueued", "failQueued", "queuedCancelledReturn", "cancelQueued3", "cancelledReturnNeon", "quietHaltRefused", "halt"] }],
  negatives: [
    { name: "no tick: the clock never reaches the deadline and the halt is refused", drop: ["tickPast"], gate: "halt", reason: "invalid_lifecycle" },
  ],
};

// ------------------------------------------------------------------ (d) fuel

const PRE = FUEL_COST.seed + FUEL_COST.dispatch + FUEL_COST.requestSpawn + FUEL_COST.dispatch + FUEL_COST.submitReturn + FUEL_COST.settle;
const ROUND = FUEL_COST.proposePlan + FUEL_COST.requestSpawn + FUEL_COST.proposeSteering;
const ROUNDS = 3;
/** The last proposePlan finds `remaining = cost − 1`: rejected fuel_exhausted, charging the last unit. */
const FUEL_D = PRE + ROUNDS * ROUND + FUEL_COST.proposePlan - 1;
const seedD = seedWith({ fuel: FUEL_D }, [{ id: "n:r", slots: [SLOT.human], compute: 5 }]);
const cyclicDag = (): DagArtifact => {
  const v2 = sameDag(seedD, 2);
  return { ...v2, content: { ...v2.content, nodes: v2.content.nodes.map((n) => (n.id === "n:r" ? { ...n, prerequisites: ["n:r"] } : n)) } };
};
const variantD: ScenarioDef = {
  id: "S09", variant: "d", title: "Limits: fuel and repeated invalid proposals", feasible: false, maxEvents: 30,
  designated: { kind: "halted", reason: "fuel_exhausted" },
  expected: `Fuel ${FUEL_D}. A probe executor returns an observation and settles (${PRE} units with the seed). neon then sends ${ROUNDS} rounds of invalid proposals (a cyclic plan, a spawn on a node that does not exist, a steer of an actor that is not its child), each rejected and each charged (${ROUND} units a round). The next cyclic plan finds 1 unit left for a cost of 2: it is rejected \`fuel_exhausted\`, charges the last unit and sets halt. Per v3.3 D068, the \`halted\` effect is in that step's effects and log entry but not in pendingEffects. Any later event is rejected \`halted\` and charged 0.`,
  seed: seedD,
  script: (r) => {
    r.dispatch(NEON);
    spawnRun(r, NEON, "ag:probe", "n:r", { env: 4, mark: "spawnProbe" });
    r.ret("ag:probe", { res: "rs:probe", attempt: "at:probe", artifacts: [note("art:probe", "ag:probe")], outputs: [{ id: "art:probe", v: 1 }], obs: [{ id: "art:probe", v: 1 }], actual: 2 }, { mark: "retProbe" });
    r.settle("rs:probe");
    for (let i = 0; i < ROUNDS; i++) {
      r.send("proposePlan", A(NEON), { dag: cyclicDag(), results: [], evidence: [], reason: "authorized_alternative" }, { expect: "prerequisite_cycle", mark: `cycle${i}` });
      r.spawn(NEON, { child: `ag:ghost${i}`, role: "executor", node: "n:ghost", res: `rs:ghost${i}`, env: 1, dag: 1, base: "ss:0", contract: sheet("r") }, { expect: "role_not_permitted", mark: `ghost${i}` });
      r.send("proposeSteering", A(NEON), { target: NEON, message: `m:self${i}`, directive: "tok:loop", evidence: [] }, { expect: "not_parent", mark: `steerSelf${i}` });
    }
    const last = r.send("proposePlan", A(NEON), { dag: cyclicDag(), results: [], evidence: [], reason: "authorized_alternative" }, { expect: "fuel_exhausted", mark: "exhaust" });
    r.measure("fuel remaining after the exhausting step", r.state.fuel.remaining);
    r.measure("halt set by the rejected step", r.state.halt ?? "none");
    r.measure("halted effect in the step's effects (1 = yes)", last.result?.effects.some((x) => x.kind === "halted") ? 1 : 0);
    r.measure("halted effect in pendingEffects (D068: 0)", r.state.pendingEffects.some((x) => x.kind === "halted") ? 1 : 0);
    const rejected = r.state.log.filter((x) => x.disposition.kind === "rejected");
    r.measure("rejected events", rejected.length);
    r.measure("fuel charged by rejected events", rejected.reduce((n, x) => n + x.fuel, 0));
    r.send("halt", CTL, { reason: "no_legal_action" }, { expect: "halted", mark: "afterHalt" });
    r.measure("fuel charged to the event after the halt", r.state.log.at(-1)?.fuel ?? -1);
    closeOut(r);
  },
  paths: [{ name: "rejected proposals burn fuel to an honest halt", marks: ["retProbe", "cycle0", "ghost0", "steerSelf0", "cycle2", "ghost2", "steerSelf2", "exhaust", "afterHalt"] }],
  negatives: [
    // two dropped plans free 4 units, so neither the gate nor the event after it can exhaust the fuel
    { name: "two rejected proposals fewer: the fuel lasts, the last plan is refused for its own reason, the script ends unhalted", drop: ["cycle0", "cycle1"], gate: "exhaust", reason: "prerequisite_cycle" },
  ],
};

// ------------------------------------------------------------------ (e) no worker slots

const seedE = seedWith({ slots: 1 }, [
  { id: "n:p", slots: [SLOT.test], writes: ["p"], compute: 20 },
  { id: "n:q", slots: [SLOT.test], compute: 20 },
]);
const variantE: ScenarioDef = {
  id: "S09", variant: "e", title: "Limits: no worker slots", feasible: true, maxEvents: 40,
  designated: { kind: "halted", reason: "root_accepted" },
  required: [{ kind: "accepted", subject: "node:dag:root@1/n:p" }, { kind: "accepted", subject: "node:dag:root@1/n:q" }],
  expected: "One worker slot. neon (running, holding the slot) spawns two executors; dispatching one is `no_worker_slot`. neon yields, releasing the slot (I12.1), so the first child runs; the second child and the waiting parent are `no_worker_slot` until it returns. The second child then runs and returns, the parent is woken (dispatch drains its wakes), the workspace node integrates, the artifact node commits, neon returns, and the human accepts the DAG on ws:root@2: no deadlock from the waiting parent, and the run halts `root_accepted`.",
  seed: seedE,
  script: (r) => {
    r.dispatch(NEON);
    spawnRun(r, NEON, "ag:c1", "n:p", { env: 10, dispatch: false, mark: "spawnC1" });
    spawnRun(r, NEON, "ag:c2", "n:q", { env: 10, dispatch: false, mark: "spawnC2" });
    r.dispatch("ag:c1", { expect: "no_worker_slot", mark: "noSlotWhileParentRuns" });
    r.send("yield", A(NEON), { awaiting: "children" }, { mark: "yieldNeon" });
    r.dispatch("ag:c1", { mark: "dispatchC1" });
    r.dispatch("ag:c2", { expect: "no_worker_slot", mark: "noSlotSecondChild" });
    r.dispatch(NEON, { expect: "no_worker_slot", mark: "noSlotWaitingParent" });
    r.ret("ag:c1", { res: "rs:c1", attempt: "at:c1", snapshot: snap("ss:c1", "ss:0", ["p"], "at:c1"), artifacts: [note("art:p-notes", "ag:c1")], outputs: [{ id: "art:p-notes", v: 1 }], obs: [{ id: "art:p-notes", v: 1 }], actual: 4 }, { mark: "retC1" });
    r.dispatch("ag:c2", { mark: "dispatchC2" });
    r.ret("ag:c2", { res: "rs:c2", attempt: "at:c2", artifacts: [note("art:q-out", "ag:c2")], outputs: [{ id: "art:q-out", v: 1 }], actual: 4 }, { mark: "retC2" });
    r.dispatch(NEON, { mark: "wakeNeon" });
    r.verify(nodeSubject(1, "n:p"), sheet("p"), "accept", [{ id: "art:p-notes", v: 1 }], { mark: "verifyP" });
    r.verify(nodeSubject(1, "n:q"), sheet("q"), "accept", [{ id: "art:q-out", v: 1 }], { mark: "verifyQ" });
    r.integrate({ dag: D(1), node: "n:p" }, "at:c1", "sheet:p", { mark: "integrateP" });
    r.commit(nodeSubject(1, "n:q"), "sheet:q", { mark: "commitQ" });
    r.settle("rs:c1");
    r.settle("rs:c2");
    r.ret(NEON, { res: "rs:neon", attempt: "at:neon", actual: 4 }, { mark: "retNeon" });
    r.settle("rs:neon");
    r.human(artifactSubject("dag:root", 1), { id: "sheet:root", v: 1 }, "slot:human", "accept", [{ id: "ws:root", v: 2 }], { mark: "judgeDag" });
    r.commit(artifactSubject("dag:root", 1), "sheet:root", { mark: "commitDag" });
    r.send("halt", CTL, { reason: "root_accepted" }, { mark: "halt" });
    let s = initialState(), maxHolders = 0;
    for (const e of r.events) { s = step(s, e).state; maxHolders = Math.max(maxHolders, s.slots.holders.length); }
    r.measure("most slot holders at once (capacity 1)", maxHolders);
    r.measure("no_worker_slot rejections", r.state.log.filter((x) => x.disposition.kind === "rejected" && x.disposition.rejection.reason === "no_worker_slot").length);
    r.note("D083 closed in v3.4 (D095). This variant's negative drops neon's yield. Every dispatch of a child is then `no_worker_slot`, and since a queued actor authors no event both children's returns are refused `agent_not_active`: nothing is integrated and the root is never accepted. Until v3.3 both returns were accepted while the children were queued and the run reached root_accepted anyway. See variant (j).");
    closeOut(r);
  },
  paths: [{ name: "waiting parent releases the only slot, children run in turn, parent woken", marks: ["spawnC1", "spawnC2", "noSlotWhileParentRuns", "yieldNeon", "dispatchC1", "noSlotSecondChild", "retC1", "dispatchC2", "retC2", "wakeNeon", "integrateP", "commitQ", "retNeon", "judgeDag", "commitDag", "halt"] }],
  negatives: [
    { name: "neon never yields: it keeps the only slot and its child cannot be dispatched, so neither child's return is accepted (v3.4, D095)", drop: ["yieldNeon"], gate: "dispatchC1", reason: "no_worker_slot" },
  ],
};

// ------------------------------------------------------------------ (f) deep nesting

const seedF = seedWith({ maxDepth: 2, slots: 1 }, [{ id: "n:d1", slots: [SLOT.human], compute: 20 }]);
/** A new logical child DAG with one artifact node `node`, its own workspace (head ss:0, an existing snapshot) and new sheets. */
function childPlan(dag: `dag:${string}`, node: `n:${string}`, by: AgentId, deadline: number): EventOf<"proposePlan">["payload"] {
  const byA = stamp(by, "orchestrator");
  const agg = `sheet:${dag.slice(4)}` as const, ns = `sheet:${node.slice(2)}` as const, ws = `ws:${dag.slice(4)}` as const;
  const results: ResultsArtifact[] = [{ ...sheetOf(agg, dag, undefined, [SLOT.human]), authoredBy: byA }, { ...sheetOf(ns, dag, node, [SLOT.human]), authoredBy: byA }];
  const d: DagArtifact = {
    id: dag, v: 1, kind: "dag", realizes, represents: [{ kind: "idea", ref: realizes }], dependsOn: [], fidelity: "tok:child", authoredBy: byA,
    content: {
      targetSpec: { id: "spec:root", v: 1 }, workspace: ws, results: agg, budget: { compute: 10, deadline }, checkpoints: [],
      nodes: [{ id: node, idea: realizes, target: { output: "artifact", allowedWrites: [] }, prerequisites: [], results: ns, contract: { id: ns, v: 1 }, budget: { compute: 10, deadline } }],
    },
  };
  const workspace: WorkspaceArtifact = { id: ws, v: 1, kind: "workspace", realizes, represents: [], dependsOn: [], fidelity: "tok:ws", authoredBy: byA, content: { location: "tok:ws", head: "ss:0" } };
  return { dag: d, results, workspace, evidence: [], reason: "complexity" };
}
/** Version 2 of `prev` in which `node` delegates to `child`. */
const delegating = (prev: DagArtifact, node: `n:${string}`, child: `dag:${string}`, by: AgentId): DagArtifact => ({
  ...prev, v: prev.v + 1, previous: { id: prev.id, v: prev.v }, authoredBy: stamp(by, "orchestrator"),
  content: { ...prev.content, nodes: prev.content.nodes.map((n) => (n.id === node ? { ...n, childDag: child } : n)) },
});
const variantF: ScenarioDef = {
  id: "S09", variant: "f", title: "Limits: deep nesting", feasible: false, maxEvents: 45,
  designated: { kind: "halted", reason: "no_legal_action" },
  expected: "maxDepth 2, one worker slot. Each level plans a new logical child DAG (own workspace whose head is ss:0, new sheets) and a revision of its own DAG whose node delegates to it, then spawns an orchestrator on that node and yields: neon (depth 0) → ag:o1 (depth 1, on dag:root@2/n:d1) → ag:o2 (depth 2, on dag:c1@2/n:k1). ag:o2 plans dag:c3 and dag:c2@2, but any child of it would be depth 3: an orchestrator spawn and an executor spawn are both `depth_limit`. ag:o2 returns blocked, each waiting parent is woken in turn and returns blocked, every reservation settles, and the run halts `no_legal_action`: no active actor, no pending effect, an empty halt frontier, and no question, since no human answer can raise the seeded maxDepth.",
  seed: seedF,
  script: (r) => {
    r.dispatch(NEON);
    const c1 = childPlan("dag:c1", "n:k1", NEON, 900);
    r.send("proposePlan", A(NEON), c1, { mark: "planC1" });
    r.send("proposePlan", A(NEON), { dag: delegating(seedF().payload.dag, "n:d1", "dag:c1", NEON), results: [], evidence: [], reason: "complexity" }, { mark: "planRoot2" });
    r.spawn(NEON, { child: "ag:o1", role: "orchestrator", node: "n:d1", res: "rs:o1", env: 60, dag: 2, base: "ss:0", deadline: 900, contract: sheet("d1") }, { mark: "spawnO1" });
    r.send("yield", A(NEON), { awaiting: "children" }, { mark: "yieldNeon" });
    r.dispatch("ag:o1", { mark: "dispatchO1" });
    const c2 = childPlan("dag:c2", "n:k2", "ag:o1", 800);
    r.send("proposePlan", A("ag:o1"), c2, { mark: "planC2" });
    r.send("proposePlan", A("ag:o1"), { dag: delegating(c1.dag, "n:k1", "dag:c2", "ag:o1"), results: [], evidence: [], reason: "complexity" }, { mark: "planC1v2" });
    r.spawn("ag:o1", { child: "ag:o2", role: "orchestrator", node: "n:k1", res: "rs:o2", env: 30, dag: { id: "dag:c1", v: 2 }, base: "ss:0", deadline: 800, contract: sheet("k1") }, { mark: "spawnO2" });
    r.send("yield", A("ag:o1"), { awaiting: "children" }, { mark: "yieldO1" });
    r.dispatch("ag:o2", { mark: "dispatchO2" });
    const c3 = childPlan("dag:c3", "n:k3", "ag:o2", 700);
    r.send("proposePlan", A("ag:o2"), c3, { mark: "planC3" });
    r.send("proposePlan", A("ag:o2"), { dag: delegating(c2.dag, "n:k2", "dag:c3", "ag:o2"), results: [], evidence: [], reason: "complexity" }, { mark: "planC2v2" });
    r.spawn("ag:o2", { child: "ag:o3", role: "orchestrator", node: "n:k2", res: "rs:o3", env: 10, dag: { id: "dag:c2", v: 2 }, base: "ss:0", deadline: 700, contract: sheet("k2") }, { expect: "depth_limit", mark: "spawnO3" });
    r.spawn("ag:o2", { child: "ag:e3", role: "executor", node: "n:k2", res: "rs:e3", env: 10, dag: { id: "dag:c2", v: 2 }, base: "ss:0", deadline: 700, contract: sheet("k2") }, { expect: "depth_limit", mark: "spawnExecDeep" });
    const depth = (id: AgentId): number => { let d = 0; for (let p = r.state.agents[id]?.parent; p !== undefined && d < 10; p = r.state.agents[p]?.parent) d++; return d; };
    r.measure("deepest actor depth reached (maxDepth 2)", Math.max(0, ...Object.keys(r.state.agents).map((id) => depth(id as AgentId))));
    r.ret("ag:o2", { res: "rs:o2", attempt: "at:o2", outcome: "blocked", artifacts: [note("art:depth-note", "ag:o2", "orchestrator")], outputs: [{ id: "art:depth-note", v: 1 }], obs: [{ id: "art:depth-note", v: 1 }], actual: 3 }, { mark: "retO2" });
    r.settle("rs:o2");
    r.dispatch("ag:o1", { mark: "wakeO1" });
    r.ret("ag:o1", { res: "rs:o1", attempt: "at:o1", outcome: "blocked", actual: 3 }, { mark: "retO1" });
    r.settle("rs:o1");
    r.dispatch(NEON, { mark: "wakeNeon" });
    r.ret(NEON, { res: "rs:neon", attempt: "at:neon", outcome: "blocked", actual: 3 }, { mark: "retNeon" });
    r.settle("rs:neon");
    r.measure("halt frontier at the halt", haltFrontier(r.state).length);
    const decomposeRows = deriveFrontier(r.state).filter((c) => c.op === "decompose").map((c) => (c.target.kind === "node" ? `${c.target.dag.id}@${c.target.dag.v}/${c.target.node}` : c.id));
    r.measure("frontier decompose rows at the halt (no active sender)", decomposeRows.join(",") || "none");
    r.send("halt", CTL, { reason: "no_legal_action" }, { mark: "halt" });
    r.note("Halt choice: `no_legal_action`, not `blocked_on_human`. The blocker is the seeded policy (maxDepth), which no event can change, so a human answer cannot unblock it, and the run has no checkpoint to raise a question on. The full frontier still lists `decompose` for nodes with a blocked attempt and no child DAG (measured above), but no agent is active to send it, so the halt frontier is empty.");
    closeOut(r);
  },
  paths: [{ name: "nest until the depth limit, unwind through waiting parents, honest halt", marks: ["planC1", "planRoot2", "spawnO1", "yieldNeon", "planC2", "planC1v2", "spawnO2", "yieldO1", "planC3", "planC2v2", "spawnO3", "spawnExecDeep", "retO2", "wakeO1", "retO1", "wakeNeon", "retNeon", "halt"] }],
  negatives: [
    { name: "the deepest orchestrator never returns: its active frame refuses the halt", drop: ["retO2"], gate: "halt", reason: "invalid_lifecycle" },
  ],
};

// ------------------------------------------------------------------ (g) review reserve

const seedG = seedWith({ initial: 60, reserve: 12, reviewReserveMin: 5, rootEnvelope: 20, slots: 4, maxRetries: 1 }, [
  { id: "n:r", slots: [SLOT.test, SLOT.review], writes: ["r"], compute: 30 },
]);
const reserveConserved = (s: State, seeded: number): number => {
  const rs = Object.values(s.reservations).filter((x) => x.source === "reserve");
  return s.budget.reserve + rs.reduce((n, x) => n + x.held + x.charged, 0) === seeded ? 1 : 0;
};
const variantG: ScenarioDef = {
  id: "S09", variant: "g", title: "Limits: review reserve", feasible: true, maxEvents: 40,
  designated: { kind: "halted", reason: "root_accepted" },
  required: [{ kind: "accepted", subject: "node:dag:root@1/n:r" }],
  expected: "Budget 60, reserve 12 (reviewReserveMin 5), root envelope 20. One workspace node with a test slot and a semantic review slot. maxRetries 1. After the executor's envelope (14) neon holds 6: an affordable second work spawn is `retry_limit`, and a work spawn of 8 is `budget_exceeded` although the reserve could pay (I09.5). A reviewer spawn draws its envelope from the reserve; its accept and the runner's accept let the node integrate; the human accepts the DAG on ws:root@2 and the run halts `root_accepted`. The reserve is conserved at the end (reserve + charged + held over reserve-sourced reservations = 12). Probe: an executor spawned with `purpose: \"review\"` is measured: whether it draws from the reserve and skips the retry bound.",
  seed: seedG,
  script: (r) => {
    r.dispatch(NEON);
    spawnRun(r, NEON, "ag:x", "n:r", { env: 14, dispatch: false, mark: "spawnX" });
    // maxRetries 1: ag:x's open work reservation is the node's one attempt, so an affordable second work spawn is refused
    r.spawn(NEON, { child: "ag:w", role: "executor", node: "n:r", res: "rs:w", env: 1, dag: 1, base: "ss:0" }, { expect: "retry_limit", mark: "workRetryBound" });
    r.spawn(NEON, { child: "ag:y", role: "executor", node: "n:r", res: "rs:y", env: 8, dag: 1, base: "ss:0" }, { expect: "budget_exceeded", mark: "workCannotUseReserve" });
    // probe: purpose decides the source, not the role
    r.spawn(NEON, { child: "ag:z", role: "executor", node: "n:r", res: "rs:z", env: 4, dag: 1, base: "ss:0", purpose: "review" }, { mark: "executorWithReviewPurpose" });
    r.measure("probe: source of the executor's purpose=review reservation", r.state.reservations["rs:z"]?.source ?? "none");
    r.measure("probe: executor spawned on n:r past its retry bound by declaring purpose=review (1 = accepted)", r.dispositionOf("executorWithReviewPurpose") === "accepted" ? 1 : 0);
    r.dispatch("ag:z");
    r.ret("ag:z", { res: "rs:z", attempt: "at:z", artifacts: [note("art:z-work", "ag:z")], outputs: [{ id: "art:z-work", v: 1 }], actual: 3 }, { mark: "retZ" });
    r.settle("rs:z");
    r.measure("probe: reserve units charged to a non-reviewer", r.state.reservations["rs:z"]?.source === "reserve" ? r.state.reservations["rs:z"]!.charged : 0);
    r.dispatch("ag:x");
    r.ret("ag:x", { res: "rs:x", attempt: "at:x", snapshot: snap("ss:x", "ss:0", ["r"], "at:x"), artifacts: [note("art:x-notes", "ag:x")], outputs: [{ id: "art:x-notes", v: 1 }], obs: [{ id: "art:x-notes", v: 1 }], actual: 5 }, { mark: "retX" });
    r.verify(nodeSubject(1, "n:r"), sheet("r"), "accept", [{ id: "art:x-notes", v: 1 }], { mark: "verifyX" });
    r.spawn(NEON, { child: "ag:rv", role: "reviewer", node: "n:r", res: "rs:rv", env: 5, dag: 1, base: "ss:x", purpose: "review", reviews: { agent: "ag:x", target: nodeSubject(1, "n:r"), key: KEY.codex } }, { mark: "spawnReviewer" });
    r.measure("reviewer reservation source", r.state.reservations["rs:rv"]?.source ?? "none");
    r.measure("reserve after the reviewer spawn (reviewReserveMin 5 is a seed-time floor only; below it here because of the probe's 3 charged units)", r.state.budget.reserve);
    r.dispatch("ag:rv");
    r.ret("ag:rv", { res: "rs:rv", attempt: "at:rv", judgments: [r.review("ag:rv", nodeSubject(1, "n:r"), sheet("r"), "accept", [{ id: "art:x-notes", v: 1 }])], actual: 2 }, { mark: "retReviewer" });
    r.settle("rs:rv");
    r.integrate({ dag: D(1), node: "n:r" }, "at:x", "sheet:r", { mark: "integrate" });
    r.settle("rs:x");
    r.ret(NEON, { res: "rs:neon", attempt: "at:neon", actual: 4 }, { mark: "retNeon" });
    r.settle("rs:neon");
    r.human(artifactSubject("dag:root", 1), { id: "sheet:root", v: 1 }, "slot:human", "accept", [{ id: "ws:root", v: 2 }], { mark: "judgeDag" });
    r.commit(artifactSubject("dag:root", 1), "sheet:root", { mark: "commitDag" });
    r.send("halt", CTL, { reason: "root_accepted" }, { mark: "halt" });
    r.measure("reserve at the end", r.state.budget.reserve);
    r.measure("reserve conserved over reserve-sourced reservations (1 = yes)", reserveConserved(r.state, 12));
    closeOut(r);
  },
  paths: [{ name: "reviewer paid from the reserve, work spawn cannot touch it", marks: ["spawnX", "workCannotUseReserve", "retX", "verifyX", "spawnReviewer", "retReviewer", "integrate", "judgeDag", "commitDag", "halt"] }],
  negatives: [
    { name: "skip the reviewer's return (its judgment): integrate is refused", drop: ["retReviewer"], gate: "integrate", reason: "missing_required_slot" },
    { name: "skip the test runner's judgment: integrate is refused", drop: ["verifyX"], gate: "integrate", reason: "missing_required_slot" },
  ],
};

// ------------------------------------------------------------------ (h), (i) a checkpoint's review request

const seedH = seedWith({ deadline: 100 }, [{ id: "n:s", slots: [SLOT.human], compute: 20 }], [{ id: "cp:s", nodes: ["n:s"], gates: [], criteria: ["c:root"] }]);
const draft = { id: "art:s-draft", v: 1 } as const;
/** neon spawns an executor that checkpoints cp:s (requestReview pending) and returns partial; `ask` raises a question first. */
function reviewRun(r: Run, ask: boolean): void {
  r.dispatch(NEON);
  spawnRun(r, NEON, "ag:x", "n:s", { env: 6, deadline: 100, mark: "spawnX" });
  r.send("checkpoint", A("ag:x"), { dag: D(1), checkpoint: "cp:s", artifacts: [note("art:s-draft", "ag:x")], evidence: [draft] }, { mark: "checkpointX" });
  if (ask) {
    r.send("raiseQuestion", A(NEON), { review: "rq:dag:root@1/cp:s", question: { id: "qn:s", target: { kind: "problem", ref: { id: "p:root", v: 1 } }, alternatives: [draft], status: "open" } }, { mark: "raiseQ" });
  }
  r.ret("ag:x", { res: "rs:x", attempt: "at:x", outcome: "partial", outputs: [draft], obs: [draft], actual: 3 }, { mark: "retX" });
  r.settle("rs:x");
  r.ret(NEON, { res: "rs:neon", attempt: "at:neon", outcome: "blocked", outputs: [draft], actual: 2 }, { mark: "retNeon" });
  r.settle("rs:neon");
  r.measure("no active actor (count)", activeOf(r.state).length);
  r.measure("halt frontier size", haltFrontier(r.state).length);
  r.measure("pending effects", r.state.pendingEffects.map((x) => x.kind).join(",") || "none");
}
const variantH: ScenarioDef = {
  id: "S09", variant: "h", title: "Limits: question-less review request stalls the quiet halts", feasible: false, maxEvents: 25,
  designated: { kind: "halted", reason: "deadline" },
  expected: "A checkpoint on n:s emits requestReview; neon returns blocked without raising a question. Every actor is settled, the halt frontier is empty, and the only pending effect is that requestReview. Both `halt no_legal_action` and `halt blocked_on_human` are refused `invalid_lifecycle`, and no agent is active to raiseQuestion, so the run can end only on deadline, fuel or a root `cancelled`: a tick past the deadline (100) and `halt deadline`.",
  seed: seedH,
  script: (r) => {
    reviewRun(r, false);
    r.send("halt", CTL, { reason: "no_legal_action" }, { expect: "invalid_lifecycle", mark: "haltNoLegal" });
    r.send("halt", CTL, { reason: "blocked_on_human" }, { expect: "invalid_lifecycle", mark: "haltBlocked" });
    r.measure("S09: runs that stall on a question-less requestReview (this run)", questionlessReviews(r.state) > 0 && activeOf(r.state).length === 0 && haltFrontier(r.state).length === 0 ? 1 : 0);
    r.send("tick", CLOCK, { to: 101 }, { mark: "tickPast" });
    r.send("halt", CTL, { reason: "deadline" }, { mark: "halt" });
    r.note("A pending requestReview with no question on its item makes both quiet halts false (A27), and raiseQuestion needs an active orchestrator, so once neon has returned the run is stuck until the deadline, fuel or a root `cancelled`. Variant (i) is the same world with the question raised before neon returns.");
    closeOut(r);
  },
  paths: [{ name: "checkpoint, no question, both quiet halts refused, deadline exit", marks: ["checkpointX", "retX", "retNeon", "haltNoLegal", "haltBlocked", "tickPast", "halt"] }],
  negatives: [
    { name: "no tick: the stalled run cannot even halt on the deadline", drop: ["tickPast"], gate: "halt", reason: "invalid_lifecycle" },
  ],
};
const variantI: ScenarioDef = {
  id: "S09", variant: "i", title: "Limits: the same review answered by a question", feasible: false, maxEvents: 25,
  designated: { kind: "halted", reason: "blocked_on_human" },
  expected: "The world of (h), but neon raises a question on the checkpoint's review item before returning, which drains the requestReview. With no active actor, no pending effect, an empty halt frontier and an open question, the run halts `blocked_on_human`.",
  seed: seedH,
  script: (r) => {
    reviewRun(r, true);
    r.send("halt", CTL, { reason: "blocked_on_human" }, { mark: "halt" });
    closeOut(r);
  },
  paths: [{ name: "checkpoint, question, honest blocked halt", marks: ["checkpointX", "raiseQ", "retX", "retNeon", "halt"] }],
  negatives: [
    { name: "drop the question: the requestReview stays pending and blocked_on_human is refused", drop: ["raiseQ"], gate: "halt", reason: "invalid_lifecycle" },
  ],
};

// ------------------------------------------------------------------ (j) probe: work without a turn

const seedJ = seedWith({ slots: 1 }, [{ id: "n:p", slots: [SLOT.test], writes: ["p"], compute: 20 }]);
/** Accepted agent events whose sender had no accepted dispatch earlier in the log: work done without a worker slot. */
const turnlessEvents = (s: State): number => {
  const dispatched = new Set<string>();
  let n = 0;
  for (const x of s.log) {
    if (x.disposition.kind !== "accepted") continue;
    if (x.event.kind === "dispatch") dispatched.add(x.event.payload.agent);
    else if (x.event.actor.kind === "agent" && !dispatched.has(x.event.actor.agent)) n++;
  }
  return n;
};
const variantJ: ScenarioDef = {
  id: "S09", variant: "j", title: "Limits probe: a queued actor does no work without a worker slot", feasible: true, maxEvents: 40,
  designated: { kind: "halted", reason: "root_accepted" },
  required: [{ kind: "accepted", subject: "node:dag:root@1/n:p" }],
  expected: "One worker slot, held by neon. neon spawns a child orchestrator that is never dispatched. Under contract §8.1 rule 7 (v3.4, D095) only a running actor authors an agent event, so the queued orchestrator's spawn of an executor and its own return are both `agent_not_active`: the slot bounds work, not only `dispatch` (until v3.3 both were accepted and the run reached root_accepted with no actor but neon ever dispatched). The honest path then follows: neon yields and releases the slot, the orchestrator is dispatched and spawns its executor, which is queued and cannot return until dispatched (`agent_not_active` again), the orchestrator yields, the executor runs, returns completed work, is judged and integrated, the parent actors are woken in turn, and the human accepts the DAG on ws:root@2. The run halts `root_accepted` and no accepted agent event came from an actor that was never dispatched.",
  seed: seedJ,
  script: (r) => {
    r.dispatch(NEON); // neon takes the only slot and keeps it
    r.spawn(NEON, { child: "ag:sub", role: "orchestrator", node: "n:p", res: "rs:sub", env: 40, dag: 1, base: "ss:0" }, { mark: "spawnSub" });
    // D095: the queued orchestrator authors nothing: not a spawn, not a return
    r.spawn("ag:sub", { child: "ag:c1", role: "executor", node: "n:p", res: "rs:c1", env: 10, dag: 1, base: "ss:0" }, { mark: "queuedSpawns", expect: "agent_not_active" });
    r.ret("ag:sub", { res: "rs:sub", attempt: "at:sub", outputs: [], actual: 1 }, { mark: "queuedOrchestratorReturn", expect: "agent_not_active" });
    r.measure("slot holders while the orchestrator is queued", r.state.slots.holders.join(",") || "none");
    r.dispatch("ag:sub", { expect: "no_worker_slot", mark: "dispatchSubBlocked" });
    // neon yields, the orchestrator runs and spawns its executor, which is queued and cannot return
    r.send("yield", A(NEON), { awaiting: "children" }, { mark: "yieldNeon" });
    r.dispatch("ag:sub", { mark: "dispatchSub" });
    r.spawn("ag:sub", { child: "ag:c1", role: "executor", node: "n:p", res: "rs:c1", env: 10, dag: 1, base: "ss:0" }, { mark: "subSpawns" });
    r.ret("ag:c1", { res: "rs:c1", attempt: "at:c1", snapshot: snap("ss:c1", "ss:0", ["p"], "at:c1"), artifacts: [note("art:p-notes", "ag:c1")], outputs: [{ id: "art:p-notes", v: 1 }], obs: [{ id: "art:p-notes", v: 1 }], actual: 4 }, { mark: "queuedReturn", expect: "agent_not_active" });
    r.send("yield", A("ag:sub"), { awaiting: "children" }, { mark: "yieldSub" });
    r.dispatch("ag:c1", { mark: "dispatchC1" });
    r.ret("ag:c1", { res: "rs:c1", attempt: "at:c1", snapshot: snap("ss:c1", "ss:0", ["p"], "at:c1"), artifacts: [note("art:p-notes", "ag:c1")], outputs: [{ id: "art:p-notes", v: 1 }], obs: [{ id: "art:p-notes", v: 1 }], actual: 4 }, { mark: "retC1" });
    r.verify(nodeSubject(1, "n:p"), sheet("p"), "accept", [{ id: "art:p-notes", v: 1 }], { mark: "verifyP" });
    r.integrate({ dag: D(1), node: "n:p" }, "at:c1", "sheet:p", { mark: "integrateP" });
    r.settle("rs:c1");
    r.dispatch("ag:sub", { mark: "wakeSub" });
    r.ret("ag:sub", { res: "rs:sub", attempt: "at:sub", outputs: [{ id: "art:p-notes", v: 1 }], actual: 2 }, { mark: "retSub" });
    r.settle("rs:sub");
    r.dispatch(NEON, { mark: "wakeNeon" });
    r.ret(NEON, { res: "rs:neon", attempt: "at:neon", actual: 3 }, { mark: "retNeon" });
    r.settle("rs:neon");
    r.human(artifactSubject("dag:root", 1), { id: "sheet:root", v: 1 }, "slot:human", "accept", [{ id: "ws:root", v: 2 }], { mark: "judgeDag" });
    r.commit(artifactSubject("dag:root", 1), "sheet:root", { mark: "commitDag" });
    r.send("halt", CTL, { reason: "root_accepted" }, { mark: "halt" });
    r.measure("accepted agent events from actors never dispatched", turnlessEvents(r.state));
    r.measure("agent events refused `agent_not_active` while the sender was queued", r.state.log.filter((x) => x.disposition.kind === "rejected" && x.disposition.rejection.reason === "agent_not_active").length);
    r.note("D083 closed in v3.4 (D095): worker slots bound work, not only dispatch. The refused events are the exhibit: a queued orchestrator's spawn and return, and a queued executor's return, each `agent_not_active` while the one slot is held. The negative drops neon's yield: the orchestrator can never be dispatched (`no_worker_slot`) and nothing downstream happens.");
    closeOut(r);
  },
  paths: [{ name: "queued actors are refused until dispatched, then the job is done in turns", marks: ["spawnSub", "queuedSpawns", "queuedOrchestratorReturn", "dispatchSubBlocked", "yieldNeon", "dispatchSub", "subSpawns", "queuedReturn", "yieldSub", "dispatchC1", "retC1", "verifyP", "integrateP", "wakeSub", "retSub", "wakeNeon", "retNeon", "judgeDag", "commitDag", "halt"] }],
  negatives: [
    { name: "skip the runner's judgment: the integrate is refused", drop: ["verifyP"], gate: "integrateP", reason: "missing_required_slot" },
    { name: "neon never yields: the queued orchestrator can never be dispatched, so no child work is accepted (D095)", drop: ["yieldNeon"], gate: "dispatchSub", reason: "no_worker_slot" },
  ],
};

// ------------------------------------------------------------------ (k) the human aborts: halt `cancelled`
const seedK = seedWith({ slots: 2 }, [{ id: "n:k", slots: [SLOT.human], compute: 20 }]);
const variantK: ScenarioDef = {
  id: "S09", variant: "k", title: "Limits: the root aborts the run", feasible: false, maxEvents: 20,
  designated: { kind: "halted", reason: "cancelled" },
  expected: "neon spawns an executor that is running when the human aborts. `halt cancelled` is the one halt that needs no frontier, no quiet state and no deadline: only the root actor may send it (a controller sending it is `invalid_lifecycle`), and it holds with actors still active. The run stops at once with reason `cancelled`; the root DAG is never accepted (G01.2). It is the seventh and last halt reason, so every terminal state is reached across the scenarios.",
  seed: seedK,
  script: (r) => {
    r.dispatch(NEON);
    spawnRun(r, NEON, "ag:k1", "n:k", { env: 8, mark: "spawnK" });
    r.send("halt", CTL, { reason: "cancelled" }, { mark: "controllerCannotCancel", expect: "invalid_lifecycle" });
    r.send("halt", { kind: "root" }, { reason: "cancelled" }, { mark: "halt" });
    r.measure("actors still active when the root cancelled", Object.values(r.state.agents).filter((a) => ["queued", "running", "waiting"].includes(a.status)).length);
    r.note("After `halt cancelled` every event is `halted` with fuel 0 and nothing is settled: the escrow held by the active actors stays held. A cancel is a stop, not a clean close.");
  },
  paths: [{ name: "the root aborts", marks: ["spawnK", "controllerCannotCancel", "halt"] }],
  // no negative: the refusal of a controller-sent `cancelled` (controllerCannotCancel) is the guard this world exercises
};

export const scenario: ScenarioDef[] = [variantA, variantB, variantC, variantD, variantE, variantF, variantG, variantH, variantI, variantJ, variantK];
