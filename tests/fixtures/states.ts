// Hand-built valid states for FV01. Neither is produced by a reducer (none exists yet); each is
// constructed so that every executable invariant clause holds, which the tests assert.
//
// seedState: the state just after the seed event.
// populatedState: a mid-run state exercising every clause non-vacuously: a replanned DAG, an
// induced problem, an accepted integrated experiment node with a full basis, a falsified
// assumption, a stale dependent, an accepted child-DAG aggregate, open and settled reservations
// (one from the review reserve), a waiting parent with a running child, and planned review items.

import type {
  Agent, DagArtifact, Idea, Judgment, OtherArtifact, Problem, ResultsArtifact, State, WorkspaceArtifact,
} from "../../contract/index.js";
import {
  KEY, policy, researchSheet, rootAgent, rootDag, rootIdea, rootProblem, rootReservation, rootSheet,
  rootSnapshot, rootSpec, rootWorkspace, seedEvent, seededQualifications, trustLog,
} from "./world.js";

export const seedState: State = {
  contract: "v3",
  seeded: true,
  clock: 0,
  fuel: { initial: 200, remaining: 199 },
  budget: { initial: 100, free: 40, reserve: 10, spent: 0 },
  slots: { capacity: 2, holders: [] },
  policy,
  problems: { "p:root": [rootProblem] },
  ideas: { "i:root": [rootIdea] },
  judgments: {},
  artifacts: {
    spec: { "spec:root": [rootSpec] },
    dag: { "dag:root": [rootDag] },
    workspace: { "ws:root": [rootWorkspace] },
    results: { "sheet:root": [rootSheet], "sheet:research": [researchSheet] },
    trust: { "trust:root": [trustLog] },
    other: {},
  },
  standing: {
    "problem:p:root@1": { subject: { kind: "problem", ref: { id: "p:root", v: 1 } }, tier: "proposed" },
    "idea:i:root@1": { subject: { kind: "idea", ref: { id: "i:root", v: 1 } }, tier: "proposed" },
    ...Object.fromEntries((["spec:root", "dag:root", "ws:root", "sheet:root", "sheet:research", "trust:root"] as const).map((id) =>
      [`artifact:${id}@1`, { subject: { kind: "artifact", ref: { id, v: 1 } }, tier: "authorized" }])),
  },
  sheets: { "sheet:root": { attempts: [], judgments: [] }, "sheet:research": { attempts: [], judgments: [] } },
  snapshots: { "ss:0": rootSnapshot },
  integrations: {},
  qualifications: Object.fromEntries(seededQualifications.map((q) => [q.id, q])),
  revocations: {},
  agents: { "ag:neon": rootAgent },
  mailboxes: {},
  reservations: { "rs:neon": rootReservation },
  attempts: {},
  reviewQueue: {
    "rq:dag:root@1/cp:review": {
      id: "rq:dag:root@1/cp:review", dag: { id: "dag:root", v: 1 }, checkpoint: "cp:review", createdBy: "ev:s01-001",
      status: "planned", evidence: [], questions: [], due: 500,
    },
  },
  log: [{ event: seedEvent, disposition: { kind: "accepted" }, fuel: 1, effects: [] }],
  pendingEffects: [],
};

// ---------------------------------------------------------------- populated

const byNeon = { kind: "agent", agent: "ag:neon", role: "orchestrator" } as const;
const byClaude = { kind: "agent", agent: "ag:claude", role: "executor" } as const;
const realizes = { id: "i:root", v: 1 } as const;

const ideaV2: Idea = { ...rootIdea, v: 2, subproblems: ["p:session"], authoredBy: byNeon };
const sessionProblem: Problem = {
  id: "p:session", v: 1, objective: "tok:session-lifecycle", criteria: [], context: [{ id: "p:root", v: 1 }],
  cause: { kind: "induced", by: { id: "i:root", v: 2 }, diagnosis: "complexity" }, authoredBy: byNeon,
};

const dagV2: DagArtifact = {
  ...rootDag, v: 2, previous: { id: "dag:root", v: 1 }, authoredBy: byNeon,
  content: {
    ...rootDag.content,
    nodes: [
      rootDag.content.nodes[0]!,
      {
        id: "n:spike", idea: realizes, prerequisites: ["n:research"], results: "sheet:spike", contract: { id: "sheet:spike", v: 1 },
        target: { output: "experiment", allowedWrites: ["src/spike"], tests: { kind: "artifact", ref: { id: "art:assume", v: 1 } } },
        budget: { compute: 10, deadline: 900 },
      },
      {
        id: "n:build", idea: realizes, prerequisites: ["n:spike"], results: "sheet:build", contract: { id: "sheet:build", v: 1 },
        target: { output: "workspace", allowedWrites: ["src/app"] }, budget: { compute: 20, deadline: 900 }, childDag: "dag:child",
      },
    ],
    checkpoints: [...rootDag.content.checkpoints, { id: "cp:spike", nodes: ["n:spike"], gates: ["n:build"], criteria: ["c:root"] }],
  },
};

const childDag: DagArtifact = {
  id: "dag:child", v: 1, kind: "dag", realizes, represents: [{ kind: "problem", ref: { id: "p:session", v: 1 } }],
  dependsOn: [], fidelity: "tok:child", authoredBy: byNeon,
  content: {
    targetSpec: { id: "spec:root", v: 1 }, workspace: "ws:child", results: "sheet:child", budget: { compute: 15, deadline: 900 },
    nodes: [{
      id: "n:c1", idea: realizes, target: { output: "workspace", allowedWrites: ["src/app/session"] }, prerequisites: [],
      results: "sheet:c1", contract: { id: "sheet:c1", v: 1 }, budget: { compute: 10, deadline: 900 },
    }, {
      id: "n:c2", idea: realizes, target: { output: "workspace", allowedWrites: ["src/app/store"] }, prerequisites: [],
      results: "sheet:c2", contract: { id: "sheet:c2", v: 1 }, budget: { compute: 6, deadline: 900 },
    }],
    checkpoints: [],
  },
};

const sheet = (id: ResultsArtifact["id"], scope: ResultsArtifact["content"]["scope"], slots: ResultsArtifact["content"]["slots"]): ResultsArtifact => ({
  id, v: 1, kind: "results", realizes, represents: [], dependsOn: [], fidelity: "tok:sheet", authoredBy: byNeon,
  content: { scope, criteria: [], slots, evidence: [] },
});

export const spikeSheet = sheet("sheet:spike", { dag: "dag:root", node: "n:spike" }, [
  { id: "slot:test", required: true, kind: "deterministic", accepts: [KEY.vitest] },
  { id: "slot:review", required: true, kind: "semantic", accepts: [KEY.codex] },
]);
export const buildSheet = sheet("sheet:build", { dag: "dag:root", node: "n:build" }, [
  { id: "slot:test", required: true, kind: "deterministic", accepts: [KEY.vitest] },
]);
export const childAggSheet = sheet("sheet:child", { dag: "dag:child" }, [
  { id: "slot:agg", required: true, kind: "human", accepts: [KEY.human] },
]);
export const c1Sheet = sheet("sheet:c1", { dag: "dag:child", node: "n:c1" }, []); // empty draft contract
export const c2Sheet = sheet("sheet:c2", { dag: "dag:child", node: "n:c2" }, [
  { id: "slot:test", required: true, kind: "deterministic", accepts: [KEY.vitest] },
]);

const other = (id: OtherArtifact["id"], authoredBy: OtherArtifact["authoredBy"], dependsOn: OtherArtifact["dependsOn"] = []): OtherArtifact => ({
  id, v: 1, kind: "other", realizes, represents: [], dependsOn, fidelity: "tok:other", authoredBy, content: { ref: "tok:content" },
});

const wsRootV2: WorkspaceArtifact = {
  ...rootWorkspace, v: 2, previous: { id: "ws:root", v: 1 }, authoredBy: { kind: "controller" }, content: { location: "tok:ws-root", head: "ss:1" },
};
const wsChild: WorkspaceArtifact = { ...rootWorkspace, id: "ws:child", authoredBy: byNeon, content: { location: "tok:ws-child", head: "ss:c0" } };
const wsChildV2: WorkspaceArtifact = {
  ...wsChild, v: 2, previous: { id: "ws:child", v: 1 }, authoredBy: { kind: "controller" }, content: { location: "tok:ws-child", head: "ss:c2" },
};
const childNode = { kind: "node", dag: { id: "dag:child", v: 1 }, node: "n:c2" } as const;

const agent = (a: Partial<Agent> & Pick<Agent, "id" | "role" | "reservation" | "status">, node: Agent["assignment"]["node"], contract: Agent["assignment"]["contract"]): Agent => ({
  children: [], epoch: 0, cancelRequested: false, parent: "ag:neon",
  assignment: { dag: { id: "dag:root", v: 2 }, node, problem: { id: "p:root", v: 1 }, idea: realizes, contract },
  ...a,
});

const judgment = (j: Pick<Judgment, "id" | "subject" | "contract" | "slot" | "assessor" | "assessorKey" | "qualification" | "evidence"> & Partial<Pick<Judgment, "findings" | "attempt">>): Judgment => ({
  verdict: "accept", findings: [], reason: "tok:reason", ...j,
});

const spikeNode = { kind: "node", dag: { id: "dag:root", v: 2 }, node: "n:spike" } as const;

export const populatedState: State = {
  ...seedState,
  clock: 120,
  budget: { initial: 100, free: 40, reserve: 8, spent: 13 },
  slots: { capacity: 2, holders: ["ag:neon2"] },
  problems: { "p:root": [rootProblem], "p:session": [sessionProblem] },
  ideas: { "i:root": [rootIdea, ideaV2] },
  judgments: {
    "j:test": judgment({ id: "j:test", subject: spikeNode, contract: { id: "sheet:spike", v: 1 }, slot: "slot:test",
      assessor: { kind: "external", source: "test-runner", id: "vitest" }, assessorKey: KEY.vitest, qualification: "q:vitest",
      evidence: [{ id: "art:obs", v: 1 }], attempt: "at:claude",
      // The spike's test contradicts the assumption it tests: the typed finding that authorizes the falsification (I07.2).
      findings: [{ id: "f:assume", target: { kind: "artifact", ref: { id: "art:assume", v: 1 } }, class: "invalidated_assumption", evidence: [{ id: "art:obs", v: 1 }], diagnosis: "tok:assumption-fails" }] }),
    "j:review": judgment({ id: "j:review", subject: spikeNode, contract: { id: "sheet:spike", v: 1 }, slot: "slot:review",
      assessor: { kind: "agent", agent: "ag:codex" }, assessorKey: KEY.codex, qualification: "q:codex", evidence: [{ id: "art:obs", v: 1 }], attempt: "at:claude" }),
    "j:c2-test": judgment({ id: "j:c2-test", subject: childNode, contract: { id: "sheet:c2", v: 1 }, slot: "slot:test",
      assessor: { kind: "external", source: "test-runner", id: "vitest" }, assessorKey: KEY.vitest, qualification: "q:vitest",
      evidence: [{ id: "art:obs", v: 1 }], attempt: "at:c2" }),
    "j:research": judgment({ id: "j:research", subject: { kind: "node", dag: { id: "dag:root", v: 2 }, node: "n:research" }, contract: { id: "sheet:research", v: 1 },
      slot: "slot:human", assessor: { kind: "external", source: "human", id: "root" }, assessorKey: KEY.human, qualification: "q:human",
      evidence: [{ id: "art:obs", v: 1 }] }),
    "j:child-agg": judgment({ id: "j:child-agg", subject: { kind: "artifact", ref: { id: "dag:child", v: 1 } }, contract: { id: "sheet:child", v: 1 },
      slot: "slot:agg", assessor: { kind: "external", source: "human", id: "root" }, assessorKey: KEY.human, qualification: "q:human",
      evidence: [{ id: "ws:child", v: 2 }] }), // the child's integrated workspace version: a produced version of its plan (I13.4)
  },
  artifacts: {
    spec: { "spec:root": [rootSpec] },
    dag: { "dag:root": [rootDag, dagV2], "dag:child": [childDag] },
    workspace: { "ws:root": [rootWorkspace, wsRootV2], "ws:child": [wsChild, wsChildV2] },
    results: {
      "sheet:root": [rootSheet], "sheet:research": [researchSheet], "sheet:spike": [spikeSheet],
      "sheet:build": [buildSheet], "sheet:child": [childAggSheet], "sheet:c1": [c1Sheet], "sheet:c2": [c2Sheet],
    },
    trust: { "trust:root": [trustLog] },
    other: {
      "art:assume": [other("art:assume", byNeon)],
      "art:impl": [other("art:impl", byClaude, [{ id: "art:assume", v: 1 }])],
      "art:obs": [other("art:obs", byClaude)],
    },
  },
  standing: {
    ...seedState.standing,
    "node:dag:root@2/n:spike": {
      subject: spikeNode, tier: "accepted",
      basis: {
        contract: { id: "sheet:spike", v: 1 }, judgments: { "slot:test": "j:test", "slot:review": "j:review" }, deps: ["node:dag:root@2/n:research", "idea:i:root@1"],
        qualifications: ["q:vitest", "q:codex"], integration: "ig:1", epoch: 0, base: "ss:0", event: "ev:integrate-1",
      },
    },
    "node:dag:root@2/n:research": {
      subject: { kind: "node", dag: { id: "dag:root", v: 2 }, node: "n:research" }, tier: "accepted",
      basis: { contract: { id: "sheet:research", v: 1 }, judgments: { "slot:human": "j:research" }, deps: ["idea:i:root@1"], qualifications: ["q:human"], event: "ev:commit-research" },
    },
    "artifact:art:assume@1": {
      subject: { kind: "artifact", ref: { id: "art:assume", v: 1 } }, tier: "authorized",
      invalid: { kind: "falsified", cause: { kind: "falsification", experiment: "node:dag:root@2/n:spike", authority: ["j:test"], finding: { judgment: "j:test", finding: "f:assume" } }, event: "ev:falsify-1" },
    },
    "artifact:art:impl@1": {
      subject: { kind: "artifact", ref: { id: "art:impl", v: 1 } }, tier: "accepted",
      basis: { contract: { id: "sheet:spike", v: 1 }, judgments: {}, deps: ["artifact:art:assume@1"], qualifications: [], event: "ev:commit-impl" },
      invalid: { kind: "stale", cause: { kind: "dependency", subject: "artifact:art:assume@1" }, event: "ev:falsify-1" },
    },
    "node:dag:child@1/n:c2": {
      subject: childNode, tier: "accepted",
      basis: { contract: { id: "sheet:c2", v: 1 }, judgments: { "slot:test": "j:c2-test" }, deps: ["idea:i:root@1"], qualifications: ["q:vitest"], integration: "ig:c2", epoch: 0, base: "ss:c0", event: "ev:integrate-c2" },
    },
    "artifact:dag:child@1": {
      subject: { kind: "artifact", ref: { id: "dag:child", v: 1 } }, tier: "accepted",
      basis: { contract: { id: "sheet:child", v: 1 }, judgments: { "slot:agg": "j:child-agg" }, deps: ["artifact:spec:root@1"], qualifications: ["q:human"], event: "ev:commit-child" },
    },
  },
  sheets: {
    ...seedState.sheets,
    "sheet:research": { attempts: [], judgments: ["j:research"] },
    "sheet:spike": { attempts: ["at:claude", "at:codex"], judgments: ["j:test", "j:review"] },
    "sheet:build": { attempts: [], judgments: [] },
    "sheet:child": { attempts: [], judgments: ["j:child-agg"] },
    "sheet:c1": { attempts: [], judgments: [] },
    "sheet:c2": { attempts: ["at:c2"], judgments: ["j:c2-test"] },
  },
  snapshots: {
    "ss:0": rootSnapshot,
    "ss:1": { id: "ss:1", workspace: "ws:root", parent: "ss:0", writeSet: ["src/spike"], fingerprint: "f1", attempt: "at:claude" },
    "ss:c0": { id: "ss:c0", workspace: "ws:child", parent: null, writeSet: [], fingerprint: "empty" },
    "ss:c2": { id: "ss:c2", workspace: "ws:child", parent: "ss:c0", writeSet: ["src/app/store"], fingerprint: "fc2", attempt: "at:c2" },
  },
  integrations: {
    "ig:1": { id: "ig:1", workspace: "ws:root", node: { dag: { id: "dag:root", v: 2 }, node: "n:spike" }, attempt: "at:claude", base: "ss:0", candidate: "ss:1", resultVersion: 2 },
    "ig:c2": { id: "ig:c2", workspace: "ws:child", node: { dag: { id: "dag:child", v: 1 }, node: "n:c2" }, attempt: "at:c2", base: "ss:c0", candidate: "ss:c2", resultVersion: 2 },
  },
  agents: {
    "ag:neon": {
      ...rootAgent, status: "waiting", children: ["ag:claude", "ag:codex", "ag:neon2"],
      assignment: { ...rootAgent.assignment, dag: { id: "dag:root", v: 2 } },
    },
    "ag:claude": agent({ id: "ag:claude", role: "executor", reservation: "rs:claude", status: "closed" }, "n:spike", { id: "sheet:spike", v: 1 }),
    "ag:codex": agent({ id: "ag:codex", role: "reviewer", reservation: "rs:codex", status: "closed", reviews: { agent: "ag:claude", target: spikeNode, key: KEY.codex } }, "n:spike", { id: "sheet:spike", v: 1 }),
    "ag:neon2": agent({ id: "ag:neon2", role: "orchestrator", reservation: "rs:neon2", status: "running", children: ["ag:c2"] }, "n:build", { id: "sheet:build", v: 1 }),
    "ag:c2": agent({ id: "ag:c2", role: "executor", reservation: "rs:c2", status: "closed", parent: "ag:neon2", assignment: { dag: { id: "dag:child", v: 1 }, node: "n:c2", problem: { id: "p:root", v: 1 }, idea: realizes, contract: { id: "sheet:c2", v: 1 } } }, "n:c2", { id: "sheet:c2", v: 1 }),
  },
  reservations: {
    "rs:neon": { ...rootReservation, held: 28 },
    "rs:claude": { id: "rs:claude", actor: "ag:claude", parent: "rs:neon", purpose: "work", source: "parent", envelope: 10, held: 0, charged: 7,
      deadline: 900, inputRefs: [], baseSnapshot: "ss:0", contract: { id: "sheet:spike", v: 1 }, epoch: 0, state: "settled" },
    "rs:codex": { id: "rs:codex", actor: "ag:codex", purpose: "review", source: "reserve", envelope: 3, held: 0, charged: 2,
      deadline: 900, inputRefs: [], baseSnapshot: "ss:1", contract: { id: "sheet:spike", v: 1 }, epoch: 0, state: "settled" },
    "rs:neon2": { id: "rs:neon2", actor: "ag:neon2", parent: "rs:neon", purpose: "work", source: "parent", envelope: 15, held: 11, charged: 0,
      deadline: 900, inputRefs: [], baseSnapshot: "ss:1", contract: { id: "sheet:build", v: 1 }, epoch: 0, state: "open" },
    "rs:c2": { id: "rs:c2", actor: "ag:c2", parent: "rs:neon2", purpose: "work", source: "parent", envelope: 6, held: 0, charged: 4,
      deadline: 900, inputRefs: [], baseSnapshot: "ss:c0", contract: { id: "sheet:c2", v: 1 }, epoch: 0, state: "settled" },
  },
  attempts: {
    "at:claude": { id: "at:claude", reservation: "rs:claude", agent: "ag:claude", node: { dag: { id: "dag:root", v: 2 }, node: "n:spike" },
      contract: { id: "sheet:spike", v: 1 }, epoch: 0, outcome: "completed", outputRefs: [{ id: "art:impl", v: 1 }], candidateSnapshot: "ss:1",
      observations: [{ id: "art:obs", v: 1 }], actual: 7, disposition: "work" },
    "at:c2": { id: "at:c2", reservation: "rs:c2", agent: "ag:c2", node: { dag: { id: "dag:child", v: 1 }, node: "n:c2" },
      contract: { id: "sheet:c2", v: 1 }, epoch: 0, outcome: "completed", outputRefs: [], candidateSnapshot: "ss:c2", observations: [], actual: 4, disposition: "work" },
    "at:codex": { id: "at:codex", reservation: "rs:codex", agent: "ag:codex", node: { dag: { id: "dag:root", v: 2 }, node: "n:spike" },
      contract: { id: "sheet:spike", v: 1 }, epoch: 0, outcome: "completed", outputRefs: [], observations: [], actual: 2, disposition: "work" },
  },
  reviewQueue: {
    ...seedState.reviewQueue,
    "rq:dag:root@2/cp:review": { id: "rq:dag:root@2/cp:review", dag: { id: "dag:root", v: 2 }, checkpoint: "cp:review", createdBy: "ev:plan-2", status: "planned", evidence: [], questions: [], due: 500 },
    "rq:dag:root@2/cp:spike": { id: "rq:dag:root@2/cp:spike", dag: { id: "dag:root", v: 2 }, checkpoint: "cp:spike", createdBy: "ev:plan-2", status: "collecting", evidence: [{ id: "art:obs", v: 1 }], questions: [], due: 400 },
  },
};

// ---------------------------------------------------------------- replanned

/**
 * populatedState after a replan of dag:root to v3 (A13): the v2 node acceptances stay valid as
 * history although n:spike@2 depends on n:research@2, active actors on v2 are marked for
 * cancellation, and the v3 checkpoints have review items. Valid: no clause fires.
 */
export const replannedState: State = {
  ...populatedState,
  artifacts: { ...populatedState.artifacts, dag: { ...populatedState.artifacts.dag, "dag:root": [rootDag, dagV2, { ...dagV2, v: 3, previous: { id: "dag:root", v: 2 } }] } },
  agents: {
    ...populatedState.agents,
    "ag:neon": { ...populatedState.agents["ag:neon"]!, cancelRequested: true },
    "ag:neon2": { ...populatedState.agents["ag:neon2"]!, cancelRequested: true },
  },
  reviewQueue: {
    ...populatedState.reviewQueue,
    "rq:dag:root@3/cp:review": { id: "rq:dag:root@3/cp:review", dag: { id: "dag:root", v: 3 }, checkpoint: "cp:review", createdBy: "ev:plan-3", status: "planned", evidence: [], questions: [], due: 500 },
    "rq:dag:root@3/cp:spike": { id: "rq:dag:root@3/cp:spike", dag: { id: "dag:root", v: 3 }, checkpoint: "cp:spike", createdBy: "ev:plan-3", status: "planned", evidence: [], questions: [], due: 400 },
  },
};
