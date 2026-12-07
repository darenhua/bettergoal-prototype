// Contract v0: frontier candidates, recorded scores and result projections.

import type { CandidateId, DagId, EventId, NodeId, ProblemId, Ref, SheetId, SlotId, SubjectKey, JudgmentId, AttemptId } from "./ids.js";
import type { Diagnosis, Subject, Tier, Verdict } from "./records.js";

export type CandidateOp =
  | "investigate" | "plan" | "execute" | "decompose" | "refine" | "verify" | "review"
  | "integrate" | "extract" | "qualify" | "replan" | "ask_human";

/** Mechanically derived from typed state; never from prose. */
export type Candidate = {
  readonly id: CandidateId; // deterministic from (op, target key, motivating problem)
  readonly op: CandidateOp;
  readonly target: Subject;
  readonly motivating: Ref<ProblemId>;
  readonly requires: { readonly slots: readonly SlotId[]; readonly tier: Tier };
  readonly costBound: number;
  readonly deps: readonly SubjectKey[];
  readonly diagnosis?: Diagnosis;
  readonly reviewDue: boolean; // priority input: review deadline
  readonly unblocks: number; // priority input: count of dependents released
};

/** Mock Neon's ranking, recorded as an input. Unscored legal candidates rank below scored ones. */
export type RecordedScores = { readonly by: EventId; readonly scores: Readonly<Record<CandidateId, number>> };

export type Scope = { readonly kind: "sheet"; readonly sheet: SheetId } | { readonly kind: "dag"; readonly dag: DagId };

/** R6: parent node states; the coverage tags are listed separately and both must be reached. */
export type NodeStatus =
  | "pending" | "blocked" | "ready" | "running" | "awaiting_verification" | "awaiting_review"
  | "accepted" | "failed" | "stale";

export type CoverageTag =
  | "accepted" | "rejected" | "stale" | "provisional" | "delegated" | "reviewed" | "replanned" | "terminal";

export type SlotVerdict = Verdict | "missing" | "unqualified";

export type ResultsView = {
  readonly sheet: SheetId;
  readonly contract: Ref<SheetId>;
  readonly attempts: readonly AttemptId[];
  readonly slots: readonly { readonly slot: SlotId; readonly required: boolean; readonly verdict: SlotVerdict; readonly judgment?: JudgmentId }[];
  /** All required qualified accepts → accept; any required qualified reject → reject; else unresolved. */
  readonly aggregate: "accept" | "reject" | "unresolved";
  readonly nodeStatuses: Readonly<Record<NodeId, NodeStatus>>;
};
