// FV06 world: the one concrete seed and setup prefix that formal/tla/Reducer.tla abstracts. The TLA constants mirror these
// values (node names, slots, envelopes, deadlines, maxRetries, budget). The model's initial state is the reducer state right
// after `prefix`, and scripts/fv06-replay.ts checks that the two agree before replaying any trace.
//
//   dag:root@2   n:plan (neon's node, human slot)
//                n:a    writes ws:root [a], slot:test (vitest)
//                n:b    writes ws:root [b], slot:human, prerequisite n:a
//                n:d    no writes, slot:test, childDag dag:c (delegating node, accepted by commit)
//   dag:c@1      n:c    writes ws:c [c], slot:test; aggregate sheet:c-agg (slot:human)
//   dag:root     aggregate sheet:root (slot:human)
import type { Actor, AgentId, DagArtifact, EventKind, EventOf, ResultsArtifact, SeedEvent } from "../contract/index.js";
import { A, stamp } from "../tests/scenarios/dsl.js";
import { SLOT, buildSeed, sheetOf } from "../tests/scenarios/seed.js";

export const PARAMS = { initial: 240, reserve: 5, rootEnvelope: 100, fuel: 2000, slots: 3, deadline: 1000, maxRetries: 2, maxDepth: 4, reviewReserveMin: 5 } as const;

export const seed = (): SeedEvent => buildSeed({
  params: PARAMS,
  nodes: [
    { id: "n:a", slots: [SLOT.test], writes: ["a"] },
    { id: "n:b", slots: [SLOT.human], writes: ["b"], prereqs: ["n:a"] },
    { id: "n:d", slots: [SLOT.test] },
  ],
});

const neon = stamp("ag:neon", "orchestrator");
const realizes = { id: "i:root", v: 1 } as const;

export const dagC: DagArtifact = {
  id: "dag:c", v: 1, kind: "dag", realizes, represents: [{ kind: "idea", ref: realizes }], dependsOn: [], fidelity: "tok:c", authoredBy: neon,
  content: {
    targetSpec: { id: "spec:root", v: 1 }, workspace: "ws:c", results: "sheet:c-agg", budget: { compute: 30, deadline: 900 },
    nodes: [{ id: "n:c", idea: realizes, target: { output: "workspace", allowedWrites: ["c"] }, prerequisites: [], results: "sheet:c", contract: { id: "sheet:c", v: 1 }, budget: { compute: 25, deadline: 900 } }],
    checkpoints: [],
  },
};
const dagCSheets: ResultsArtifact[] = [
  { ...sheetOf("sheet:c-agg", "dag:c", undefined, [SLOT.human]), authoredBy: neon },
  { ...sheetOf("sheet:c", "dag:c", "n:c", [SLOT.test]), authoredBy: neon },
];
const wsC = { id: "ws:c", v: 1, kind: "workspace", realizes, represents: [], dependsOn: [], fidelity: "tok:ws", authoredBy: neon, content: { location: "tok:ws-c", head: "ss:0" } } as const;

/** Dispatch the root orchestrator, plan the child DAG dag:c, and replan dag:root@2 so that n:d delegates to it. */
export type Sender = { send<K extends EventKind>(kind: K, actor: Actor, payload: EventOf<K>["payload"]): unknown };
export function prefix(r: Sender): void {
  const root1 = seed().payload.dag;
  const rootV2: DagArtifact = {
    ...root1, v: 2, previous: { id: "dag:root", v: 1 }, authoredBy: neon,
    content: { ...root1.content, nodes: root1.content.nodes.map((n) => (n.id === "n:d" ? { ...n, childDag: "dag:c" as const } : n)) },
  };
  r.send("dispatch", { kind: "controller" }, { agent: "ag:neon" });
  r.send("proposePlan", A("ag:neon"), { dag: dagC, results: dagCSheets, workspace: wsC, evidence: [], reason: "complexity" });
  r.send("proposePlan", A("ag:neon"), { dag: rootV2, results: [], evidence: [], reason: "complexity" });
}

/** Static agent table: the TLA constants Parent, Role, NodeOf, Env, Purpose mirror it row by row. */
export type AgentRow = { readonly id: AgentId; readonly parent: AgentId; readonly role: "orchestrator" | "executor" | "reviewer"; readonly node: "a" | "b" | "c" | "d"; readonly env: number; readonly purpose: "work" | "review" };
export const AGENTS: Record<string, AgentRow> = {
  a1: { id: "ag:a1", parent: "ag:neon", role: "executor", node: "a", env: 8, purpose: "work" },
  a2: { id: "ag:a2", parent: "ag:neon", role: "executor", node: "a", env: 8, purpose: "work" },
  a3: { id: "ag:a3", parent: "ag:neon", role: "executor", node: "a", env: 8, purpose: "work" },
  b1: { id: "ag:b1", parent: "ag:neon", role: "executor", node: "b", env: 8, purpose: "work" },
  b2: { id: "ag:b2", parent: "ag:neon", role: "executor", node: "b", env: 8, purpose: "work" },
  o2: { id: "ag:o2", parent: "ag:neon", role: "orchestrator", node: "d", env: 20, purpose: "work" },
  c1: { id: "ag:c1", parent: "ag:o2", role: "executor", node: "c", env: 8, purpose: "work" },
  rv: { id: "ag:rv", parent: "ag:neon", role: "reviewer", node: "a", env: 5, purpose: "review" },
};
export const NODE = {
  a: { dag: { id: "dag:root", v: 2 }, node: "n:a", sheet: "sheet:a", ws: "ws:root", writes: ["a"], slot: "slot:test" },
  b: { dag: { id: "dag:root", v: 2 }, node: "n:b", sheet: "sheet:b", ws: "ws:root", writes: ["b"], slot: "slot:human" },
  c: { dag: { id: "dag:c", v: 1 }, node: "n:c", sheet: "sheet:c", ws: "ws:c", writes: ["c"], slot: "slot:test" },
  d: { dag: { id: "dag:root", v: 2 }, node: "n:d", sheet: "sheet:d", ws: undefined, writes: [], slot: "slot:test" },
} as const;
export const DAG = {
  dagr: { ref: { id: "dag:root", v: 2 }, sheet: "sheet:root", ws: "ws:root" },
  dagc: { ref: { id: "dag:c", v: 1 }, sheet: "sheet:c-agg", ws: "ws:c" },
} as const;
