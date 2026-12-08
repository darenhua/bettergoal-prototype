// The reducer: `makeStep(disabled)` returns `(state, event) => {state, effects, rejection?}`.
// Common preconditions (§8.1) run in order, then the kind's row (§8.2). A rejected or duplicate event is
// rebuilt from the pre-state with only `log`, `fuel` and `halt` changed, so protected state cannot move.
// The reducer emits effects and never performs them. No I/O, no clock, no randomness.

import type { Effect, Event, EventKind, EventOf, GuardId, RejectionReason, State, Step, StepResult, Rejection, LogEntry, Disposition } from "../contract/index.js";
import { canonical } from "./canonical.js";
import { type Ctx, draftOf, authorStamp, roleAllowed } from "./draft.js";
import { factsOf, idExists, judgmentStampOk } from "./facts.js";
import * as G from "./h-grow.js";
import * as A from "./h-actors.js";
import * as V from "./h-verify.js";
import { has, invalidAt, isActive, refExists, subjectExists, subjectKey } from "./model.js";
import { eventParses } from "./schema.js";
import { AUTHORS, FUEL_COST, REASON_CLASS } from "./tables.js";

type Handler<K extends EventKind> = (c: Ctx<EventOf<K>>) => RejectionReason | undefined;
const HANDLERS: { readonly [K in EventKind]: Handler<K> } = {
  seed: G.seed, proposeProblem: G.proposeProblem, proposeIdea: G.proposeIdea, selectIdea: G.selectIdea, decompose: G.decompose,
  refine: G.refine, proposePlan: G.proposePlan, requestSpawn: A.requestSpawn, checkpoint: A.checkpoint, reportDivergence: A.reportDivergence,
  proposeSteering: A.proposeSteering, submitReturn: A.submitReturn, yield: A.yieldTurn, ackSteering: A.ackSteering, dispatch: A.dispatch,
  recordJudgment: V.recordJudgment, commit: V.commit, integrate: V.integrate, falsify: V.falsify, qualify: V.qualify, revoke: V.revoke,
  settle: A.settle, cancel: A.cancel, fail: A.fail, tick: A.tick, raiseQuestion: A.raiseQuestion, submitFeedback: A.submitFeedback, halt: V.halt,
};

/** The unseeded state (D044): fuel is a placeholder the seed replaces, so every pre-seed entry still charges fuel. */
export function initialState(): State {
  return {
    contract: "v3", seeded: false, clock: 0,
    fuel: { initial: Number.MAX_SAFE_INTEGER, remaining: Number.MAX_SAFE_INTEGER },
    budget: { initial: 0, free: 0, reserve: 0, spent: 0 }, slots: { capacity: 0, holders: [] },
    policy: { rules: [], maxRetries: 0, maxDepth: 0, reviewReserveMin: 0, assessorKeys: { reviewer: [], verifier: [], human: [] } },
    problems: {}, ideas: {}, judgments: {},
    artifacts: { spec: {}, dag: {}, workspace: {}, results: {}, trust: {}, other: {} },
    standing: {}, sheets: {}, snapshots: {}, integrations: {}, qualifications: {}, revocations: {},
    agents: {}, mailboxes: {}, reservations: {}, attempts: {}, reviewQueue: {}, log: [], pendingEffects: [],
  };
}

const rejection = (e: Event, reason: RejectionReason): Rejection => ({ event: e.id, reason, class: REASON_CLASS[reason] }) as Rejection;

/** A rejected or duplicate event: the pre-state plus one log entry, the fuel charge, and a fuel halt if it spends the last unit. */
function conclude(s: State, e: Event, on: (g: GuardId) => boolean, disposition: Disposition, charged: number): StepResult {
  const remaining = s.fuel.remaining - charged;
  const exhausts = on("fuel") && s.fuel.remaining > 0 && remaining === 0 && s.halt === undefined;
  const effects: Effect[] = exhausts ? [{ id: `fx:${e.id}/0`, cause: e.id, kind: "halted", reason: "fuel_exhausted" }] : [];
  const entry: LogEntry = { event: e, disposition, fuel: charged, effects };
  const state: State = { ...s, log: [...s.log, entry], fuel: { ...s.fuel, remaining }, ...(exhausts ? { halt: "fuel_exhausted" as const } : {}) };
  return disposition.kind === "rejected" ? { state, effects, rejection: disposition.rejection } : { state, effects };
}

const sameStamp = (a: unknown, b: unknown): boolean => canonical(a) === canonical(b);

/** Rules 4 to 9 of §8.1. Returns the first failing reason. */
function precheck(c: Ctx): RejectionReason | undefined {
  const { s, e, on } = c;
  if (e.kind === "seed" && s.seeded) return "already_seeded";
  if (e.kind !== "seed" && !s.seeded) return "not_seeded";
  // 5. clock, schema, new IDs, authorship stamps, judgment stamps
  if (typeof e.at !== "number" || e.at < s.clock || !eventParses(e)) return "malformed_payload";
  const f = factsOf(s, e, c.sender);
  if (on("append-only")) {
    const ids = f.newIds;
    if (new Set(ids).size !== ids.length || ids.some((id) => idExists(s, id))) return "malformed_payload";
  }
  if (on("ref-validation") && f.provenance.some((a) => a.represents.length === 0)) return "malformed_payload";
  const stamp = authorStamp(c);
  if (on("author-stamp") && stamp !== undefined && f.authored.some((a) => !sameStamp(a, stamp))) return "malformed_payload";
  const judges = e.actor.kind === "verifier" || e.actor.kind === "root" || (e.actor.kind === "agent" && c.sender !== undefined);
  if (on("assessor-stamp") && judges && f.judgments.some((j) => !judgmentStampOk(s, e, c.sender, j))) return "self_judgment";
  // 6. actor kind
  if (on("role-authority") && !(AUTHORS[e.kind] as readonly string[]).includes(e.actor.kind)) return "wrong_actor_kind";
  // 7. agent actor
  if (e.actor.kind === "agent") {
    const a = s.agents[e.actor.agent];
    if (!a) return "unknown_ref";
    if (on("sender-running") ? a.status !== "running" : !isActive(a)) return "agent_not_active"; // D095: only a running actor does work
    if (on("role-authority") && !roleAllowed(e.kind, a.role)) return "role_not_permitted";
    if (on("epoch-check") && e.kind !== "submitReturn" && e.actor.epoch < a.epoch) return "stale_epoch";
  }
  // 8. every Ref and ID that must exist
  if (on("ref-validation")) {
    const known = (r: { id: string; v: number }): boolean => f.introduced.has(`${r.id}@${r.v}`) || refExists(s, r as never);
    if (!f.refs.every(known) || !f.ids.every((id) => f.introduced.has(id) || idExists(s, id))) return "unknown_ref";
    if (!f.subjects.every((x) => subjectExists(s, x) || (x.kind === "artifact" && f.introduced.has(`${x.ref.id}@${x.ref.v}`)))) return "unknown_ref";
    if (!f.resolves.every((r) => r())) return "unknown_ref";
  }
  // 9. a record the event appends must not depend on an invalid subject
  if (on("invalidation") && f.edges.some((k) => invalidAt(s, k))) return "stale_dependency";
  return undefined;
}

/** What each accepted kind drains from `pendingEffects` (§10 "Draining"). */
function drained(s: State, c: Ctx, post: State): readonly Effect[] {
  const e = c.e;
  const agentOf = e.actor.kind === "agent" ? e.actor.agent : undefined;
  const failedAgent = e.kind === "fail" ? s.reservations[e.payload.reservation]?.actor : undefined;
  return s.pendingEffects.filter((x) => {
    if (x.kind === "wake") return isActive(post.agents[x.agent]) && !(e.kind === "dispatch" && e.payload.agent === x.agent);
    // D082 (v3.3): an effect addressed to an actor that is no longer active can never be answered, so it is drained at once, like a `wake`
    if (x.kind === "dispatchTurn") return isActive(post.agents[x.agent]) && !((e.kind === "yield" || e.kind === "submitReturn") && x.agent === agentOf) && !(failedAgent !== undefined && x.agent === failedAgent);
    if (x.kind === "cancelActor") return isActive(post.agents[x.agent]) && !(e.kind === "submitReturn" && x.agent === agentOf) && !(failedAgent !== undefined && x.agent === failedAgent);
    if (x.kind === "deliver") return isActive(post.agents[x.agent]) && !(e.kind === "ackSteering" && x.message === e.payload.message);
    if (x.kind === "runVerifier") {
      return !(e.kind === "recordJudgment" && subjectKey(e.payload.judgment.subject) === subjectKey(x.subject) &&
        e.payload.judgment.contract.id === x.contract.id && e.payload.judgment.contract.v === x.contract.v && e.payload.judgment.slot === x.slot);
    }
    if (x.kind === "requestReview") {
      return !(e.kind === "raiseQuestion" && e.payload.review === x.review) &&
        !(e.kind === "submitFeedback" && e.payload.review === x.review && post.reviewQueue[x.review]?.status === "decided");
    }
    return true;
  });
}

function run(s: State, e: Event, on: (g: GuardId) => boolean, tolerant: boolean): StepResult {
  const known = typeof e.kind === "string" && has(FUEL_COST, e.kind);
  const cost = known ? FUEL_COST[e.kind] : 1;
  const stopped = s.halt !== undefined && on("halt-terminal");
  const price = on("fuel") ? cost : 0;
  if (on("idempotent-event") && s.log.some((x) => x.event.id === e.id)) return conclude(s, e, on, { kind: "duplicate" }, stopped ? 0 : Math.min(price, s.fuel.remaining));
  if (stopped) return conclude(s, e, on, { kind: "rejected", rejection: rejection(e, "halted") }, 0);
  if (on("fuel") && s.fuel.remaining < cost) return conclude(s, e, on, { kind: "rejected", rejection: rejection(e, "fuel_exhausted") }, s.fuel.remaining);

  const actor = e.actor;
  const c: Ctx = { s, e, on, d: draftOf(s), fx: [], sender: actor?.kind === "agent" ? s.agents[actor.agent] : undefined, msgs: 0 };
  c.d.clock = typeof e.at === "number" ? e.at : s.clock;
  c.d.fuel = { ...s.fuel, remaining: s.fuel.remaining - price };
  let reason: RejectionReason | undefined;
  try {
    reason = precheck(c) ?? (HANDLERS[e.kind] as Handler<EventKind>)(c as Ctx<EventOf<EventKind>>);
  } catch (err) {
    if (!tolerant) throw err;
    reason = "malformed_payload"; // a mutant that skipped a guard may feed a handler data it cannot read; the default reducer never reaches this
  }
  if (reason !== undefined) return conclude(s, e, on, { kind: "rejected", rejection: rejection(e, reason) }, price);

  const d = c.d;
  if (on("fuel") && d.fuel.remaining === 0 && d.halt === undefined) {
    d.halt = "fuel_exhausted";
    c.fx.push({ id: `fx:${e.id}/${c.fx.length}`, cause: e.id, kind: "halted", reason: "fuel_exhausted" });
  }
  const post = { ...d } as State;
  // An effect for an actor that is not active is drained at once (§10, D082), so one is pending only while its actor is active.
  d.pendingEffects = [...drained(s, c, post), ...c.fx.filter((x) => !("agent" in x) || isActive(post.agents[x.agent]))];
  const entry: LogEntry = { event: e, disposition: { kind: "accepted" }, fuel: price, effects: c.fx };
  d.log = [...s.log, entry];
  return { state: d as State, effects: c.fx };
}

/**
 * The reducer with a fixed set of guards removed. `tolerant` turns an exception inside a handler into a rejection,
 * which only a mutant (a guard removed) can reach; tests call it with `tolerant: false` to count such crashes.
 */
export const makeStepWith = (disabled: ReadonlySet<GuardId>, tolerant: boolean): Step => {
  const on = (g: GuardId): boolean => !disabled.has(g);
  return (s, e) => run(s, e, on, tolerant);
};

export const makeStep = (disabled: ReadonlySet<GuardId>): Step => makeStepWith(disabled, disabled.size > 0);

export const step: Step = makeStep(new Set());
