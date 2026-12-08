// Contract v3: named safety guards, the mutation mechanism for FV07.
//
// core exposes `makeStep(disabled: ReadonlySet<GuardId>)` and `step = makeStep(new Set())`.
// Every safety check in the reducer is written as `if (on("guard-id") && violates) return reject(...)`
// so FV07 builds a mutant by disabling a guard, never by copying the reducer.
// Substitution guards: for some guards, "disabled" selects a named faulty branch instead of
// skipping a check (see SUBSTITUTIONS). The branch is the mutant the sub-spec §7 column names.

import type { InvariantId } from "./invariants.js";

export const GUARD_IDS = [
  "ref-validation", // reject events whose refs do not resolve; provenance required
  "cycle-detection", // prerequisite and delegation cycles; self-delegation
  "logical-identity", // one workspace / aggregate sheet per DAG, one sheet per node
  "role-authority", // AUTHORS / AGENT_ROLES gating; only orchestrators spawn and steer
  "reviewer-read-only", // reviewers cannot write snapshots or artifacts
  "single-return", // one terminal return per reservation, one closure per agent
  "required-verifier", // every required slot needs an applicable accept; empty contract never passes
  "veto", // applicable reject / uncertain on a required slot blocks acceptance; confidence ignored
  "no-weakening", // criteria and required slots only grow unless root-authored
  "no-self-acceptance", // a subject's author cannot fill its slots
  "stale-commit-recheck", // commit and integrate recheck invalidity, currency, deps, contract version, qualifications, epoch, base
  "epoch-check", // returns/checkpoints carry the current epoch
  "invalidation", // falsify/revoke/replan mark exactly the dependent acceptances stale
  "falsify-separation", // experiment acceptance never accepts the hypothesis it tests
  "append-only", // history arrays and records are never rewritten
  "idempotent-event", // a repeated event ID is a no-op
  "budget-escrow", // reserve ≤ available escrow; child carved from parent; conservation
  "settle-once", // a reservation is charged once and refunds unused escrow once
  "review-reserve", // non-review work cannot draw from the review reserve
  "deadline-inherit", // child deadline ≤ parent deadline; expiry at tick
  "integration-base", // integration requires candidate.parent = current head
  "write-set", // candidate write-set ⊆ node target.allowedWrites
  "fuel", // every processed event charges fuel; zero fuel halts
  "retry-bound", // attempts per (node, contract) ≤ policy.maxRetries; depth ≤ maxDepth
  "slot-release", // waiting agents release worker slots
  "child-integration", // a delegated node accepts only after the child DAG's aggregate is accepted and the parent verifies
  "obsolete-cancel", // replan/epoch change marks obsolete children for cancellation
  "evidence-link", // sheet attempts link the exact contract and base snapshot
  "aggregate-independent", // aggregate acceptance needs independent evidence, not pass count
  "review-queue", // a review item exists from the planning checkpoint onward
  // contract v1 (G0 revision)
  "halt-terminal", // after halt every event is recorded rejected `halted` (or duplicate) with fuel 0
  "honest-halt", // `halt` is accepted only when its reason holds mechanically (haltReasonHolds)
  "author-stamp", // a payload record whose authoredBy / grantedBy differs from the actor stamp is malformed
  "trust-evidence", // qualify / revoke cite evidence or judgments, none by the key itself
  "falsify-authority", // falsify cites an invalidated_assumption finding on the subject inside a required-slot accept of the experiment
  // contract v2 (G0 round 2)
  "assessor-stamp", // a judgment's assessor and key are the sender's: verifier key, root human key, reviewer spawn-fixed key
  // contract v3 (G0 round 3)
  "sheet-scope", // commit, integrate and every judgment channel (recordJudgment, a reviewer's submitReturn, a submitFeedback answer) use the subject's own sheet (sheetOf, contract §6.1); no sheet → malformed
  // contract v3.4 (G1 round 1)
  "attempt-judged", // integrate needs an applicable accept naming the integrated attempt on every required slot (D094)
  "sender-running", // only a running actor authors an agent event; queued and waiting actors do no work (D095)
  "evidence-produced", // a DAG's independent evidence is a produced workspace version of its plan, not any version no node listed (D096)
  // contract v3.5 (FV05)
  "spawn-contract-pin", // a spawn's assignment.contract is the node's own contract, so an attempt never runs under a stale pin (G0 r5 F2, D107)
] as const;

export type GuardId = (typeof GUARD_IDS)[number];

/** Which invariants each guard protects. A test checks every I01–I13 has at least one guard. */
export const GUARD_INVARIANTS = {
  "ref-validation": ["I01"],
  "cycle-detection": ["I02"],
  "logical-identity": ["I02"],
  "role-authority": ["I03", "I05"],
  "reviewer-read-only": ["I03"],
  "single-return": ["I03", "I08"],
  "required-verifier": ["I04"],
  veto: ["I04"],
  "no-weakening": ["I05"],
  "no-self-acceptance": ["I05"],
  "stale-commit-recheck": ["I06"],
  "epoch-check": ["I06"],
  invalidation: ["I07", "I06"], // under-invalidation surfaces as I06.1/I06.2 and I07.5
  "falsify-separation": ["I07"],
  "append-only": ["I08"],
  "idempotent-event": ["I08"],
  "budget-escrow": ["I09"],
  "settle-once": ["I09"],
  "review-reserve": ["I09"],
  "deadline-inherit": ["I09"],
  "integration-base": ["I10"],
  "write-set": ["I10"],
  fuel: ["I11"],
  "retry-bound": ["I11"],
  "slot-release": ["I12"],
  "child-integration": ["I12"],
  "obsolete-cancel": ["I12"],
  "evidence-link": ["I13"],
  "aggregate-independent": ["I13"],
  "review-queue": ["I13"],
  "halt-terminal": ["I11"],
  "honest-halt": ["I11"],
  "author-stamp": ["I05"],
  "trust-evidence": ["I05"],
  "falsify-authority": ["I07"],
  "assessor-stamp": ["I04", "I05"],
  "sheet-scope": ["I04", "I06", "I13"],
  "attempt-judged": ["I10", "I04"],
  "sender-running": ["I03", "I12"],
  "evidence-produced": ["I13"],
  "spawn-contract-pin": ["I03"],
} as const satisfies { readonly [G in GuardId]: readonly InvariantId[] };

/** Guards whose disabled form substitutes a named faulty branch rather than skipping a check. */
export const SUBSTITUTIONS = {
  veto: "a passing deterministic slot or confidence ≥ 0.9 overrides a required reject/uncertain",
  "falsify-separation": "accepting an experiment node also accepts its target.tests hypothesis",
  "settle-once": "a second settle refunds and charges again",
  "aggregate-independent": "aggregate accepts when every node sheet is accepted (pass count)",
  invalidation: "falsify/revoke leaves dependent acceptances untouched",
  "slot-release": "a waiting agent keeps its worker slot",
  "child-integration": "a child return auto-accepts the parent node",
  "evidence-produced": "a DAG's evidence is any workspace or other-artifact version no node attempt listed as an output (the v3.3 rule)",
  "sender-running": "a queued or waiting actor may author agent events (the v3.3 rule)",
} as const satisfies { readonly [G in GuardId]?: string };

/**
 * Sub-spec §7 "required counterexample mutant" column → the guard(s) FV07 disables.
 * A test checks this table covers I01–I13. G01–G03 baselines (always halt / always accept /
 * always abstain) are mock or selector mutants in sim/, not reducer guards.
 */
export const REQUIRED_MUTANTS = {
  I01: { mutant: "Drop provenance/target validation", guards: ["ref-validation"] },
  I02: { mutant: "Permit self-delegation / cross-DAG cycle", guards: ["cycle-detection"] },
  I03: { mutant: "Allow reviewer write/spawn or duplicate return", guards: ["reviewer-read-only", "role-authority", "single-return"] },
  I04: { mutant: "Empty every, or test pass overrides uncertain/reject", guards: ["required-verifier", "veto", "assessor-stamp"] },
  I05: { mutant: "Remove required slot or allow draft to head", guards: ["no-weakening", "author-stamp", "integration-base", "required-verifier"] },
  I06: { mutant: "Skip commit-time recheck", guards: ["stale-commit-recheck", "epoch-check"] },
  I07: { mutant: "Treat successful spike as hypothesis acceptance / ignore revocation", guards: ["falsify-separation", "invalidation"] },
  I08: { mutant: "Overwrite earlier judgment or process duplicate", guards: ["append-only", "idempotent-event"] },
  I09: { mutant: "Double spend/refund, subtract parallel wall-time twice", guards: ["budget-escrow", "settle-once", "review-reserve", "deadline-inherit"] },
  I10: { mutant: "Publish candidate against changed base, or integrate a candidate no judgment names", guards: ["integration-base", "write-set", "attempt-judged"] },
  I11: { mutant: "Zero-cost meta-cycle or unlimited retry", guards: ["fuel", "retry-bound", "halt-terminal", "honest-halt"] },
  I12: { mutant: "Retain worker slot while waiting, work without a slot, or auto-accept child return", guards: ["slot-release", "child-integration", "obsolete-cancel", "sender-running"] },
  I13: { mutant: "Aggregate by count, omit planned sheet or link wrong snapshot, or accept the seed head as evidence", guards: ["aggregate-independent", "review-queue", "evidence-link", "evidence-produced"] },
} as const satisfies { readonly [I in InvariantId]: { readonly mutant: string; readonly guards: readonly GuardId[] } };
