// The ONE request/turn/return protocol every mock adapter implements (sub-spec §6: "three fake adapters
// implement the same request/turn/return protocol"). The driver sends a TurnRequest when an agent's
// dispatchTurn effect is due. The adapter answers with a TurnReturn: the events that agent sends this
// turn, in order, and how the turn ends. Neon, Claude and Codex differ only in what they propose.

import type { AgentId, Event, EventKind, Message, ReservationId, Role, State } from "../contract/index.js";
import type { Rng } from "./prng.js";

export type TurnReason = "dispatch" | "wake" | "cancel";

export type TurnRequest = {
  readonly agent: AgentId;
  readonly role: Role;
  /** The epoch the driver believes is current. A hostile wrapper may send an older one. */
  readonly epoch: number;
  readonly reservation: ReservationId;
  readonly now: number;
  readonly reason: TurnReason;
  /** Messages delivered by the dispatch that started this turn. */
  readonly inbox: readonly Message[];
  /** Read-only view of the state the injected step returned. Adapters never write it. */
  readonly state: State;
  /** Mint an unused ID with the given prefix (`ag`, `rs`, `at`, `m`, `ss`, `j`, `art`). Deterministic per run. */
  readonly fresh: (prefix: string) => string;
};

/** An event an agent proposes. The driver stamps id, time and actor. */
export type Proposed = {
  readonly kind: Extract<EventKind, "proposeProblem" | "proposeIdea" | "selectIdea" | "decompose" | "refine" | "proposePlan" | "requestSpawn" | "checkpoint" | "reportDivergence" | "proposeSteering" | "submitReturn" | "yield" | "ackSteering" | "cancel" | "raiseQuestion">;
  readonly payload: unknown;
  /** Hostile only: send under an older epoch. */
  readonly epochDelta?: number;
  /** Hostile only: reuse an earlier event's ID (a replay). */
  readonly replayOf?: string;
};

export type TurnReturn = {
  readonly proposals: readonly Proposed[];
  /** `return`: the last proposal is a submitReturn. `yield`: the last is a yield. `continue`: neither (the turn simply stops). */
  readonly end: "return" | "yield" | "continue";
};

export interface Adapter {
  readonly name: "neon" | "claude" | "codex";
  readonly role: Role;
  turn(req: TurnRequest, rng: Rng): TurnReturn;
}

/** What the driver tells the verifier mock and the human fixture; these are not agents, so they are not Adapters. */
export type VerifierVerdict = "accept" | "reject" | "uncertain";

export type SentEvent = Event;
