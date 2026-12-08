// S08 Races (sub-spec §6 S08, parent T14). Two branches on one base: one integrates, the other must integrate afresh on
// the new head; a mid-flight root refine of a node's sheet, a steered epoch and the late return under the old epoch;
// a mid-flight replan that cancels the actor on the changed node and re-pins the actor on an identical one; an explicit
// cancel and its cancelled return; a duplicate delivery, a re-sent result, a second return, a double settle and a settle
// of an active actor. Every snapshot parent, spawn base and DAG version after the race is written out, never read from
// state, so a negative replay cannot drift onto a head the dropped event never produced.
import type { AgentId, DagArtifact, EventOf, OtherArtifact, ResultsArtifact, SeedEvent, Snapshot } from "../../contract/index.js";
import { canonical, haltFrontier, haltReasonHolds, protectedState } from "../../contract/invariants.js";
import { A, CTL, ROOT, type Run, type ScenarioDef, artifactSubject, nodeSubject, stamp } from "./dsl.js";
import { KEY, SLOT, buildSeed, sheetOf } from "./seed.js";

const NEON: AgentId = "ag:neon";
const D1 = { id: "dag:root", v: 1 } as const;
const D2 = { id: "dag:root", v: 2 } as const;
const sheet = (n: string, v = 1) => ({ id: `sheet:${n}` as const, v });
const LINT = { id: "slot:lint", required: true, kind: "deterministic", accepts: [KEY.vitest] } as const;

const seed = (): SeedEvent => buildSeed({
  params: { slots: 6, maxRetries: 2 },
  nodes: (["a", "b", "c", "d", "e"] as const).map((x) => ({ id: `n:${x}` as const, slots: [SLOT.test], writes: [x], compute: 20 })),
});

/** The root's strengthened contract for n:c: slot:test kept, a second required deterministic slot added. */
const sheetC2: ResultsArtifact = { ...sheetOf("sheet:c", "dag:root", "n:c", [SLOT.test, LINT]), v: 2, previous: { id: "sheet:c", v: 1 }, authoredBy: { kind: "root" } };

/** dag:root@2: every node canonically identical except n:c, which re-pins the strengthened sheet:c@2. */
const dagV2 = (): DagArtifact => {
  const v1 = seed().payload.dag;
  return {
    ...v1, v: 2, previous: { id: "dag:root", v: 1 }, authoredBy: stamp(NEON, "orchestrator"),
    content: { ...v1.content, nodes: v1.content.nodes.map((n) => (n.id === "n:c" ? { ...n, contract: sheet("c", 2) } : n)) },
  };
};

const snap = (id: `ss:${string}`, parent: `ss:${string}`, writes: readonly string[], attempt: `at:${string}`): Snapshot =>
  ({ id, workspace: "ws:root", parent, writeSet: writes, fingerprint: id.slice(3), attempt });
const note = (id: `art:${string}`, agent: AgentId): OtherArtifact => ({
  id, v: 1, kind: "other", realizes: { id: "i:root", v: 1 }, represents: [], dependsOn: [], fidelity: "tok:notes",
  authoredBy: { kind: "agent", agent, role: "executor" }, content: { ref: "tok:observed" },
});
const aNotes = { id: "art:a-notes", v: 1 } as const;

function exec(r: Run, child: AgentId, node: `n:${string}`, base: `ss:${string}`, o: { dag?: number; contract?: { id: `sheet:${string}`; v: number }; mark?: string; expect?: "stale_contract" } = {}) {
  const res = `rs:${child.slice(3)}` as const;
  return r.spawn(NEON, { child, role: "executor", node, res, env: 8, dag: o.dag ?? 1, base, ...(o.contract ? { contract: o.contract } : {}) }, { ...(o.mark ? { mark: o.mark } : {}), ...(o.expect ? { expect: o.expect } : {}) });
}

const pendingOf = (r: Run, kind: string): number => r.state.pendingEffects.filter((x) => x.kind === kind).length;

export const scenario: ScenarioDef = {
  id: "S08", title: "Races", feasible: true, maxEvents: 90,
  designated: { kind: "accepted", subject: "artifact:dag:root@2" },
  // the race winner, the loser and the third branch, and both revision-2 nodes, each through its own judged integration (the DAG aggregate ignores nodes)
  required: (["node:dag:root@1/n:a", "node:dag:root@1/n:b", "node:dag:root@1/n:e", "node:dag:root@2/n:c", "node:dag:root@2/n:d"] as const).map((subject) => ({ kind: "accepted", subject })),
  expected:
    "Five workspace nodes, each with one seeded deterministic slot. Race: executors on n:a, n:b and n:e are spawned on `ss:0`; n:a integrates first, so the integrates of n:b and n:e are `stale_base`, and each gets a fresh executor (within maxRetries 2) whose candidate's parent is the new head. n:b is judged only after its rebased candidate exists and integrates. n:e is judged on its stale first candidate (`at:e1`); its rebased candidate (`at:e2`) is then refused `missing_required_slot` on that judgment (v3.4, D094: an accept supports only the attempt it names), is judged afresh, and integrates. A duplicate delivery is `duplicate` with protected state unchanged, a re-sent result with the same attempt ID is `malformed_payload`, a second return from a returned actor is `agent_not_active`, a double settle is `reservation_settled`, and settling an active actor is `invalid_lifecycle`. Mid-flight, the root strengthens sheet:c (cancelRequested on n:c's executor), neon steers that executor to the new contract (epoch 1), and its late completed return under epoch 0 is, under A14, ACCEPTED as an `observation` attempt rather than rejected or a no-op as the sub-spec says; its integrate is refused. An executor spawned under the new sheet version is `stale_contract` until a replan re-pins n:c. neon cancels n:d's first executor (cancelled return). A mid-flight replan (dag:root@2, n:c re-pinned to sheet:c@2) cancels the executor on n:c and re-pins the executor on the identical n:d, which then integrates in revision 2; n:c integrates under sheet:c@2 with both slots judged. The human judges dag:root@2 citing ws:root@6, the controller commits it, and the run halts `root_accepted`.",
  seed,
  script: (r) => {
    r.dispatch(NEON, { mark: "dispatchNeon" });

    // ------------------------------------------------ the race: three executors on ss:0
    exec(r, "ag:a1", "n:a", "ss:0", { mark: "spawnA1" });
    exec(r, "ag:b1", "n:b", "ss:0", { mark: "spawnB1" });
    exec(r, "ag:e1", "n:e", "ss:0", { mark: "spawnE1" });
    r.dispatch("ag:a1");
    r.dispatch("ag:b1");
    r.dispatch("ag:e1");
    const retA1 = r.ret("ag:a1", { res: "rs:a1", attempt: "at:a1", snapshot: snap("ss:a1", "ss:0", ["a"], "at:a1"), artifacts: [note("art:a-notes", "ag:a1")], outputs: [aNotes], obs: [aNotes], actual: 3 }, { mark: "retA1" });

    // duplicate delivery of the same event ID: recorded as duplicate, nothing protected changes
    const before = canonical(protectedState(r.state));
    const retEv = retA1.event as EventOf<"submitReturn">;
    r.send("submitReturn", retEv.actor, retEv.payload, { id: retEv.id, expect: "duplicate", mark: "dupA1" });
    r.measure("duplicate delivery left protected state unchanged (1 = yes)", before === canonical(protectedState(r.state)) ? 1 : 0);
    // the same result re-sent under a new event ID: the attempt ID is reused, so common rule 5 fires before the agent check
    r.send("submitReturn", retEv.actor, retEv.payload, { expect: "malformed_payload", mark: "redeliverA1" });
    // a second, distinct return from the returned actor
    r.ret("ag:a1", { res: "rs:a1", attempt: "at:a1-again", snapshot: snap("ss:a1-again", "ss:0", ["a"], "at:a1-again"), actual: 3 }, { expect: "agent_not_active", mark: "secondReturnA1" });

    r.ret("ag:b1", { res: "rs:b1", attempt: "at:b1", snapshot: snap("ss:b1", "ss:0", ["b"], "at:b1"), actual: 3 }, { mark: "retB1" });
    r.ret("ag:e1", { res: "rs:e1", attempt: "at:e1", snapshot: snap("ss:e1", "ss:0", ["e"], "at:e1"), actual: 3 }, { mark: "retE1" });
    r.verify(nodeSubject(1, "n:a"), sheet("a"), "accept", [aNotes], { mark: "verifyA", attempt: "at:a1" });
    // n:e is judged on its first candidate (at:e1, based on ss:0); n:b is deliberately left unjudged until its rebased candidate exists
    r.verify(nodeSubject(1, "n:e"), sheet("e"), "accept", [], { mark: "verifyE1", attempt: "at:e1" });
    r.integrate({ dag: D1, node: "n:a" }, "at:a1", "sheet:a", { mark: "integrateA", integration: "ig:a" }); // ws:root@2, head ss:a1
    r.integrate({ dag: D1, node: "n:b" }, "at:b1", "sheet:b", { expect: "stale_base", mark: "integrateB1" });
    r.integrate({ dag: D1, node: "n:e" }, "at:e1", "sheet:e", { expect: "stale_base", mark: "integrateE1" });

    r.settle("rs:a1", { mark: "settleA1" });
    r.settle("rs:a1", { expect: "reservation_settled", mark: "doubleSettleA1" });
    r.settle("rs:neon", { expect: "invalid_lifecycle", mark: "settleActive" });
    r.settle("rs:b1");
    r.settle("rs:e1");

    // ------------------------------------------------ the second branch integrates afresh on ss:a1
    exec(r, "ag:b2", "n:b", "ss:a1", { mark: "spawnB2" });
    r.dispatch("ag:b2");
    r.ret("ag:b2", { res: "rs:b2", attempt: "at:b2", snapshot: snap("ss:b2", "ss:a1", ["b"], "at:b2"), actual: 3 }, { mark: "retB2" });
    r.verify(nodeSubject(1, "n:b"), sheet("b"), "accept", [], { mark: "verifyB2", attempt: "at:b2" });
    r.integrate({ dag: D1, node: "n:b" }, "at:b2", "sheet:b", { mark: "integrateB2", integration: "ig:b" }); // ws:root@3, head ss:b2
    r.settle("rs:b2");

    // n:e's rebased candidate: the judgment of the stale one (at:e1) does not support it (v3.4, D094), so it needs a fresh verification of at:e2
    exec(r, "ag:e2", "n:e", "ss:b2", { mark: "spawnE2" });
    r.dispatch("ag:e2");
    r.ret("ag:e2", { res: "rs:e2", attempt: "at:e2", snapshot: snap("ss:e2", "ss:b2", ["e"], "at:e2"), actual: 3 }, { mark: "retE2" });
    const owed = haltFrontier(r.state);
    r.measure("S08 D094: halt frontier lists verify (n:e, slot:test) while at:e2 has no judgment of its own (1 = yes)", owed.includes("cand:verify:node:dag:root@1/n:e/slot:test") ? 1 : 0);
    r.measure("S08 D094: halt frontier lists integrate n:e while only the stale at:e1 is judged (0 = no)", owed.includes("cand:integrate:node:dag:root@1/n:e") ? 1 : 0);
    r.integrate({ dag: D1, node: "n:e" }, "at:e2", "sheet:e", { expect: "missing_required_slot", mark: "integrateE2Stale", integration: "ig:e" });
    r.verify(nodeSubject(1, "n:e"), sheet("e"), "accept", [], { mark: "verifyE2", attempt: "at:e2" });
    r.measure("S08 D094: halt frontier lists integrate n:e once at:e2 is judged (1 = yes)", haltFrontier(r.state).includes("cand:integrate:node:dag:root@1/n:e") ? 1 : 0);
    r.integrate({ dag: D1, node: "n:e" }, "at:e2", "sheet:e", { mark: "integrateE2", integration: "ig:e" }); // ws:root@4, head ss:e2
    r.measure("S08 D094: n:e's basis cites the judgment that names at:e2 (1 = yes)", r.state.judgments[r.state.standing["node:dag:root@1/n:e"]?.basis?.judgments["slot:test"] ?? "j:none"]?.attempt === "at:e2" ? 1 : 0);
    r.measure("S08 D094: judgments on n:e at its integration (one per candidate)", r.state.sheets["sheet:e"]?.judgments.length ?? 0);
    r.measure("S08 D094: runVerifier pending for n:e after its integration", r.state.pendingEffects.filter((x) => x.kind === "runVerifier" && x.subject.kind === "node" && x.subject.node === "n:e").length);
    r.settle("rs:e2");

    // ------------------------------------------------ mid-flight refine of n:c's sheet, a steered epoch, the late return
    exec(r, "ag:c1", "n:c", "ss:e2", { mark: "spawnC1" });
    r.dispatch("ag:c1");
    r.send("refine", ROOT, { target: sheet("c"), next: sheetC2, evidence: [], reason: "evidence_insufficient" }, { mark: "refineC" });
    r.measure("refine set cancelRequested on n:c's executor (1 = yes)", r.state.agents["ag:c1"]?.cancelRequested === true ? 1 : 0);
    r.send("proposeSteering", A(NEON), { target: "ag:c1", message: "m:steer-c1", directive: "tok:adopt-lint", evidence: [], changes: { contract: sheet("c", 2) } }, { mark: "steerC1" });
    r.measure("ag:c1 epoch after steering", r.state.agents["ag:c1"]?.epoch ?? -1);
    r.ret("ag:c1", { res: "rs:c1", attempt: "at:c1", snapshot: snap("ss:c1", "ss:e2", ["c"], "at:c1"), actual: 3, epoch: 0 }, { mark: "lateReturnC1" });
    const att = r.state.attempts["at:c1"];
    r.measure("late return under the old epoch: attempt disposition", att?.disposition ?? "none");
    if (!r.opts.lenient && att?.disposition !== "observation") throw new Error(`S08: the stale-epoch return of ag:c1 is ${att?.disposition ?? "missing"}, not an observation (A14)`);
    r.measure("late return under the old epoch: ag:c1 status", r.state.agents["ag:c1"]?.status ?? "none");
    r.integrate({ dag: D1, node: "n:c" }, "at:c1", "sheet:c", { expect: "invalid_lifecycle", mark: "integrateObservation" });
    r.measure("deliver effects pending for the steer ag:c1 never acked (it returned first)", r.state.pendingEffects.filter((x) => x.kind === "deliver" && x.agent === "ag:c1").length);
    r.settle("rs:c1");
    // the strengthened contract cannot be worked on until a replan re-pins the node (D039)
    exec(r, "ag:c-v2", "n:c", "ss:e2", { contract: sheet("c", 2), expect: "stale_contract", mark: "spawnUnderNewContract" });

    // ------------------------------------------------ an explicit cancel and the cancelled return
    exec(r, "ag:d0", "n:d", "ss:e2", { mark: "spawnD0" });
    r.dispatch("ag:d0");
    r.send("cancel", A(NEON), { agent: "ag:d0", reason: "authorized_alternative" }, { mark: "cancelD0" });
    r.ret("ag:d0", { res: "rs:d0", attempt: "at:d0", outcome: "cancelled", actual: 1 }, { mark: "cancelledReturnD0" });
    r.measure("cancelled return: ag:d0 status", r.state.agents["ag:d0"]?.status ?? "none");
    r.send("cancel", A(NEON), { agent: "ag:d0", reason: "authorized_alternative" }, { expect: "agent_not_active", mark: "cancelAgain" });
    r.settle("rs:d0", { mark: "settleD0" });

    // ------------------------------------------------ mid-flight replan: cancel on the changed node, re-pin on the identical one
    exec(r, "ag:c2", "n:c", "ss:e2", { mark: "spawnC2" }); // pins node.contract = sheet:c@1, a superseded version: accepted
    exec(r, "ag:d1", "n:d", "ss:e2", { mark: "spawnD1" });
    r.dispatch("ag:c2");
    r.dispatch("ag:d1");
    r.send("proposePlan", A(NEON), { dag: dagV2(), results: [], evidence: [aNotes], reason: "new_evidence" }, { mark: "replan" });
    r.measure("replan: ag:c2 (changed node) cancelRequested (1 = yes)", r.state.agents["ag:c2"]?.cancelRequested === true ? 1 : 0);
    r.measure("replan: ag:d1 (identical node) re-pinned to revision", r.state.agents["ag:d1"]?.assignment.dag.v ?? -1);
    r.measure("replan: ag:d1 cancelRequested (0 = kept running)", r.state.agents["ag:d1"]?.cancelRequested === true ? 1 : 0);
    r.ret("ag:c2", { res: "rs:c2", attempt: "at:c2", outcome: "cancelled", actual: 1 }, { mark: "cancelledReturnC2" });
    r.settle("rs:c2");
    r.ret("ag:d1", { res: "rs:d1", attempt: "at:d1", snapshot: snap("ss:d1", "ss:e2", ["d"], "at:d1"), actual: 3 }, { mark: "retD1" });
    r.verify(nodeSubject(2, "n:d"), sheet("d"), "accept", [], { mark: "verifyD1", attempt: "at:d1" });
    r.integrate({ dag: D2, node: "n:d" }, "at:d1", "sheet:d", { mark: "integrateD1", integration: "ig:d" }); // ws:root@5, head ss:d1
    r.settle("rs:d1");
    exec(r, "ag:c3", "n:c", "ss:d1", { dag: 2, contract: sheet("c", 2), mark: "spawnC3" });
    r.dispatch("ag:c3");
    r.ret("ag:c3", { res: "rs:c3", attempt: "at:c3", snapshot: snap("ss:c3", "ss:d1", ["c"], "at:c3"), actual: 3 }, { mark: "retC3" });
    r.verify(nodeSubject(2, "n:c"), sheet("c", 2), "accept", [], { mark: "verifyC3test", attempt: "at:c3" });
    r.verify(nodeSubject(2, "n:c"), sheet("c", 2), "accept", [], { slot: "slot:lint", mark: "verifyC3lint", attempt: "at:c3" });
    r.integrate({ dag: D2, node: "n:c" }, "at:c3", "sheet:c", { mark: "integrateC3", integration: "ig:c" }); // ws:root@6, head ss:c3
    r.settle("rs:c3");

    // ------------------------------------------------ the root DAG
    r.ret(NEON, { res: "rs:neon", attempt: "at:neon", actual: 4 }, { mark: "retNeon" });
    r.settle("rs:neon", { mark: "settleNeon" });
    // no actor is active and nothing is left but the human's DAG judgment; the only thing left in pendingEffects is the deliver of the steer ag:c1 never acked
    r.measure("quiet-halt probe: active actors", Object.values(r.state.agents).filter((a) => ["queued", "running", "waiting"].includes(a.status)).length);
    r.measure("quiet-halt probe: halt frontier size", haltFrontier(r.state).length);
    r.measure("quiet-halt probe: pending effects", r.state.pendingEffects.map((x) => `${x.kind}${"agent" in x ? `(${x.agent})` : ""}`).join(",") || "none");
    r.measure("quiet-halt probe: halt no_legal_action holds (v3.3, D082: the dead `deliver` is drained)", haltReasonHolds(r.state, "no_legal_action") ? "yes" : "no");
    const dag = artifactSubject("dag:root", 2);
    r.human(dag, { id: "sheet:root", v: 1 }, "slot:human", "accept", [{ id: "ws:root", v: 6 }], { mark: "judgeDag" });
    r.commit(dag, "sheet:root", { mark: "commitDag" });
    const oldRevisionAccepted = ["n:a", "n:b", "n:e"].filter((n) => {
      const st = r.state.standing[`node:dag:root@1/${n}`];
      return st?.tier === "accepted" && st.invalid === undefined;
    }).length;
    r.measure("revision-1 nodes accepted before the replan and still valid accepted (G03.4)", oldRevisionAccepted);
    r.measure("pending deliver at the end", pendingOf(r, "deliver"));
    r.measure("pending runVerifier at the end", pendingOf(r, "runVerifier"));
    r.send("halt", CTL, { reason: "root_accepted" }, { mark: "halt" });

    r.note("S08: restate the expected outcome under A14. Sub-spec §6 S08 expects the old return rejected or a no-op. Under A14 the late completed return of ag:c1 under epoch 0 (current 1) is ACCEPTED: it records attempt at:c1 with disposition observation, closes the frame (status returned, slot released, a wake to neon), emits no runVerifier, and an integrate of it is refused invalid_lifecycle (the attempt is not work). It also counts toward n:c's retry bound under sheet:c@1.");
    r.note("Duplicate result: the same event ID is `duplicate`; the same payload under a new event ID is `malformed_payload` (the attempt and snapshot IDs are reused, common rule 5), not `duplicate_return`, which no event can reach (D059).");
    r.note("D094 closed in v3.4. A judgment names the work attempt it is about, and `integrate` counts an accept only when it names the integrated attempt (I10.6). n:e's first candidate (at:e1, ss:0) was judged accept and refused `stale_base`; its rebased candidate (at:e2, ss:b2) was then refused `missing_required_slot` on that stale verdict and integrated only after a verification of at:e2. Until v3.3 verdicts were keyed by (node subject, contract version, slot) and the rebased candidate integrated on the stale verdict: I10 'conflicting writes require new verification' was not enforced.");
    r.note("Before v3.3 (D082) a steer that the target never acked before returning left its `deliver` effect pending for good (only ackSteering drained it, and a returned actor cannot ack), so no quiet halt was ever legal and the run could end only on deadline, fuel or a root `cancelled`. Now every effect addressed to an actor that is no longer active is drained at once; the probe above shows `halt no_legal_action` holds.");
    r.note("After the root refines a workspace node's sheet, neon can still spawn executors on that node under the superseded version (ag:c2 pins sheet:c@1); their work can never integrate (stale_contract) until a replan re-pins the node.");
  },
  paths: [
    { name: "race: one branch integrates, the other is stale and integrates afresh", marks: ["spawnA1", "spawnB1", "retA1", "retB1", "verifyA", "integrateA", "integrateB1", "spawnB2", "retB2", "verifyB2", "integrateB2", "judgeDag", "commitDag", "halt"] },
    { name: "duplicates and settles", marks: ["retA1", "dupA1", "redeliverA1", "secondReturnA1", "settleA1", "doubleSettleA1", "settleActive"] },
    { name: "mid-flight refine, steered epoch, late return as observation", marks: ["spawnC1", "refineC", "steerC1", "lateReturnC1", "integrateObservation", "spawnUnderNewContract"] },
    { name: "cancel and the cancelled return", marks: ["spawnD0", "cancelD0", "cancelledReturnD0", "cancelAgain", "settleD0"] },
    { name: "mid-flight replan: cancel the changed node, re-pin the identical one", marks: ["spawnC2", "spawnD1", "replan", "cancelledReturnC2", "retD1", "verifyD1", "integrateD1", "spawnC3", "retC3", "verifyC3test", "verifyC3lint", "integrateC3"] },
    { name: "n:e: a stale candidate's verdict does not support the rebased candidate", marks: ["retE1", "verifyE1", "integrateE1", "spawnE2", "retE2", "integrateE2Stale", "verifyE2", "integrateE2"] },
  ],
  negatives: [
    { name: "skip the verifier's judgment of the second n:b branch: integrate is refused", drop: ["verifyB2"], gate: "integrateB2", reason: "missing_required_slot" },
    { name: "skip the fresh verification of at:e2, leaving the stale at:e1 judgment: the rebased integrate is refused (D094)", drop: ["verifyE2"], gate: "integrateE2", reason: "missing_required_slot" },
    { name: "skip the new lint slot's judgment under sheet:c@2: integrate is refused", drop: ["verifyC3lint"], gate: "integrateC3", reason: "missing_required_slot" },
    { name: "skip the human's judgment of dag:root@2: the commit is refused", drop: ["judgeDag"], gate: "commitDag", reason: "missing_required_slot" },
  ],
};
