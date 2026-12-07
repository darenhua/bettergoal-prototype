// Structural validation of a DAG revision (§8.2 `proposePlan`; also used by `refine` of a DAG, D051),
// and the checks every version-appending handler shares. Each helper returns a rejection reason or
// undefined, in the order the contract lists the checks.

import type { AnyArtifact, DagArtifact, DagId, NodeId, RejectionReason, ResultsArtifact, SheetId, WorkspaceArtifact } from "../contract/index.js";
import { canonical } from "./canonical.js";
import { currentDags, entries, has, latestV, nodeOf } from "./model.js";
import type { Ctx } from "./draft.js";

/** Cycle test over a string graph; returns a node on a cycle. */
export function findCycle(nodes: readonly string[], edges: (n: string) => readonly string[]): string | undefined {
  const color = new Map<string, 1 | 2>();
  const visit = (n: string): string | undefined => {
    if (color.get(n) === 2) return undefined;
    if (color.get(n) === 1) return n;
    color.set(n, 1);
    for (const m of edges(n)) {
      const r = visit(m);
      if (r !== undefined) return r;
    }
    color.set(n, 2);
    return undefined;
  };
  for (const n of nodes) {
    const r = visit(n);
    if (r !== undefined) return r;
  }
  return undefined;
}

/** `previous`, when present, names version v − 1 of the same ID. */
export const previousOk = (a: { id: string; v: number; previous?: { id: string; v: number } | undefined }): boolean =>
  a.previous === undefined || (a.v > 1 && a.previous.id === a.id && a.previous.v === a.v - 1);

/** The version rule (§5): a new ID starts at 1, a revision is latest + 1, and `previous` agrees. */
export function versionRule(c: Ctx, a: { id: string; v: number; previous?: { id: string; v: number } | undefined }, latest: number): RejectionReason | undefined {
  if (!c.on("append-only")) return undefined;
  return a.v === latest + 1 && previousOk(a) ? undefined : "stale_version";
}

const ownerOfSheet = (c: Ctx, sheet: SheetId): { dag: DagId; node?: NodeId } | undefined => {
  for (const [did, vs] of entries(c.s.artifacts.dag)) {
    for (const d of vs) {
      if (d.content.results === sheet) return { dag: did };
      const n = d.content.nodes.find((x) => x.results === sheet);
      if (n) return { dag: did, node: n.id };
    }
  }
  return undefined;
};

/**
 * Checks 1 to 6 of the `proposePlan` row. `isNew` is a new logical DAG; `results` and `workspace` are the
 * payload's new sheets and workspace.
 */
export function checkPlan(c: Ctx, dag: DagArtifact, results: readonly ResultsArtifact[], workspace: WorkspaceArtifact | undefined): RejectionReason | undefined {
  const s = c.s;
  const existing = s.artifacts.dag[dag.id];
  const isNew = existing === undefined;
  const sender = c.sender;
  // 1. scope
  if (c.on("role-authority") && sender && !isNew) {
    const scope = new Set<string>([sender.assignment.dag.id]);
    for (const n of s.artifacts.dag[sender.assignment.dag.id]?.at(-1)?.content.nodes ?? []) if (n.childDag) scope.add(n.childDag);
    if (!scope.has(dag.id)) return "role_not_permitted";
  }
  // 2. version rule
  const v = versionRule(c, dag, existing?.length ?? 0);
  if (v) return v;
  // 3. nodes unique, prerequisites local and acyclic
  if (c.on("cycle-detection")) {
    const ids = dag.content.nodes.map((n) => n.id as string);
    if (new Set(ids).size !== ids.length || dag.content.nodes.some((n) => n.prerequisites.some((p) => !ids.includes(p)))) return "prerequisite_cycle";
    const byId = new Map(dag.content.nodes.map((n) => [n.id as string, n.prerequisites as readonly string[]]));
    if (findCycle(ids, (n) => byId.get(n) ?? []) !== undefined) return "prerequisite_cycle";
    // 4. delegation: no cycle, one delegating node per child DAG
    const cur = currentDags(s).filter((d) => d.id !== dag.id).concat(dag);
    const edges = new Map(cur.map((d) => [d.id as string, d.content.nodes.flatMap((n) => (n.childDag ? [n.childDag as string] : []))]));
    if (findCycle(cur.map((d) => d.id), (n) => edges.get(n) ?? []) !== undefined) return "delegation_cycle";
    const delegators = new Map<string, number>();
    for (const kids of edges.values()) for (const k of kids) delegators.set(k, (delegators.get(k) ?? 0) + 1);
    if ([...delegators.values()].some((n) => n > 1)) return "delegation_cycle";
  }
  // 5. one workspace and one aggregate sheet per logical DAG, one sheet per node
  if (c.on("logical-identity")) {
    const bad = identityViolated(c, dag, results, workspace, isNew);
    if (bad) return "malformed_payload";
  }
  // 5b. a node of the previous revision keeps its logical sheet (§6.1, D077): a replan cannot swap in another verification contract
  if (c.on("no-weakening") && existing !== undefined) {
    const prev = existing[existing.length - 1]!;
    if (dag.content.nodes.some((n) => prev.content.nodes.some((o) => o.id === n.id && o.results !== n.results))) return "weakens_criteria";
  }
  // 6. compute and deadline
  if (c.on("budget-escrow") && dag.content.nodes.reduce((a, n) => a + n.budget.compute, 0) > dag.content.budget.compute) return "budget_exceeded";
  if (c.on("deadline-inherit") && sender) {
    const res = s.reservations[sender.reservation];
    if (res && dag.content.budget.deadline > res.deadline) return "deadline_exceeds_parent";
  }
  return undefined;
}

function identityViolated(c: Ctx, dag: DagArtifact, results: readonly ResultsArtifact[], workspace: WorkspaceArtifact | undefined, isNew: boolean): boolean {
  const s = c.s;
  const ids = results.map((r) => r.id);
  if (new Set(ids).size !== ids.length) return true;
  if (results.some((r) => r.v !== 1 || has(s.artifacts.results, r.id) || r.content.scope.dag !== dag.id)) return true;
  const nodeSheets = dag.content.nodes.map((n) => n.results);
  if (new Set(nodeSheets).size !== nodeSheets.length || nodeSheets.includes(dag.content.results)) return true;
  if (dag.content.nodes.some((n) => n.contract.id !== n.results)) return true;
  const agg = dag.content.results;
  if (isNew) {
    if (!workspace || workspace.id !== dag.content.workspace || workspace.v !== 1 || has(s.artifacts.workspace, workspace.id) || workspace.previous !== undefined) return true;
    if (Object.values(s.artifacts.dag).some((vs) => vs[0]?.content.workspace === workspace.id || vs[0]?.content.results === agg)) return true;
    // every sheet of a new logical DAG is new
    if (!ids.includes(agg) || nodeSheets.some((x) => !ids.includes(x))) return true;
  } else {
    if (workspace !== undefined) return true;
    const first = s.artifacts.dag[dag.id]![0]!;
    if (dag.content.workspace !== first.content.workspace || agg !== first.content.results) return true;
    if (has(s.artifacts.results, agg) ? false : !ids.includes(agg)) return true;
    for (const n of dag.content.nodes) {
      if (ids.includes(n.results)) continue;
      const owner = ownerOfSheet(c, n.results);
      if (!has(s.artifacts.results, n.results) || owner === undefined || owner.dag !== dag.id || owner.node !== n.id) return true;
    }
  }
  // every new sheet is used, as the aggregate or one node's sheet, and its scope names its owner
  for (const r of results) {
    const node = dag.content.nodes.find((n) => n.results === r.id);
    if (r.id === agg ? r.content.scope.node !== undefined : node === undefined || r.content.scope.node !== node.id) return true;
  }
  // a new node contract pins a version that exists
  for (const n of dag.content.nodes) if (ids.includes(n.results) ? n.contract.v !== 1 : n.contract.v < 1 || n.contract.v > latestV(s, n.results)) return true;
  return false;
}

/** Whether a canonical-equal node survives in the new revision (assignments of such nodes are re-pinned). */
export const sameNode = (a: DagArtifact, b: DagArtifact, id: NodeId): boolean => {
  const x = nodeOf(a, id), y = nodeOf(b, id);
  return x !== undefined && y !== undefined && canonical(x) === canonical(y);
};

export const isArtifactOfKind = <K extends AnyArtifact["kind"]>(a: AnyArtifact, k: K): a is Extract<AnyArtifact, { kind: K }> => a.kind === k;
