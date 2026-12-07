// Hand-built records shared by the S01 witness and the FV01 state fixtures.
// Types only from contract/: these fixtures never touch core/.

import type {
  Agent, DagArtifact, Idea, Problem, Qualification, QualificationKey, ResultsArtifact, SeedEvent,
  Snapshot, SpecArtifact, TrustArtifact, WorkspaceArtifact, AuthorityPolicy, Reservation,
} from "../../contract/index.js";

export const KEY = {
  vitest: { assessor: "vitest", version: 1, scopeTag: "unit" },
  codex: { assessor: "codex", version: 1, scopeTag: "review" },
  human: { assessor: "human:root", version: 1, scopeTag: "preference" },
} as const satisfies Record<string, QualificationKey>;

export const rootProblem: Problem = {
  id: "p:root", v: 1, objective: "tok:vague-intent",
  criteria: [{ id: "c:root", statement: "tok:user-is-satisfied", authority: "root" }],
  context: [], cause: { kind: "seed" }, authoredBy: { kind: "seed" },
};

export const rootIdea: Idea = {
  id: "i:root", v: 1, problem: { id: "p:root", v: 1 }, subproblems: [], description: "tok:first-guess",
  deps: [], reuses: [], authoredBy: { kind: "seed" },
};

const env = { realizes: { id: "i:root", v: 1 }, dependsOn: [], fidelity: "tok:lowest", authoredBy: { kind: "seed" } } as const;

export const rootSpec: SpecArtifact = {
  ...env, id: "spec:root", v: 1, kind: "spec",
  represents: [{ kind: "problem", ref: { id: "p:root", v: 1 } }, { kind: "idea", ref: { id: "i:root", v: 1 } }],
  content: { root: { id: "p:root", v: 1 }, selected: { "p:root": { id: "i:root", v: 1 } }, unresolved: [], assumptions: [] },
};

export const rootDag: DagArtifact = {
  ...env, id: "dag:root", v: 1, kind: "dag",
  represents: [{ kind: "idea", ref: { id: "i:root", v: 1 } }],
  content: {
    targetSpec: { id: "spec:root", v: 1 }, workspace: "ws:root", results: "sheet:root",
    budget: { compute: 100, deadline: 1000 },
    nodes: [{
      id: "n:research", idea: { id: "i:root", v: 1 }, target: { output: "artifact", allowedWrites: [] },
      prerequisites: [], results: "sheet:research", contract: { id: "sheet:research", v: 1 },
      budget: { compute: 10, deadline: 1000 },
    }],
    checkpoints: [{ id: "cp:review", nodes: ["n:research"], gates: [], criteria: ["c:root"] }],
  },
};

export const rootWorkspace: WorkspaceArtifact = {
  ...env, id: "ws:root", v: 1, kind: "workspace", represents: [], content: { location: "tok:ws-root", head: "ss:0" },
};

export const rootSnapshot: Snapshot = { id: "ss:0", workspace: "ws:root", parent: null, writeSet: [], fingerprint: "empty" };

export const rootSheet: ResultsArtifact = {
  ...env, id: "sheet:root", v: 1, kind: "results", represents: [],
  content: {
    scope: { dag: "dag:root" }, criteria: [{ problem: { id: "p:root", v: 1 }, criterion: "c:root" }],
    slots: [{ id: "slot:human", required: true, kind: "human", accepts: [KEY.human] }], evidence: [],
  },
};

export const researchSheet: ResultsArtifact = {
  ...env, id: "sheet:research", v: 1, kind: "results", represents: [],
  content: {
    scope: { dag: "dag:root", node: "n:research" }, criteria: [],
    slots: [{ id: "slot:human", required: true, kind: "human", accepts: [KEY.human] }],
    evidence: [{ id: "notes", kind: "artifact" }],
  },
};

export const trustLog: TrustArtifact = {
  ...env, id: "trust:root", v: 1, kind: "trust", represents: [],
  content: { qualifications: ["q:vitest", "q:codex", "q:human"], revocations: [] },
};

export const seededQualifications: readonly Qualification[] = [
  { id: "q:vitest", key: KEY.vitest, evidence: [], grantedBy: { kind: "seed" }, judgments: [] },
  { id: "q:codex", key: KEY.codex, evidence: [], grantedBy: { kind: "seed" }, judgments: [] },
  { id: "q:human", key: KEY.human, evidence: [], grantedBy: { kind: "seed" }, judgments: [] },
];

export const policy: AuthorityPolicy = {
  rules: [
    { role: "orchestrator", command: "proposePlan", grants: "authorized" },
    { role: "orchestrator", command: "requestSpawn", grants: "authorized" },
    { role: "orchestrator", command: "proposeIdea", grants: "proposed" },
    { role: "executor", command: "submitReturn", grants: "proposed" },
  ],
  maxRetries: 3, maxDepth: 4, reviewReserveMin: 5,
  assessorKeys: { reviewer: [KEY.codex], verifier: [KEY.vitest], human: [KEY.human] },
};

export const rootAgent: Agent = {
  id: "ag:neon", role: "orchestrator", children: [],
  assignment: {
    dag: { id: "dag:root", v: 1 }, node: "n:research", problem: { id: "p:root", v: 1 },
    idea: { id: "i:root", v: 1 }, contract: { id: "sheet:research", v: 1 },
  },
  reservation: "rs:neon", epoch: 0, status: "queued", cancelRequested: false,
};

export const rootReservation: Reservation = {
  id: "rs:neon", actor: "ag:neon", purpose: "work", source: "free", envelope: 50, held: 50, charged: 0,
  deadline: 1000, inputRefs: [], baseSnapshot: "ss:0", contract: { id: "sheet:research", v: 1 }, epoch: 0, state: "open",
};

export const seedEvent: SeedEvent = {
  id: "ev:s01-001", at: 0, kind: "seed", actor: { kind: "root" },
  payload: {
    problem: rootProblem, idea: rootIdea, spec: rootSpec, dag: rootDag, workspace: rootWorkspace,
    rootSnapshot, results: [rootSheet, researchSheet], trust: trustLog, qualifications: seededQualifications,
    policy, budget: { initial: 100, reserve: 10 }, fuel: 200, slots: 2, rootAgent, rootEnvelope: 50,
  },
};
