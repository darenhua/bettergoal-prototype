// Seed builder for the scripted worlds. It is the sim world (sim/world.ts: the same keys, IDs, policy and root agent)
// made parameterisable: a scenario names its nodes and their verifier slots and gets one valid `seed` event.
// The root orchestrator `ag:neon` is assigned to `n:plan` (human slot only) in every world.

import type {
  Agent, AuthorityPolicy, DagArtifact, DagNode, Idea, Problem, Qualification, ResultsArtifact, SeedEvent, Snapshot, SpecArtifact,
  Subject, Target, TrustArtifact, VerifierSlot, WorkspaceArtifact, Checkpoint,
} from "../../contract/index.js";
import { KEY } from "../../sim/world.js";

export { KEY };

export const SLOT = {
  test: { id: "slot:test", required: true, kind: "deterministic", accepts: [KEY.vitest] },
  review: { id: "slot:review", required: true, kind: "semantic", accepts: [KEY.codex] },
  human: { id: "slot:human", required: true, kind: "human", accepts: [KEY.human] },
} as const satisfies Record<string, VerifierSlot>;

export type NodeSpec = {
  readonly id: `n:${string}`;
  readonly slots: readonly VerifierSlot[];
  readonly writes?: readonly string[];
  readonly prereqs?: readonly `n:${string}`[];
  readonly compute?: number;
  readonly output?: Target["output"];
  readonly tests?: Subject;
};

export type Params = {
  readonly initial: number; readonly reserve: number; readonly rootEnvelope: number; readonly fuel: number;
  readonly slots: number; readonly deadline: number; readonly maxRetries: number; readonly maxDepth: number; readonly reviewReserveMin: number;
};
export const DEFAULTS: Params = { initial: 240, reserve: 15, rootEnvelope: 100, fuel: 600, slots: 3, deadline: 1000, maxRetries: 2, maxDepth: 4, reviewReserveMin: 5 };

export type SeedSpec = {
  readonly params?: Partial<Params>;
  readonly nodes: readonly NodeSpec[];
  readonly checkpoints?: readonly Checkpoint[];
  readonly policy?: Partial<AuthorityPolicy>;
  /** DAG compute budget; defaults to the node sum plus 50. */
  readonly dagCompute?: number;
};

const realizes = { id: "i:root", v: 1 } as const;
const base = { realizes, dependsOn: [], fidelity: "tok:lowest", authoredBy: { kind: "seed" } } as const;

export const sheetOf = (id: `sheet:${string}`, dag: `dag:${string}`, node: `n:${string}` | undefined, slots: readonly VerifierSlot[]): ResultsArtifact => ({
  ...base, id, v: 1, kind: "results", represents: [], content: { scope: node === undefined ? { dag } : { dag, node }, criteria: [], slots, evidence: [] },
});

export const sheetId = (n: `n:${string}`): `sheet:${string}` => `sheet:${n.slice(2)}`;

/** One valid seed event for the nodes named. `n:plan` is added first, for the root orchestrator. */
export function buildSeed(spec: SeedSpec, id: `ev:${string}` = "ev:seed"): SeedEvent {
  const p: Params = { ...DEFAULTS, ...spec.params };
  const nodes: NodeSpec[] = [{ id: "n:plan", slots: [SLOT.human], compute: 20, output: "artifact" }, ...spec.nodes];
  const problem: Problem = { id: "p:root", v: 1, objective: "tok:objective", criteria: [{ id: "c:root", statement: "tok:ok", authority: "root" }], context: [], cause: { kind: "seed" }, authoredBy: { kind: "seed" } };
  const idea: Idea = { id: "i:root", v: 1, problem: { id: "p:root", v: 1 }, subproblems: [], description: "tok:first", deps: [], reuses: [], authoredBy: { kind: "seed" } };
  const specA: SpecArtifact = { ...base, id: "spec:root", v: 1, kind: "spec", represents: [{ kind: "problem", ref: { id: "p:root", v: 1 } }, { kind: "idea", ref: realizes }], content: { root: { id: "p:root", v: 1 }, selected: { "p:root": realizes }, unresolved: [], assumptions: [] } };
  const dagNodes: DagNode[] = nodes.map((n) => ({
    id: n.id, idea: realizes,
    target: { output: n.output ?? ((n.writes?.length ?? 0) > 0 ? "workspace" : "artifact"), allowedWrites: n.writes ?? [], ...(n.tests !== undefined ? { tests: n.tests } : {}) },
    prerequisites: n.prereqs ?? [], results: sheetId(n.id), contract: { id: sheetId(n.id), v: 1 }, budget: { compute: n.compute ?? 20, deadline: p.deadline },
  }));
  const compute = spec.dagCompute ?? dagNodes.reduce((s, n) => s + n.budget.compute, 0) + 50;
  const dag: DagArtifact = {
    ...base, id: "dag:root", v: 1, kind: "dag", represents: [{ kind: "idea", ref: realizes }],
    content: { targetSpec: { id: "spec:root", v: 1 }, workspace: "ws:root", results: "sheet:root", budget: { compute, deadline: p.deadline }, nodes: dagNodes, checkpoints: spec.checkpoints ?? [] },
  };
  const workspace: WorkspaceArtifact = { ...base, id: "ws:root", v: 1, kind: "workspace", represents: [], content: { location: "tok:ws", head: "ss:0" } };
  const rootSnapshot: Snapshot = { id: "ss:0", workspace: "ws:root", parent: null, writeSet: [], fingerprint: "empty" };
  const results: ResultsArtifact[] = [sheetOf("sheet:root", "dag:root", undefined, [SLOT.human]), ...nodes.map((n) => sheetOf(sheetId(n.id), "dag:root", n.id, n.slots))];
  const trust: TrustArtifact = { ...base, id: "trust:root", v: 1, kind: "trust", represents: [], content: { qualifications: ["q:vitest", "q:codex", "q:human"], revocations: [] } };
  const qualifications: Qualification[] = [
    { id: "q:vitest", key: KEY.vitest, evidence: [], grantedBy: { kind: "seed" }, judgments: [] },
    { id: "q:codex", key: KEY.codex, evidence: [], grantedBy: { kind: "seed" }, judgments: [] },
    { id: "q:human", key: KEY.human, evidence: [], grantedBy: { kind: "seed" }, judgments: [] },
  ];
  const policy: AuthorityPolicy = {
    rules: [
      { role: "orchestrator", command: "proposePlan", grants: "authorized" },
      { role: "orchestrator", command: "requestSpawn", grants: "authorized" },
      { role: "orchestrator", command: "proposeIdea", grants: "proposed" },
      { role: "executor", command: "submitReturn", grants: "proposed" },
    ],
    maxRetries: p.maxRetries, maxDepth: p.maxDepth, reviewReserveMin: p.reviewReserveMin,
    assessorKeys: { reviewer: [KEY.codex], verifier: [KEY.vitest], human: [KEY.human] },
    ...spec.policy,
  };
  const rootAgent: Agent = {
    id: "ag:neon", role: "orchestrator", children: [],
    assignment: { dag: { id: "dag:root", v: 1 }, node: "n:plan", problem: { id: "p:root", v: 1 }, idea: realizes, contract: { id: "sheet:plan", v: 1 } },
    reservation: "rs:neon", epoch: 0, status: "queued", cancelRequested: false,
  };
  return {
    id, at: 0, kind: "seed", actor: { kind: "root" },
    payload: { problem, idea, spec: specA, dag, workspace, rootSnapshot, results, trust, qualifications, policy, budget: { initial: p.initial, reserve: p.reserve }, fuel: p.fuel, slots: p.slots, rootAgent, rootEnvelope: p.rootEnvelope },
  };
}
