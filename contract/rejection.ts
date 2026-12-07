// Contract v1: rejection reasons and failure classes.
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

export type ReasonClassMap = {
  readonly malformed_payload: "malformed";
  readonly wrong_actor_kind: "malformed";
  readonly already_seeded: "precondition";
  readonly not_seeded: "precondition";
  readonly unknown_ref: "unknown_ref";
  readonly role_not_permitted: "unauthorized";
  readonly not_parent: "unauthorized";
  readonly reviewer_write: "unauthorized";
  readonly self_judgment: "unauthorized";
  readonly unqualified_authority: "unauthorized";
  readonly stale_version: "stale";
  readonly stale_epoch: "stale";
  readonly stale_contract: "stale";
  readonly stale_base: "stale";
  readonly stale_dependency: "stale";
  readonly revoked_qualification: "stale";
  readonly invalid_lifecycle: "precondition";
  readonly reservation_settled: "precondition";
  readonly agent_not_active: "precondition";
  readonly halted: "precondition";
  readonly budget_exceeded: "resource";
  readonly reserve_protected: "resource";
  readonly no_worker_slot: "resource";
  readonly deadline_passed: "resource";
  readonly deadline_exceeds_parent: "resource";
  readonly retry_limit: "resource";
  readonly depth_limit: "resource";
  readonly fuel_exhausted: "resource";
  readonly weakens_criteria: "integrity";
  readonly prerequisite_cycle: "integrity";
  readonly delegation_cycle: "integrity";
  readonly history_rewrite: "integrity";
  readonly write_outside_target: "integrity";
  readonly empty_contract: "integrity";
  readonly duplicate_return: "protocol";
  readonly overrun: "protocol";
  readonly snapshot_lineage: "protocol";
  readonly missing_required_slot: "unresolved";
  readonly required_uncertain: "unresolved";
  readonly required_unqualified: "unresolved";
};

export type RejectionReason = keyof ReasonClassMap;

export type Rejection = {
  readonly [R in RejectionReason]: { readonly event: EventId; readonly reason: R; readonly class: ReasonClassMap[R] };
}[RejectionReason];
