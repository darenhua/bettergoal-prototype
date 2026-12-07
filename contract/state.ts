// Contract v2: the state root. One immutable JSON value; the reducer returns a new one per event.

import type {
  AgentId, AttemptId, DagId, IdeaId, IntegrationId, JudgmentId, OtherArtifactId, ProblemId,
  QualificationId, ReservationId, ReviewItemId, RevocationId, SheetId, SnapshotId, SpecId,
  SubjectKey, TrustLogId, WorkspaceId,
} from "./ids.js";
import type {
  Agent, Attempt, DagArtifact, Idea, Integration, Judgment, Message, OtherArtifact, Problem,
  Qualification, QualificationKey, ResultsArtifact, Reservation, ReviewItem, Revocation, Role, SheetLedger, Snapshot,
  SpecArtifact, Standing, TrustArtifact, WorkspaceArtifact,
} from "./records.js";
import type { EventKind, Event } from "./events.js";
import type { Effect } from "./effects.js";
import type { Rejection } from "./rejection.js";

export const CONTRACT_VERSION = "v2" as const;

/**
 * Version history per stable ID: element i is version i+1. Arrays are append-only (I08).
 * The current version pointer is the last element; acceptance lives in `standing`, not in the pointer.
 */
export type Versions<T> = readonly T[];

/**
 * Integer compute units. Conservation (I09.2):
 *   free + reserve + Σ held(open reservations) + Σ charged(all reservations) = initial.
 * `reserve` is the review reserve: only purpose="review" reservations may draw from it.
 * Time is an absolute virtual deadline, never subtracted, so parallel children cannot double-count it.
 */
export type Budget = {
  readonly initial: number;
  readonly free: number;
  readonly reserve: number;
  readonly spent: number; // must equal Σ charged (I09.3)
};

/** Step fuel. Every processed event charges ≥ 1 unless the run already halted (I11). */
export type Fuel = { readonly initial: number; readonly remaining: number };

/** Seeded authority table (no dynamic capability matching in v0). */
export type PolicyRule = {
  readonly role: Role;
  readonly command: EventKind;
  /** Highest tier a proposal from this role may reach without verification. Never "accepted". */
  readonly grants: "proposed" | "authorized";
};

export type AuthorityPolicy = {
  readonly rules: readonly PolicyRule[];
  readonly maxRetries: number; // attempts per (node, contract version), I11.2
  readonly maxDepth: number; // delegation depth bound, I11.5
  readonly reviewReserveMin: number; // floor on the seeded review reserve (seed → reserve_protected, I09.7)
  /**
   * Which qualification keys each assessor class may carry (contract v2, I05.6). A reviewer agent's
   * key is fixed at spawn (`Agent.reviews.key`) and must be listed under `reviewer`; a verifier
   * actor's `key` under `verifier`; a root judgment's key under `human`.
   */
  readonly assessorKeys: {
    readonly reviewer: readonly QualificationKey[];
    readonly verifier: readonly QualificationKey[];
    readonly human: readonly QualificationKey[];
  };
};

export type HaltReason =
  | "fuel_exhausted"
  | "budget_exhausted"
  | "deadline"
  | "root_accepted"
  | "no_legal_action"
  | "blocked_on_human"
  | "cancelled";

export type Disposition =
  | { readonly kind: "accepted" }
  | { readonly kind: "rejected"; readonly rejection: Rejection }
  | { readonly kind: "duplicate" };

/** One entry per processed event, accepted or not. `fuel` is the fuel charged for it. */
export type LogEntry = {
  readonly event: Event;
  readonly disposition: Disposition;
  readonly fuel: number;
  readonly effects: readonly Effect[];
};

export type State = {
  readonly contract: typeof CONTRACT_VERSION;
  readonly seeded: boolean;
  readonly clock: number;
  readonly fuel: Fuel;
  readonly budget: Budget;
  readonly slots: { readonly capacity: number; readonly holders: readonly AgentId[] };
  readonly policy: AuthorityPolicy;

  // primitives (versioned)
  readonly problems: Readonly<Record<ProblemId, Versions<Problem>>>;
  readonly ideas: Readonly<Record<IdeaId, Versions<Idea>>>;
  readonly judgments: Readonly<Record<JudgmentId, Judgment>>;

  // five typed artifacts (versioned)
  readonly artifacts: {
    readonly spec: Readonly<Record<SpecId, Versions<SpecArtifact>>>;
    readonly dag: Readonly<Record<DagId, Versions<DagArtifact>>>;
    readonly workspace: Readonly<Record<WorkspaceId, Versions<WorkspaceArtifact>>>;
    readonly results: Readonly<Record<SheetId, Versions<ResultsArtifact>>>;
    readonly trust: Readonly<Record<TrustLogId, Versions<TrustArtifact>>>;
    readonly other: Readonly<Record<OtherArtifactId, Versions<OtherArtifact>>>;
  };

  /** Authority tier + validity per subject version, keyed by subjectKey. */
  readonly standing: Readonly<Record<SubjectKey, Standing>>;

  // supporting records
  readonly sheets: Readonly<Record<SheetId, SheetLedger>>; // append-only attempt/judgment refs
  readonly snapshots: Readonly<Record<SnapshotId, Snapshot>>;
  readonly integrations: Readonly<Record<IntegrationId, Integration>>;
  readonly qualifications: Readonly<Record<QualificationId, Qualification>>;
  readonly revocations: Readonly<Record<RevocationId, Revocation>>;
  readonly agents: Readonly<Record<AgentId, Agent>>;
  readonly mailboxes: Readonly<Record<AgentId, readonly Message[]>>;
  readonly reservations: Readonly<Record<ReservationId, Reservation>>;
  readonly attempts: Readonly<Record<AttemptId, Attempt>>;
  readonly reviewQueue: Readonly<Record<ReviewItemId, ReviewItem>>;

  readonly log: readonly LogEntry[];
  readonly pendingEffects: readonly Effect[]; // effect tokens resumable after a log-fold restart
  readonly halt?: HaltReason;
};

/**
 * Protected state: everything a rejected or duplicate event must leave unchanged (I08.T2).
 * Only `log`, `fuel` and `clock`-free audit fields may advance on rejection. `clock` is protected
 * too: a rejected tick does not move time.
 */
export type ProtectedState = Omit<State, "log" | "fuel" | "halt">;
