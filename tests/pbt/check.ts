// FV05 property: ONE function over a concrete event list, so the generator, the shrinker, the evidence script and the unit tests
// all assert the same thing. After every event, on the REAL reducer:
//   - the pre-state is deep-frozen (an in-place mutation throws), the step must not throw;
//   - every state clause I01-I13, every transition clause and the own-subject rule hold (`stepViolations`);
//   - the effects a step returns are the ones its log entry records.
// After the last event:
//   - the independent oracle agrees on every verdict, every exact reason, every fuel charge, and on the five projections
//     (control incl. pending effects, budget, ownership, actor tree, authority, workspace) after every event;
//   - replay is deterministic: the fold of the same events, the fold of the state's own log, and the fold of the events parsed back
//     from canonical JSON lines all hash equal to the final state (I08.D1).
// Nothing here is weakened for a hostile event: a hostile event may be accepted by the written contract, so the property never asserts
// that hostile means rejected, only that the contract's own predicates and the independent oracle still hold.

import type { ClauseId, Event, State, Step, StepResult } from "../../contract/index.js";
import { canonical, hashOf } from "../../core/canonical.js";
import { fold } from "../../core/replay.js";
import { initialState, step as defaultStep } from "../../core/step.js";
import { deepFreeze, stepViolations } from "../core-harness.js";
import { type CompareOptions, type CompareResult, compareWithOracle } from "../oracle/compare.js";

export type FailureSource = "clause" | "oracle" | "replay" | "throw" | "protocol";

export type Failure = {
  readonly source: FailureSource;
  /** Index of the failing event in the list (for a replay failure: the list length). */
  readonly index: number;
  readonly eventId: string;
  readonly kind: string;
  /** I01-I13 for a clause, else the source name. */
  readonly invariant: string;
  readonly clause: string;
  readonly detail: string;
  /** Every clause the failing step violated, not only the first. */
  readonly clauses: readonly ClauseId[];
  /** What makes two failures the same bug: the shrinker keeps a candidate only when its signature is unchanged. */
  readonly signature: string;
};

export type StepObs = {
  readonly event: Event;
  readonly prev: State;
  readonly next: State;
  readonly result: StepResult;
  readonly disposition: "accepted" | "duplicate" | "rejected";
  readonly reason: string | undefined;
};

export type CheckOptions = {
  readonly step?: Step;
  readonly oracle?: boolean;
  readonly replay?: boolean;
  readonly nestedSchema?: CompareOptions["nestedSchema"];
  /** Keep the per-step observations (coverage); the shrinker does not need them. */
  readonly observe?: boolean;
  /** Stop only at a failure with this signature (the shrinker's identity test). */
  readonly only?: string;
};

export type SeqResult = {
  readonly events: readonly Event[];
  readonly failure?: Failure;
  readonly final: State;
  readonly obs: readonly StepObs[];
  readonly oracle?: CompareResult;
};

const dispositionOf = (s: State): { disposition: StepObs["disposition"]; reason: string | undefined } => {
  const d = s.log[s.log.length - 1]?.disposition;
  if (d === undefined) return { disposition: "rejected", reason: undefined };
  return d.kind === "rejected" ? { disposition: "rejected", reason: d.rejection.reason } : { disposition: d.kind, reason: undefined };
};

const fail = (source: FailureSource, index: number, e: Event | undefined, invariant: string, clause: string, detail: string, clauses: readonly ClauseId[] = [], sig = ""): Failure => ({
  source, index, eventId: e?.id ?? "-", kind: e?.kind ?? "-", invariant, clause, detail, clauses, signature: `${source}|${invariant}|${clause}|${e?.kind ?? "-"}|${sig}`,
});

export function checkSequence(events: readonly Event[], o: CheckOptions = {}): SeqResult {
  const stepFn = o.step ?? defaultStep;
  const obs: StepObs[] = [];
  let s = initialState();
  const want = (f: Failure): boolean => o.only === undefined || f.signature === o.only;

  for (const [index, e] of events.entries()) {
    deepFreeze(s);
    let result: StepResult;
    try { result = stepFn(s, e); } catch (err) {
      const f = fail("throw", index, e, "throw", "throw", err instanceof Error ? `${err.name}: ${err.message}` : String(err));
      if (want(f)) return { events, failure: f, final: s, obs };
      return { events, final: s, obs };
    }
    const v = stepViolations(s, e, result);
    const next = result.state;
    const last = next.log[next.log.length - 1];
    if (v.length > 0) {
      const first = v[0]!;
      const f = fail("clause", index, e, first.invariant, first.clause, first.at, [...new Set(v.map((x) => x.clause))], [...new Set(v.map((x) => x.clause))].join(","));
      if (want(f)) return { events, failure: f, final: next, obs: o.observe ? [...obs, { event: e, prev: s, next, result, ...dispositionOf(next) }] : obs };
    } else if (last === undefined || canonical(last.effects) !== canonical(result.effects)) {
      const f = fail("protocol", index, e, "protocol", "effects", "the effects a step returns differ from its log entry's effects");
      if (want(f)) return { events, failure: f, final: next, obs };
    }
    if (o.observe) obs.push({ event: e, prev: s, next, result, ...dispositionOf(next) });
    s = next;
  }

  let oracle: CompareResult | undefined;
  if (o.oracle !== false) {
    oracle = compareWithOracle(stepFn, events, { projections: "each", nestedSchema: o.nestedSchema ?? "strict" });
    if (!oracle.ok && oracle.first !== undefined) {
      const r = oracle.first;
      const where = r.outcome === "projection" ? (r.detail ?? "").split(":")[0]! : `${r.predicted} / ${r.observed}`;
      const f = fail("oracle", r.index, events[r.index], "oracle", r.outcome, `${r.kind} ${r.outcome}: ${r.detail ?? `oracle ${r.predicted}, reducer ${r.observed}`}`, [], where);
      if (want(f)) return { events, failure: f, final: s, obs, oracle };
    }
  }

  if (o.replay !== false) {
    const h = hashOf(s);
    const again = hashOf(fold(events, stepFn));
    const fromLog = hashOf(fold(s.log.map((x) => x.event), stepFn));
    const parsed = events.map((e) => JSON.parse(canonical(e)) as Event);
    const fromText = hashOf(fold(parsed, stepFn));
    const bad = again !== h ? "a second fold of the same events" : fromLog !== h ? "the fold of the state's own log" : fromText !== h ? "the fold of the events parsed back from canonical JSON" : undefined;
    if (bad !== undefined || s.log.length !== events.length) {
      const f = fail("replay", events.length, undefined, "I08.D1", "replay", bad !== undefined ? `${bad} does not hash equal to the final state` : `log has ${s.log.length} entries for ${events.length} events`, [], bad ?? "length");
      if (want(f)) return { events, failure: f, final: s, obs, ...(oracle !== undefined ? { oracle } : {}) };
    }
  }
  return { events, final: s, obs, ...(oracle !== undefined ? { oracle } : {}) };
}

/** Delta-minimize a failing event list: drop chunks of events while the same invariant keeps failing. Returns the smallest list found. */
export function minimizeEvents(events: readonly Event[], first: Failure, o: CheckOptions = {}): Event[] {
  const keep = (xs: readonly Event[]): boolean => checkSequence(xs, { ...o, only: first.signature, observe: false }).failure !== undefined;
  let cur = events.slice(0, first.source === "replay" ? events.length : first.index + 1);
  if (!keep(cur)) cur = [...events];
  let chunk = Math.max(1, Math.floor(cur.length / 2));
  while (chunk >= 1) {
    let removed = false;
    for (let i = 0; i < cur.length; ) {
      const cand = [...cur.slice(0, i), ...cur.slice(i + chunk)];
      if (cand.length > 0 && keep(cand)) { cur = cand; removed = true; } else i += chunk;
    }
    if (!removed) chunk = Math.floor(chunk / 2);
  }
  return cur;
}
