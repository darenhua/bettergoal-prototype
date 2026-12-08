// Independent reference oracle: the halt predicate (§8.2 `halt` row, §8.4 halt frontier, contract v3.4).
// FV02's halt guard and this predicate are written independently from the same text.

import type { Attempt, DagNode, Event, HaltReason, Subject } from "../../contract/index.js";
import { type M, isActive, latestV, sheetLatest, sheetOf } from "./model.js";
import { aggregate } from "./model.js";
import { commitChecks, integrateChecks, headOf } from "./rules.js";
import { keyOf, refKey } from "./tables.js";

/** Run an ordered check list with no abstention markers; true when no check fails. */
function passes(checks: readonly unknown[], m: M, e: Event): boolean {
  for (const c of checks) if (typeof c === "function" && (c as (m: M, e: Event) => unknown)(m, e) !== undefined) return false;
  return true;
}

export type FrontierRow = { readonly op: "verify" | "integrate"; readonly target: string };

/**
 * A completed `work` attempt that can still integrate (§8.4 "Covered", v3.4, D094): under the node's current contract (the caller filters
 * those), its agent's epoch is current, its candidate's parent is the workspace's current head and its write-set is within `allowedWrites`.
 * An attempt with no candidate snapshot has no parent to compare and is not integrable (`integrate` says `stale_base` for it).
 */
function integrable(m: M, a: Attempt, node: DagNode, workspace: string): boolean {
  const snap = a.candidateSnapshot === undefined ? undefined : m.snapshots.get(a.candidateSnapshot);
  return snap !== undefined && snap.parent === headOf(m, workspace) && m.agents.get(a.agent)?.epoch === a.epoch && snap.writeSet.every((w) => node.target.allowedWrites.includes(w));
}

/** The `integrate` row's own condition: the subject's aggregate under the current contract of its sheet is `accept` (a `reject` is not). */
const accepting = (m: M, subject: Subject, sheet: string): boolean => aggregate(m, subject, sheet).kind === "accept";

/** The halt frontier: the `verify` and `integrate` rows that are legal now (§8.4). */
export function haltFrontier(m: M): FrontierRow[] {
  const out: FrontierRow[] = [];
  const dagIds = [...m.art.keys()].filter((id) => id.startsWith("dag:"));
  for (const dagId of dagIds) {
    const v = latestV(m, dagId);
    const dagRef = { id: dagId as `dag:${string}`, v };
    const dag = m.art.get(dagId)?.[v - 1];
    if (dag === undefined || dag.kind !== "dag") continue;
    for (const n of dag.content.nodes) {
      const subject = { kind: "node", dag: dagRef, node: n.id } as const;
      const sheet = sheetLatest(m, n.results);
      const writes = n.target.allowedWrites.length > 0;
      // verify (§8.4 "Covered", v3.4, D094): a required deterministic slot with a completed work attempt under the current contract that the
      // slot's judgments do not cover. A workspace-writing node counts only its integrable attempts, each covered only by a judgment on
      // (node, current contract, slot) that names it, whatever its verdict. Any other node is covered by any judgment on the slot.
      if (sheet !== undefined) {
        const attempts = [...m.attempts.values()].filter((a) => a.disposition === "work" && a.outcome === "completed" && a.node.node === n.id && refKey(a.node.dag) === refKey(dagRef) && a.contract.id === sheet.id && a.contract.v === sheet.v && m.res.get(a.reservation)?.purpose === "work");
        const counted = writes ? attempts.filter((a) => integrable(m, a, n, dag.content.workspace)) : attempts;
        for (const slot of sheet.content.slots) {
          if (!slot.required || slot.kind !== "deterministic") continue;
          const onSlot = [...m.judgments.values()].filter((j) => keyOf(j.subject) === keyOf(subject) && j.slot === slot.id && j.contract.id === sheet.id && j.contract.v === sheet.v);
          const covered = (a: Attempt): boolean => (writes ? onSlot.some((j) => j.attempt === a.id) : onSlot.length > 0);
          if (counted.some((a) => !covered(a))) out.push({ op: "verify", target: `${keyOf(subject)}#${slot.id}` });
        }
      }
      // integrate (node)
      if (nodeLegal(m, subject, n.results, writes, dag.content.workspace)) out.push({ op: "integrate", target: keyOf(subject) });
    }
    const dagSubject = { kind: "artifact", ref: dagRef } as const;
    if (accepting(m, dagSubject, dag.content.results) && passes(commitChecks, m, probeCommit(m, dagSubject, dag.content.results))) out.push({ op: "integrate", target: keyOf(dagSubject) });
  }
  for (const [id, versions] of m.art) {
    if (!id.startsWith("art:")) continue;
    const ref = { id: id as `art:${string}`, v: versions.length };
    const subject = { kind: "artifact", ref } as const;
    const sheet = sheetOf(m, subject);
    if (sheet !== undefined && accepting(m, subject, sheet) && passes(commitChecks, m, probeCommit(m, subject, sheet))) out.push({ op: "integrate", target: keyOf(subject) });
  }
  return out.sort((a, b) => (a.op + a.target < b.op + b.target ? -1 : 1));
}

const probeCommit = (m: M, subject: unknown, sheet: string): Event => ({ id: "ev:probe", at: m.clock, kind: "commit", actor: { kind: "controller" }, payload: { subject, sheet } }) as unknown as Event;

function nodeLegal(m: M, subject: Extract<Subject, { kind: "node" }>, sheet: string, writes: boolean, workspace: string): boolean {
  if (!accepting(m, subject, sheet)) return false;
  if (!writes) return passes(commitChecks, m, probeCommit(m, subject, sheet));
  // a node with `allowedWrites` integrates one attempt: some attempt passes `integrate`'s own list, whose last check is the attempt binding (v3.4, D094)
  for (const a of m.attempts.values()) {
    if (a.node.node !== subject.node || a.node.dag.id !== subject.dag.id) continue;
    const e = { id: "ev:probe", at: m.clock, kind: "integrate", actor: { kind: "controller" }, payload: { integration: "ig:probe", workspace, node: { dag: subject.dag, node: subject.node }, attempt: a.id, sheet } } as unknown as Event;
    if (passes(integrateChecks, m, e)) return true;
  }
  return false;
}

export function haltHolds(m: M, reason: HaltReason, actor: { readonly kind: string }): boolean {
  switch (reason) {
    case "fuel_exhausted": return false;
    case "cancelled": return actor.kind === "root";
    case "budget_exhausted": {
      if (m.budget.reserve !== 0) return false;
      return ![...m.agents.values()].some((a) => a.role === "orchestrator" && isActive(a) && (m.res.get(a.reservation)?.held ?? 0) > 0);
    }
    case "deadline": {
      const v = latestV(m, m.rootDag);
      const d = m.art.get(m.rootDag)?.[v - 1];
      return d?.kind === "dag" && m.clock >= d.content.budget.deadline;
    }
    case "root_accepted": {
      const st = m.standing.get(keyOf({ kind: "artifact", ref: { id: m.rootDag as `dag:${string}`, v: latestV(m, m.rootDag) } }));
      return st !== undefined && st.tier === "accepted" && st.invalid === undefined;
    }
    case "no_legal_action":
    case "blocked_on_human": {
      if ([...m.agents.values()].some(isActive)) return false;
      if (m.pending.some((p) => p.kind !== "halted")) return false;
      if (haltFrontier(m).length > 0) return false;
      const open = [...m.items.values()].some((it) => it.questions.some((q) => q.status === "open"));
      return reason === "blocked_on_human" ? open : !open;
    }
  }
}

export { aggregate, headOf };
