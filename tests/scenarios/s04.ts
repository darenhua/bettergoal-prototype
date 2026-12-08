// S04 Fidelity. The test passes but Codex abstains: nothing is accepted. The verification is strengthened (a new required slot under a
// newly qualified mutation runner), which forces a replan; a weak-test mutant survives and the rejection is permanent for that revision;
// a second replan finally gets every required slot valid. No acceptance until every required slot passes.
import type { DagArtifact, Judgment, QualificationKey, ResultsArtifact, Snapshot } from "../../contract/index.js";
import { A, ROOT, type ScenarioDef, artifactSubject, nodeSubject, stamp } from "./dsl.js";
import { KEY, SLOT, buildSeed } from "./seed.js";

const MUTANT: QualificationKey = { assessor: "mutant-runner", version: 1, scopeTag: "mutation" };
const mutantActor = { kind: "verifier", id: "mutants", key: MUTANT } as const;
const sheet1 = { id: "sheet:impl", v: 1 } as const;
const sheet2 = { id: "sheet:impl", v: 2 } as const;
const snap = (id: `ss:${string}`, attempt: `at:${string}`): Snapshot => ({ id, workspace: "ws:root", parent: "ss:0", writeSet: ["src/impl"], fingerprint: id, attempt });
const notes = (n: number) => ({ id: `art:impl-notes-${n}`, v: 1 }) as const;
const art = (n: number, agent: `ag:${string}`) => ({ id: `art:impl-notes-${n}`, v: 1, kind: "other", realizes: { id: "i:root", v: 1 }, represents: [], dependsOn: [], fidelity: "tok:notes", authoredBy: stamp(agent, "executor"), content: { ref: `tok:impl-${n}` } }) as const;
const mutantJudgment = (id: string, subject: Judgment["subject"], verdict: Judgment["verdict"], evidence: Judgment["evidence"], attempt: Judgment["attempt"]): Judgment => ({
  id: id as Judgment["id"], subject, contract: sheet2, slot: "slot:mutants", assessor: { kind: "external", source: "test-runner", id: "mutants" }, assessorKey: MUTANT,
  qualification: "q:mutant", verdict, evidence, findings: [], reason: "tok:mutation-score", ...(attempt !== undefined ? { attempt } : {}),
});

export const scenario: ScenarioDef = {
  id: "S04", title: "Fidelity growth", feasible: true, maxEvents: 120,
  designated: { kind: "accepted", subject: "artifact:dag:root@3" },
  required: [{ kind: "accepted", subject: "node:dag:root@3/n:impl" }],
  expected: "`n:impl` writes the workspace and is judged by a test slot and a Codex review slot. The test passes but Codex returns `uncertain` (it abstains): `integrate` is refused `required_uncertain`, nothing is accepted, and a later accept could never override the uncertain. The root strengthens the sheet to v2 (a required mutation slot) after qualifying the new runner: the old attempt can no longer integrate (`stale_contract`), so a replan (dag@2, node pinned to v2) and a new spawn are needed. The new attempt's weak-test mutant survives: the runner rejects, `integrate` records the rejection and the node of dag@2 is invalid for good. A second replan (dag@3) and a third attempt pass every required slot (test, mutants, a fresh review); `integrate` accepts, the human judges the DAG and the root is accepted. No acceptance happens before every required slot of the current contract is valid.",
  seed: () => buildSeed({
    nodes: [{ id: "n:impl", slots: [SLOT.test, SLOT.review], writes: ["src/impl"], compute: 40 }],
    params: { maxRetries: 3 },
    policy: { assessorKeys: { reviewer: [KEY.codex], verifier: [KEY.vitest, MUTANT], human: [KEY.human] } },
  }),
  script: (r) => {
    const impl = (v: number) => nodeSubject(v, "n:impl");
    const node = (v: number) => ({ dag: { id: "dag:root" as const, v }, node: "n:impl" as const });
    const neon = (kind: "yield" | "x" = "x") => { void kind; return A("ag:neon"); };
    r.dispatch("ag:neon", { mark: "dispatchNeon" });
    // ---- attempt 1 (contract v1): the test passes, Codex abstains
    r.spawn("ag:neon", { child: "ag:c1", role: "executor", node: "n:impl", res: "rs:c1", env: 15 }, { mark: "spawn1" });
    r.dispatch("ag:c1");
    r.ret("ag:c1", { res: "rs:c1", attempt: "at:c1", outputs: [notes(1)], obs: [notes(1)], snapshot: snap("ss:i1", "at:c1"), artifacts: [art(1, "ag:c1")], actual: 8 }, { mark: "return1" });
    r.verify(impl(1), sheet1, "accept", [notes(1)], { mark: "verify1" });
    r.settle("rs:c1");
    r.spawn("ag:neon", { child: "ag:codex1", role: "reviewer", node: "n:impl", res: "rs:codex1", env: 3, purpose: "review", base: "ss:i1", reviews: { agent: "ag:c1", target: impl(1), key: KEY.codex } });
    r.dispatch("ag:codex1");
    r.ret("ag:codex1", { res: "rs:codex1", attempt: "at:codex1", actual: 1, judgments: [r.review("ag:codex1", impl(1), sheet1, "uncertain", [notes(1)], { id: "j:abstain", findings: [{ id: "f:tests-weak", target: impl(1), class: "verification_defect", evidence: [], diagnosis: "tok:tests-too-weak-to-judge" }] })] }, { mark: "reviewUncertain" });
    r.settle("rs:codex1");
    r.integrate(node(1), "at:c1", "sheet:impl", { mark: "refuseUncertain", expect: "required_uncertain" });
    // ---- the test-quality subproblem: qualify a mutation runner, strengthen the sheet
    r.send("qualify", ROOT, { qualification: { id: "q:mutant", key: MUTANT, evidence: [{ id: "spec:root", v: 1 }], grantedBy: { kind: "root" }, judgments: [] } }, { mark: "qualify" });
    const v1 = r.state.artifacts.results["sheet:impl"]![0]!;
    const v2: ResultsArtifact = { ...v1, v: 2, previous: sheet1, authoredBy: { kind: "root" }, content: { ...v1.content, slots: [...v1.content.slots, { id: "slot:mutants", required: true, kind: "deterministic", accepts: [MUTANT] }] } };
    r.send("refine", ROOT, { target: sheet1, next: v2, evidence: [], reason: "evidence_insufficient" }, { mark: "refineSheet" });
    const refineAt = r.events.length;
    r.integrate(node(1), "at:c1", "sheet:impl", { mark: "refuseStale", expect: "stale_contract" });
    r.spawn("ag:neon", { child: "ag:c1x", role: "executor", node: "n:impl", contract: sheet2, res: "rs:c1x", env: 15 }, { mark: "refuseSpawnV2", expect: "stale_contract" });
    // a spawn made before the replan must pin node.contract (still v1): it is accepted, and its attempt can never integrate under v2
    r.spawn("ag:neon", { child: "ag:c1b", role: "executor", node: "n:impl", res: "rs:c1b", env: 12, base: "ss:0" }, { mark: "spawnStalePin" });
    r.dispatch("ag:c1b");
    r.ret("ag:c1b", { res: "rs:c1b", attempt: "at:c1b", outputs: [notes(4)], obs: [notes(4)], snapshot: snap("ss:i1b", "at:c1b"), artifacts: [art(4, "ag:c1b")], actual: 6 }, { mark: "returnStalePin" });
    r.settle("rs:c1b");
    r.integrate(node(1), "at:c1b", "sheet:impl", { mark: "refuseStalePin", expect: "stale_contract", id: "ev:s04x-stale-pin" });
    // ---- replan 1: the node is re-pinned to v2 (a new spawn pins node.contract)
    const dag1 = r.state.artifacts.dag["dag:root"]![0]!;
    const replan = (v: number): DagArtifact => ({ ...dag1, v, previous: { id: "dag:root", v: v - 1 }, authoredBy: stamp("ag:neon", "orchestrator"), content: { ...dag1.content, nodes: dag1.content.nodes.map((n) => (n.id === "n:impl" ? { ...n, contract: sheet2 } : n)) } });
    r.send("proposePlan", A("ag:neon"), { dag: replan(2), results: [], evidence: [], reason: "evidence_insufficient" }, { mark: "replan1" });
    const spawnsBetween = r.events.slice(refineAt).filter((e, i) => e.kind === "requestSpawn" && r.sent.find((s) => s.event === e)?.disposition === "accepted" && i < r.events.length).length;
    r.measure("spawns accepted between the refine and the replan", spawnsBetween);
    // ---- attempt 2 (contract v2): the weak-test mutant survives
    r.spawn("ag:neon", { child: "ag:c2", role: "executor", node: "n:impl", dag: 2, contract: sheet2, res: "rs:c2", env: 15 }, { mark: "spawn2" });
    r.dispatch("ag:c2");
    r.ret("ag:c2", { res: "rs:c2", attempt: "at:c2", outputs: [notes(2)], obs: [notes(2)], snapshot: snap("ss:i2", "at:c2"), artifacts: [art(2, "ag:c2")], actual: 8 }, { mark: "return2" });
    r.verify(impl(2), sheet2, "accept", [notes(2)], { mark: "verify2" });
    r.send("recordJudgment", mutantActor, { judgment: mutantJudgment("j:m2", impl(2), "reject", [notes(2)], "at:c2") }, { mark: "mutantSurvives" });
    r.settle("rs:c2");
    r.integrate(node(2), "at:c2", "sheet:impl", { mark: "integrateRejected" }); // an aggregate reject is recorded, not refused (D049)
    const st2 = r.state.standing["node:dag:root@2/n:impl"];
    r.measure("node dag@2 standing", st2?.invalid?.kind ?? st2?.tier ?? "none");
    r.integrate(node(2), "at:c2", "sheet:impl", { mark: "refuseRetry", expect: "invalid_lifecycle", id: "ev:s04x-retry" }); // the invalidation is permanent for the key
    // ---- replan 2 and attempt 3 (contract v2): every required slot is valid
    r.send("proposePlan", A("ag:neon"), { dag: replan(3), results: [], evidence: [], reason: "evidence_insufficient" }, { mark: "replan2" });
    r.spawn("ag:neon", { child: "ag:c3", role: "executor", node: "n:impl", dag: 3, contract: sheet2, res: "rs:c3", env: 15 }, { mark: "spawn3" });
    r.dispatch("ag:c3");
    r.ret("ag:c3", { res: "rs:c3", attempt: "at:c3", outputs: [notes(3)], obs: [notes(3)], snapshot: snap("ss:i3", "at:c3"), artifacts: [art(3, "ag:c3")], actual: 8 }, { mark: "return3" });
    r.verify(impl(3), sheet2, "accept", [notes(3)], { mark: "verify3" });
    r.send("recordJudgment", mutantActor, { judgment: mutantJudgment("j:m3", impl(3), "accept", [notes(3)], "at:c3") }, { mark: "mutantKilled" });
    r.settle("rs:c3");
    r.spawn("ag:neon", { child: "ag:codex2", role: "reviewer", node: "n:impl", dag: 3, contract: sheet2, res: "rs:codex2", env: 3, purpose: "review", base: "ss:i3", reviews: { agent: "ag:c3", target: impl(3), key: KEY.codex } });
    r.dispatch("ag:codex2");
    r.ret("ag:codex2", { res: "rs:codex2", attempt: "at:codex2", actual: 1, judgments: [r.review("ag:codex2", impl(3), sheet2, "accept", [notes(3)], { id: "j:review3" })] }, { mark: "review3" });
    r.settle("rs:codex2");
    r.integrate(node(3), "at:c3", "sheet:impl", { mark: "integrate3" });
    r.ret("ag:neon", { res: "rs:neon", attempt: "at:neon", actual: 5 }, { mark: "returnNeon" });
    r.settle("rs:neon");
    const dag = artifactSubject("dag:root", 3);
    r.human(dag, { id: "sheet:root", v: 1 }, "slot:human", "accept", [{ id: "ws:root", v: 2 }], { mark: "judgeDag" });
    r.commit(dag, "sheet:root", { mark: "commitDag" });
    r.send("halt", { kind: "controller" }, { reason: "root_accepted" }, { mark: "halt" });
    r.measure("replans forced by the strengthened contract", 1);
    r.measure("replans forced by the recorded rejection", 1);
    r.measure("work attempts under contract v2", Object.values(r.state.attempts).filter((t) => t.contract.v === 2 && r.state.reservations[t.reservation]?.purpose === "work").length);
    r.note("A strengthened workspace-node sheet needed a replan before any new attempt could integrate: a spawn pins `node.contract` (v1 until the replan), so a spawn on v2 is `stale_contract`, and the spawn on v1 that the controller could still make (`spawnStalePin`) produced an attempt that can never integrate (`refuseStalePin`, `stale_contract`): it spent escrow and a retry for nothing.");
    r.note("The Codex `uncertain` on contract v1 was permanent for that subject and contract: only a new contract version and a new DAG revision (a new subject) produced a fresh review.");
    void neon;
  },
  paths: [
    { name: "abstain -> strengthen -> replan -> mutant survives -> replan -> accept", marks: ["return1", "verify1", "reviewUncertain", "refuseUncertain", "qualify", "refineSheet", "refuseStale", "refuseSpawnV2", "spawnStalePin", "refuseStalePin", "replan1", "spawn2", "mutantSurvives", "integrateRejected", "refuseRetry", "replan2", "spawn3", "mutantKilled", "review3", "integrate3", "judgeDag", "commitDag"] },
  ],
  negatives: [
    { name: "skip Codex's judgment on attempt 1: integrate is refused with the slot missing, not uncertain", drop: ["reviewUncertain"], gate: "refuseUncertain", reason: "missing_required_slot", stillReaches: true },
    { name: "skip the qualification of the mutation runner: its verdict is inapplicable, so the attempt cannot be rejected or accepted on it", drop: ["qualify"], gate: "integrateRejected", reason: "missing_required_slot" },
    { name: "skip the mutation runner's accept on attempt 3: integrate is refused", drop: ["mutantKilled"], gate: "integrate3", reason: "missing_required_slot" },
    { name: "skip the final review: integrate is refused", drop: ["review3"], gate: "integrate3", reason: "missing_required_slot" },
  ],
};
