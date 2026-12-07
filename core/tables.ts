// The core's own copies of the contract's const tables. `import type` only: the compiler forces the
// values to equal the contract's (contract §16), and the core never loads contract/ at runtime.

import type {
  AGENT_ROLES as ContractAgentRoles, AUTHORS as ContractAuthors, FUEL_COST as ContractFuelCost,
} from "../contract/events.js";
import type { REASON_CLASS as ContractReasonClass } from "../contract/rejection.js";

export const AUTHORS: typeof ContractAuthors = {
  seed: ["root"], proposeProblem: ["agent", "root"], proposeIdea: ["agent", "root"], selectIdea: ["agent", "root"],
  decompose: ["agent"], refine: ["agent", "root"], proposePlan: ["agent"], requestSpawn: ["agent"],
  checkpoint: ["agent"], reportDivergence: ["agent"], proposeSteering: ["agent"], submitReturn: ["agent"],
  yield: ["agent"], ackSteering: ["agent"], dispatch: ["controller"], recordJudgment: ["verifier", "root"],
  commit: ["controller"], integrate: ["controller"], falsify: ["controller", "root"], qualify: ["root", "controller"],
  revoke: ["root", "controller"], settle: ["controller"], cancel: ["agent", "root", "controller"],
  fail: ["controller"], tick: ["clock"], raiseQuestion: ["agent"], submitFeedback: ["root"], halt: ["controller", "root"],
};

export const AGENT_ROLES: typeof ContractAgentRoles = {
  proposeProblem: ["orchestrator"], proposeIdea: ["orchestrator"], selectIdea: ["orchestrator"],
  decompose: ["orchestrator"], refine: ["orchestrator", "executor"], proposePlan: ["orchestrator"],
  requestSpawn: ["orchestrator"], checkpoint: ["orchestrator", "executor"],
  reportDivergence: ["orchestrator", "executor", "reviewer"], proposeSteering: ["orchestrator"],
  submitReturn: ["orchestrator", "executor", "reviewer"], yield: ["orchestrator", "executor"],
  ackSteering: ["orchestrator", "executor", "reviewer"], cancel: ["orchestrator"], raiseQuestion: ["orchestrator"],
};

export const FUEL_COST: typeof ContractFuelCost = {
  seed: 1, proposeProblem: 1, proposeIdea: 1, selectIdea: 1, decompose: 2, refine: 1,
  proposePlan: 2, requestSpawn: 1, checkpoint: 1, reportDivergence: 1, proposeSteering: 1,
  submitReturn: 1, yield: 1, ackSteering: 1, dispatch: 1, recordJudgment: 1, commit: 2, integrate: 2,
  falsify: 2, qualify: 1, revoke: 1, settle: 1, cancel: 1, fail: 1, tick: 1, raiseQuestion: 1,
  submitFeedback: 1, halt: 1,
};

export const REASON_CLASS: typeof ContractReasonClass = {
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
