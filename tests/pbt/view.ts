// Read-only views over a State for the FV05 generators. They only SELECT: which agents run, which nodes of which DAG revision are in
// scope, which attempts completed. The reducer decides legality; a generator that guessed wrong gets a rejection, which is counted.

import type { Agent, Attempt, DagArtifact, DagId, DagNode, Event, EventKind, NodeId, Ref, ResultsArtifact, SheetId, State, Subject } from "../../contract/index.js";
import { sheetOf } from "../../contract/invariants.js";

export const ACTIVE = new Set(["queued", "running", "waiting"]);
export const agentsOf = (s: State): Agent[] => Object.values(s.agents) as Agent[];
export const running = (s: State, role?: Agent["role"]): Agent[] => agentsOf(s).filter((a) => a.status === "running" && (role === undefined || a.role === role));
export const isActive = (a: Agent | undefined): boolean => a !== undefined && ACTIVE.has(a.status);

export const dagLatest = (s: State, id: DagId): DagArtifact | undefined => s.artifacts.dag[id]?.at(-1);
export const dagRef = (d: DagArtifact): Ref<DagId> => ({ id: d.id, v: d.v });
export const allDagIds = (s: State): DagId[] => Object.keys(s.artifacts.dag) as DagId[];
export const wsHead = (s: State, ws: `ws:${string}`): `ss:${string}` | undefined => s.artifacts.workspace[ws]?.at(-1)?.content.head;
export const wsVersions = (s: State, ws: `ws:${string}`): number => s.artifacts.workspace[ws]?.length ?? 0;
export const sheetLatest = (s: State, id: SheetId): ResultsArtifact | undefined => s.artifacts.results[id]?.at(-1);
export const sheetRef = (s: State, id: SheetId): Ref<SheetId> => ({ id, v: s.artifacts.results[id]?.length ?? 1 });

export const stampOf = (a: Agent) => ({ kind: "agent", agent: a.id, role: a.role }) as const;
export const nodeSubject = (dag: Ref<DagId>, node: NodeId): Subject => ({ kind: "node", dag, node });
export const artifactSubject = (ref: Ref): Subject => ({ kind: "artifact", ref });
export const keyOfNode = (dag: Ref<DagId>, node: NodeId): string => `node:${dag.id}@${dag.v}/${node}`;
export const validAccepted = (s: State, key: string): boolean => s.standing[key]?.tier === "accepted" && s.standing[key]?.invalid === undefined;

/** The latest revisions of the DAGs an orchestrator may spawn into: its assigned DAG and the child DAGs its nodes delegate to. */
export function scopeDags(s: State, a: Agent): DagArtifact[] {
  const own = dagLatest(s, a.assignment.dag.id);
  if (own === undefined) return [];
  const kids = own.content.nodes.flatMap((n) => (n.childDag !== undefined ? [dagLatest(s, n.childDag)] : [])).filter((d): d is DagArtifact => d !== undefined);
  return [own, ...kids];
}

/** Every node of every DAG's latest revision. */
export function currentNodes(s: State): { dag: DagArtifact; node: DagNode }[] {
  return allDagIds(s).flatMap((id) => {
    const d = dagLatest(s, id);
    return d === undefined ? [] : d.content.nodes.map((node) => ({ dag: d, node }));
  });
}

export const writes = (n: DagNode): boolean => n.target.allowedWrites.length > 0;
export const isWork = (s: State, t: Attempt): boolean => t.outcome === "completed" && t.disposition === "work" && s.reservations[t.reservation]?.purpose === "work";
export const attemptsOfNode = (s: State, dag: Ref<DagId>, node: NodeId): Attempt[] =>
  (Object.values(s.attempts) as Attempt[]).filter((t) => t.node.dag.id === dag.id && t.node.dag.v === dag.v && t.node.node === node);
export const workAttempts = (s: State, dag: Ref<DagId>, node: NodeId): Attempt[] => attemptsOfNode(s, dag, node).filter((t) => isWork(s, t));

export const sheetIdOf = (s: State, subj: Subject): SheetId | undefined => sheetOf(s, subj);

export const children = (s: State, a: Agent): Agent[] => a.children.map((c) => s.agents[c]).filter((x): x is Agent => x !== undefined);
export const activeChildren = (s: State, a: Agent): Agent[] => children(s, a).filter((c) => isActive(c));

export const kindOf = (e: Event): EventKind => e.kind;

/** Depth of an actor in the actor tree (root = 0). */
export function depthOf(s: State, a: Agent): number {
  let d = 0;
  for (let p = a.parent !== undefined ? s.agents[a.parent] : undefined; p !== undefined && d < 50; p = p.parent !== undefined ? s.agents[p.parent] : undefined) d++;
  return d;
}
