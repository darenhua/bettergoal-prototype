// Seedable world fixtures: one deterministic seed event per (seed), plus the fixed IDs the adapters, the
// driver and the hostile generators refer to. Only numeric parameters vary with the seed (budgets, fuel,
// slots, deadlines, retry bound). Types only from contract/ (R2).

import type {
  Agent, DagArtifact, Event, Idea, Judgment, Problem, Qualification, QualificationKey, ResultsArtifact, SeedEvent,
  Snapshot, SpecArtifact, TrustArtifact, WorkspaceArtifact, AuthorityPolicy,
} from "../contract/index.js";
import type { Rng } from "./prng.js";

export const KEY = {
  vitest: { assessor: "vitest", version: 1, scopeTag: "unit" },
  codex: { assessor: "codex", version: 1, scopeTag: "review" },
  human: { assessor: "human:root", version: 1, scopeTag: "preference" },
} as const satisfies Record<string, QualificationKey>;

/** The IDs every sim component shares. Fixed, so a hostile generator can name a real target. */
export const W = {
  root: "ag:neon", dag: "dag:root", ws: "ws:root", head: "ss:0",
  nodes: { plan: "n:plan", impl: "n:impl", doc: "n:doc" },
  sheets: { root: "sheet:root", plan: "sheet:plan", impl: "sheet:impl", doc: "sheet:doc" },
  qual: { vitest: "q:vitest", codex: "q:codex", human: "q:human" },
} as const;

export type WorldParams = {
  readonly initial: number; readonly reserve: number; readonly rootEnvelope: number; readonly fuel: number;
  readonly slots: number; readonly deadline: number; readonly maxRetries: number; readonly maxDepth: number;
};

export function paramsFor(rng: Rng): WorldParams {
  const r = rng.fork("world");
  return {
    initial: r.int(190, 240), reserve: r.int(10, 20), rootEnvelope: r.int(90, 110), fuel: r.int(300, 500),
    slots: r.int(3, 4), deadline: r.int(900, 1200), maxRetries: r.int(2, 3), maxDepth: r.int(3, 4),
  };
}

const realizes = { id: "i:root", v: 1 } as const;
const base = { realizes, dependsOn: [], fidelity: "tok:lowest", authoredBy: { kind: "seed" } } as const;

const problem: Problem = { id: "p:root", v: 1, objective: "tok:objective", criteria: [{ id: "c:root", statement: "tok:ok", authority: "root" }], context: [], cause: { kind: "seed" }, authoredBy: { kind: "seed" } };
const idea: Idea = { id: "i:root", v: 1, problem: { id: "p:root", v: 1 }, subproblems: [], description: "tok:first", deps: [], reuses: [], authoredBy: { kind: "seed" } };
const spec: SpecArtifact = { ...base, id: "spec:root", v: 1, kind: "spec", represents: [{ kind: "problem", ref: { id: "p:root", v: 1 } }, { kind: "idea", ref: { id: "i:root", v: 1 } }], content: { root: { id: "p:root", v: 1 }, selected: { "p:root": { id: "i:root", v: 1 } }, unresolved: [], assumptions: [] } };

const sheet = (id: ResultsArtifact["id"], scope: ResultsArtifact["content"]["scope"], slots: ResultsArtifact["content"]["slots"]): ResultsArtifact => ({
  ...base, id, v: 1, kind: "results", represents: [], content: { scope, criteria: [], slots, evidence: [] },
});

export function seedEvent(p: WorldParams, at = 0, id: `ev:${string}` = "ev:seed"): SeedEvent {
  const dag: DagArtifact = {
    ...base, id: "dag:root", v: 1, kind: "dag", represents: [{ kind: "idea", ref: realizes }],
    content: {
      targetSpec: { id: "spec:root", v: 1 }, workspace: "ws:root", results: "sheet:root", budget: { compute: 150, deadline: p.deadline },
      nodes: [
        { id: "n:plan", idea: realizes, target: { output: "artifact", allowedWrites: [] }, prerequisites: [], results: "sheet:plan", contract: { id: "sheet:plan", v: 1 }, budget: { compute: 20, deadline: p.deadline } },
        { id: "n:impl", idea: realizes, target: { output: "workspace", allowedWrites: ["src/impl"] }, prerequisites: [], results: "sheet:impl", contract: { id: "sheet:impl", v: 1 }, budget: { compute: 40, deadline: p.deadline } },
        { id: "n:doc", idea: realizes, target: { output: "workspace", allowedWrites: ["docs"] }, prerequisites: [], results: "sheet:doc", contract: { id: "sheet:doc", v: 1 }, budget: { compute: 30, deadline: p.deadline } },
      ],
      checkpoints: [{ id: "cp:impl", nodes: ["n:impl"], gates: [], criteria: ["c:root"] }],
    },
  };
  const workspace: WorkspaceArtifact = { ...base, id: "ws:root", v: 1, kind: "workspace", represents: [], content: { location: "tok:ws", head: "ss:0" } };
  const rootSnapshot: Snapshot = { id: "ss:0", workspace: "ws:root", parent: null, writeSet: [], fingerprint: "empty" };
  const results = [
    sheet("sheet:root", { dag: "dag:root" }, [{ id: "slot:human", required: true, kind: "human", accepts: [KEY.human] }]),
    sheet("sheet:plan", { dag: "dag:root", node: "n:plan" }, [{ id: "slot:plan", required: true, kind: "human", accepts: [KEY.human] }]),
    sheet("sheet:impl", { dag: "dag:root", node: "n:impl" }, [
      { id: "slot:test", required: true, kind: "deterministic", accepts: [KEY.vitest] },
      { id: "slot:review", required: true, kind: "semantic", accepts: [KEY.codex] },
    ]),
    sheet("sheet:doc", { dag: "dag:root", node: "n:doc" }, [{ id: "slot:test", required: true, kind: "deterministic", accepts: [KEY.vitest] }]),
  ];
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
    maxRetries: p.maxRetries, maxDepth: p.maxDepth, reviewReserveMin: 5,
    assessorKeys: { reviewer: [KEY.codex], verifier: [KEY.vitest], human: [KEY.human] },
  };
  const rootAgent: Agent = {
    id: "ag:neon", role: "orchestrator", children: [],
    assignment: { dag: { id: "dag:root", v: 1 }, node: "n:plan", problem: { id: "p:root", v: 1 }, idea: realizes, contract: { id: "sheet:plan", v: 1 } },
    reservation: "rs:neon", epoch: 0, status: "queued", cancelRequested: false,
  };
  return {
    id, at, kind: "seed", actor: { kind: "root" },
    payload: { problem, idea, spec, dag, workspace, rootSnapshot, results, trust, qualifications, policy, budget: { initial: p.initial, reserve: p.reserve }, fuel: p.fuel, slots: p.slots, rootAgent, rootEnvelope: p.rootEnvelope },
  };
}

/** A human (root) judgment under the human key. */
/** `attempt` names the work attempt the judgment is about (contract v3.4, D094); `integrate` counts an accept only when it names the integrated attempt. */
export function humanJudgment(id: string, subject: Judgment["subject"], contract: Judgment["contract"], slot: string, verdict: Judgment["verdict"], evidence: Judgment["evidence"] = [], attempt?: Judgment["attempt"]): Judgment {
  return { id: id as Judgment["id"], subject, contract, slot: slot as Judgment["slot"], assessor: { kind: "external", source: "human", id: "root" }, assessorKey: KEY.human, qualification: "q:human", verdict, evidence, findings: [], reason: "tok:human", ...(attempt !== undefined ? { attempt } : {}) };
}

export function testJudgment(id: string, subject: Judgment["subject"], contract: Judgment["contract"], slot: string, verdict: Judgment["verdict"], evidence: Judgment["evidence"] = [], attempt?: Judgment["attempt"]): Judgment {
  return { id: id as Judgment["id"], subject, contract, slot: slot as Judgment["slot"], assessor: { kind: "external", source: "test-runner", id: "vitest" }, assessorKey: KEY.vitest, qualification: "q:vitest", verdict, evidence, findings: [], reason: "tok:test", ...(attempt !== undefined ? { attempt } : {}) };
}

export const verifierActor = { kind: "verifier", id: "vitest", key: KEY.vitest } as const;

export type Eventful = Event;
