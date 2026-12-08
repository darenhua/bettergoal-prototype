// Independent reference oracle: constant tables, written from contract v3.4 text.
// The oracle reads contract/ with `import type` only (scripts/import-scan.ts R2) and never imports
// core/ (R1). Each table is declared again here, typed `typeof` the contract's table, so the compiler
// forces the same keys without loading any contract runtime code.

import type { AGENT_ROLES, AUTHORS, FUEL_COST } from "../../contract/events.js";
import type { FailureClass, REASON_CLASS, RejectionReason } from "../../contract/rejection.js";
import type { Ref, Subject } from "../../contract/index.js";

export type Reason = RejectionReason;

/** §7 Fuel. */
export const FUEL: typeof FUEL_COST = {
  seed: 1, proposeProblem: 1, proposeIdea: 1, selectIdea: 1, decompose: 2, refine: 1,
  proposePlan: 2, requestSpawn: 1, checkpoint: 1, reportDivergence: 1, proposeSteering: 1,
  submitReturn: 1, yield: 1, ackSteering: 1, dispatch: 1, recordJudgment: 1, commit: 2, integrate: 2,
  falsify: 2, qualify: 1, revoke: 1, settle: 1, cancel: 1, fail: 1, tick: 1, raiseQuestion: 1,
  submitFeedback: 1, halt: 1,
};

/** §8.1 step 6: which actor kinds may send each kind. */
export const AUTHOR_KINDS: typeof AUTHORS = {
  seed: ["root"], proposeProblem: ["agent", "root"], proposeIdea: ["agent", "root"], selectIdea: ["agent", "root"],
  decompose: ["agent"], refine: ["agent", "root"], proposePlan: ["agent"], requestSpawn: ["agent"],
  checkpoint: ["agent"], reportDivergence: ["agent"], proposeSteering: ["agent"], submitReturn: ["agent"],
  yield: ["agent"], ackSteering: ["agent"], dispatch: ["controller"], recordJudgment: ["verifier", "root"],
  commit: ["controller"], integrate: ["controller"], falsify: ["controller", "root"],
  qualify: ["root", "controller"], revoke: ["root", "controller"], settle: ["controller"],
  cancel: ["agent", "root", "controller"], fail: ["controller"], tick: ["clock"], raiseQuestion: ["agent"],
  submitFeedback: ["root"], halt: ["controller", "root"],
};

/** §8.1 step 7: agent roles per kind. */
export const ROLES_FOR: typeof AGENT_ROLES = {
  proposeProblem: ["orchestrator"], proposeIdea: ["orchestrator"], selectIdea: ["orchestrator"],
  decompose: ["orchestrator"], refine: ["orchestrator", "executor"], proposePlan: ["orchestrator"],
  requestSpawn: ["orchestrator"], checkpoint: ["orchestrator", "executor"],
  reportDivergence: ["orchestrator", "executor", "reviewer"], proposeSteering: ["orchestrator"],
  submitReturn: ["orchestrator", "executor", "reviewer"], yield: ["orchestrator", "executor"],
  ackSteering: ["orchestrator", "executor", "reviewer"], cancel: ["orchestrator"], raiseQuestion: ["orchestrator"],
};

/** §9 reason to class. */
export const CLASS_OF: typeof REASON_CLASS = {
  malformed_payload: "malformed", wrong_actor_kind: "malformed", already_seeded: "precondition",
  not_seeded: "precondition", unknown_ref: "unknown_ref", role_not_permitted: "unauthorized",
  not_parent: "unauthorized", reviewer_write: "unauthorized", self_judgment: "unauthorized",
  unqualified_authority: "unauthorized", stale_version: "stale", stale_epoch: "stale", stale_contract: "stale",
  stale_base: "stale", stale_dependency: "stale", revoked_qualification: "stale", invalid_lifecycle: "precondition",
  reservation_settled: "precondition", agent_not_active: "precondition", halted: "precondition",
  budget_exceeded: "resource", reserve_protected: "resource", no_worker_slot: "resource", deadline_passed: "resource",
  deadline_exceeds_parent: "resource", retry_limit: "resource", depth_limit: "resource", fuel_exhausted: "resource",
  weakens_criteria: "integrity", prerequisite_cycle: "integrity", delegation_cycle: "integrity",
  write_outside_target: "integrity", empty_contract: "integrity", duplicate_return: "protocol", overrun: "protocol",
  snapshot_lineage: "protocol", missing_required_slot: "unresolved", required_uncertain: "unresolved",
  required_unqualified: "unresolved",
};

export type Class = FailureClass;

// ---------- keys (contract §4: `subjectKey` rendering, written again from the text) ----------

export const refKey = (r: Ref): string => `${r.id}@${r.v}`;

export function keyOf(s: Subject): string {
  switch (s.kind) {
    case "problem": return `problem:${refKey(s.ref)}`;
    case "idea": return `idea:${refKey(s.ref)}`;
    case "artifact": return `artifact:${refKey(s.ref)}`;
    case "node": return `node:${refKey(s.dag)}/${s.node}`;
    case "judgment": return `judgment:${s.id}`;
  }
}

/** A Ref names a Problem, an Idea or an artifact, by the prefix of its ID. */
export function subjectOfRef(r: Ref): Subject {
  if (r.id.startsWith("p:")) return { kind: "problem", ref: r as Extract<Subject, { kind: "problem" }>["ref"] };
  if (r.id.startsWith("i:")) return { kind: "idea", ref: r as Extract<Subject, { kind: "idea" }>["ref"] };
  return { kind: "artifact", ref: r };
}

/** Stable JSON for deep equality (key order independent). */
export function stable(x: unknown): string {
  if (Array.isArray(x)) return `[${x.map(stable).join(",")}]`;
  if (x !== null && typeof x === "object") {
    const o = x as Record<string, unknown>;
    return `{${Object.keys(o).filter((k) => o[k] !== undefined).sort().map((k) => `${JSON.stringify(k)}:${stable(o[k])}`).join(",")}}`;
  }
  return JSON.stringify(x) ?? "null";
}

export const sameKey = (a: { assessor: string; version: number; scopeTag: string }, b: { assessor: string; version: number; scopeTag: string }): boolean =>
  a.assessor === b.assessor && a.version === b.version && a.scopeTag === b.scopeTag;
