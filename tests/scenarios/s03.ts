// S03 Nested supervision. A complex node decomposes. A child orchestrator owns the child DAG, delegates an executor and reviewers, a
// checkpoint review feeds back to the child, the parent steers, the child returns and the PARENT integrates and verifies on its own.
// Key path: checkpoint -> requestReview -> reviewer finding -> steer -> ack (new epoch) -> return -> child aggregate commit -> parent commit.
import type { DagArtifact, Idea, Problem, ResultsArtifact, Snapshot } from "../../contract/index.js";
import { type ScenarioDef, artifactSubject, nodeSubject, stamp } from "./dsl.js";
import { KEY, SLOT, buildSeed, sheetOf } from "./seed.js";

const neonStamp = stamp("ag:neon", "orchestrator");
const realizes = { id: "i:root", v: 1 } as const;
const login = nodeSubject({ id: "dag:auth", v: 1 }, "n:login");
const loginSheet = { id: "sheet:login", v: 1 } as const;
const authNode = nodeSubject(2, "n:auth");
const authSheet = { id: "sheet:auth", v: 1 } as const;
const ws = (v: number) => ({ id: "ws:auth", v }) as const;
const notes = { id: "art:login-notes", v: 1 } as const;

const problemLogin: Problem = { id: "p:login", v: 1, objective: "tok:login", criteria: [], context: [], cause: { kind: "induced", by: { id: "i:root", v: 2 }, diagnosis: "complexity" }, authoredBy: neonStamp };
const ideaV2: Idea = { id: "i:root", v: 2, problem: { id: "p:root", v: 1 }, subproblems: ["p:login"], description: "tok:first-with-login", deps: [], reuses: [], authoredBy: neonStamp };

const authDag: DagArtifact = {
  id: "dag:auth", v: 1, kind: "dag", realizes, represents: [{ kind: "idea", ref: realizes }], dependsOn: [], fidelity: "tok:auth", authoredBy: neonStamp,
  content: {
    targetSpec: { id: "spec:root", v: 1 }, workspace: "ws:auth", results: "sheet:auth-agg", budget: { compute: 30, deadline: 900 },
    nodes: [{ id: "n:login", idea: realizes, target: { output: "workspace", allowedWrites: ["src/auth"] }, prerequisites: [], results: "sheet:login", contract: loginSheet, budget: { compute: 25, deadline: 900 } }],
    checkpoints: [{ id: "cp:login", nodes: ["n:login"], gates: [], criteria: ["c:root"] }],
  },
};
const authSheets: ResultsArtifact[] = [
  { ...sheetOf("sheet:auth-agg", "dag:auth", undefined, [SLOT.human]), authoredBy: neonStamp },
  { ...sheetOf("sheet:login", "dag:auth", "n:login", [SLOT.test, SLOT.review]), authoredBy: neonStamp },
];
const authWorkspace = { id: "ws:auth", v: 1, kind: "workspace", realizes, represents: [], dependsOn: [], fidelity: "tok:ws", authoredBy: neonStamp, content: { location: "tok:ws-auth", head: "ss:0" } } as const;

export const scenario: ScenarioDef = {
  id: "S03", title: "Nested supervision", feasible: true, maxEvents: 120,
  designated: { kind: "accepted", subject: "artifact:dag:root@2" },
  required: [
    { kind: "accepted", subject: "node:dag:auth@1/n:login" }, { kind: "accepted", subject: "artifact:dag:auth@1" }, { kind: "accepted", subject: "node:dag:root@2/n:auth" },
  ],
  expected: "The root orchestrator decomposes the root Idea (complexity), attaches a child DAG `dag:auth` to the delegating node `n:auth` (`proposePlan`, a new logical DAG plus a root revision) and spawns a child orchestrator `ag:neon2`. `ag:neon2` delegates an executor and reviewers. The executor's checkpoint opens a review: a reviewer reports a finding (a claim, not a verdict), `ag:neon2` steers (epoch bump), the executor acknowledges under the new epoch and returns; the test runner and a second reviewer judge `n:login`; the controller integrates it. `ag:neon2` returns and the parent does NOT accept `n:auth` on that return: the child aggregate needs the human's independent-evidence judgment and a commit, and the parent's own test slot needs the runner's judgment before `n:auth` is committed. Root DAG accepted last.",
  seed: () => buildSeed({ nodes: [{ id: "n:auth", slots: [SLOT.test], compute: 40 }], params: { slots: 3 } }),
  script: (r) => {
    r.dispatch("ag:neon", { mark: "dispatchNeon" });
    r.send("decompose", { kind: "agent", agent: "ag:neon", epoch: 0 }, { idea: realizes, diagnosis: "complexity", evidence: [], induced: [problemLogin], nextIdea: ideaV2 }, { mark: "decompose" });
    r.send("proposePlan", { kind: "agent", agent: "ag:neon", epoch: 0 }, { dag: authDag, results: authSheets, workspace: authWorkspace, evidence: [], reason: "complexity" }, { mark: "planChild" });
    r.note(`Review queue at planning time (before any work on dag:auth): ${Object.values(r.state.reviewQueue).map((i) => `${i.id} ${i.status} due ${i.due}`).join("; ")}.`);
    const root1 = r.state.artifacts.dag["dag:root"]![0]!;
    const rootV2: DagArtifact = { ...root1, v: 2, previous: { id: "dag:root", v: 1 }, authoredBy: neonStamp, content: { ...root1.content, nodes: root1.content.nodes.map((n) => (n.id === "n:auth" ? { ...n, childDag: "dag:auth" as const } : n)) } };
    r.send("proposePlan", { kind: "agent", agent: "ag:neon", epoch: 0 }, { dag: rootV2, results: [], evidence: [], reason: "complexity" }, { mark: "planRoot" });
    r.spawn("ag:neon", { child: "ag:neon2", role: "orchestrator", node: "n:auth", res: "rs:neon2", env: 50, deadline: 900 }, { mark: "spawnNeon2" });
    r.dispatch("ag:neon2", { mark: "dispatchNeon2" });
    r.send("yield", { kind: "agent", agent: "ag:neon", epoch: 0 }, { awaiting: "children" }, { mark: "yieldNeon" });
    r.spawn("ag:neon2", { child: "ag:claude", role: "executor", node: "n:login", dag: { id: "dag:auth", v: 1 }, contract: loginSheet, res: "rs:claude", env: 20, deadline: 900, base: "ss:0" }, { mark: "spawnClaude" });
    r.dispatch("ag:claude", { mark: "dispatchClaude" });
    r.send("yield", { kind: "agent", agent: "ag:neon2", epoch: 0 }, { awaiting: "children" }, { mark: "yieldNeon2" });
    // ---- checkpoint review, feedback and steering
    const cpSnap: Snapshot = { id: "ss:login-cp", workspace: "ws:auth", parent: "ss:0", writeSet: ["src/auth"], fingerprint: "c0" };
    r.send("checkpoint", { kind: "agent", agent: "ag:claude", epoch: 0 }, { dag: { id: "dag:auth", v: 1 }, checkpoint: "cp:login", snapshot: cpSnap, artifacts: [], evidence: [] }, { mark: "checkpoint" });
    r.dispatch("ag:neon2", { mark: "wakeNeon2" });
    r.spawn("ag:neon2", { child: "ag:codex1", role: "reviewer", node: "n:login", dag: { id: "dag:auth", v: 1 }, contract: loginSheet, res: "rs:codex1", env: 3, purpose: "review", deadline: 900, base: "ss:login-cp", reviews: { agent: "ag:claude", target: login, key: KEY.codex } }, { mark: "spawnReview1" });
    r.dispatch("ag:codex1", { mark: "dispatchReview1" });
    const finding = { id: "f:expiry", target: login, class: "implementation_defect", evidence: [], diagnosis: "tok:session-expiry-unchecked" } as const;
    r.send("reportDivergence", { kind: "agent", agent: "ag:codex1", epoch: 0 }, { finding }, { mark: "finding" });
    r.ret("ag:codex1", { res: "rs:codex1", attempt: "at:codex1", actual: 1 }, { mark: "returnReview1" });
    r.settle("rs:codex1", { mark: "settleReview1" });
    r.send("proposeSteering", { kind: "agent", agent: "ag:neon2", epoch: 0 }, { target: "ag:claude", message: "m:steer-expiry", directive: "tok:check-session-expiry", evidence: [], changes: { inputs: [{ id: "p:login", v: 1 }] } }, { mark: "steer" });
    r.send("ackSteering", { kind: "agent", agent: "ag:claude", epoch: 1 }, { message: "m:steer-expiry" }, { mark: "ack" });
    // ---- the corrected return, verification, second review, integration
    const finalSnap: Snapshot = { id: "ss:login", workspace: "ws:auth", parent: "ss:0", writeSet: ["src/auth"], fingerprint: "c1", attempt: "at:claude" };
    r.ret("ag:claude", {
      res: "rs:claude", attempt: "at:claude", outputs: [notes], obs: [notes], snapshot: finalSnap, actual: 9,
      artifacts: [{ id: "art:login-notes", v: 1, kind: "other", realizes, represents: [], dependsOn: [], fidelity: "tok:notes", authoredBy: stamp("ag:claude", "executor"), content: { ref: "tok:login-fixed" } }],
    }, { mark: "returnClaude" });
    r.verify(login, loginSheet, "accept", [notes], { mark: "verifyLogin" });
    r.settle("rs:claude", { mark: "settleClaude" });
    r.spawn("ag:neon2", { child: "ag:codex2", role: "reviewer", node: "n:login", dag: { id: "dag:auth", v: 1 }, contract: loginSheet, res: "rs:codex2", env: 3, purpose: "review", deadline: 900, base: "ss:login", reviews: { agent: "ag:claude", target: login, key: KEY.codex } }, { mark: "spawnReview2" });
    r.dispatch("ag:codex2", { mark: "dispatchReview2" });
    r.ret("ag:codex2", { res: "rs:codex2", attempt: "at:codex2", actual: 1, judgments: [r.review("ag:codex2", login, loginSheet, "accept", [notes], { id: "j:login-review" })] }, { mark: "returnReview2" });
    r.settle("rs:codex2", { mark: "settleReview2" });
    r.integrate({ dag: { id: "dag:auth", v: 1 }, node: "n:login" }, "at:claude", "sheet:login", { mark: "integrateLogin", workspace: "ws:auth" });
    // ---- the child returns; the parent verifies and integrates independently
    r.ret("ag:neon2", { res: "rs:neon2", attempt: "at:neon2", outputs: [notes], actual: 6 }, { mark: "returnNeon2" });
    r.settle("rs:neon2", { mark: "settleNeon2" });
    r.commit(authNode, "sheet:auth", { mark: "refuseCommitAuth", expect: "stale_dependency" }); // the child's return is not the parent's acceptance (I12.3)
    r.human(artifactSubject("dag:auth", 1), { id: "sheet:auth-agg", v: 1 }, "slot:human", "accept", [ws(2)], { mark: "judgeAuthDag" });
    r.commit(artifactSubject("dag:auth", 1), "sheet:auth-agg", { mark: "commitAuthDag" });
    r.verify(authNode, authSheet, "accept", [notes], { mark: "verifyAuth" });
    r.commit(authNode, "sheet:auth", { mark: "commitAuth" });
    r.dispatch("ag:neon", { mark: "wakeNeon" });
    r.ret("ag:neon", { res: "rs:neon", attempt: "at:neon", actual: 5 }, { mark: "returnNeon" });
    r.settle("rs:neon", { mark: "settleNeon" });
    r.human(artifactSubject("dag:root", 2), { id: "sheet:root", v: 1 }, "slot:human", "accept", [ws(2)], { mark: "judgeRoot" });
    r.commit(artifactSubject("dag:root", 2), "sheet:root", { mark: "commitRoot" });
    r.send("halt", { kind: "controller" }, { reason: "root_accepted" }, { mark: "halt" });
    r.measure("agents spawned", Object.keys(r.state.agents).length);
    r.measure("max depth", 2);
    r.measure("epoch of ag:claude at the end", r.state.agents["ag:claude"]!.epoch);
    r.measure("review item rq:dag:auth@1/cp:login at the end", r.state.reviewQueue["rq:dag:auth@1/cp:login"]!.status);
    r.note("`rq:dag:auth@1/cp:login` stays `collecting` with its `requestReview` pending: `halt root_accepted` does not wait for it.");
  },
  paths: [
    { name: "checkpoint -> review -> steer -> child return -> parent integrate/verify", marks: ["checkpoint", "spawnReview1", "finding", "returnReview1", "steer", "ack", "returnClaude", "verifyLogin", "returnReview2", "integrateLogin", "returnNeon2", "refuseCommitAuth", "judgeAuthDag", "commitAuthDag", "verifyAuth", "commitAuth", "judgeRoot", "commitRoot"] },
  ],
  negatives: [
    { name: "skip the parent's own test judgment of n:auth: its commit is refused", drop: ["verifyAuth"], gate: "commitAuth", reason: "missing_required_slot" },
    { name: "skip the child aggregate's commit: the delegating node cannot be accepted on the child's return", drop: ["commitAuthDag"], gate: "commitAuth", reason: "stale_dependency" },
    { name: "skip the human's judgment of the child aggregate: its commit is refused", drop: ["judgeAuthDag"], gate: "commitAuthDag", reason: "missing_required_slot" },
    { name: "skip the second reviewer's judgment of n:login: it cannot integrate", drop: ["returnReview2"], gate: "integrateLogin", reason: "missing_required_slot" },
  ],
};
