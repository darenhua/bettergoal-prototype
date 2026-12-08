// Contract v3: the four primitives, the five typed artifacts and the supporting records.
// All records are JSON-compatible, readonly and class-free.

import type {
  AgentId, AttemptId, CheckpointId, ContentToken, CriterionId, DagId, EventId, FindingId,
  IdeaId, IntegrationId, JudgmentId, MessageId, NodeId, OtherArtifactId, ProblemId,
  QualificationId, QuestionId, Ref, ReservationId, ReviewItemId, RevocationId, SheetId,
  SlotId, SnapshotId, SpecId, SubjectKey, TrustLogId, WorkspaceId, WriteKey,
} from "./ids.js";

// ---------- authorship and authority ----------

export type Role = "orchestrator" | "executor" | "reviewer";

/** Who materialized a record. Decides authority checks (I05) and self-acceptance (I05.3). */
export type Author =
  | { readonly kind: "seed" }
  | { readonly kind: "root" } // human / root policy fixture
  | { readonly kind: "controller" } // mechanical, non-creative transitions only
  | { readonly kind: "agent"; readonly agent: AgentId; readonly role: Role };

/** Typed diagnoses. Semantic classification arrives as a recorded value, never inferred. */
export type Diagnosis =
  | "complexity"
  | "evidence_insufficient"
  | "falsified"
  | "unqualified"
  | "ambiguous_intent"
  | "transient"
  | "conflict";

/** Reason class carried by every semantic event (sub-spec §5). */
export type ReasonClass = Diagnosis | "authorized_alternative" | "new_evidence" | "root_directive";

// ---------- primitives ----------

export type Criterion = {
  readonly id: CriterionId;
  readonly statement: ContentToken;
  readonly authority: "root" | "derived";
};

export type ProblemCause =
  | { readonly kind: "seed" }
  | { readonly kind: "induced"; readonly by: Ref<IdeaId>; readonly diagnosis: Diagnosis }
  | { readonly kind: "motivated"; readonly by: Subject; readonly diagnosis: Diagnosis };

export type Problem = {
  readonly id: ProblemId;
  readonly v: number;
  readonly objective: ContentToken;
  readonly criteria: readonly Criterion[];
  readonly context: readonly Ref[];
  readonly cause: ProblemCause;
  readonly authoredBy: Author;
};

export type Idea = {
  readonly id: IdeaId;
  readonly v: number;
  readonly problem: Ref<ProblemId>; // R2: pinned Ref
  readonly subproblems: readonly ProblemId[]; // R2: stable IDs for topology
  readonly description: ContentToken;
  readonly deps: readonly Ref[];
  readonly reuses: readonly Ref[]; // extract/reuse: verified artifacts this idea consumes
  readonly authoredBy: Author;
};

export type Subject =
  | { readonly kind: "problem"; readonly ref: Ref<ProblemId> }
  | { readonly kind: "idea"; readonly ref: Ref<IdeaId> }
  | { readonly kind: "artifact"; readonly ref: Ref }
  | { readonly kind: "node"; readonly dag: Ref<DagId>; readonly node: NodeId }
  | { readonly kind: "judgment"; readonly id: JudgmentId };

export type FindingClass =
  | "missing_evidence"
  | "implementation_defect"
  | "invalidated_assumption"
  | "verification_defect"
  | "uncertainty";

/** Names one finding inside one recorded judgment (contract v2: `falsify` cites, never authors). */
export type FindingRef = { readonly judgment: JudgmentId; readonly finding: FindingId };

/** A finding is a claim, not proof. */
export type Finding = {
  readonly id: FindingId;
  readonly target: Subject;
  readonly class: FindingClass;
  readonly evidence: readonly Ref[];
  readonly diagnosis: ContentToken;
};

/** Exact-match qualification key (sub-spec §4 Trust Log). */
export type QualificationKey = {
  readonly assessor: string; // role or verifier identity
  readonly version: number;
  readonly scopeTag: string;
};

export type Assessor =
  | { readonly kind: "agent"; readonly agent: AgentId }
  | { readonly kind: "external"; readonly source: "test-runner" | "human" | "fixture"; readonly id: string };

export type Verdict = "accept" | "reject" | "uncertain"; // R8: parent "abstain" = uncertain

/** R3: sub-spec shape plus `reason`; criteria come from the pinned contract. */
export type Judgment = {
  readonly id: JudgmentId;
  readonly subject: Subject;
  readonly contract: Ref<SheetId>;
  readonly slot: SlotId;
  readonly assessor: Assessor;
  readonly assessorKey: QualificationKey;
  readonly qualification?: QualificationId;
  readonly verdict: Verdict;
  readonly evidence: readonly Ref[];
  readonly findings: readonly Finding[];
  readonly reason: ContentToken;
  readonly confidence?: number; // advisory; never read by aggregation
  /**
   * The work attempt this judgment is about (contract v3.4, D094). It must exist when the judgment is recorded. `integrate` of attempt `a`
   * counts an `accept` only when it names `a` (I10.6); `commit` ignores it. A `reject` or `uncertain` vetoes whatever attempt it names.
   */
  readonly attempt?: AttemptId;
};

// ---------- artifacts ----------

export type ArtifactEnvelope<K extends string, I extends string, T> = {
  readonly id: I;
  readonly v: number;
  readonly kind: K;
  readonly realizes: Ref<IdeaId>; // provenance
  readonly represents: readonly Subject[];
  readonly dependsOn: readonly Ref[]; // validity dependencies
  readonly previous?: Ref;
  readonly fidelity: ContentToken;
  readonly authoredBy: Author;
  readonly content: T;
};

export type SpecContent = {
  readonly root: Ref<ProblemId>;
  readonly selected: Readonly<Record<ProblemId, Ref<IdeaId>>>; // at most one per problem
  readonly unresolved: readonly ProblemId[];
  readonly assumptions: readonly Ref[];
};

export type BudgetLimit = { readonly compute: number; readonly deadline: number };

/** R7: allowed writes live on the node target; integration rejects a write-set outside it. */
export type Target = {
  readonly output: "artifact" | "workspace" | "experiment" | "review";
  readonly allowedWrites: readonly WriteKey[];
  readonly artifact?: OtherArtifactId;
  /** Experiment nodes name the hypothesis they test, kept separate from the node itself (I07). */
  readonly tests?: Subject;
};

export type DagNode = {
  readonly id: NodeId;
  readonly idea: Ref<IdeaId>;
  readonly target: Target;
  readonly prerequisites: readonly NodeId[];
  readonly results: SheetId; // one logical sheet per node
  readonly contract: Ref<SheetId>; // pinned contract version for attempts
  readonly budget: BudgetLimit;
  readonly childDag?: DagId; // at most one active delegation
  readonly outcomeGuard?: { readonly node: NodeId; readonly outcome: AttemptOutcome };
};

export type Checkpoint = {
  readonly id: CheckpointId;
  readonly nodes: readonly NodeId[];
  readonly gates: readonly NodeId[];
  readonly criteria: readonly CriterionId[];
};

export type DagContent = {
  readonly targetSpec: Ref<SpecId>;
  readonly workspace: WorkspaceId;
  readonly results: SheetId; // aggregate sheet, distinct from node sheets
  readonly budget: BudgetLimit;
  readonly nodes: readonly DagNode[];
  readonly checkpoints: readonly Checkpoint[];
};

/** Accepted head only. Provisional snapshots live in State.snapshots. */
export type WorkspaceContent = { readonly location: ContentToken; readonly head: SnapshotId };

export type CriterionRef = { readonly problem: Ref<ProblemId>; readonly criterion: CriterionId };

export type VerifierSlot = {
  readonly id: SlotId;
  readonly required: boolean;
  readonly kind: "deterministic" | "semantic" | "human";
  /** Exact keys that may fill this slot. More than one key = contract explicitly permits alternatives. */
  readonly accepts: readonly QualificationKey[];
};

export type EvidenceRequirement = { readonly id: string; readonly kind: "observation" | "artifact" | "test-log" };

/** Results Sheet contract: immutable per version. Attempts/judgments are appended in State.sheets. */
export type ResultsContent = {
  readonly scope: { readonly dag: DagId; readonly node?: NodeId };
  readonly criteria: readonly CriterionRef[];
  readonly slots: readonly VerifierSlot[];
  readonly evidence: readonly EvidenceRequirement[];
};

export type TrustContent = {
  readonly qualifications: readonly QualificationId[];
  readonly revocations: readonly RevocationId[];
};

export type SpecArtifact = ArtifactEnvelope<"spec", SpecId, SpecContent>;
export type DagArtifact = ArtifactEnvelope<"dag", DagId, DagContent>;
export type WorkspaceArtifact = ArtifactEnvelope<"workspace", WorkspaceId, WorkspaceContent>;
export type ResultsArtifact = ArtifactEnvelope<"results", SheetId, ResultsContent>;
export type TrustArtifact = ArtifactEnvelope<"trust", TrustLogId, TrustContent>;
export type OtherArtifact = ArtifactEnvelope<"other", OtherArtifactId, { readonly ref: ContentToken }>;
export type AnyArtifact =
  | SpecArtifact | DagArtifact | WorkspaceArtifact | ResultsArtifact | TrustArtifact | OtherArtifact;

// ---------- supporting runtime records ----------

export type AgentStatus = "queued" | "running" | "waiting" | "returned" | "closed" | "cancelled";

/** R4: sub-spec shape; `children` is derived and validated (I03.2). */
export type Agent = {
  readonly id: AgentId;
  readonly role: Role;
  readonly parent?: AgentId;
  readonly children: readonly AgentId[];
  readonly assignment: {
    readonly dag: Ref<DagId>;
    readonly node: NodeId;
    readonly problem: Ref<ProblemId>;
    readonly idea: Ref<IdeaId>;
    readonly contract: Ref<SheetId>;
  };
  /**
   * Reviewers only: the reviewed actor and subject, and the qualification key this reviewer judges
   * under, fixed at spawn and listed in `policy.assessorKeys.reviewer` (contract v2, I05.6).
   */
  readonly reviews?: { readonly agent?: AgentId; readonly target: Subject; readonly key: QualificationKey };
  readonly reservation: ReservationId;
  readonly epoch: number;
  readonly status: AgentStatus;
  readonly cancelRequested: boolean;
};

export type Reservation = {
  readonly id: ReservationId;
  readonly actor: AgentId;
  readonly parent?: ReservationId; // ancestor escrow: carved from parent's `held`
  readonly purpose: "work" | "review";
  readonly source: "free" | "reserve" | "parent";
  readonly envelope: number; // initial escrow, immutable
  readonly held: number; // unspent escrow still held (0 once settled)
  readonly charged: number; // charged exactly once at settle
  readonly deadline: number; // absolute virtual time, inherited ≤ parent
  readonly inputRefs: readonly Ref[];
  readonly baseSnapshot: SnapshotId;
  readonly contract: Ref<SheetId>;
  readonly epoch: number;
  readonly state: "open" | "settled";
};

export type AttemptOutcome = "completed" | "partial" | "blocked" | "failed" | "cancelled";

export type Attempt = {
  readonly id: AttemptId;
  readonly reservation: ReservationId;
  readonly agent: AgentId;
  readonly node: { readonly dag: Ref<DagId>; readonly node: NodeId };
  readonly contract: Ref<SheetId>;
  readonly epoch: number;
  readonly outcome: AttemptOutcome;
  readonly outputRefs: readonly Ref[];
  readonly candidateSnapshot?: SnapshotId;
  readonly observations: readonly Ref[];
  readonly actual: number; // reported compute; > envelope is a protocol violation
  /** "observation" = a stale completion: recorded as evidence, never accepted work (I06). */
  readonly disposition: "work" | "observation";
};

export type Snapshot = {
  readonly id: SnapshotId;
  readonly workspace: WorkspaceId;
  readonly parent: SnapshotId | null;
  readonly writeSet: readonly WriteKey[];
  readonly fingerprint: string;
  readonly attempt?: AttemptId;
};

export type Integration = {
  readonly id: IntegrationId;
  readonly workspace: WorkspaceId;
  readonly node: { readonly dag: Ref<DagId>; readonly node: NodeId };
  readonly attempt: AttemptId;
  readonly base: SnapshotId;
  readonly candidate: SnapshotId;
  readonly resultVersion: number; // the workspace version this integration created
};

export type Qualification = {
  readonly id: QualificationId;
  readonly key: QualificationKey;
  readonly evidence: readonly Ref[];
  readonly grantedBy: Author; // seed or root; never the qualified assessor itself
  readonly judgments: readonly JudgmentId[]; // independent supporting judgments, if any
};

export type Revocation = {
  readonly id: RevocationId;
  readonly qualification: QualificationId;
  readonly evidence: readonly Ref[];
  readonly judgments: readonly JudgmentId[];
};

export type MessageKind = "steer" | "checkpoint" | "divergence" | "return" | "cancel" | "wake";

export type Message = {
  readonly id: MessageId;
  readonly to: AgentId;
  readonly from: AgentId | "controller";
  readonly kind: MessageKind;
  readonly refs: readonly Ref[];
  readonly event: EventId;
  readonly delivered: boolean;
};

export type DecisionQuestion = {
  readonly id: QuestionId;
  readonly target: Subject;
  readonly alternatives: readonly Ref[];
  readonly status: "open" | "answered";
};

export type ReviewItem = {
  readonly id: ReviewItemId;
  readonly dag: Ref<DagId>;
  readonly checkpoint: CheckpointId;
  readonly createdBy: EventId;
  readonly status: "planned" | "collecting" | "ready" | "decided" | "blocked";
  readonly evidence: readonly Ref[];
  readonly questions: readonly DecisionQuestion[];
  readonly due: number;
};

// ---------- standing: authority tier + validity per subject version ----------

/** Three authority tiers (sub-spec §4). */
export type Tier = "proposed" | "authorized" | "accepted";

export type InvalidationCause =
  | { readonly kind: "dependency"; readonly subject: SubjectKey }
  | { readonly kind: "revocation"; readonly revocation: RevocationId }
  | { readonly kind: "contract_superseded"; readonly contract: Ref<SheetId> }
  /** A versioned dependency (problem, idea, artifact or DAG-revision node) has a newer version. */
  | { readonly kind: "superseded"; readonly subject: SubjectKey }
  /** `finding` cites an `invalidated_assumption` finding on the subject inside one authority judgment (I07.2). */
  | { readonly kind: "falsification"; readonly experiment: SubjectKey; readonly authority: readonly JudgmentId[]; readonly finding: FindingRef }
  | { readonly kind: "required_reject"; readonly judgment: JudgmentId };

export type Invalidation = {
  readonly kind: "rejected" | "stale" | "falsified";
  readonly cause: InvalidationCause;
  readonly event: EventId;
};

/** Pins taken at commit time; freshness (I06) rechecks them against current state. */
export type AcceptanceBasis = {
  readonly contract: Ref<SheetId>;
  readonly judgments: Readonly<Record<SlotId, JudgmentId>>; // one accept per required slot
  readonly deps: readonly SubjectKey[];
  readonly qualifications: readonly QualificationId[];
  readonly integration?: IntegrationId;
  readonly epoch?: number;
  readonly base?: SnapshotId;
  readonly event: EventId;
};

export type Standing = {
  readonly subject: Subject;
  readonly tier: Tier;
  readonly basis?: AcceptanceBasis; // required when tier = accepted
  readonly invalid?: Invalidation;
};

export type SheetLedger = {
  readonly attempts: readonly AttemptId[];
  readonly judgments: readonly JudgmentId[];
};

