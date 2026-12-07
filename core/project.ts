// `projectResults` (§8.6, D046): a pure view over state. A sheet's view judges one subject: the node a node
// sheet belongs to (in the DAG's current revision), or the DAG's latest version for an aggregate sheet.
// Node statuses (R6) are derived by `nodeStatus`, first match wins; nothing here reads the log.

import type { DagArtifact, NodeId, NodeStatus, Ref, ResultsView, Scope, SheetId, State, Subject } from "../contract/index.js";
import {
  ACTIVE, ALL_ON, aggregateOf, allSlotResults, artifactSubject, completedWork, isValidAccepted, keyIsCurrent, latestDag, latestSheetRef, nodeSubject,
  sameRef, subjectKey,
} from "./model.js";

export function nodeStatus(s: State, d: DagArtifact, nodeId: NodeId): NodeStatus {
  const n = d.content.nodes.find((x) => x.id === nodeId)!;
  const subj = nodeSubject({ id: d.id, v: d.v }, nodeId);
  const k = subjectKey(subj);
  const st = s.standing[k];
  if (st?.invalid) return st.invalid.kind === "stale" ? "stale" : "failed";
  if (isValidAccepted(st)) return "accepted";
  const sheet = latestSheetRef(s, n.results);
  const done = completedWork(s, k, sheet);
  const results = allSlotResults(s, subj, sheet, ALL_ON).filter((r) => r.slot.required);
  if (done.length > 0 && results.some((r) => r.verdict === "reject")) return "failed";
  const working = Object.values(s.agents).some((a) => ACTIVE.has(a.status) && a.role !== "reviewer" && a.assignment.dag.id === d.id && a.assignment.node === nodeId &&
    s.reservations[a.reservation]?.purpose === "work");
  if (working) return "running";
  if (done.length > 0) {
    const verdicts = aggregateOf(results);
    if (verdicts === "accept" || results.some((r) => r.slot.kind === "deterministic" && r.verdict === "missing")) return "awaiting_verification";
    return "awaiting_review";
  }
  const mine = Object.values(s.attempts).filter((t) => subjectKey(nodeSubject(t.node.dag, t.node.node)) === k && sameRef(t.contract, n.contract) && s.reservations[t.reservation]?.purpose === "work");
  if (mine.length >= s.policy.maxRetries && mine.length > 0) return "failed";
  if (mine.at(-1)?.outcome === "blocked") return "blocked";
  const ready = n.prerequisites.every((q) => { const pk = `node:${d.id}@${d.v}/${q}`; return isValidAccepted(s.standing[pk]) && keyIsCurrent(s, pk); });
  return ready ? "ready" : "pending";
}

/** The subject a sheet judges in its view: its node in the current revision, else its DAG's latest version. */
function subjectOfSheet(s: State, sheet: SheetId): { subject: Subject | undefined; dag: DagArtifact | undefined; node?: NodeId } {
  const latest = s.artifacts.results[sheet]?.at(-1);
  const dag = latest ? latestDag(s, latest.content.scope.dag) : undefined;
  if (!latest || !dag) return { subject: undefined, dag };
  const node = latest.content.scope.node;
  if (node === undefined) return { subject: artifactSubject({ id: dag.id, v: dag.v }), dag };
  return { subject: dag.content.nodes.some((n) => n.id === node) ? nodeSubject({ id: dag.id, v: dag.v }, node) : undefined, dag, node };
}

export function projectResults(s: State, scope: Scope): ResultsView {
  const sheet: SheetId = scope.kind === "sheet" ? scope.sheet : (latestDag(s, scope.dag)?.content.results ?? ("sheet:none" as SheetId));
  const contract: Ref<SheetId> = latestSheetRef(s, sheet);
  const { subject, dag, node } = scope.kind === "dag"
    ? { subject: ((): Subject | undefined => { const d = latestDag(s, scope.dag); return d ? artifactSubject({ id: d.id, v: d.v }) : undefined; })(), dag: latestDag(s, scope.dag), node: undefined as NodeId | undefined }
    : subjectOfSheet(s, sheet);
  const sheetArt = s.artifacts.results[sheet]?.[contract.v - 1];
  const results = subject ? allSlotResults(s, subject, contract, ALL_ON) : [];
  const slots = (sheetArt?.content.slots ?? []).map((slot) => {
    const r = results.find((x) => x.slot.id === slot.id);
    return { slot: slot.id, required: slot.required, verdict: r?.verdict ?? ("missing" as const), ...(r?.judgment !== undefined ? { judgment: r.judgment } : {}) };
  });
  const required = results.filter((r) => r.slot.required);
  const aggregate = subject ? aggregateOf(required) : "unresolved";
  const ids: NodeId[] = dag ? (node !== undefined ? (dag.content.nodes.some((n) => n.id === node) ? [node] : []) : dag.content.nodes.map((n) => n.id)) : [];
  const nodeStatuses = Object.fromEntries(ids.map((id) => [id, nodeStatus(s, dag!, id)])) as Record<NodeId, NodeStatus>;
  return { sheet, contract, attempts: s.sheets[sheet]?.attempts ?? [], slots, aggregate, nodeStatuses };
}

