// Contract v3: effect intents. The reducer emits these; the shell (sim/) performs them.
// Effect IDs derive from the causing event ID and index, so a log-fold restart can resume them.

import type {
  AgentId, CheckpointId, DagId, EffectId, EventId, MessageId, Ref, ReservationId, ReviewItemId,
  SheetId, SlotId,
} from "./ids.js";
import type { Subject } from "./records.js";
import type { HaltReason } from "./state.js";

type Fx<K extends string, P> = { readonly id: EffectId; readonly cause: EventId; readonly kind: K } & P;

export type Effect =
  | Fx<"dispatchTurn", { readonly agent: AgentId; readonly reservation: ReservationId; readonly epoch: number }>
  | Fx<"deliver", { readonly agent: AgentId; readonly message: MessageId }>
  | Fx<"wake", { readonly agent: AgentId; readonly reason: "checkpoint" | "divergence" | "return" | "deadline" }>
  | Fx<"cancelActor", { readonly agent: AgentId }> // best-effort; stale output never commits
  | Fx<"runVerifier", { readonly subject: Subject; readonly contract: Ref<SheetId>; readonly slot: SlotId }>
  | Fx<"requestReview", { readonly review: ReviewItemId; readonly dag: Ref<DagId>; readonly checkpoint: CheckpointId }>
  | Fx<"halted", { readonly reason: HaltReason }>;

export type EffectKind = Effect["kind"];
