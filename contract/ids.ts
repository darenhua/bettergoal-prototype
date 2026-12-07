// Contract v2: identifiers.
// IDs are prefixed template-literal strings: distinct at the type level, plain strings in JSON.
// Stable logical IDs name topology; a Ref pins one immutable version (parent `{id, version}`, R1).

export type ProblemId = `p:${string}`;
export type IdeaId = `i:${string}`;
export type SpecId = `spec:${string}`;
export type DagId = `dag:${string}`;
export type WorkspaceId = `ws:${string}`;
export type SheetId = `sheet:${string}`;
export type TrustLogId = `trust:${string}`;
export type OtherArtifactId = `art:${string}`;
export type ArtifactId = SpecId | DagId | WorkspaceId | SheetId | TrustLogId | OtherArtifactId;
export type VersionedId = ProblemId | IdeaId | ArtifactId;

export type NodeId = `n:${string}`;
export type CheckpointId = `cp:${string}`;
export type CriterionId = `c:${string}`;
export type SlotId = `slot:${string}`;
export type JudgmentId = `j:${string}`;
export type FindingId = `f:${string}`;
export type AgentId = `ag:${string}`;
export type ReservationId = `rs:${string}`;
export type AttemptId = `at:${string}`;
export type SnapshotId = `ss:${string}`;
export type IntegrationId = `ig:${string}`;
export type QualificationId = `q:${string}`;
export type RevocationId = `rv:${string}`;
export type MessageId = `m:${string}`;
export type ReviewItemId = `rq:${string}`;
export type QuestionId = `qn:${string}`;
export type EventId = `ev:${string}`;
export type EffectId = `fx:${string}`;
export type CandidateId = `cand:${string}`;

/** Immutable version pin. `v` starts at 1 and is the index + 1 in the entity's version array. */
export type Ref<I extends VersionedId = VersionedId> = { readonly id: I; readonly v: number };

/**
 * Opaque content token: prose, model output, file content or a reason, stored by reference.
 * Contract rule: no precondition, guard, frontier or projection reads a ContentToken's text.
 * Decisions key only on enums, IDs, Refs and integers.
 */
export type ContentToken = `tok:${string}`;

/** Exact-match write-set key (e.g. a path). Compared by string equality only, never parsed. */
export type WriteKey = string;

/** Canonical string key of a Subject; see `subjectKey` in invariants.ts. */
export type SubjectKey = string;
