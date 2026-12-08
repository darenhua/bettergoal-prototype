// S06 Strategy (parent T06, T08). Retry and replan under the same Spec and the same logical workspace, with stable node IDs and
// sheets. Two workspace nodes are accepted one by one, yet the human rejects the DAG aggregate: the aggregate is not a pass count.
// The orchestrator replans (dag:root@2, same nodes, same sheets) and must re-run both nodes from scratch (A13: no acceptance
// carry-over, no revalidation event). Variants: `b` drives a second rejection into a second replan, where the retry bound refuses
// both nodes (the key ignores the DAG revision, D073), then shows the one way past it that needs no human; `c` shows the reverse of
// T08, an aggregate accepted with no node of its revision accepted.
import type { DagArtifact, DagNode, OtherArtifact, Ref, ResultsArtifact, SheetId, State, TerminalOutcome } from "../../contract/index.js";
import { g03 } from "../../contract/scenario.js";
import { A, type Run, type ScenarioDef, artifactSubject, nodeSubject } from "./dsl.js";
import { SLOT, buildSeed, sheetOf } from "./seed.js";

type Node = "n:a" | "n:b";
const NEON = { kind: "agent", agent: "ag:neon", role: "orchestrator" } as const;
const ROOT_SHEET = { id: "sheet:root", v: 1 } as const;
const ws = (v: number): Ref => ({ id: "ws:root", v });
const sheet = (n: Node): SheetId => `sheet:${n.slice(2)}`;

const seed = () => buildSeed({ nodes: [
  { id: "n:a", slots: [SLOT.test], writes: ["src/a"], compute: 20 },
  { id: "n:b", slots: [SLOT.test], writes: ["src/b"], compute: 20 },
] });

const logArtifact = (id: OtherArtifact["id"], agent: `ag:${string}`): OtherArtifact => ({
  id, v: 1, kind: "other", realizes: { id: "i:root", v: 1 }, represents: [], dependsOn: [], fidelity: "tok:test-log",
  authoredBy: { kind: "agent", agent, role: "executor" }, content: { ref: "tok:test-log" },
});

/**
 * One full node lifecycle in the current revision: spawn, dispatch, return with a candidate snapshot on `base`, the test runner's
 * accept, settle, integrate. `base` is the literal head the story expects, so a negative cut cannot heal itself. The snapshot keeps the
 * fingerprint of the node's first pass: the content is identical, only the subject (the node in the new revision) is new.
 */
function runNode(r: Run, n: Node, pass: number, base: `ss:${string}`, contractV = 1): void {
  const tag = `${n.slice(2)}${pass}`;
  const ag = `ag:${tag}` as const, res = `rs:${tag}` as const, at = `at:${tag}` as const;
  const log = { id: `art:${tag}-log` as const, v: 1 };
  const contract = { id: sheet(n), v: contractV };
  const dag = { id: "dag:root" as const, v: r.dagV() };
  r.spawn("ag:neon", { child: ag, role: "executor", node: n, res, env: 20, base, contract }, { mark: `spawn-${tag}` });
  r.dispatch(ag, { mark: `dispatch-${tag}` });
  r.ret(ag, {
    res, attempt: at, outputs: [log], obs: [log], actual: 6, artifacts: [logArtifact(log.id, ag)],
    snapshot: { id: `ss:${tag}`, workspace: "ws:root", parent: base, writeSet: [`src/${n.slice(2)}`], fingerprint: `f-${n.slice(2)}`, attempt: at },
  }, { mark: `return-${tag}` });
  r.verify(nodeSubject(dag, n), contract, "accept", [log], { mark: `verify-${tag}` });
  r.settle(res, { mark: `settle-${tag}` });
  r.integrate({ dag, node: n }, at, sheet(n), { mark: `integrate-${tag}` });
}
const passMarks = (tags: readonly string[]): string[] => tags.flatMap((t) => ["spawn", "dispatch", "return", "verify", "settle", "integrate"].map((k) => `${k}-${t}`));

/** Events, fuel and charged compute of one pass, read off the log and the reservations. */
function passCost(r: Run, tags: readonly string[]): { events: number; fuel: number; compute: number } {
  const idx = passMarks(tags).map((m) => r.marks[m]).filter((i): i is number => i !== undefined);
  return {
    events: idx.length,
    fuel: idx.reduce((s, i) => s + (r.state.log[i]?.fuel ?? 0), 0),
    compute: tags.reduce((s, t) => s + (r.state.reservations[`rs:${t}`]?.charged ?? 0), 0),
  };
}

/** The next revision of dag:root, authored by neon. Nodes are unchanged unless `nodes` rewrites them. */
function nextDag(r: Run, nodes?: (ns: readonly DagNode[]) => readonly DagNode[]): DagArtifact {
  const cur = r.state.artifacts.dag["dag:root"]!.at(-1)!;
  return { ...cur, v: cur.v + 1, previous: { id: "dag:root", v: cur.v }, authoredBy: NEON, content: { ...cur.content, nodes: nodes ? nodes(cur.content.nodes) : cur.content.nodes } };
}
const replan = (r: Run, mark: string, o: { nodes?: (ns: readonly DagNode[]) => readonly DagNode[]; results?: readonly ResultsArtifact[]; expect?: "weakens_criteria" } = {}) =>
  r.send("proposePlan", A("ag:neon"), { dag: nextDag(r, o.nodes), results: o.results ?? [], evidence: [ws(r.state.artifacts.workspace["ws:root"]!.length)], reason: "new_evidence" },
    { mark, ...(o.expect ? { expect: o.expect } : {}) });

const dagSubject = (v: number) => artifactSubject("dag:root", v);
const valid = (s: State, key: string): boolean => { const st = s.standing[key as keyof State["standing"]]; return st?.tier === "accepted" && st.invalid === undefined; };
const workAttempts = (s: State, n: Node, contract: Ref): number =>
  Object.values(s.attempts).filter((t) => t.node.node === n && t.contract.id === contract.id && t.contract.v === contract.v && s.reservations[t.reservation]?.purpose === "work").length;
const count = (s: State, kind: string): number => s.log.filter((e) => e.disposition.kind === "accepted" && e.event.kind === kind).length;

/** Pass 1 in dag:root@1, the human's aggregate reject, the D077 probe and the replan to dag:root@2. */
function passOneAndReplan(r: Run): void {
  r.dispatch("ag:neon", { mark: "dispatchNeon" });
  runNode(r, "n:a", 1, "ss:0");
  runNode(r, "n:b", 1, "ss:a1");
  // The human judges the aggregate on the integrated workspace and rejects it; the commit records the rejection.
  r.human(dagSubject(1), ROOT_SHEET, "slot:human", "reject", [ws(3)], { mark: "judgeDag1" });
  r.commit(dagSubject(1), "sheet:root", { mark: "commitDag1" });
}

function replanToTwo(r: Run): void {
  // D077: a replan that swaps n:b's sheet for a new one whose only slot is optional is refused before any budget check.
  const lite: ResultsArtifact = { ...sheetOf("sheet:b-lite", "dag:root", "n:b", [{ ...SLOT.test, required: false }]), authoredBy: NEON };
  replan(r, "swapSheet", { nodes: (ns) => ns.map((x) => (x.id === "n:b" ? { ...x, results: "sheet:b-lite", contract: { id: "sheet:b-lite", v: 1 } } : x)), results: [lite], expect: "weakens_criteria" });
  replan(r, "replan2");
}

function finish(r: Run, dagV: number, evidence: number): void {
  r.human(dagSubject(dagV), ROOT_SHEET, "slot:human", "accept", [ws(evidence)], { mark: `judgeDag${dagV}` });
  r.commit(dagSubject(dagV), "sheet:root", { mark: `commitDag${dagV}` });
  r.ret("ag:neon", { res: "rs:neon", attempt: "at:neon", actual: 4 }, { mark: "returnNeon" });
  r.settle("rs:neon", { mark: "settleNeon" });
  r.send("halt", { kind: "controller" }, { reason: "root_accepted" }, { mark: "halt" });
}

const g034 = (r: Run, def: { id: string; designated: TerminalOutcome; maxEvents: number }): boolean =>
  !g03([{ world: { id: def.id, feasible: true, designated: def.designated, maxEvents: def.maxEvents }, final: r.state }]).some((v) => v.clause === "G03.4");

// ------------------------------------------------------------------ S06: reject, replan, re-verify, accept

const mainDesignated: TerminalOutcome = { kind: "accepted", subject: "artifact:dag:root@2" };
const main: ScenarioDef = {
  id: "S06", title: "Strategy: replan after an aggregate rejection", feasible: true, maxEvents: 80, designated: mainDesignated,
  // The aggregate ignores node standing (S06c), so the re-verified dag@2 nodes and the surviving dag@1 history (G03.4) are required too.
  required: ["node:dag:root@2/n:a", "node:dag:root@2/n:b", "node:dag:root@1/n:a", "node:dag:root@1/n:b"].map((subject) => ({ kind: "accepted", subject }) as const),
  expected: "Two workspace nodes (`n:a`, `n:b`, one deterministic test slot each) are executed, verified and integrated in dag:root@1. The human judges the DAG aggregate on the integrated workspace (`ws:root@3`) and rejects it; the commit records the rejection, so dag:root@1 is invalid for good (a fresh human accept cannot re-commit it) while both nodes stay valid accepted. A replan that swaps n:b's sheet is refused `weakens_criteria` (D077). The replan dag:root@2 keeps the Spec, the workspace, the node IDs and the sheets; neither node carries its acceptance over (A13), so both are re-run and re-integrated on top of the pass-1 head. A third n:a spawn is then refused `retry_limit`: one attempt per revision already filled the bound of 2, because the key has no revision (D073). The human accepts dag:root@2 on `ws:root@5` and the run halts `root_accepted`. The dag:root@1 node acceptances survive as history (G03.4).",
  seed,
  script: (r) => {
    passOneAndReplan(r);
    // dag:root@1 is invalid for good: a later human accept is recorded, but the reject beats it and the subject key is invalid anyway.
    r.human(dagSubject(1), ROOT_SHEET, "slot:human", "accept", [ws(3)], { mark: "reacceptDag1" });
    r.commit(dagSubject(1), "sheet:root", { mark: "recommitDag1", expect: "invalid_lifecycle" });
    const s1 = r.state;
    r.measure("dag@1 invalid kind after the rejecting commit", s1.standing["artifact:dag:root@1"]?.invalid?.kind ?? "none");
    r.measure("dag@1 nodes still valid accepted after the aggregate rejection", ["node:dag:root@1/n:a", "node:dag:root@1/n:b"].filter((k) => valid(s1, k)).length);
    replanToTwo(r);
    r.measure("dag@2 nodes accepted right after the replan (A13: no carry-over)", ["node:dag:root@2/n:a", "node:dag:root@2/n:b"].filter((k) => valid(r.state, k)).length);
    runNode(r, "n:a", 2, "ss:b1");
    runNode(r, "n:b", 2, "ss:a2");
    // The bound counts work attempts per (DAG id, node, contract version): attempt 1 in @1 and attempt 2 in @2 fill maxRetries = 2.
    r.spawn("ag:neon", { child: "ag:a2x", role: "executor", node: "n:a", res: "rs:a2x", env: 20, base: "ss:b2" }, { mark: "retryA", expect: "retry_limit" });
    finish(r, 2, 5);

    const one = passCost(r, ["a1", "b1"]), two = passCost(r, ["a2", "b2"]);
    const replanFuel = r.marks["replan2"] !== undefined ? r.state.log[r.marks["replan2"]]!.fuel : 0;
    r.measure("pass 1 (dag@1) node events / fuel / compute", `${one.events} / ${one.fuel} / ${one.compute}`);
    r.measure("pass 2 (dag@2) node events / fuel / compute", `${two.events} / ${two.fuel} / ${two.compute}`);
    r.measure("re-verification cost ratio pass2/pass1 (events, fuel, compute)", `${two.events / Math.max(1, one.events)}, ${two.fuel / Math.max(1, one.fuel)}, ${two.compute / Math.max(1, one.compute)}`);
    r.measure("extra events per node a replan costs (pass-2 node events + the proposePlan, per node)", (two.events + 1) / 2);
    r.measure("extra fuel per node a replan costs", (two.fuel + replanFuel) / 2);
    r.measure("work attempts on n:a under sheet:a@1 across both revisions (maxRetries 2)", workAttempts(r.state, "n:a", { id: "sheet:a", v: 1 }));
    r.measure("G03.4 dag@1 node acceptances still valid accepted at the end", ["node:dag:root@1/n:a", "node:dag:root@1/n:b"].filter((k) => valid(r.state, k)).length);
    r.measure("G03.4 holds on this run", g034(r, main) ? 1 : 0);
    r.measure("re-acceptances forced: replans / new artifact versions (refine)", `${count(r.state, "proposePlan")} / ${count(r.state, "refine")}`);
    r.note("The aggregate is not a pass count: both dag@1 nodes were valid accepted when the human's reject made dag@1 invalid `rejected`; the nodes stayed accepted and a later human accept could not re-commit dag@1 (`invalid_lifecycle`).");
    r.note("Re-verification is a full re-execution: the reducer has no revalidation event, and `integrate` needs a completed work attempt on the node of the new revision plus a candidate on the current head, so each unchanged node pays spawn, dispatch, return, verify, settle and integrate again, and mints a new workspace version with identical content. Compute is whatever the mock reports (6 per attempt in both passes).");
    r.note("Of the two re-acceptance routes (a new artifact version or a replan), this story used the replan once. For a DAG the routes coincide: a new DAG version is a replan. A node has no version of its own, so a replan is its only route.");
  },
  paths: [
    { name: "nodes accepted, aggregate rejected", marks: ["integrate-a1", "integrate-b1", "judgeDag1", "commitDag1", "recommitDag1"] },
    { name: "replan, re-verify, accept", marks: ["swapSheet", "replan2", "spawn-a2", "verify-a2", "integrate-a2", "integrate-b2", "retryA", "judgeDag2", "commitDag2", "halt"] },
  ],
  negatives: [
    { name: "skip the pass-2 test judgment on n:a: its integrate is refused and the DAG evidence (ws:root@5) is never minted", drop: ["verify-a2"], gate: "integrate-a2", reason: "missing_required_slot" },
    { name: "skip the pass-1 test judgment on n:a: its integrate is refused", drop: ["verify-a1"], gate: "integrate-a1", reason: "missing_required_slot" },
    { name: "skip the human's judgment of dag@2: the commit is refused", drop: ["judgeDag2"], gate: "commitDag2", reason: "missing_required_slot" },
  ],
};

// ------------------------------------------------------------------ S06b: a second rejection, a second replan, the retry bound

const retryDesignated: TerminalOutcome = { kind: "accepted", subject: "artifact:dag:root@4" };
const retry: ScenarioDef = {
  id: "S06", variant: "b", title: "Strategy: the retry bound across replans", feasible: true, maxEvents: 110, designated: retryDesignated,
  required: ["node:dag:root@4/n:a", "node:dag:root@4/n:b"].map((subject) => ({ kind: "accepted", subject }) as const),
  expected: "As S06 through pass 2, but the human rejects dag:root@2 as well. The second replan (dag:root@3, same nodes and sheets) cannot re-run either node: each spawn is refused `retry_limit`, because the key (dag:root, node, sheet@1) has no revision and already holds two attempts (D073). Without the human, the only way on is a new contract version: neon refines `sheet:a` and `sheet:b` to content-identical v2 (not a weakening, so allowed), which marks every acceptance on v1 stale (`contract_superseded`), history nodes of dag@1 and dag@2 included. A third replan (dag:root@4) re-pins both nodes to v2, the bound restarts, both nodes are re-run, the human accepts dag:root@4 and the run halts `root_accepted`.",
  seed,
  script: (r) => {
    passOneAndReplan(r);
    replanToTwo(r);
    runNode(r, "n:a", 2, "ss:b1");
    runNode(r, "n:b", 2, "ss:a2");
    r.human(dagSubject(2), ROOT_SHEET, "slot:human", "reject", [ws(5)], { mark: "judgeDag2" });
    r.commit(dagSubject(2), "sheet:root", { mark: "commitDag2" });
    replan(r, "replan3");
    r.spawn("ag:neon", { child: "ag:a3", role: "executor", node: "n:a", res: "rs:a3", env: 20, base: "ss:b2" }, { mark: "retryA3", expect: "retry_limit" });
    r.spawn("ag:neon", { child: "ag:b3", role: "executor", node: "n:b", res: "rs:b3", env: 20, base: "ss:b2" }, { mark: "retryB3", expect: "retry_limit" });
    const before = r.state;
    const historyBefore = Object.entries(before.standing).filter(([k, st]) => k.startsWith("node:") && st.tier === "accepted" && st.invalid === undefined).map(([k]) => k);
    // A content-identical sheet version is not a weakening, so the orchestrator may mint it; it resets the bound.
    for (const n of ["n:a", "n:b"] as const) {
      const v1 = r.state.artifacts.results[sheet(n)]![0]!;
      r.send("refine", A("ag:neon"), { target: { id: sheet(n), v: 1 }, next: { ...v1, v: 2, previous: { id: sheet(n), v: 1 }, authoredBy: NEON }, evidence: [], reason: "new_evidence" }, { mark: `launder-${n.slice(2)}` });
    }
    const staled = historyBefore.filter((k) => r.state.standing[k as keyof State["standing"]]?.invalid?.cause.kind === "contract_superseded");
    replan(r, "replan4", { nodes: (ns) => ns.map((x) => (x.id === "n:a" || x.id === "n:b" ? { ...x, contract: { id: x.results, v: 2 } } : x)) });
    runNode(r, "n:a", 3, "ss:b2", 2);
    runNode(r, "n:b", 3, "ss:a3", 2);
    finish(r, 4, 7);

    r.measure("retry_limit refusals in dag@3 (both nodes)", ["retryA3", "retryB3"].filter((m) => r.dispositionOf(m) === "retry_limit").length);
    r.measure("work attempts on n:a under sheet:a@1 when dag@3 asked for a third", workAttempts(before, "n:a", { id: "sheet:a", v: 1 }));
    r.measure("node acceptances valid before the sheet refines", historyBefore.length);
    r.measure("of those, made stale by the content-identical refines (contract_superseded)", staled.length);
    r.measure("G03.4 holds on this run", g034(r, retry) ? 1 : 0);
    r.measure("re-acceptances forced: replans / new artifact versions (refine)", `${count(r.state, "proposePlan")} / ${count(r.state, "refine")}`);
    r.note(`A second replan cannot re-run a node whose attempts reached maxRetries under the same contract version: both dag@3 spawns were refused retry_limit (D073: the key is (DAG id, node, contract version), so no number of replans resets it).`);
    r.note(`The orchestrator, with no human, reset the bound by refining each sheet to a content-identical v2 (weakensSheet only checks criteria and required slots). The price was every acceptance on v1: ${staled.join(", ")} went stale with cause contract_superseded, history nodes of non-current revisions included, so G03.4 fails on this run. The retry bound limits attempts per contract version only; across versions only fuel bounds them.`);
  },
  paths: [
    { name: "second rejection, retry bound", marks: ["judgeDag2", "commitDag2", "replan3", "retryA3", "retryB3"] },
    { name: "new contract versions, third replan, accept", marks: ["launder-a", "launder-b", "replan4", "integrate-a3", "integrate-b3", "judgeDag4", "commitDag4", "halt"] },
  ],
  negatives: [
    { name: "skip the test judgment on n:a under sheet:a@2: its integrate is refused", drop: ["verify-a3"], gate: "integrate-a3", reason: "missing_required_slot" },
  ],
};

// ------------------------------------------------------------------ S06c: an aggregate accepted with no node of its revision accepted

const hollowDesignated: TerminalOutcome = { kind: "accepted", subject: "artifact:dag:root@2" };
const hollow: ScenarioDef = {
  id: "S06", variant: "c", title: "Strategy: aggregate accepted with half of its revision re-run", feasible: true, maxEvents: 60, designated: hollowDesignated,
  expected: "As S06 through the replan to dag:root@2, then n:b is never re-run. The human first accepts dag:root@2 citing the pass-1 workspace `ws:root@3`; the commit is refused `missing_required_slot`, because since v3.4 (D096) independent evidence is a workspace version an integration of a node of the accepted revision produced, and `ws:root@3` was produced under dag:root@1. n:a is then re-run and integrated under dag:root@2 (`ws:root@4`), the human accepts again citing `ws:root@4`, and the commit accepts dag:root@2. The run halts `root_accepted` while n:b of dag:root@2 has no attempt at all: the narrowing needs one produced version of the plan, not that every node of it was accepted (D088 stays open).",
  seed,
  script: (r) => {
    passOneAndReplan(r);
    replanToTwo(r);
    // D096: the pass-1 workspace is not evidence for the replanned revision
    r.human(dagSubject(2), ROOT_SHEET, "slot:human", "accept", [ws(3)], { mark: "judgeHollow" });
    r.commit(dagSubject(2), "sheet:root", { mark: "commitHollow", expect: "missing_required_slot" });
    r.measure("dag@2 commit on the pass-1 workspace ws:root@3 (refused, D096)", r.dispositionOf("commitHollow") ?? "none");
    runNode(r, "n:a", 2, "ss:b1");
    finish(r, 2, 4);
    r.measure("dag@2 nodes valid accepted at root_accepted", ["node:dag:root@2/n:a", "node:dag:root@2/n:b"].filter((k) => valid(r.state, k)).length);
    r.measure("work attempts on dag@2 nodes", Object.values(r.state.attempts).filter((t) => t.node.dag.v === 2 && t.node.node !== "n:plan").length);
    r.note("Same root as D078 (S03) and contract §18, here after a replan. Before v3.4 the commit accepted dag:root@2 on the pass-1 workspace with no node of the revision attempted (the exhibit of D088 this variant used to be). Now one integration under the revision is needed, and only that: the commit still reads no node standing, so n:b of dag:root@2 never ran and the root is accepted (D088, a thesis question for FV09).");
  },
  paths: [{ name: "replan, refused on old evidence, one node re-run, accept", marks: ["commitDag1", "replan2", "judgeHollow", "commitHollow", "integrate-a2", "judgeDag2", "commitDag2", "halt"] }],
  negatives: [
    { name: "skip the human's accept citing the re-run's workspace: the pass-1 accept alone does not support dag@2 (D096)", drop: ["judgeDag2"], gate: "commitDag2", reason: "missing_required_slot" },
    { name: "skip the re-run's test judgment: n:a's integrate is refused and ws:root@4 is never minted", drop: ["verify-a2"], gate: "integrate-a2", reason: "missing_required_slot" },
  ],
};

export const scenario: readonly ScenarioDef[] = [main, retry, hollow];
