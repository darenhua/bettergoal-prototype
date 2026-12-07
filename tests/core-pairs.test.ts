// Every (event kind, rejection reason) pair that contract §8.2 names is either exercised by a unit fixture or
// listed here as unreachable, with the defect row that explains why. The test asserts equality in both directions,
// so a new row in the contract, a new fixture, or a fixed dead check changes this list.

import { describe, expect, it } from "vitest";
import type { EventKind, RejectionReason } from "../contract/index.js";
import { ALL_CASES } from "./core-cases-all.js";

/** The kind-specific reasons of contract §8.2, one list per row, as the table writes them. */
const ROWS: Readonly<Record<EventKind, readonly RejectionReason[]>> = {
  seed: ["malformed_payload", "budget_exceeded", "reserve_protected"],
  proposeProblem: ["unknown_ref", "stale_version", "weakens_criteria"],
  proposeIdea: ["unknown_ref", "malformed_payload", "stale_dependency", "stale_version"],
  selectIdea: ["stale_version", "malformed_payload"],
  decompose: ["stale_version", "malformed_payload"],
  refine: ["stale_version", "weakens_criteria", "role_not_permitted"],
  proposePlan: ["role_not_permitted", "stale_version", "prerequisite_cycle", "delegation_cycle", "malformed_payload", "weakens_criteria", "budget_exceeded", "deadline_exceeds_parent"], // weakens_criteria: v3.3, D077
  requestSpawn: ["malformed_payload", "role_not_permitted", "stale_contract", "reviewer_write", "unqualified_authority", "budget_exceeded", "deadline_exceeds_parent", "depth_limit", "retry_limit", "stale_dependency", "empty_contract"],
  dispatch: ["invalid_lifecycle", "no_worker_slot", "deadline_passed"],
  yield: ["invalid_lifecycle"],
  checkpoint: ["stale_version", "malformed_payload", "snapshot_lineage"],
  reportDivergence: ["invalid_lifecycle"],
  proposeSteering: ["not_parent", "agent_not_active", "stale_contract"],
  ackSteering: ["invalid_lifecycle"],
  submitReturn: ["reservation_settled", "duplicate_return", "overrun", "reviewer_write", "role_not_permitted", "self_judgment", "snapshot_lineage"],
  recordJudgment: ["unknown_ref", "malformed_payload", "self_judgment"],
  commit: ["invalid_lifecycle", "stale_version", "malformed_payload", "stale_contract", "empty_contract", "stale_dependency", "missing_required_slot", "required_uncertain", "required_unqualified"],
  integrate: ["invalid_lifecycle", "stale_version", "stale_epoch", "stale_base", "write_outside_target", "malformed_payload", "stale_contract", "empty_contract", "stale_dependency", "missing_required_slot", "required_uncertain", "required_unqualified"],
  falsify: ["invalid_lifecycle", "stale_dependency", "unqualified_authority"],
  qualify: ["malformed_payload", "unqualified_authority", "self_judgment"],
  revoke: ["revoked_qualification", "unqualified_authority", "self_judgment"],
  settle: ["reservation_settled", "invalid_lifecycle"],
  cancel: ["agent_not_active", "not_parent"],
  fail: ["duplicate_return"],
  tick: ["malformed_payload"],
  raiseQuestion: ["unknown_ref", "malformed_payload", "invalid_lifecycle"],
  submitFeedback: ["unknown_ref", "invalid_lifecycle", "self_judgment"],
  halt: ["malformed_payload", "invalid_lifecycle"],
};

/** Pairs no reachable state can produce under the contract's own rule order (evidence/defects.md D059, D060). */
const UNREACHABLE: Readonly<Record<string, string>> = {
  "submitReturn/duplicate_return": "D059: an actor with an attempt is no longer active, so rule 7 gives agent_not_active first; only `fail` reaches duplicate_return",
  "integrate/empty_contract": "D059: the attempt's contract is the sheet's current version, which had a required slot when the spawn pinned it",
  "commit/stale_contract": "D060: the judged contract is {sheet, latest} by construction (the payload carries no version)",
  "integrate/stale_contract#judged": "D060 (the judged-contract half; the attempt-contract half is exercised)",
};

/** Pairs the reducer produces that §8.2 does not name: recorded choices (evidence/defects.md). */
const CHOICES: readonly string[] = [
  "refine/prerequisite_cycle", // D051: refining a DAG runs proposePlan's structural checks
  "recordJudgment/invalid_lifecycle", // D061: a late veto on an accepted subject
];

describe("(kind, reason) pairs of contract §8.2", () => {
  const exercised = new Set(ALL_CASES.filter((c) => c.reason !== "accepted" && c.reason !== "duplicate").map((c) => `${c.kind}/${c.reason}`));
  const named = Object.entries(ROWS).flatMap(([k, rs]) => rs.map((r) => `${k}/${r}`));

  it("every named pair is exercised, or listed as unreachable with its defect row", () => {
    const unreachable = Object.keys(UNREACHABLE).filter((k) => !k.includes("#"));
    const missing = named.filter((p) => !exercised.has(p) && !unreachable.includes(p));
    expect(missing).toEqual([]);
  });
  it("no pair is both exercised and listed as unreachable, and every unreachable pair is a named pair", () => {
    for (const p of Object.keys(UNREACHABLE).filter((k) => !k.includes("#"))) {
      expect(exercised.has(p), `${p} is exercised, so it is reachable`).toBe(false);
      expect(named, p).toContain(p);
    }
  });
  it("every exercised pair beyond the named rows is a common rule (§8.1) or a recorded choice", () => {
    const common: RejectionReason[] = ["malformed_payload", "wrong_actor_kind", "already_seeded", "not_seeded", "unknown_ref", "role_not_permitted", "self_judgment", "stale_epoch", "stale_dependency", "agent_not_active", "halted", "fuel_exhausted"];
    const extra = [...exercised].filter((p) => !named.includes(p)).filter((p) => !common.includes(p.split("/")[1] as RejectionReason)).filter((p) => !CHOICES.includes(p));
    expect(extra, "pairs the table adds beyond §8.2: choices to list in the contract's v3.2 table").toEqual([]);
  });
});
