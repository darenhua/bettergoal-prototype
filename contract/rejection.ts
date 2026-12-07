// Contract v2: rejection reasons and failure classes.
// A rejected event changes only `log`, `fuel` and possibly `halt` (I08.T2).
// The reason → class map is a type, so implementations cannot pair a reason with the wrong class.

import type { EventId } from "./ids.js";

export type FailureClass =
  | "malformed" // schema-invalid payload or wrong actor kind for the event
  | "unknown_ref" // a referenced ID or version does not exist
  | "unauthorized" // role, authority tier or qualification does not permit it
  | "stale" // pinned version, epoch, contract or workspace base is no longer current
  | "precondition" // lifecycle state does not allow the transition
  | "resource" // budget, reserve, fuel, worker slot, deadline or retry bound
  | "integrity" // would weaken criteria, form a cycle, rewrite history or self-certify
  | "protocol" // an adapter broke the protocol (overrun, duplicate return, wrong reservation)
  | "unresolved"; // aggregation found missing / uncertain / unqualified required slots

/**
 * Reason → class, as a runtime table so tests can check every reason is produced by a written
 * precondition (contract v2 §8, D021). `history_rewrite` was deleted in v2: no precondition produced it.
 */
export const REASON_CLASS = {
  malformed_payload: "malformed",
  wrong_actor_kind: "malformed",
  already_seeded: "precondition",
  not_seeded: "precondition",
  unknown_ref: "unknown_ref",
  role_not_permitted: "unauthorized",
  not_parent: "unauthorized",
  reviewer_write: "unauthorized",
  self_judgment: "unauthorized",
  unqualified_authority: "unauthorized",
  stale_version: "stale",
  stale_epoch: "stale",
  stale_contract: "stale",
  stale_base: "stale",
  stale_dependency: "stale",
  revoked_qualification: "stale",
  invalid_lifecycle: "precondition",
  reservation_settled: "precondition",
  agent_not_active: "precondition",
  halted: "precondition",
  budget_exceeded: "resource",
  reserve_protected: "resource",
  no_worker_slot: "resource",
  deadline_passed: "resource",
  deadline_exceeds_parent: "resource",
  retry_limit: "resource",
  depth_limit: "resource",
  fuel_exhausted: "resource",
  weakens_criteria: "integrity",
  prerequisite_cycle: "integrity",
  delegation_cycle: "integrity",
  write_outside_target: "integrity",
  empty_contract: "integrity",
  duplicate_return: "protocol",
  overrun: "protocol",
  snapshot_lineage: "protocol",
  missing_required_slot: "unresolved",
  required_uncertain: "unresolved",
  required_unqualified: "unresolved",
} as const satisfies Readonly<Record<string, FailureClass>>;

export type ReasonClassMap = typeof REASON_CLASS;

export type RejectionReason = keyof ReasonClassMap;

export type Rejection = {
  readonly [R in RejectionReason]: { readonly event: EventId; readonly reason: R; readonly class: ReasonClassMap[R] };
}[RejectionReason];
