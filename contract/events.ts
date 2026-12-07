// Contract v2: the event vocabulary. Every input to the reducer is one of these records.
// Semantic choices (diagnoses, rankings, verdicts, plans) arrive here as recorded values.
// The const tables below are `as const`: core and oracle may `import type` them and type their own
// copy as `typeof TABLE`, so the compiler forces identical values without a runtime import.

import type {
  AgentId, CheckpointId, ContentToken, DagId, EventId, IdeaId, IntegrationId, NodeId,
  ProblemId, Ref, ReservationId, ReviewItemId, SheetId, SnapshotId, SpecId, WorkspaceId,
  MessageId,
} from "./ids.js";
import type {
  Agent, AnyArtifact, AttemptOutcome, DagArtifact, DecisionQuestion, Diagnosis, Finding, FindingRef, Idea,
  Judgment, Problem, Qualification, QualificationKey, ReasonClass, Revocation, Role, Snapshot,
  Subject, SpecArtifact, WorkspaceArtifact, ResultsArtifact, TrustArtifact,
} from "./records.js";
import type { AuthorityPolicy, HaltReason } from "./state.js";

/** Who sent the event. Agent events carry the epoch the sender believes is current. */
export type Actor =
  | { readonly kind: "agent"; readonly agent: AgentId; readonly epoch: number }
  | { readonly kind: "controller" }
  | { readonly kind: "root" }
  | { readonly kind: "verifier"; readonly id: string; readonly key: QualificationKey }
  | { readonly kind: "clock" };

type Envelope<K extends string, A extends Actor, P> = {
  readonly id: EventId;
  readonly at: number; // virtual time at which the event is delivered
  readonly kind: K;
  readonly actor: A;
  readonly payload: P;
};

type AgentActor = Extract<Actor, { kind: "agent" }>;
type Root = Extract<Actor, { kind: "root" }>;
type Controller = Extract<Actor, { kind: "controller" }>;
type Verifier = Extract<Actor, { kind: "verifier" }>;
type Clock = Extract<Actor, { kind: "clock" }>;

// ---------- seed / propose / select ----------

export type SeedEvent = Envelope<"seed", Root, {
  readonly problem: Problem;
  readonly idea: Idea;
  readonly spec: SpecArtifact;
  readonly dag: DagArtifact;
  readonly workspace: WorkspaceArtifact;
  readonly rootSnapshot: Snapshot;
  readonly results: readonly ResultsArtifact[]; // aggregate + node sheets of the seed DAG
  readonly trust: TrustArtifact;
  readonly qualifications: readonly Qualification[];
  readonly policy: AuthorityPolicy;
  readonly budget: { readonly initial: number; readonly reserve: number };
  readonly fuel: number;
  readonly slots: number;
  readonly rootAgent: Agent; // root orchestrator, status queued
  readonly rootEnvelope: number;
}>;

export type ProposeProblemEvent = Envelope<"proposeProblem", AgentActor | Root, { readonly problem: Problem }>;

/** Also covers iterate (idea.v > 1) and extract/reuse (idea.reuses non-empty). */
export type ProposeIdeaEvent = Envelope<"proposeIdea", AgentActor | Root, {
  readonly idea: Idea;
  readonly evidence: readonly Ref[];
  readonly reason: ReasonClass;
}>;

export type SelectIdeaEvent = Envelope<"selectIdea", AgentActor | Root, {
  readonly spec: SpecId;
  readonly next: SpecArtifact; // next Spec version carrying the selection
}>;

// ---------- growth ----------

export type DecomposeEvent = Envelope<"decompose", AgentActor, {
  readonly idea: Ref<IdeaId>;
  readonly diagnosis: Diagnosis;
  readonly evidence: readonly Ref[];
  readonly induced: readonly Problem[];
  readonly nextIdea: Idea; // idea version listing the induced subproblems
}>;
// A child DAG is attached by proposePlan: a new logical DAG for the child plus a parent DAG revision
// whose node sets childDag and a finite node budget.

export type RefineEvent = Envelope<"refine", AgentActor | Root, {
  readonly target: Ref;
  readonly next: AnyArtifact; // version target.v + 1, must not weaken (I05)
  readonly evidence: readonly Ref[];
  readonly reason: ReasonClass;
}>;

// ---------- the six parent adapter commands (R5), agent-authored, proposal tier only ----------

/** Iterate / replan: a new DAG revision (or a new logical DAG). */
export type ProposePlanEvent = Envelope<"proposePlan", AgentActor, {
  readonly dag: DagArtifact;
  readonly results: readonly ResultsArtifact[]; // new node/aggregate sheet contracts, if any
  readonly workspace?: WorkspaceArtifact; // only for a new logical DAG
  readonly evidence: readonly Ref[];
  readonly reason: ReasonClass;
}>;

/** Reserve + spawn, atomic. Only orchestrators; the requester becomes the child's parent. */
export type RequestSpawnEvent = Envelope<"requestSpawn", AgentActor, {
  readonly child: AgentId;
  readonly role: Role;
  readonly assignment: Agent["assignment"];
  readonly reviews?: Agent["reviews"];
  readonly reservation: ReservationId;
  readonly purpose: "work" | "review";
  readonly envelope: number;
  readonly deadline: number;
  readonly inputRefs: readonly Ref[];
  readonly baseSnapshot: SnapshotId;
}>;

export type CheckpointEvent = Envelope<"checkpoint", AgentActor, {
  readonly dag: Ref<DagId>;
  readonly checkpoint: CheckpointId;
  readonly snapshot?: Snapshot; // immutable candidate snapshot for review
  readonly artifacts: readonly AnyArtifact[]; // new artifact versions, tier "proposed", author = sender
  readonly evidence: readonly Ref[];
}>;

export type ReportDivergenceEvent = Envelope<"reportDivergence", AgentActor, { readonly finding: Finding }>;

export type ProposeSteeringEvent = Envelope<"proposeSteering", AgentActor, {
  readonly target: AgentId; // must be a child of the sender
  readonly message: MessageId;
  readonly directive: ContentToken;
  readonly evidence: readonly Ref[];
  /** A changed contract or inputs bumps the child's epoch; otherwise the epoch is preserved. */
  readonly changes?: { readonly contract?: Ref<SheetId>; readonly inputs?: readonly Ref[] };
}>;

export type SubmitReturnEvent = Envelope<"submitReturn", AgentActor, {
  readonly reservation: ReservationId;
  readonly attempt: `at:${string}`;
  readonly outcome: AttemptOutcome;
  readonly outputRefs: readonly Ref[];
  readonly observations: readonly Ref[];
  readonly candidateSnapshot?: Snapshot;
  readonly artifacts: readonly AnyArtifact[]; // new artifact versions (empty for reviewers: read-only)
  readonly actual: number;
  readonly judgments: readonly Judgment[]; // reviewer returns only
}>;

// ---------- supervision, verification, trust ----------

/** End a turn without returning: running → waiting, releasing the worker slot. */
export type YieldEvent = Envelope<"yield", AgentActor, { readonly awaiting: "children" | "messages" }>;

export type AckSteeringEvent = Envelope<"ackSteering", AgentActor, { readonly message: MessageId }>;

export type DispatchEvent = Envelope<"dispatch", Controller, { readonly agent: AgentId }>;

export type RecordJudgmentEvent = Envelope<"recordJudgment", Verifier | Root, { readonly judgment: Judgment }>;

/** Controller asks to promote a subject under a sheet's current contract. Aggregation is mechanical. */
export type CommitEvent = Envelope<"commit", Controller, { readonly subject: Subject; readonly sheet: SheetId }>;

/** Accept a verified node attempt and advance the workspace head, atomically. */
export type IntegrateEvent = Envelope<"integrate", Controller, {
  readonly integration: IntegrationId;
  readonly workspace: WorkspaceId;
  readonly node: { readonly dag: Ref<DagId>; readonly node: NodeId };
  readonly attempt: `at:${string}`;
  readonly sheet: SheetId;
}>;

export type FalsifyEvent = Envelope<"falsify", Controller | Root, {
  readonly subject: Subject; // exact version
  readonly experiment: Subject; // accepted experiment whose evidence falsifies it
  readonly finding: FindingRef; // an invalidated_assumption finding on `subject` inside an authority judgment
  readonly authority: readonly `j:${string}`[];
}>;

export type QualifyEvent = Envelope<"qualify", Root | Controller, { readonly qualification: Qualification }>;
export type RevokeEvent = Envelope<"revoke", Root | Controller, { readonly revocation: Revocation }>;

// ---------- settle / cancel / fail / expire ----------

export type SettleEvent = Envelope<"settle", Controller, { readonly reservation: ReservationId }>;
export type CancelEvent = Envelope<"cancel", AgentActor | Root | Controller, { readonly agent: AgentId; readonly reason: ReasonClass }>;
export type FailEvent = Envelope<"fail", Controller, {
  readonly reservation: ReservationId;
  readonly failure: "adapter_error" | "malformed_output" | "timeout";
}>;
export type TickEvent = Envelope<"tick", Clock, { readonly to: number }>;

// ---------- review / feedback ----------

export type RaiseQuestionEvent = Envelope<"raiseQuestion", AgentActor, {
  readonly review: ReviewItemId;
  readonly question: DecisionQuestion;
}>;

export type SubmitFeedbackEvent = Envelope<"submitFeedback", Root, {
  readonly review: ReviewItemId;
  readonly answers: readonly { readonly question: `qn:${string}`; readonly judgment: Judgment }[];
}>;

export type HaltEvent = Envelope<"halt", Controller | Root, { readonly reason: HaltReason }>;

export type Event =
  | SeedEvent | ProposeProblemEvent | ProposeIdeaEvent | SelectIdeaEvent
  | DecomposeEvent | RefineEvent
  | ProposePlanEvent | RequestSpawnEvent | CheckpointEvent | ReportDivergenceEvent
  | ProposeSteeringEvent | SubmitReturnEvent
  | YieldEvent | AckSteeringEvent | DispatchEvent | RecordJudgmentEvent | CommitEvent | IntegrateEvent
  | FalsifyEvent | QualifyEvent | RevokeEvent
  | SettleEvent | CancelEvent | FailEvent | TickEvent
  | RaiseQuestionEvent | SubmitFeedbackEvent | HaltEvent;

export type EventKind = Event["kind"];
export type EventOf<K extends EventKind> = Extract<Event, { kind: K }>;

/** R5: the six parent adapter commands, each an event kind with this exact name. */
export const ADAPTER_COMMANDS = [
  "proposePlan", "requestSpawn", "checkpoint", "reportDivergence", "proposeSteering", "submitReturn",
] as const satisfies readonly EventKind[];

/** Sub-spec §5 event families → event kinds. A test checks this table is total over EventKind. */
export const EVENT_FAMILIES = {
  "seed/propose/select": ["seed", "proposeProblem", "proposeIdea", "selectIdea"],
  decompose: ["decompose"],
  refine: ["refine"],
  "iterate/replan": ["proposeIdea", "proposePlan"],
  "reserve/dispatch/checkpoint": ["requestSpawn", "dispatch", "yield", "checkpoint"],
  "steer/divergence/delegate": ["proposeSteering", "ackSteering", "reportDivergence", "requestSpawn"],
  "return/integrate": ["submitReturn", "integrate"],
  "verify/aggregate": ["recordJudgment", "commit"],
  "falsify/invalidate": ["falsify"],
  "qualify/revoke": ["qualify", "revoke"],
  "extract/reuse": ["proposeIdea", "commit"],
  "settle/cancel/fail/expire": ["settle", "cancel", "fail", "tick"],
  "review/feedback": ["raiseQuestion", "submitFeedback", "checkpoint"],
  terminal: ["halt"],
} as const satisfies Readonly<Record<string, readonly EventKind[]>>;

/** Which actor kinds may author each event kind (role gating; I03.T1 checks it on the log). */
export const AUTHORS = {
  seed: ["root"],
  proposeProblem: ["agent", "root"],
  proposeIdea: ["agent", "root"],
  selectIdea: ["agent", "root"],
  decompose: ["agent"],
  refine: ["agent", "root"],
  proposePlan: ["agent"],
  requestSpawn: ["agent"],
  checkpoint: ["agent"],
  reportDivergence: ["agent"],
  proposeSteering: ["agent"],
  submitReturn: ["agent"],
  yield: ["agent"],
  ackSteering: ["agent"],
  dispatch: ["controller"],
  recordJudgment: ["verifier", "root"],
  commit: ["controller"],
  integrate: ["controller"],
  falsify: ["controller", "root"],
  qualify: ["root", "controller"],
  revoke: ["root", "controller"],
  settle: ["controller"],
  cancel: ["agent", "root", "controller"],
  fail: ["controller"],
  tick: ["clock"],
  raiseQuestion: ["agent"],
  submitFeedback: ["root"],
  halt: ["controller", "root"],
} as const satisfies { readonly [K in EventKind]: readonly EventOf<K>["actor"]["kind"][] };

/** Agent roles allowed per agent-authored kind. Orchestrator-only kinds enforce "only Neon spawns/steers". */
export const AGENT_ROLES = {
  proposeProblem: ["orchestrator"],
  proposeIdea: ["orchestrator"],
  selectIdea: ["orchestrator"],
  decompose: ["orchestrator"],
  refine: ["orchestrator", "executor"],
  proposePlan: ["orchestrator"],
  requestSpawn: ["orchestrator"],
  checkpoint: ["orchestrator", "executor"],
  reportDivergence: ["orchestrator", "executor", "reviewer"],
  proposeSteering: ["orchestrator"],
  submitReturn: ["orchestrator", "executor", "reviewer"],
  yield: ["orchestrator", "executor"],
  ackSteering: ["orchestrator", "executor", "reviewer"],
  cancel: ["orchestrator"],
  raiseQuestion: ["orchestrator"],
} as const satisfies { readonly [K in EventKind]?: readonly Role[] };

/** Fuel charged per processed event (accepted, rejected or duplicate) while not halted. */
export const FUEL_COST = {
  seed: 1, proposeProblem: 1, proposeIdea: 1, selectIdea: 1, decompose: 2, refine: 1,
  proposePlan: 2, requestSpawn: 1, checkpoint: 1, reportDivergence: 1, proposeSteering: 1,
  submitReturn: 1, yield: 1, ackSteering: 1, dispatch: 1, recordJudgment: 1, commit: 2, integrate: 2,
  falsify: 2, qualify: 1, revoke: 1, settle: 1, cancel: 1, fail: 1, tick: 1, raiseQuestion: 1,
  submitFeedback: 1, halt: 1,
} as const satisfies { readonly [K in EventKind]: number };

